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
import { createDiscoveryService, parseAmenityIds, sortSpaces } from '../src/modules/discovery/service.js';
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
    code: null,
    spaceType: 'GENERAL',
    layoutType: 'STANDARD',
    building: null,
    floor: null,
    capacity: 0,
    availableSeats: null,
    hasOwnBooking: null,
    matchingSlotId: null,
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

test('repository listCandidateSpaces builds active-only parameterized SQL with escaped LIKE and maps DTO', async () => {
  const db = createFakeDb(() => {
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
  const items = await repo.listCandidateSpaces({
    q: '  100%_  ', amenityIds: [1], startLocal: '09:00', spaceType: 'SILENT', building: ' a ', floor: 1, minCapacity: 2,
  });

  assert.deepEqual(items, [
    makeSpace(2, { name: 'Phòng 100%', location: 'Tầng 2', description: null, rules: null, matchingSlotId: 5 }),
  ]);
  assert.equal(db.calls.length, 1);
  assert.match(db.calls[0].sql, /s\.code, ''\) ILIKE \$1/);
  assert.match(db.calls[0].sql, /s\.space_type = \$3/);
  assert.match(db.calls[0].sql, /lower\(s\.building\) = lower\(\$4\)/);
  assert.match(db.calls[0].sql, /s\.floor = \$5/);
  assert.match(db.calls[0].sql, /x\.capacity >= \$7/);
  assert.match(db.calls[0].sql, /dk_c\.is_active = true/);
  assert.match(db.calls[0].sql, /s\.is_active = true/);
  assert.match(db.calls[0].sql, /a_f\.is_active = true/);
  assert.match(db.calls[0].sql, /ts_f\.is_active = true/);
  assert.match(db.calls[0].sql, /ts_f\.start_local >= s\.opens_at/);
  assert.match(db.calls[0].sql, /ts_f\.end_local <= s\.closes_at/);
  assert.deepEqual(db.calls[0].params, ['%100\\%\\_%', 1, 'SILENT', 'a', 1, '09:00', 2]);
  assert.match(db.calls[0].sql, /ORDER BY x\.id ASC/);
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
      listCandidateSpaces: async () => [],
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
  await assert.rejects(() => service.listSpaces({ minCapacity: 10, maxCapacity: 5 }, STUDENT), (e) => e.status === 400 && e.code === 'INVALID_INPUT');
});

test('service listSpaces adds TV4 seat counts, filters onlyAvailable on the full list, then paginates', async () => {
  const events = [];
  const candidates = [1, 2, 3, 4, 5].map((id) => makeSpace(id, { capacity: id * 2, matchingSlotId: id * 101 }));
  const counts = { 1: [0, false], 2: [1, false], 3: [0, false], 4: [3, false], 5: [2, true] };

  const service = createDiscoveryService({
    repository: {
      listCandidateSpaces: async (filters) => {
        events.push('candidates:' + filters.amenityIds.join('+'));
        return candidates;
      },
      getSpaceById: async () => null,
    },
    bookingService: {
      syncDueBookings: async () => { events.push('sync'); return { expired: 0, noShow: 0, completed: 0 }; },
      getSeatSummary: async (input, actor, options) => {
        assert.deepEqual(actor, STUDENT);
        assert.deepEqual(options, { alreadySynced: true });
        events.push(`summary:${input.spaceIds.join(',')}:${input.date}:${input.startLocal}`);
        return input.spaceIds.map((id) => ({ spaceId: id, slotId: id * 101, availableSeats: counts[id][0], myBooking: counts[id][1] }));
      },
      getAvailability: async () => { throw new Error('List must use one aggregated summary call'); },
    },
    now: () => FIXED_NOW,
  });

  const query = { date: '2030-01-03', startLocal: '09:00', amenityId: 2, amenityIds: '3,2' };
  const result = await service.listSpaces({ ...query, onlyAvailable: true, page: 2, limit: 1 }, STUDENT);
  assert.deepEqual(events, ['candidates:2+3', 'sync', 'summary:1,2,3,4,5:2030-01-03:09:00']);
  // Space 5 has free seats but the student already holds a seat at 09:00 elsewhere.
  assert.deepEqual(result.meta, { page: 2, limit: 1, total: 2 });
  assert.deepEqual(result.items.map((sp) => [sp.id, sp.availableSeats, sp.hasOwnBooking]), [[4, 3, false]]);
  assert.equal(validateResponseExample('listSpaces', 200, { data: result.items, meta: result.meta }), true);

  const sorted = await service.listSpaces({ ...query, sort: 'availableDesc', page: 1, limit: 10 }, STUDENT);
  assert.deepEqual(sorted.items.map((sp) => sp.id), [4, 5, 2, 3, 1]);
  assert.equal(sorted.meta.total, 5);
});

test('discovery sorting and amenity parsing are stable and complete', () => {
  const rooms = [
    makeSpace(1, { name: 'Bàn B', capacity: 20, availableSeats: 2 }),
    makeSpace(2, { name: 'Ánh sáng', capacity: 12, availableSeats: 9 }),
    makeSpace(3, { name: 'Cửa sổ', capacity: 20, availableSeats: 2 }),
  ];
  assert.deepEqual(sortSpaces(rooms, undefined).map((r) => r.id), [1, 2, 3]);
  assert.deepEqual(sortSpaces(rooms, 'availableDesc').map((r) => r.id), [2, 1, 3]);
  assert.deepEqual(sortSpaces(rooms, 'capacityAsc').map((r) => r.id), [2, 1, 3]);
  assert.deepEqual(sortSpaces(rooms, 'capacityDesc').map((r) => r.id), [1, 3, 2]);
  assert.deepEqual(sortSpaces(rooms, 'name').map((r) => r.id), [2, 1, 3]);
  // Without a date, availableDesc falls back to capacity.
  const noDate = rooms.map((r) => ({ ...r, availableSeats: null }));
  assert.deepEqual(sortSpaces(noDate, 'availableDesc').map((r) => r.id), [1, 3, 2]);
  assert.deepEqual(parseAmenityIds({ amenityId: 4, amenityIds: '2,4,1' }), [1, 2, 4]);
  assert.deepEqual(parseAmenityIds({}), []);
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
      listCandidateSpaces: async () => [makeSpace(1)],
    },
    bookingService: {
      syncDueBookings: async () => { throw new AppError(501, 'NOT_IMPLEMENTED', 'Chưa triển khai'); },
      getAvailability: async () => { throw new AppError(501, 'NOT_IMPLEMENTED', 'Chưa triển khai'); },
      getSeatSummary: async () => { throw new AppError(501, 'NOT_IMPLEMENTED', 'Chưa triển khai'); },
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
        listCandidateSpaces: async () => [makeSpace(1)],
        getSpaceById: async (id) => (id === 1 ? { space: makeSpace(1), slots: [{ id: 1, spaceId: 1, startLocal: '08:00', endLocal: '09:00', isActive: true }] } : null),
      },
      bookingService: {
        syncDueBookings: async () => ({ expired: 0, noShow: 0, completed: 0 }),
        getAvailability: async ({ spaceId, date, slotId }) => makeAvailability(spaceId, slotId, date, [
          { seatId: 1, seatCode: 'G01', deskId: 1, deskCode: 'B01', available: true, reason: 'AVAILABLE' },
        ]),
        getSpaceCalendar: async ({ spaceId }) => ({
          spaceId, from: '2030-01-02', to: '2030-01-09', today: '2030-01-02', slotMinutes: 60,
          slots: [{ id: 1, startLocal: '08:00', endLocal: '09:00' }],
          days: [{ date: '2030-01-02', isToday: true,
            quota: { date: '2030-01-02', limitSlots: 6, usedSlots: 0, remainingSlots: 6, slotMinutes: 60 },
            cells: [{ slotId: 1, startAt: '2030-01-02T01:00:00.000Z', endAt: '2030-01-02T02:00:00.000Z',
              state: 'PAST', availableSeats: 0, totalSeats: 1, myBooking: false }] }],
        }),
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

  const r4 = makeRes();
  await handlers.getSpaceCalendar(makeReq({ path: { id: 1 }, query: {} }), r4);
  assert.equal(r4.out.statusCode, 200);
  assert.equal(validateResponseExample('getSpaceCalendar', 200, r4.out.body), true);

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

  for (const query of [{ amenityIds: '1,,2' }, { amenityIds: 'a' }, { spaceType: 'LIBRARY' }, { floor: '100' },
    { minCapacity: '-1' }, { sort: 'random' }, { building: 'x'.repeat(41) }])
    assert.throws(() => validateOperation('listSpaces', { query }), /Dữ liệu không hợp lệ/, JSON.stringify(query));
  const combined = validateOperation('listSpaces', { query: {
    amenityIds: '1,3', spaceType: 'GROUP', building: 'A', floor: '1', minCapacity: '10', maxCapacity: '30', sort: 'capacityDesc',
  } });
  assert.deepEqual([combined.query.floor, combined.query.minCapacity, combined.query.maxCapacity], [1, 10, 30]);
  assert.throws(() => validateOperation('getSpaceCalendar', { path: { id: '0' } }), /Dữ liệu không hợp lệ/);
  assert.throws(() => validateOperation('getMyBookingQuota', { query: { date: '2030-02-30' } }), /Dữ liệu không hợp lệ/);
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
