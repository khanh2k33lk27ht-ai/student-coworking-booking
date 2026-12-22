import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { AppError } from '../src/http/respond.js';
import { makeRouter } from '../src/http/router.js';
import { errorHandler } from '../src/middleware/errors.js';
import { validateOperation, validateResponseExample } from '../src/http/validation.js';
import { requireRoles } from '../src/middleware/auth.js';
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

  // The integrated router requires an actual session.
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

  // ADMIN must be denied with 403 FORBIDDEN on student-only discovery routes.
  const roleGuard = requireRoles(['STUDENT']);
  let nextCalled = false;
  const adminRes = makeRes();
  roleGuard({ user: { id: 1, role: 'ADMIN', isActive: true } }, adminRes, error => {
    if (error) return errorHandler(error, {}, adminRes, assert.fail);
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(adminRes.out.statusCode, 403);
  assert.equal(adminRes.out.body.code, 'FORBIDDEN');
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
