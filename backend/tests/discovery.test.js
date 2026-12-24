import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import express from 'express';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { closePool, getPool } from '../src/config/database.js';
import { AppError } from '../src/http/respond.js';
import { makeRouter } from '../src/http/router.js';
import { errorHandler } from '../src/middleware/errors.js';
import { validateOperation, validateResponseExample } from '../src/http/validation.js';
import { requireRoles } from '../src/middleware/auth.js';
import { hashPassword } from '../src/modules/accounts/password.js';
import {
  buildBookingHandoffUrl,
  deriveStartLocalOptions,
  describeDiscoveryError,
  formatDateVi,
  groupSeatsByDesk,
} from '../../frontend/src/features/discovery/utils.js';
import { createHandlers } from '../src/modules/discovery/routes.js';
import { createDiscoveryService } from '../src/modules/discovery/service.js';
import { createDiscoveryRepository, escapeLike } from '../src/modules/discovery/repository.js';
import {
  addLocalDays,
  formatTimeHHMM,
  getLocalToday,
  isFullHour,
  isWithinBookingWindow,
  localToUtcIso,
} from '../src/modules/discovery/time.js';

const STUDENT = { id: 10, role: 'STUDENT', isActive: true };
const FIXED_NOW = new Date('2030-01-02T00:30:00Z'); // 2030-01-02 07:30 Asia/Ho_Chi_Minh

function makeSpace(id, overrides = {}) {
  return {
    id,
    name: `Phòng học ${id}`,
    location: `Tầng ${id}`,
    description: 'Không gian học yên tĩnh',
    rules: 'Giữ trật tự',
    opensAt: '08:00',
    closesAt: '18:00',
    amenities: [{ id: 1, name: 'Wi-Fi' }],
    ...overrides,
  };
}

function makeAvailability(spaceId, slotId, date, seats) {
  return {
    spaceId,
    date,
    slotId,
    startAt: localToUtcIso(date, '09:00'),
    endAt: localToUtcIso(date, '10:00'),
    seats,
  };
}

async function withApp(app, fn) {
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    await fn('http://127.0.0.1:' + server.address().port);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function createFakeDb(handler) {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      calls.push({ sql, params });
      return handler(sql, params, calls.length - 1);
    },
  };
}

test('time helpers follow Asia/Ho_Chi_Minh booking window and full-hour rule', () => {
  // 2030-01-01T17:30:00Z is 2030-01-02 00:30 in Vietnam (+07:00)
  assert.equal(getLocalToday(new Date('2030-01-01T17:30:00Z')), '2030-01-02');
  assert.equal(addLocalDays('2030-01-02', 7), '2030-01-09');
  assert.equal(isWithinBookingWindow('2030-01-01', FIXED_NOW), false);
  assert.equal(isWithinBookingWindow('2030-01-02', FIXED_NOW), true);
  assert.equal(isWithinBookingWindow('2030-01-09', FIXED_NOW), true);
  assert.equal(isWithinBookingWindow('2030-01-10', FIXED_NOW), false);
  assert.equal(isFullHour('09:00'), true);
  assert.equal(isFullHour('09:30'), false);
  assert.equal(formatTimeHHMM('08:00:00'), '08:00');
  assert.equal(localToUtcIso('2030-01-02', '08:00'), '2030-01-02T01:00:00.000Z');
  assert.equal(escapeLike('100%_a\\b'), '100\\%\\_a\\\\b');
});

