import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createApp } from '../../app.js';
import { closePool, getPool } from '../../config/database.js';
import { validateResponseExample } from '../../http/validation.js';
import { CONFIG, ROLE } from '../../../../contracts/domain.js';
import { resolveOperation } from '../../../../contracts/routes.js';
import { issueSession, readSession, setSession } from './session.js';

const secret = () => randomBytes(32).toString('hex');
const origin = 'http://localhost:5173';
const url = process.env.TV1_TEST_DATABASE_URL;
const restore = (key, value) => {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
};

test('session lifetime, HTTPS attributes and required server secret', t => {
  const saved = process.env.JWT_SECRET;
  t.after(() => restore('JWT_SECRET', saved));
  const user = { id: 12, token_version: 3 };
  delete process.env.JWT_SECRET;
  assert.throws(() => issueSession(user), /JWT_SECRET/);
  process.env.JWT_SECRET = secret();
  const cookie = 'session=' + issueSession(user, 100);
  const end = 100 + CONFIG.SESSION_HOURS * 3600;
  assert.deepEqual(readSession('other=1; ' + cookie, end - 1), { id: 12, version: 3 });
  assert.throws(() => readSession(cookie, end), { code: 'SESSION_EXPIRED' });
  assert.throws(() => readSession(''), { code: 'UNAUTHENTICATED' });
  assert.throws(() => readSession('session=invalid'), { status: 401 });
  let opts;
  setSession({ secure: true }, { cookie: (key, token, settings) => { opts = settings; } }, cookie);
  assert.equal(opts.secure, true);
});

