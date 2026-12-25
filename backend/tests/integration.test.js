import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { operations, resolveOperation } from '../../contracts/routes.js';
import { CONFIG } from '../../contracts/domain.js';
import { startServer } from '../src/start-server.js';
import { getPool, closePool } from '../src/config/database.js';
import { hashPassword } from '../src/modules/accounts/password.js';
import { validateResponseExample } from '../src/http/validation.js';
import { runScenarios } from './helpers/booking-scenarios.js';
import { legacyFixtureSql, migrationsSql } from './helpers/sql.js';

const url = process.env.E2E_TEST_DATABASE_URL;
const file = path => readFile(new URL('../../' + path, import.meta.url), 'utf8');
const spec = JSON.parse(await file('contracts/openapi.json'));
const definitions = Object.values(spec.paths).flatMap(Object.values);
const origin = 'http://localhost:5173';

function client(base, covered) {
  let session = '';
  return async (name, { id, query, body, status, code, headers } = {}) => {
    const op = resolveOperation(name, { id }, query);
    const response = await fetch(base + op.path, {
      method: op.method,
      headers: { Origin: origin, Cookie: session, 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    const expected = status ?? op.successStatus;
    assert.ok([expected].flat().includes(response.status), name + ' ' + response.status + ' ' + result.code);
    validateResponseExample(name, response.status, result);
    if (response.ok) {
      covered.add(name);
      if (name === 'login') {
        const cookie = response.headers.get('set-cookie');
        assert.ok(cookie.includes('HttpOnly') && cookie.includes('SameSite=Strict'));
        session = cookie.split(';')[0];
      }
    } else {
      const errors = definitions.find(o => o.operationId === name)['x-error-codes'];
      assert.ok(errors[response.status].includes(result.code), name + ' ' + result.code);
      if (code) assert.equal(result.code, code);
    }
    // Retain even a revoked cookie to verify server-side revocation.
    return result;
  };
}

test('HTTP + PostgreSQL, all v1 operations', { skip: !url && 'Set E2E_TEST_DATABASE_URL to a dedicated *_test DB' }, async t => {
  const local = new URL(url);
  assert.match(local.pathname, /^\/\w+_test$/);
  assert.equal(local.search, '');
  const schema = 'integration_' + randomUUID().replaceAll('-', '');
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  let api;
  t.after(async () => {
    try {
      if (api) await api.stop();
      else await closePool();
      await db.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
    } finally { await db.end(); }
  });
  await db.query('CREATE SCHEMA ' + schema);
  local.searchParams.set('options', '-c search_path=' + schema);
  process.env.DATABASE_URL = local.href;
  process.env.JWT_SECRET = randomUUID() + randomUUID();
  process.env.APP_ORIGIN = origin;
  const pool = getPool();
  assert.equal((await pool.query('SELECT current_schema() AS name')).rows[0].name, schema);
  await pool.query(await migrationsSql());
  await pool.query(await legacyFixtureSql());
  const password = randomUUID();
  const email = 'qa-admin@example.invalid';
  await pool.query("INSERT INTO users(email,full_name,role,password_hash) VALUES ($1,'QA','ADMIN',$2)",
    [email, await hashPassword(password)]);

  // Only the test worker's clock changes. The DB's real now() still precedes these bookings.
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: CONFIG.TIME_ZONE });
  const date = day.format(new Date(Date.now() + 86400000));
  const at = time => Date.parse(date + 'T' + time + '+07:00');
  const clock = t.mock.timers;
  clock.enable({ apis: ['Date', 'setInterval'], now: at('07:50:00') });
  api = await startServer(0);
  const covered = new Set();
  const base = 'http://127.0.0.1:' + api.server.address().port + '/api/v1';
  const [admin, a, b] = Array.from({ length: 3 }, () => client(base, covered));
  const key = (slotId, seatId = 1) => ({ date, slotId, seatId });
  const book = async (who, slot, seat) => (await who('createBooking', { body: key(slot, seat) })).data;
  const state = async id => (await pool.query('SELECT status FROM bookings WHERE id=$1', [id])).rows[0].status;
  const approve = async id => assert.equal((await admin('approveBooking', { id })).data.status, 'CONFIRMED');
  const credentials = n => ({ email: 'student' + n + '@example.invalid', password });
  const range = { from: date, to: date };
  const reason = 'Sửa ghế';
  let student, other;

  await t.test('E2E-01 register, discover, book, approve and attend', async () => {
    await a('health');
    await a('dbHealth');
    await a('login', { headers: { Origin: 'http://invalid.example' }, status: 403, code: 'ORIGIN_FORBIDDEN' });
    await a('listSpaces', { status: 401, code: 'UNAUTHENTICATED' });
    for (const [n, who] of [a, b].entries()) {
      const body = credentials(n);
      const user = (await who('register', { body: { ...body, fullName: 'SV ' + n } })).data;
      assert.equal(user.role, 'STUDENT');
      assert.deepEqual((await who('login', { body })).data, user);
      if (n === 0) student = user.id;
      else other = user.id;
    }
    await admin('login', { body: { email, password } });
    // Guards run before validation. None of these requests should reach a mutation.
    const anonymous = client(base, new Set());
    for (const [name, op] of Object.entries(operations)) {
      if (op.module === 'system') continue;
      if (op.roles.includes('PUBLIC')) {
        await anonymous(name, { body: {}, status: 400, code: 'INVALID_INPUT' });
      } else {
        await anonymous(name, { id: 1, status: 401, code: 'UNAUTHENTICATED' });
        if (op.roles.length === 1) {
          const wrongRole = op.roles.includes('ADMIN') ? a : admin;
          await wrongRole(name, { id: 1, status: 403, code: 'FORBIDDEN' });
        }
      }
    }
    const query = { date, startLocal: '08:00', onlyAvailable: true, limit: 1 };
    const spaces = await a('listSpaces', { query });
    assert.equal(spaces.meta.total, 2);
    const id = spaces.data[0].id;
    const { slots } = (await a('getSpace', { id })).data;
    const slotId = slots[0].id;
    const { seats } = (await a('getAvailability', { id, query: { date, slotId } })).data;
    const booking = await book(a, slotId, seats.find(s => s.available).seatId);
    assert.equal(booking.status, 'PENDING');
    assert.deepEqual((await a('getMyBookingQuota', { query: { date } })).data,
      { date, limitSlots: 6, usedSlots: 1, remainingSlots: 5, slotMinutes: 60 });
    const calendar = (await a('getSpaceCalendar', { id })).data;
    const cell = calendar.days.find(d => d.date === date).cells.find(c => c.slotId === slotId);
    assert.deepEqual([cell.availableSeats, cell.totalSeats, cell.myBooking], [seats.length - 1, seats.length, true]);
    assert.equal(calendar.days.find(d => d.date === date).quota.usedSlots, 1);
    assert.equal((await a('listSpaces', { query })).meta.total, 0);
    const order = (await admin('adminListBookings', { query: { userId: student, spaceId: id, date, status: 'PENDING' } })).data[0];
    assert.deepEqual(order.booking, booking);
    assert.equal(order.student.id, student);
    await approve(booking.id);
    assert.equal((await a('listMyBookings', { query: { date } })).data[0].status, 'CONFIRMED');
    await admin('checkIn', { body: { code: 'BK-0000000000' }, status: 404, code: 'NOT_FOUND' });
    await admin('checkOut', { body: { code: booking.code }, status: 409, code: 'INVALID_STATE' });
    const body = { code: booking.code };
    clock.setTime(at('07:59:59'));
    await admin('checkIn', { body, status: 400, code: 'INVALID_TIME' });
    clock.setTime(at('08:00:00'));
    const entered = await Promise.all([1, 2].map(() => admin('checkIn', { body, status: [200,409] })));
    assert.deepEqual(entered.map(r => r.data?.status ?? r.code).sort(), ['INVALID_STATE', 'IN_USE']);
    assert.equal((await a('getMyBooking', { id: booking.id })).data.status, 'IN_USE');
    clock.setTime(at('08:30:00'));
    assert.equal((await admin('checkOut', { body })).data.status, 'COMPLETED');
    const done = (await a('getMyBooking', { id: booking.id })).data;
    assert.equal(done.status, 'COMPLETED');
    assert.equal(done.checkedInAt, booking.startAt);
    assert.equal(Date.parse(done.checkedOutAt), Date.now());
  });

  await t.test('E2E-02 concurrent HTTP requests, ownership, cancellation and rejection', async () => {
    for (const sameUser of [false, true]) {
      const users = [a, sameUser ? a : b];
      const results = await Promise.all(users.map((who, i) => who('createBooking', {
        body: key(2, sameUser ? i + 1 : 1), status: [201,409],
      })));
      const index = results.findIndex(r => r.data);
      assert.ok(index >= 0);
      const winner = results[index].data;
      assert.equal(results[1-index].code, sameUser ? 'STUDENT_SLOT_CONFLICT' : 'SEAT_UNAVAILABLE');
      const owner = users[index];
      const stranger = owner === a ? b : a;
      const id = winner.id;
      await stranger('getMyBooking', { id, status: 404 });
      await stranger('cancelMyBooking', { id, body: {}, status: 404 });
      await owner('approveBooking', { id, status: 403 });
      assert.equal((await owner('cancelMyBooking', { id, body: {} })).data.status, 'CANCELLED');
      const next = await book(stranger, 2, winner.seatId);
      await admin('rejectBooking', { id: next.id, body: {}, status: 400 });
      assert.equal((await admin('rejectBooking', { id: next.id, body: { reason } })).data.status, 'REJECTED');
      await admin('approveBooking', { id: next.id, status: 409 });
    }
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM bookings')).rows[0].n, 5);
  });

  await t.test('E2E-03 scheduler expires pending, check-in boundaries, no-show and completion', async () => {
    const pending = await book(a, 2);
    const late = await book(b, 2, 2);
    const present = await book(a, 3);
    await approve(late.id);
    await approve(present.id);
    clock.setTime(at('08:59:00'));
    clock.tick(60000);
    await api.job.idle();
    // No read endpoint may implicitly sync before this assertion.
    assert.equal(await state(pending.id), 'EXPIRED');
    await admin('approveBooking', { id: pending.id, status: 409, code: 'INVALID_STATE' });
    await a('createBooking', { body: key(2), status: 400, code: 'INVALID_TIME' });
    clock.setTime(at('09:15:00'));
    await admin('checkIn', { body: { code: late.code }, status: 409, code: 'INVALID_STATE' });
    assert.equal(await state(late.id), 'NO_SHOW');
    clock.setTime(at('10:14:59'));
    const body = { code: present.code };
    assert.equal((await admin('checkIn', { body })).data.status, 'IN_USE');
    clock.setTime(at('11:00:00'));
    await admin('checkOut', { body, status: 409, code: 'INVALID_STATE' });
    const done = (await a('getMyBooking', { id: present.id })).data;
    assert.equal(done.status, 'COMPLETED');
    assert.equal(done.checkedOutAt, done.endAt);
    assert.deepEqual(await api.job.runOnce(), { expired: 0, noShow: 0, completed: 0 });
  });

  await t.test('E2E-04 maintenance impact, atomic cancellation, release, violation and statistics', async () => {
    const booking = await book(a, 5);
    await approve(booking.id);
    const query = key(5);
    const preview = (await admin('previewMaintenance', { query })).data;
    assert.deepEqual(preview.affectedBookingIds, [booking.id]);
    const body = { ...query, confirm: true, reason, expectedAffectedBookingIds: [] };
    await admin('createMaintenance', { body, status: 409, code: 'IMPACT_CHANGED' });
    assert.equal(await state(booking.id), 'CONFIRMED');
    assert.equal((await admin('listMaintenance')).meta.total, 0);
    body.expectedAffectedBookingIds = preview.affectedBookingIds;
    const result = (await admin('createMaintenance', { body })).data;
    assert.deepEqual(result.cancelledBookingIds, [booking.id]);
    assert.equal(await state(booking.id), 'CANCELLED');
    assert.equal((await admin('listMaintenance', { query: { ...range, active: true } })).meta.total, 1);
    await b('createBooking', { body: query, status: 409, code: 'MAINTENANCE_BLOCKED' });
    await admin('adminPatchSeat', { id: 1, body: { isActive: false }, status: 409, code: 'RESOURCE_IN_USE' });
    const id = result.block.id;
    await admin('releaseMaintenance', { id });
    await admin('releaseMaintenance', { id, status: 409, code: 'INVALID_STATE' });
    assert.equal(await state(booking.id), 'CANCELLED');
    assert.equal((await a('getAvailability', { id: 1, query: { slotId: 5, date } })).data.seats[0].available, true);
    const report = { bookingId: booking.id, description: 'Ghế hỏng' };
    await b('createViolation', { body: report, status: 404 });
    const violation = (await a('createViolation', { body: report })).data;
    assert.equal(violation.reporterId, student);
    assert.deepEqual((await admin('listViolations', { query: { status: 'OPEN' } })).data, [violation]);
    const resolution = { id: violation.id, body: { resolutionNote: 'Đã sửa' } };
    assert.equal((await admin('resolveViolation', resolution)).data.status, 'RESOLVED');
    await admin('resolveViolation', { ...resolution, status: 409 });
    await a('getStats', { status: 403 });
    const stats = (await admin('getStats', { query: range })).data;
    assert.equal(stats.total, 9);
    assert.deepEqual(stats.byStatus, { COMPLETED: 2, NO_SHOW: 1, CANCELLED: 3, EXPIRED: 1,
      REJECTED: 2, IN_USE: 0, CONFIRMED: 0, PENDING: 0 });
    assert.equal(stats.noShowRate, 1 / 3);
    assert.equal((await admin('getStats', { query: { ...range, spaceId: 2 } })).data.noShowRate, null);
  });

  await t.test('Concurrent HTTP maintenance vs booking cannot leave overlapping holds', async () => {
    const input = key(6);
    const [reservation, maintenance] = await Promise.all([
      a('createBooking', { body: input, status: [201, 409] }),
      admin('createMaintenance', { body: { ...input, reason, confirm: true, expectedAffectedBookingIds: [] },
        status: [201, 409] }),
    ]);
    if (reservation.data) {
      assert.equal(maintenance.code, 'IMPACT_CHANGED');
      assert.equal(await state(reservation.data.id), 'PENDING');
    } else {
      assert.equal(reservation.code, 'MAINTENANCE_BLOCKED');
      assert.equal(maintenance.data.block.active, true);
    }
    const { rows } = await pool.query(`
      SELECT b.id FROM bookings b JOIN maintenance_blocks m USING (seat_id, start_at)
      WHERE m.active AND b.status IN ('PENDING','CONFIRMED','IN_USE')`);
    assert.deepEqual(rows, []);
  });

  await t.test('TV2 resources, disabled parents, slot history, rollback and guards', async () => {
    const amenity = (await admin('adminCreateAmenity', { body: { name: 'USB' } })).data;
    await admin('adminPatchAmenity', { id: amenity.id, body: { name: 'USB-C' } });
    assert.equal((await admin('adminListAmenities', { query: { limit: 1 } })).meta.total, 5);
    const space = { name: 'QA', location: 'Campus', opensAt: '08:00', closesAt: '18:00' };
    await admin('adminCreateSpace', { body: { ...space, amenityIds: [999] }, status: 400 });
    const id = (await admin('adminCreateSpace', { body: { ...space, amenityIds: [amenity.id] } })).data.id;
    await admin('adminCreateSpace', { body: space, status: 409 });
    await admin('adminPatchSpace', { id, body: { location: 'C1' } });
    assert.equal((await admin('adminListSpaces', { query: { q: ' qa ' } })).data[0].location, 'C1');
    const desk = (await admin('adminCreateDesk', { body: { spaceId: id, code: 'D' } })).data;
    const seat = (await admin('adminCreateSeat', { body: { deskId: desk.id, code: 'S' } })).data;
    await admin('adminPatchDesk', { id: desk.id, body: { code: 'D1' } });
    await admin('adminPatchSeat', { id: seat.id, body: { code: 'S1' } });
    const slot = { startLocal: '14:00', endLocal: '15:00', isActive: true };
    const put = (slots, status = 200) => admin('adminPutSlots', { id, body: { slots }, status });
    await put([{ ...slot, endLocal: '16:00' }], 400);
    const first = (await put([slot])).data.slots[0];
    const booking = await book(a, first.id, seat.id);
    for (const [op, target] of [['adminPatchSpace', id], ['adminPatchDesk', desk.id], ['adminPatchSeat', seat.id]]) {
      await admin(op, { id: target, body: { isActive: false }, status: 409, code: 'RESOURCE_IN_USE' });
    }
    await put([], 409);
    await a('cancelMyBooking', { id: booking.id, body: {} });
    await put([{ ...slot, id: first.id, startLocal: '15:00', endLocal: '16:00' }]);
    const detail = (await admin('adminGetResources', { id })).data;
    assert.deepEqual(detail.slots.find(s => s.id === first.id), { ...first, isActive: false });
    assert.equal((await put([slot])).data.slots.find(s => s.isActive).id, first.id);
    await admin('adminPatchDesk', { id: desk.id, body: { isActive: false } });
    await admin('adminCreateSeat', { body: { deskId: desk.id, code: 'S2' }, status: 400 });
  });

  await runScenarios(t, {
    admin, a, b, date, student, other, approve, state, credentials,
    setTime: time => clock.setTime(at(time)),
  });

  await t.test('Extensions: ownership, cutoff, races, early checkout, late sync and original code', async () => {
    const later = time => clock.setTime(at(time) + 8 * 86400000);
    later('07:50:00');
    for (const [n, who] of [a, b].entries()) await who('login', { body: credentials(n) });
    await admin('login', { body: { email, password } });
    const future = day.format(new Date());
    const start = async (who, hour, seatId) => {
      const order = (await who('createBooking', { body: { date: future, seatId, slotId: hour - 7 } })).data;
      await approve(order.id);
      return order;
    };
    const first = await start(a, 8, 1);
    const early = await start(b, 8, 2);
    later('08:00:00');
    for (const { code } of [first, early]) await admin('checkIn', { body: { code } });
    const id = first.id;
    await b('extendBooking', { id, status: 404 });
    await admin('extendBooking', { id, status: 403 });
    later('08:44:59');
    await a('extendBooking', { id, status: 409, code: 'EXTENSION_TOO_EARLY' });
    later('08:45:00');
    assert.equal((await a('getExtensionEligibility', { id })).data.eligible, true);
    const nextInput = { date: future, slotId: 2, seatId: 1 };
    const conflict = (await b('createBooking', { body: nextInput })).data;
    await a('extendBooking', { id, status: 409, code: 'SEAT_UNAVAILABLE' });
    await approve(conflict.id);
    await a('extendBooking', { id, status: 409, code: 'SEAT_UNAVAILABLE' });
    await b('cancelMyBooking', { id: conflict.id, body: {} });
    const otherSeat = (await a('createBooking', { body: { ...nextInput, seatId: 2 } })).data;
    await a('extendBooking', { id, status: 409, code: 'STUDENT_SLOT_CONFLICT' });
    await a('cancelMyBooking', { id: otherSeat.id, body: {} });
    const block = await admin('createMaintenance', { body: {
      ...nextInput, reason, confirm: true, expectedAffectedBookingIds: [],
    } });
    await a('extendBooking', { id, status: 409, code: 'MAINTENANCE_BLOCKED' });
    await admin('releaseMaintenance', { id: block.data.block.id });
    const reservations = [];
    for (const slotId of [3,4,5,6,7]) {
      const { data } = await a('createBooking', { body: { date: future, slotId, seatId: 1 } });
      reservations.push(data.id);
    }
    await a('extendBooking', { id, status: 409, code: 'DAILY_BOOKING_LIMIT_EXCEEDED' });
    for (const hold of reservations) await a('cancelMyBooking', { id: hold, body: {} });
    const race = await Promise.all([1,2].map(() => a('extendBooking', { id, status: [201,409] })));
    assert.equal(race.filter(r => r.data).length, 1);
    const second = race.find(r => r.data).data;
    assert.equal(second.extendedFromId, id);
    const session = (await a('getMyBooking', { id })).data;
    assert.equal(session.sessionEndAt, second.endAt);
    assert.equal(session.sessionExtensions, 1);
    assert.equal((await a('getMyBooking', { id: second.id })).data.sessionCode, first.code);
    assert.equal(second.status, 'CONFIRMED');
    const extra = (await b('extendBooking', { id: early.id })).data;
    await admin('checkOut', { body: { code: early.code } });
    assert.equal(await state(extra.id), 'CANCELLED');
    assert.equal((await b('getMyBookingQuota', { query: { date: future } })).data.usedSlots, 1);
    later('09:45:00');
    assert.equal((await a('getMyBooking', { id: second.id })).data.status, 'IN_USE');
    const third = (await a('extendBooking', { id: second.id })).data;
    assert.equal(third.extensionCount, 2);
    later('10:00:00');
    assert.equal((await a('getMyBooking', { id: third.id })).data.status, 'IN_USE');
    later('10:45:00');
    await a('extendBooking', { id: third.id, status: 409, code: 'EXTENSION_LIMIT' });
    assert.equal((await admin('checkOut', { body: { code: first.code } })).data.id, third.id);
    assert.equal(await state(third.id), 'COMPLETED');
    const late = await start(b, 11, 1);
    later('11:01:00');
    await admin('checkIn', { body: { code: late.code } });
    later('11:50:00');
    const [extension, regular] = await Promise.all([
      b('extendBooking', { id: late.id, status: [201,409] }),
      a('createBooking', { body: { date: future, seatId: 1, slotId: 5 }, status: [201,409] }),
    ]);
    assert.notEqual(Boolean(extension.data), Boolean(regular.data));
    if (regular.data) await a('cancelMyBooking', { id: regular.data.id, body: {} });
    const last = extension.data ?? (await b('extendBooking', { id: late.id })).data;
    later('13:30:00');
    assert.equal((await b('getMyBooking', { id: last.id })).data.status, 'COMPLETED');
    await b('extendBooking', { id: last.id, status: 409, code: 'INVALID_STATE' });
    const evening = await start(a, 17, 1);
    later('17:01:00');
    // The simulated day now exceeds the session lifetime.
    for (const [n, who] of [a, b].entries()) await who('login', { body: credentials(n) });
    await admin('login', { body: { email, password } });
    await admin('checkIn', { body: { code: evening.code } });
    later('17:45:00');
    await a('extendBooking', { id: evening.id, status: 409, code: 'NO_NEXT_SLOT' });
  });

  await t.test('TV1 profile, role and token revocation', async () => {
    const id = (await admin('getMe')).data.id;
    await admin('adminSetUserStatus', { id, body: { isActive: false }, status: 409, code: 'LAST_ACTIVE_ADMIN' });
    assert.equal((await admin('adminListUsers', { query: { role: 'STUDENT' } })).meta.total, 2);
    await admin('adminSetUserStatus', { id: other, body: { isActive: false } });
    await b('getMe', { status: 401, code: 'ACCOUNT_DISABLED' });
    await admin('adminSetUserStatus', { id: other, body: { isActive: true } });
    await b('getMe', { status: 401, code: 'SESSION_EXPIRED' });
    await a('patchMe', { body: { fullName: 'Tên mới' } });
    assert.equal((await a('getMe')).data.fullName, 'Tên mới');
    await a('changePassword', { body: { currentPassword: password, newPassword: randomUUID() } });
    await a('getMe', { status: 401, code: 'SESSION_EXPIRED' });
    await admin('logout');
    await admin('getStats', { status: 401, code: 'SESSION_EXPIRED' });
  });

  assert.deepEqual([...covered].sort(), Object.keys(operations).sort());
  t.diagnostic(covered.size + ' successful operations with response schema validation');
});