test('repository listSpaces builds active-only parameterized SQL with escaped LIKE and maps DTO', async () => {
  const db = createFakeDb((sql) => {
    if (sql.includes('COUNT(*)')) return { rows: [{ total: 1 }] };
    return {
      rows: [
        {
          id: 2,
          name: 'Phòng 100%',
          location: 'Tầng 2',
          description: null,
          rules: null,
          opens_at: '08:00:00',
          closes_at: '18:00:00',
          amenities: [{ id: 1, name: 'Wi-Fi' }],
          matching_slot_id: 5,
        },
      ],
    };
  });
  const repo = createDiscoveryRepository(db);
  const res = await repo.listSpaces({ page: 2, limit: 10, q: '  100%_  ', amenityId: 1, startLocal: '09:00' });

  assert.equal(res.total, 1);
  assert.deepEqual(res.items, [
    makeSpace(2, { name: 'Phòng 100%', location: 'Tầng 2', description: null, rules: null }),
  ]);
  assert.equal(db.calls.length, 2);
  assert.match(db.calls[0].sql, /s\.is_active = true/);
  assert.match(db.calls[0].sql, /a_f\.is_active = true/);
  assert.match(db.calls[0].sql, /ts_f\.is_active = true/);
  assert.match(db.calls[0].sql, /ts_f\.start_local >= s\.opens_at/);
  assert.match(db.calls[0].sql, /ts_f\.end_local <= s\.closes_at/);
  assert.deepEqual(db.calls[0].params, ['%100\\%\\_%', 1, '09:00']);
  assert.match(db.calls[1].sql, /ORDER BY s\.id ASC/);
  assert.deepEqual(db.calls[1].params, ['%100\\%\\_%', 1, '09:00', 10, 10]);
});

test('repository getSpace filters inactive space and returns only active ordered slots', async () => {
  const emptyDb = createFakeDb(() => ({ rows: [] }));
  const emptyRepo = createDiscoveryRepository(emptyDb);
  assert.equal(await emptyRepo.getSpaceById(99), null);
  assert.match(emptyDb.calls[0].sql, /s\.id = \$1 AND s\.is_active = true/);

  const db = createFakeDb((sql) => {
    if (sql.includes('FROM spaces')) {
      return {
        rows: [
          {
            id: 1,
            name: 'Phòng A',
            location: 'Tầng 2',
            description: 'Mô tả',
            rules: 'Giữ trật tự',
            opens_at: '08:00:00',
            closes_at: '10:00:00',
            amenities: [],
          },
        ],
      };
    }
    return {
      rows: [
        { id: 1, space_id: 1, start_local: '08:00:00', end_local: '09:00:00', is_active: true },
        { id: 2, space_id: 1, start_local: '09:00:00', end_local: '10:00:00', is_active: true },
      ],
    };
  });
  const repo = createDiscoveryRepository(db);
  const detail = await repo.getSpaceById(1);
  assert.equal(validateResponseExample('getSpace', 200, { data: detail }), true);
  assert.match(db.calls[1].sql, /space_id = \$1/);
  assert.match(db.calls[1].sql, /is_active = true/);
  assert.match(db.calls[1].sql, /start_local >= \$2::time/);
  assert.match(db.calls[1].sql, /end_local <= \$3::time/);
  assert.deepEqual(db.calls[1].params, [1, '08:00:00', '10:00:00']);
  assert.match(db.calls[1].sql, /ORDER BY start_local ASC, id ASC/);
});

test('service listSpaces validates paired date/startLocal, booking window, and full hour', async () => {
  const service = createDiscoveryService({
    repository: {
      listSpaces: async () => ({ items: [], total: 0 }),
      listCandidateSpacesForSlot: async () => [],
      getSpaceById: async () => null,
    },
    bookingService: {
      syncDueBookings: async () => ({ expired: 0, noShow: 0, completed: 0 }),
      getAvailability: async () => { throw new Error('Should not be called'); },
    },
    now: () => FIXED_NOW,
  });

  await assert.rejects(() => service.listSpaces({ date: '2030-01-03' }, STUDENT), (e) => e.status === 400 && e.code === 'INVALID_INPUT');
  await assert.rejects(() => service.listSpaces({ startLocal: '09:00' }, STUDENT), (e) => e.status === 400 && e.code === 'INVALID_INPUT');
  await assert.rejects(() => service.listSpaces({ onlyAvailable: true }, STUDENT), (e) => e.status === 400 && e.code === 'INVALID_INPUT');
  await assert.rejects(() => service.listSpaces({ date: '2030-01-01', startLocal: '09:00' }, STUDENT), (e) => e.status === 400 && e.code === 'OUTSIDE_BOOKING_WINDOW');
  await assert.rejects(() => service.listSpaces({ date: '2030-01-10', startLocal: '09:00' }, STUDENT), (e) => e.status === 400 && e.code === 'OUTSIDE_BOOKING_WINDOW');
  await assert.rejects(() => service.listSpaces({ date: '2030-01-03', startLocal: '09:30' }, STUDENT), (e) => e.status === 400 && e.code === 'INVALID_SLOT');
});