test('accounts via production Express router and PostgreSQL', {
  skip: !url && 'Set TV1_TEST_DATABASE_URL for integration tests',
}, async t => {
  const schema = 'tv1_' + randomUUID().replaceAll('-', '');
  const adminDb = new pg.Client({ connectionString: url });
  await adminDb.connect();
  const saved = { DATABASE_URL: process.env.DATABASE_URL, APP_ORIGIN: process.env.APP_ORIGIN, JWT_SECRET: process.env.JWT_SECRET };
  let server;
  t.after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    await closePool();
    for (const [key, value] of Object.entries(saved)) restore(key, value);
    try { await adminDb.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE'); }
    finally { await adminDb.end(); }
  });
  await adminDb.query('CREATE SCHEMA ' + schema);
  const local = new URL(url);
  local.searchParams.set('options', '-c search_path=' + schema);
  process.env.DATABASE_URL = local.href;
  process.env.APP_ORIGIN = origin;
  process.env.JWT_SECRET = secret();
  const pool = getPool();
  assert.equal((await pool.query('SELECT current_schema() AS name')).rows[0].name, schema);
  await pool.query(await readFile(new URL('../../../../database/migrations/001_initial.sql', import.meta.url), 'utf8'));
  await pool.query(await readFile(new URL('../../../../database/migrations/002_waitlist.sql', import.meta.url), 'utf8'));
  server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  async function call(id, status, { cookie, body, path, query, from = origin, code } = {}) {
    const op = resolveOperation(id, path, query);
    const response = await fetch(base + op.path, {
      method: op.method, body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', Origin: from, ...(cookie && { Cookie: cookie }) },
    });
    const payload = await response.json();
    if (status) assert.equal(response.status, status, id + ': ' + (payload.code || response.status));
    if (code) assert.equal(payload.code, code);
    validateResponseExample(id, response.status, payload);
    const set = response.headers.get('set-cookie');
    return { ...payload, status: response.status, set, cookie: set?.split(';')[0] };
  }
  const credentials = { email: 'student@example.invalid', password: secret() };
  const register = { ...credentials, fullName: '  Nguyễn An  ', email: '  Student@Example.invalid  ' };
  const admin = { email: 'admin@example.invalid', password: secret() };
  const login = async body => (await call('login', 200, { body })).cookie;
  let id, adminCookie;
  await t.test('health, Origin, no session, schema and immutable signup role', async () => {
    await call('health', 200);
    await call('dbHealth', 200);
    await call('getMe', 401, { code: 'UNAUTHENTICATED' });
    await call('register', 403, { from: 'https://example.invalid', body: register, code: 'ORIGIN_FORBIDDEN' });
    await call('register', 400, { body: { ...register, role: ROLE.ADMIN } });
    await call('register', 400, { body: { ...register, fullName: '  ' } });
    await call('register', 400, { body: { ...register, email: 'bad' } });
    const result = await call('register', 201, { body: register });
    id = result.data.id;
    assert.equal(result.data.role, ROLE.STUDENT);
    assert.equal(result.data.email, credentials.email);
    assert.equal(result.data.fullName, 'Nguyễn An');
    assert.equal(result.set, null);
    await call('register', 409, { body: { ...register, ...credentials }, code: 'EMAIL_EXISTS' });
    const hash = (await pool.query('SELECT password_hash FROM users WHERE id=$1', [id])).rows[0].password_hash;
    assert.ok(hash.startsWith('scrypt$') && !hash.includes(credentials.password));
  });

  await t.test('login cookie, profile and logout revoke all sessions', async () => {
    await call('login', 401, { body: { ...credentials, password: secret() }, code: 'INVALID_CREDENTIALS' });
    const { set, cookie } = await call('login', 200, { body: credentials });
    for (const flag of ['session=', 'HttpOnly', 'Path=/', 'SameSite=Strict', 'Max-Age=28800']) assert.ok(set.includes(flag));
    assert.ok(!set.includes('Secure'));
    assert.equal((await call('getMe', 200, { cookie })).data.id, id);
    await call('adminListUsers', 403, { cookie, code: 'FORBIDDEN' });
    await call('patchMe', 400, { cookie, body: { fullName: 'An', role: ROLE.ADMIN } });
    await call('patchMe', 403, { cookie, body: { fullName: 'An' }, from: 'https://example.invalid' });
    assert.equal((await call('patchMe', 200, { cookie, body: { fullName: '  An Nguyễn ' } })).data.fullName, 'An Nguyễn');
    const second = await login(credentials);
    assert.notEqual(cookie, second);
    assert.match((await call('logout', 200, { cookie })).set, /^session=;/);
    for (const old of [cookie, second]) await call('getMe', 401, { cookie: old, code: 'SESSION_EXPIRED' });
  });

  await t.test('change password requires current password and a fresh login', async () => {
    const cookie = await login(credentials);
    const newPassword = secret();
    await call('changePassword', 401, { cookie, body: { currentPassword: secret(), newPassword }, code: 'INVALID_CREDENTIALS' });
    const changed = await call('changePassword', 200, { cookie, body: { currentPassword: credentials.password, newPassword } });
    assert.match(changed.set, /^session=;/);
    await call('getMe', 401, { cookie, code: 'SESSION_EXPIRED' });
    await call('login', 401, { body: credentials });
    credentials.password = newPassword;
    await login(credentials);
  });

  await t.test('demo seed is repeatable and does not reset the admin password', async () => {
    const seed = async password => promisify(execFile)(process.execPath, [fileURLToPath(new URL('./seed.js', import.meta.url))], {
      env: { ...process.env, DEMO_ADMIN_EMAIL: admin.email, DEMO_ADMIN_PASSWORD: password,
        DEMO_STUDENT1_EMAIL: 's1@example.invalid', DEMO_STUDENT2_EMAIL: 's2@example.invalid',
        DEMO_STUDENT1_PASSWORD: secret(), DEMO_STUDENT2_PASSWORD: secret() },
    });
    await seed(admin.password);
    await seed(secret());
    adminCookie = await login(admin);
    const result = await call('adminListUsers', 200, { cookie: adminCookie, query: { page: 2, limit: 2 } });
    assert.deepEqual(result.meta, { page: 2, limit: 2, total: 4 });
    assert.equal(result.data.length, 2);
    assert.ok(result.data.every(user => user.createdAt.endsWith('Z')));
  });

  const status = (cookie, userId, isActive, expected) =>
    call('adminSetUserStatus', expected, { cookie, path: { id: userId }, body: { isActive } });
  await t.test('student denied, lock revokes sessions, filter and unlock', async () => {
    const cookie = await login(credentials);
    await status(cookie, id, false, 403);
    await status(adminCookie, 999999, false, 404);
    await status(adminCookie, id, false, 200);
    await call('getMe', 401, { cookie, code: 'ACCOUNT_DISABLED' });
    await call('login', 401, { body: credentials, code: 'INVALID_CREDENTIALS' });
    const result = await call('adminListUsers', 200, { cookie: adminCookie, query: { isActive: false, role: ROLE.STUDENT, q: ' AN ' } });
    assert.deepEqual(result.data.map(row => row.id), [id]);
    await status(adminCookie, id, true, 200);
    await call('getMe', 401, { cookie, code: 'SESSION_EXPIRED' });
    await login(credentials);
  });

  await t.test('two simultaneous admin self-locks leave one active admin', async () => {
    const first = (await call('getMe', 200, { cookie: adminCookie })).data.id;
    assert.equal((await status(adminCookie, first, false, 409)).code, 'LAST_ACTIVE_ADMIN');
    const { rows: [second] } = await pool.query(`
      INSERT INTO users(email,full_name,role,password_hash)
      SELECT 'admin2@example.invalid','Admin 2',role,password_hash FROM users WHERE id=$1 RETURNING id`, [first]);
    const secondCookie = await login({ ...admin, email: 'admin2@example.invalid' });
    const results = await Promise.all([status(adminCookie, first, false), status(secondCookie, second.id, false)]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    assert.equal(results.find(r => r.status === 409).code, 'LAST_ACTIVE_ADMIN');
    assert.equal((await pool.query('SELECT id FROM users WHERE role=$1 AND is_active', [ROLE.ADMIN])).rowCount, 1);
  });
});
