import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { BOOKING_STATUS, ROLE } from '../../contracts/domain.js';
import { operations } from '../../contracts/routes.js';
import { createApp } from '../src/app.js';
import { requireRoles } from '../src/middleware/auth.js';
import { validateOperation, validateResponseExample } from '../src/http/validation.js';
import { getStats } from '../src/modules/dashboard/service.js';
import { readCounts } from '../src/modules/dashboard/repository.js';

const range = { from: '2028-02-28', to: '2028-03-01' };
const rows = [
  { spaceId: 1, spaceName: 'A', day: range.from, status: 'COMPLETED', total: 2 },
  { spaceId: 1, spaceName: 'A', day: range.from, status: 'NO_SHOW', total: 1 },
  { spaceId: 2, spaceName: 'B', day: range.to, status: 'IN_USE', total: 1 },
  { spaceId: 2, spaceName: 'B', day: range.to, status: 'PENDING', total: 3 }
];
const fixture = { sync: async () => {}, read: async () => rows };
async function stats(query, overrides) {
  const input = validateOperation('getStats', { query }).query;
  const data = await getStats(input, { ...fixture, ...overrides });
  validateResponseExample('getStats', 200, { data });
  return data;
}

function checkRole(user) {
  const res = { status(code) { this.code = code; return this; }, json(body) { return [this.code, body.code]; } };
  return requireRoles(operations.getStats.roles)({ user }, res, () => 'allowed');
}

test('TC01 ADMIN guard allows access and service returns Stats (isolated)', async () => {
  assert.equal(checkRole({ id: 1, role: ROLE.ADMIN, isActive: true }), 'allowed');
  assert.equal((await stats(range)).spaceId, null);
});
test('TC02 missing or disabled user denied by role guard', () => {
  for (const user of [undefined, { role: ROLE.ADMIN, isActive: false }]) {
    assert.deepEqual(checkRole(user), [401, 'UNAUTHENTICATED']);
  }
});
test('TC03 STUDENT denied by role guard', () => {
  assert.deepEqual(checkRole({ id: 2, role: ROLE.STUDENT, isActive: true }), [403, 'FORBIDDEN']);
});
test('real HTTP route fails closed without a session (starter or integrated)', async () => {
  const server = createApp().listen(0, '127.0.0.1');
  try {
    await new Promise(resolve => server.once('listening', resolve));
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/v1/admin/stats');
    const body = await response.json();
    assert.ok(response.status === 401 || (response.status === 501 && body.code === 'AUTH_NOT_IMPLEMENTED'));
    assert.equal(validateResponseExample('getStats', response.status, body), true);
  } finally {
    server.close();
  }
});

test('TC04–06,17–18 grouped totals, all statuses, no-show fraction, leap day and spaces', async () => {
  const data = await stats(range);
  assert.equal(data.total, 7);
  assert.deepEqual(Object.keys(data.byStatus), Object.values(BOOKING_STATUS));
  assert.equal(data.byStatus.PENDING, 3);
  assert.equal(data.byStatus.EXPIRED, 0);
  assert.equal(data.noShowRate, 0.25);
  assert.deepEqual(data.daily, [
    { date: range.from, total: 3 }, { date: '2028-02-29', total: 0 }, { date: range.to, total: 4 }
  ]);
  assert.deepEqual(data.spaces, [
    { spaceId: 1, spaceName: 'A', total: 3 }, { spaceId: 2, spaceName: 'B', total: 4 }
  ]);
});
test('TC07 null is distinct from a zero rate', async () => {
  assert.equal((await stats(range, { read: () => [rows[3]] })).noShowRate, null);
  assert.equal((await stats(range, { read: () => [rows[0]] })).noShowRate, 0);
});
test('TC08 default window crosses midnight in Vietnam and year boundary', async () => {
  const data = await stats({}, { now: new Date('2026-12-31T17:00:00Z'), read: () => [] });
  assert.equal(data.from, '2026-12-26');
  assert.equal(data.to, '2027-01-01');
  assert.equal(data.daily.length, 7);
});
test('TC09 inclusive 31 days', async () => {
  const data = await stats({ from: '2028-01-01', to: '2028-01-31' }, { read: () => [] });
  assert.equal(data.daily.length, 31);
});
for (const [name, query] of [
  ['TC10 32 days', { from: '2028-01-01', to: '2028-02-01' }],
  ['TC11 reversed dates', { from: range.to, to: range.from }],
  ['TC12 only from', { from: range.from }],
  ['TC12 only to', { to: range.to }],
  ['TC13 invalid day', { ...range, from: '2027-02-29' }],
  ['TC13 invalid format', { ...range, to: '28/02/2028' }],
  ['TC13 year zero', { from: '0000-01-01', to: '0000-01-01' }],
  ['TC15 nonpositive', { spaceId: '0' }],
  ['TC15 overflow', { spaceId: '2147483648' }],
  ['TC15 malformed', { spaceId: '1.5' }],
  ['unknown query', { role: 'ADMIN' }]
]) {
  test(name, async () => {
    await assert.rejects(stats(query, { sync: () => assert.fail('unexpected sync') }),
      { status: 400, code: 'INVALID_INPUT' });
  });
}
test('TC14–16 normalized ID, missing space vs existing space with no bookings', async () => {
  const query = { ...range, spaceId: '8' };
  await assert.rejects(stats(query, { read: () => [] }), { status: 404, code: 'NOT_FOUND' });
  const data = await stats(query, { read: filters => {
    assert.deepEqual(filters, { ...range, spaceId: 8 });
    return [{ spaceId: 8, spaceName: 'C', day: null, status: null, total: null }];
  } });
  assert.equal(data.total, 0);
  assert.deepEqual(data.spaces, []);
  assert.ok(data.daily.every(day => day.total === 0));
  assert.equal(data.noShowRate, null);
});
test('TC21 await sync before reading and propagate failures', async () => {
  const order = [];
  await stats(range, {
    sync: async () => { await Promise.resolve(); order.push('sync'); },
    read: () => { order.push('read'); return []; }
  });
  assert.deepEqual(order, ['sync', 'read']);
  const error = new Error('sync failed');
  await assert.rejects(stats(range, {
    sync: async () => { throw error; }, read: () => assert.fail('unexpected read')
  }), error);
});