test('service listSpaces onlyAvailable syncs once, filters through TV4 getAvailability, and paginates accurately', async () => {
  const events = [];
  const candidates = [
    { space: makeSpace(1), slotId: 101 },
    { space: makeSpace(2), slotId: 202 },
    { space: makeSpace(3), slotId: 303 },
    { space: makeSpace(4), slotId: 404 },
  ];
  const availMap = {
    1: makeAvailability(1, 101, '2030-01-03', [{ seatId: 1, seatCode: 'G01', deskId: 1, deskCode: 'B01', available: false, reason: 'BOOKED' }]),
    2: makeAvailability(2, 202, '2030-01-03', [{ seatId: 2, seatCode: 'G01', deskId: 2, deskCode: 'B01', available: true, reason: 'AVAILABLE' }]),
    3: makeAvailability(3, 303, '2030-01-03', [{ seatId: 3, seatCode: 'G01', deskId: 3, deskCode: 'B01', available: false, reason: 'MAINTENANCE' }]),
    4: makeAvailability(4, 404, '2030-01-03', [{ seatId: 4, seatCode: 'G01', deskId: 4, deskCode: 'B01', available: true, reason: 'AVAILABLE' }]),
  };

  const service = createDiscoveryService({
    repository: {
      listCandidateSpacesForSlot: async () => candidates,
      listSpaces: async () => { throw new Error('Should use candidate query'); },
      getSpaceById: async () => null,
    },
    bookingService: {
      syncDueBookings: async () => { events.push('sync'); return { expired: 0, noShow: 0, completed: 0 }; },
      getAvailability: async (input, actor) => {
        assert.deepEqual(actor, STUDENT);
        events.push(`avail:${input.spaceId}:${input.slotId}`);
        return availMap[input.spaceId];
      },
    },
    now: () => FIXED_NOW,
  });

  const result = await service.listSpaces(
    { date: '2030-01-03', startLocal: '09:00', onlyAvailable: true, page: 2, limit: 1 },
    STUDENT
  );

  assert.deepEqual(events, ['sync', 'avail:1:101', 'avail:2:202', 'avail:3:303', 'avail:4:404']);
  assert.deepEqual(result.meta, { page: 2, limit: 1, total: 2 });
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].id, 4);
  assert.equal(validateResponseExample('listSpaces', 200, { data: result.items, meta: result.meta }), true);
});

test('service getAvailability sanitizes extra student fields, syncs first, and tolerates transient sync errors', async () => {
  const order = [];
  const origErr = console.error;
  console.error = () => {};
  try {
    const service = createDiscoveryService({
      repository: {},
      bookingService: {
        syncDueBookings: async () => { order.push('sync'); throw new Error('transient'); },
        getAvailability: async (input, actor) => {
          order.push('avail');
          assert.deepEqual(input, { spaceId: 1, date: '2030-01-03', slotId: 2 });
          assert.deepEqual(actor, STUDENT);
          return {
            spaceId: 1,
            date: '2030-01-03',
            slotId: 2,
            startAt: '2030-01-03T02:00:00Z',
            endAt: '2030-01-03T03:00:00Z',
            internalNote: 'must-strip',
            seats: [
              {
                seatId: 1,
                seatCode: 'G01',
                deskId: 1,
                deskCode: 'B01',
                available: false,
                reason: 'BOOKED',
                userId: 99,
                studentEmail: 'secret@example.invalid',
                bookingCode: 'BK-ABCDEF1234',
              },
            ],
          };
        },
      },
      now: () => FIXED_NOW,
    });

    const data = await service.getAvailability({ spaceId: 1, date: '2030-01-03', slotId: 2 }, STUDENT);
    assert.deepEqual(order, ['sync', 'avail']);
    assert.equal('internalNote' in data, false);
    assert.equal('userId' in data.seats[0], false);
    assert.equal('studentEmail' in data.seats[0], false);
    assert.equal('bookingCode' in data.seats[0], false);
    assert.equal(validateResponseExample('getAvailability', 200, { data }), true);
  } finally {
    console.error = origErr;
  }
});

test('service propagates 501 NOT_IMPLEMENTED from BookingService honestly', async () => {
  const service = createDiscoveryService({
    repository: {
      listCandidateSpacesForSlot: async () => [{ space: makeSpace(1), slotId: 1 }],
    },
    bookingService: {
      syncDueBookings: async () => { throw new AppError(501, 'NOT_IMPLEMENTED', 'Chưa triển khai'); },
      getAvailability: async () => { throw new AppError(501, 'NOT_IMPLEMENTED', 'Chưa triển khai'); },
    },
    now: () => FIXED_NOW,
  });

  await assert.rejects(
    () => service.getAvailability({ spaceId: 1, date: '2030-01-03', slotId: 1 }, STUDENT),
    (e) => e.status === 501 && e.code === 'NOT_IMPLEMENTED'
  );
  await assert.rejects(
    () => service.listSpaces({ date: '2030-01-03', startLocal: '09:00', onlyAvailable: true }, STUDENT),
    (e) => e.status === 501 && e.code === 'NOT_IMPLEMENTED'
  );
});

test('service getSpace throws 404 NOT_FOUND when inactive or missing', async () => {
  const service = createDiscoveryService({
    repository: { getSpaceById: async () => null },
  });
  await assert.rejects(() => service.getSpace(123), (e) => e.status === 404 && e.code === 'NOT_FOUND');
});

test('discovery handlers enforce OpenAPI validation, student-only access, and response envelopes', async () => {
  const handlers = createHandlers({
    service: createDiscoveryService({
      repository: {
        listSpaces: async () => ({ items: [makeSpace(1)], total: 1 }),
        getSpaceById: async (id) => (id === 1 ? { space: makeSpace(1), slots: [{ id: 1, spaceId: 1, startLocal: '08:00', endLocal: '09:00', isActive: true }] } : null),
      },
      bookingService: {
        syncDueBookings: async () => ({ expired: 0, noShow: 0, completed: 0 }),
        getAvailability: async ({ spaceId, date, slotId }) => makeAvailability(spaceId, slotId, date, [
          { seatId: 1, seatCode: 'G01', deskId: 1, deskCode: 'B01', available: true, reason: 'AVAILABLE' },
        ]),
      },
      now: () => FIXED_NOW,
    }),
  });

  // Real makeRouter must fail closed without a session (401 UNAUTHENTICATED with TV1 auth active).
  await withApp(express().use('/api/v1', makeRouter('discovery', handlers)).use(errorHandler), async (base) => {
    const r = await fetch(base + '/api/v1/spaces');
    assert.equal(r.status, 401);
    assert.equal((await r.json()).code, 'UNAUTHENTICATED');
  });

  // Direct handler execution tests with OpenAPI validator output shape.
  const makeReq = (validated, user = STUDENT) => ({ validated, user });
  const makeRes = () => {
    const out = { statusCode: 200, body: null };
    return {
      out,
      status(code) { out.statusCode = code; return this; },
      json(payload) { out.body = payload; return this; },
    };
  };

  const r1 = makeRes();
  await handlers.listSpaces(makeReq({ path: {}, query: { page: 1, limit: 20 } }), r1);
  assert.equal(r1.out.statusCode, 200);
  assert.equal(validateResponseExample('listSpaces', 200, r1.out.body), true);

  const r2 = makeRes();
  await handlers.getSpace(makeReq({ path: { id: 1 }, query: {} }), r2);
  assert.equal(r2.out.statusCode, 200);
  assert.equal(validateResponseExample('getSpace', 200, r2.out.body), true);

  const r3 = makeRes();
  await handlers.getAvailability(makeReq({ path: { id: 1 }, query: { date: '2030-01-03', slotId: 1 } }), r3);
  assert.equal(r3.out.statusCode, 200);
  assert.equal(validateResponseExample('getAvailability', 200, r3.out.body), true);

  // ADMIN must be denied with 403 FORBIDDEN on student-only discovery routes (via Express errorHandler).
  const guardApp = express();
  guardApp.get('/check', (req, _res, next) => {
    req.user = { id: 1, role: 'ADMIN', isActive: true };
    next();
  }, requireRoles(['STUDENT']), (_req, res) => res.json({ data: 'ok' }));
  guardApp.use(errorHandler);
  await withApp(guardApp, async (base) => {
    const r = await fetch(base + '/check');
    assert.equal(r.status, 403);
    assert.equal((await r.json()).code, 'FORBIDDEN');
  });
});