const connectionString = process.env.DASHBOARD_TEST_DATABASE_URL;
test('TC14–20 PostgreSQL migration, inactive space, time bounds and no duplication', {
  skip: !connectionString && 'Set DASHBOARD_TEST_DATABASE_URL to a separate *_test database'
}, async () => {
  const url = new URL(connectionString);
  assert.match(url.pathname, /^\/\w+_test$/);
  assert.equal(url.search, '');
  const db = new pg.Client({ connectionString });
  await db.connect();
  try {
    await db.query('BEGIN');
    await db.query("SET LOCAL TIME ZONE 'America/New_York'");
    await db.query('CREATE SCHEMA tv8_fixture');
    await db.query('SET LOCAL search_path = tv8_fixture');
    for (const path of ['migrations/001_initial.sql', 'seeds/001_resources.sql']) {
      await db.query(await readFile(new URL('../../database/' + path, import.meta.url), 'utf8'));
    }
    await db.query(`
      INSERT INTO users(email,password_hash,full_name) VALUES ('test@example.invalid','!','TV8');
      INSERT INTO spaces(name,location,opens_at,closes_at,is_active)
        VALUES ('B','HUST','00:00','23:00',false);
      INSERT INTO desks(space_id,code) VALUES (2,'B');
      INSERT INTO seats(id,desk_id,code) VALUES (20,2,'B1');
      INSERT INTO time_slots(id,space_id,start_local,end_local) VALUES
        (20,2,'00:00','01:00'), (21,2,'23:00','24:00');
      INSERT INTO bookings(code,user_id,seat_id,slot_id,start_at,end_at,status)
        SELECT code,1,seat,slot,t,t + interval '1 hour',status FROM (VALUES
          ('before',20,21,timestamptz '2028-02-27 16:00Z','REJECTED'),
          ('first',20,20,timestamptz '2028-02-27 17:00Z','NO_SHOW'),
          ('middle',1,1,timestamptz '2028-02-29 01:00Z','COMPLETED'),
          ('last',20,21,timestamptz '2028-03-01 16:00Z','COMPLETED'),
          ('after',20,20,timestamptz '2028-03-01 17:00Z','CANCELLED')
        ) AS v(code,seat,slot,t,status)
    `);
    const sql = { read: filters => readCounts(filters, db) };
    const all = await stats(range, sql);
    assert.equal(all.total, 3);
    assert.equal(all.noShowRate, 1 / 3);
    assert.deepEqual(all.daily.map(d => d.total), [1, 1, 1]);
    assert.deepEqual(all.spaces.map(s => s.total), [1, 2]);
    const filtered = await stats({ ...range, spaceId: '2' }, sql);
    assert.deepEqual(filtered.spaces, [{ spaceId: 2, spaceName: 'B', total: 2 }]);
    assert.deepEqual(filtered.daily.map(d => d.total), [1, 0, 1]);
    assert.equal(filtered.noShowRate, 0.5);
    assert.equal((await stats({ from: range.from, to: range.from, spaceId: 1 }, sql)).total, 0);
    await assert.rejects(stats({ ...range, spaceId: '3' }, sql), { status: 404 });
  } finally {
    try { await db.query('ROLLBACK'); } finally { await db.end(); }
  }
});