test('OpenAPI parameter validation rejects bad discovery queries and paths', () => {
  assert.throws(() => validateOperation('listSpaces', { query: { page: '0' } }), /Dữ liệu không hợp lệ/);
  assert.throws(() => validateOperation('listSpaces', { query: { limit: '101' } }), /Dữ liệu không hợp lệ/);
  assert.throws(() => validateOperation('listSpaces', { query: { startLocal: '9:00' } }), /Dữ liệu không hợp lệ/);
  assert.throws(() => validateOperation('listSpaces', { query: { unknownKey: '1' } }), /Dữ liệu không hợp lệ/);
  assert.throws(() => validateOperation('getSpace', { path: { id: '0' } }), /Dữ liệu không hợp lệ/);
  assert.throws(() => validateOperation('getAvailability', { path: { id: '1' }, query: { date: '2030-02-30', slotId: '1' } }), /Dữ liệu không hợp lệ/);

  const valid = validateOperation('listSpaces', { query: { onlyAvailable: 'true', date: '2030-01-03', startLocal: '09:00', amenityId: '2' } });
  assert.equal(valid.query.onlyAvailable, true);
  assert.equal(valid.query.amenityId, 2);
});

test('frontend discovery utils handle desk grouping, handoff URL, hours, dates, and errors', () => {
  assert.equal(formatDateVi('2030-01-03'), '03/01/2030');
  assert.deepEqual(deriveStartLocalOptions([{ opensAt: '08:00', closesAt: '11:00' }]), ['08:00', '09:00', '10:00']);
  assert.equal(deriveStartLocalOptions([]).length, 15);
  assert.equal(
    buildBookingHandoffUrl({ seatId: 7, slotId: 3, date: '2030-01-03', spaceId: 1 }),
    '/student/booking?seatId=7&slotId=3&date=2030-01-03&spaceId=1'
  );

  const grouped = groupSeatsByDesk([
    { seatId: 2, seatCode: 'G02', deskId: 2, deskCode: 'B02', available: true, reason: 'AVAILABLE' },
    { seatId: 3, seatCode: 'G03', deskId: 1, deskCode: 'B01', available: true, reason: 'AVAILABLE' },
    { seatId: 1, seatCode: 'G01', deskId: 1, deskCode: 'B01', available: false, reason: 'BOOKED' },
  ]);
  assert.deepEqual(grouped.map((d) => d.deskCode), ['B01', 'B02']);
  assert.deepEqual(grouped[0].seats.map((s) => s.seatCode), ['G01', 'G03']);
  assert.match(describeDiscoveryError({ code: 'SEAT_UNAVAILABLE' }), /409/);
  assert.match(describeDiscoveryError({ code: 'NOT_IMPLEMENTED' }), /501/);
});

const PG_URL = process.env.TV3_TEST_DATABASE_URL;
const APP_ORIGIN = 'http://localhost:5173';
const restoreEnv = (key, value) => {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
};

test('TC-TV3-12..14 integration: real Express + TV1 auth + TV2 seed + TV4 availability + TV7 maintenance on PostgreSQL', {
  skip: !PG_URL && 'Set TV3_TEST_DATABASE_URL for PostgreSQL integration tests',
}, async (t) => {
  const schema = 'tv3_' + randomUUID().replaceAll('-', '');
  const adminDb = new pg.Client({ connectionString: PG_URL });
  await adminDb.connect();
  const saved = {
    DATABASE_URL: process.env.DATABASE_URL,
    APP_ORIGIN: process.env.APP_ORIGIN,
    JWT_SECRET: process.env.JWT_SECRET,
  };

  t.after(async () => {
    await closePool();
    for (const [k, v] of Object.entries(saved)) restoreEnv(k, v);
    try { await adminDb.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); }
    finally { await adminDb.end(); }
  });

  await adminDb.query(`CREATE SCHEMA ${schema}`);
  const localUrl = new URL(PG_URL);
  localUrl.searchParams.set('options', `-c search_path=${schema}`);
  process.env.DATABASE_URL = localUrl.href;
  process.env.APP_ORIGIN = APP_ORIGIN;
  process.env.JWT_SECRET = randomBytes(32).toString('hex');

  const pool = getPool();
  const migrationSql = await readFile(new URL('../../database/migrations/001_initial.sql', import.meta.url), 'utf8');
  const seedSql = await readFile(new URL('../../database/seeds/001_resources.sql', import.meta.url), 'utf8');
  await pool.query(migrationSql);
  await pool.query(seedSql);

  const testPwd = 'TestPass123!';
  const pwdHash = await hashPassword(testPwd);
  const { rows: [adminUser] } = await pool.query(
    `INSERT INTO users(email, password_hash, full_name, role) VALUES ($1,$2,$3,'ADMIN') RETURNING id`,
    ['admin.tv3@example.invalid', pwdHash, 'Admin TV3']
  );
  const { rows: [student1] } = await pool.query(
    `INSERT INTO users(email, password_hash, full_name, role) VALUES ($1,$2,$3,'STUDENT') RETURNING id`,
    ['sv1.tv3@example.invalid', pwdHash, 'Sinh vien 1']
  );
  const { rows: [student2] } = await pool.query(
    `INSERT INTO users(email, password_hash, full_name, role) VALUES ($1,$2,$3,'STUDENT') RETURNING id`,
    ['sv2.tv3@example.invalid', pwdHash, 'Sinh vien 2']
  );
  assert.ok(adminUser.id && student1.id && student2.id);

  const tomorrow = addLocalDays(getLocalToday(), 1);

  await withApp(createApp(), async (base) => {
    const api = async (path, { method = 'GET', cookie, body } = {}) => {
      const headers = {};
      if (method !== 'GET') headers.Origin = APP_ORIGIN;
      if (cookie) headers.Cookie = cookie;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      const res = await fetch(base + '/api/v1' + path, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const json = await res.json();
      const setCookie = res.headers.get('set-cookie');
      return { status: res.status, json, cookie: setCookie ? setCookie.split(';')[0] : null };
    };

    const loginAs = async (email) => {
      const r = await api('/auth/login', { method: 'POST', body: { email, password: testPwd } });
      assert.equal(r.status, 200);
      assert.ok(r.cookie);
      return r.cookie;
    };

    const adminCookie = await loginAs('admin.tv3@example.invalid');
    const sv1Cookie = await loginAs('sv1.tv3@example.invalid');
    const sv2Cookie = await loginAs('sv2.tv3@example.invalid');

    // TC-TV3-12: Unauthenticated 401, ADMIN 403, disabled/revoked STUDENT 401
    const unauth = await api('/spaces');
    assert.equal(unauth.status, 401);
    assert.equal(unauth.json.code, 'UNAUTHENTICATED');

    const adminSpaces = await api('/spaces', { cookie: adminCookie });
    assert.equal(adminSpaces.status, 403);
    assert.equal(adminSpaces.json.code, 'FORBIDDEN');

    const adminDetail = await api('/spaces/1', { cookie: adminCookie });
    assert.equal(adminDetail.status, 403);

    const adminAvail = await api(`/spaces/1/availability?date=${tomorrow}&slotId=1`, { cookie: adminCookie });
    assert.equal(adminAvail.status, 403);

    // TC-TV3-13: Active spaces, inactive filtered out, q / amenityId / date+startLocal / onlyAvailable
    const inactiveSpace = await api('/admin/spaces', {
      method: 'POST',
      cookie: adminCookie,
      body: { name: 'Phòng Ngừng Hoạt Động', location: 'Tầng 9', opensAt: '08:00', closesAt: '18:00' },
    });
    assert.equal(inactiveSpace.status, 201);
    const inactiveId = inactiveSpace.json.data.id;
    const disableRes = await api(`/admin/spaces/${inactiveId}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { isActive: false },
    });
    assert.equal(disableRes.status, 200);

    const listAll = await api('/spaces', { cookie: sv1Cookie });
    assert.equal(listAll.status, 200);
    assert.equal(validateResponseExample('listSpaces', 200, listAll.json), true);
    assert.equal(listAll.json.meta.total, 2);
    assert.deepEqual(listAll.json.data.map((s) => s.name), ['Không gian mẫu A', 'Phòng học B']);

    const getInactive = await api(`/spaces/${inactiveId}`, { cookie: sv1Cookie });
    assert.equal(getInactive.status, 404);
    assert.equal(getInactive.json.code, 'NOT_FOUND');

    const byKeyword = await api('/spaces?q=' + encodeURIComponent('phòng học b'), { cookie: sv1Cookie });
    assert.equal(byKeyword.status, 200);
    assert.equal(byKeyword.json.data.length, 1);
    assert.equal(byKeyword.json.data[0].name, 'Phòng học B');

    const spaceB = byKeyword.json.data[0];
    const acAmenity = spaceB.amenities.find((a) => a.name === 'Điều hòa');
    assert.ok(acAmenity);
    const byAmenity = await api(`/spaces?amenityId=${acAmenity.id}`, { cookie: sv1Cookie });
    assert.equal(byAmenity.status, 200);
    assert.deepEqual(byAmenity.json.data.map((s) => s.id), [spaceB.id]);

    // Fetch Space A & Space B details + slots
    const detailA = await api('/spaces/1', { cookie: sv1Cookie });
    assert.equal(detailA.status, 200);
    assert.equal(validateResponseExample('getSpace', 200, detailA.json), true);
    const slotA09 = detailA.json.data.slots.find((s) => s.startLocal === '09:00');
    const slotA10 = detailA.json.data.slots.find((s) => s.startLocal === '10:00');
    assert.ok(slotA09 && slotA10);

    const detailB = await api(`/spaces/${spaceB.id}`, { cookie: sv1Cookie });
    assert.equal(detailB.status, 200);
    const slotB09 = detailB.json.data.slots.find((s) => s.startLocal === '09:00');
    const slotB10 = detailB.json.data.slots.find((s) => s.startLocal === '10:00');
    assert.ok(slotB09 && slotB10);

    // Book all seats of Space B at 09:00 (2 seats: student1 + student2) so onlyAvailable=true excludes Space B
    const availB09 = await api(`/spaces/${spaceB.id}/availability?date=${tomorrow}&slotId=${slotB09.id}`, { cookie: sv1Cookie });
    assert.equal(availB09.status, 200);
    assert.equal(availB09.json.data.seats.length, 2);

    const bkB1 = await api('/bookings', {
      method: 'POST',
      cookie: sv2Cookie,
      body: { seatId: availB09.json.data.seats[0].seatId, slotId: slotB09.id, date: tomorrow },
    });
    assert.equal(bkB1.status, 201);
    const maintB2 = await api('/admin/maintenance', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        seatId: availB09.json.data.seats[1].seatId,
        slotId: slotB09.id,
        date: tomorrow,
        reason: 'Kiểm tra ổ điện TV3',
        confirm: true,
        expectedAffectedBookingIds: [],
      },
    });
    assert.equal(maintB2.status, 201);

    const onlyAvail09 = await api(`/spaces?date=${tomorrow}&startLocal=09:00&onlyAvailable=true`, { cookie: sv1Cookie });
    assert.equal(onlyAvail09.status, 200);
    assert.equal(validateResponseExample('listSpaces', 200, onlyAvail09.json), true);
    assert.deepEqual(onlyAvail09.json.data.map((s) => s.id), [1]);

    // TC-TV3-14: Real seat states (BOOKED PENDING/CONFIRMED, MAINTENANCE, AVAILABLE, STUDENT_SLOT_CONFLICT) & privacy
    const availA10Init = await api(`/spaces/1/availability?date=${tomorrow}&slotId=${slotA10.id}`, { cookie: sv1Cookie });
    assert.equal(availA10Init.status, 200);
    const [seatG01, seatG02, seatG03] = availA10Init.json.data.seats;
    assert.ok(seatG01 && seatG02 && seatG03);

    const bkA1 = await api('/bookings', {
      method: 'POST',
      cookie: sv2Cookie,
      body: { seatId: seatG01.seatId, slotId: slotA10.id, date: tomorrow },
    });
    assert.equal(bkA1.status, 201);
    const approveA1 = await api(`/admin/bookings/${bkA1.json.data.id}/approve`, {
      method: 'POST',
      cookie: adminCookie,
    });
    assert.equal(approveA1.status, 200);

    const maintA2 = await api('/admin/maintenance', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        seatId: seatG02.seatId,
        slotId: slotA10.id,
        date: tomorrow,
        reason: 'Bảo trì định kỳ',
        confirm: true,
        expectedAffectedBookingIds: [],
      },
    });
    assert.equal(maintA2.status, 201);

    const availA10Mid = await api(`/spaces/1/availability?date=${tomorrow}&slotId=${slotA10.id}`, { cookie: sv1Cookie });
    assert.equal(availA10Mid.status, 200);
    assert.equal(validateResponseExample('getAvailability', 200, availA10Mid.json), true);
    const byCode = Object.fromEntries(availA10Mid.json.data.seats.map((s) => [s.seatCode, s]));
    assert.deepEqual(
      { G01: [byCode.G01.available, byCode.G01.reason], G02: [byCode.G02.available, byCode.G02.reason], G03: [byCode.G03.available, byCode.G03.reason] },
      { G01: [false, 'BOOKED'], G02: [false, 'MAINTENANCE'], G03: [true, 'AVAILABLE'] }
    );
    // Strict privacy check: zero student2 data or booking code leaked in response payload
    const rawAvailStr = JSON.stringify(availA10Mid.json);
    assert.equal(rawAvailStr.includes('sv2.tv3@example.invalid'), false);
    assert.equal(rawAvailStr.includes('Sinh vien 2'), false);
    assert.equal(rawAvailStr.includes(bkA1.json.data.code), false);

    // Student1 books Space B at 10:00 -> G03 in Space A at 10:00 becomes STUDENT_SLOT_CONFLICT
    const availB10 = await api(`/spaces/${spaceB.id}/availability?date=${tomorrow}&slotId=${slotB10.id}`, { cookie: sv1Cookie });
    const bkSv1 = await api('/bookings', {
      method: 'POST',
      cookie: sv1Cookie,
      body: { seatId: availB10.json.data.seats[0].seatId, slotId: slotB10.id, date: tomorrow },
    });
    assert.equal(bkSv1.status, 201);

    const availA10Conflict = await api(`/spaces/1/availability?date=${tomorrow}&slotId=${slotA10.id}`, { cookie: sv1Cookie });
    assert.equal(availA10Conflict.status, 200);
    const g03Conflict = availA10Conflict.json.data.seats.find((s) => s.seatCode === 'G03');
    assert.equal(g03Conflict.available, false);
    assert.equal(g03Conflict.reason, 'STUDENT_SLOT_CONFLICT');

    // TC-TV3-12 (continued): Disabled & revoked STUDENT session denied with 401
    const lockSv2 = await api(`/admin/users/${student2.id}/status`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { isActive: false },
    });
    assert.equal(lockSv2.status, 200);
    const disabledAttempt = await api('/spaces', { cookie: sv2Cookie });
    assert.equal(disabledAttempt.status, 401);
    assert.equal(disabledAttempt.json.code, 'ACCOUNT_DISABLED');

    const unlockSv2 = await api(`/admin/users/${student2.id}/status`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { isActive: true },
    });
    assert.equal(unlockSv2.status, 200);
    const revokedAttempt = await api('/spaces', { cookie: sv2Cookie });
    assert.equal(revokedAttempt.status, 401);
    assert.equal(revokedAttempt.json.code, 'SESSION_EXPIRED');
  });
});
