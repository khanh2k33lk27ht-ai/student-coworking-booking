import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import pg from 'pg';
import { closePool, getPool, withTransaction } from '../../config/database.js';
import { validateRequest, validateResponseExample } from '../../http/validation.js';
import { errorHandler } from '../../middleware/errors.js';
import { requireRoles } from '../../middleware/auth.js';
import { requireTrustedOrigin } from '../../middleware/origin.js';
import { createBookingHandler } from './routes.js';
import { checkDate, validateCommand } from './rules.js';
import { extendReservation, rescheduleReservation, createBooking, getAvailability, transitionBooking, syncDueBookings } from './service.js';
import { BOOKING_ACTION as A, BOOKING_STATUS as S, ROLE, CONFIG } from '../../../../contracts/domain.js';

const student = { id: 1, role: ROLE.STUDENT, isActive: true };
const other = { ...student, id: 2 };
const admin = { ...student, id: 3, role: ROLE.ADMIN };
const day = new Intl.DateTimeFormat('sv-SE', { timeZone: CONFIG.TIME_ZONE });
const tomorrow = day.format(new Date(Date.now() + 86400000));
const input = { seatId: 1, slotId: 1, date: tomorrow };
const query = { spaceId: 1, slotId: 1, date: tomorrow };
const at = (b, minutes) => ({ now: new Date(Date.parse(b.startAt) + minutes * 60000) });
const change = (b, action, actor, options, reason) =>
  transitionBooking({ bookingId: b.id, action, reason }, actor, options);
const scan = (b, action, minutes) => transitionBooking({ code: b.code, action }, admin, at(b, minutes));

test('local midnight and inclusive seven-day limit', () => {
  const now = new Date('2030-01-01T17:00:00Z');
  checkDate('2030-01-02', now);
  checkDate('2030-01-09', now);
  for (const date of ['2030-01-01', '2030-01-10'])
    assert.throws(() => checkDate(date, now), { code: 'OUTSIDE_BOOKING_WINDOW' });
  assert.throws(() => checkDate('2030-02-30', now), { code: 'INVALID_INPUT' });
});

test('system-only actions, code vs ID, reason and maintenance tx', () => {
  for (const action of [A.NO_SHOW, A.COMPLETE, A.EXPIRE])
    assert.throws(() => validateCommand({ action, bookingId: 1 }, admin), { status: 403 });
  for (const command of [
    { action: A.APPROVE, bookingId: 1, code: 'BK-ABCD123456' },
    { action: A.CHECK_IN, bookingId: 1 },
    { action: A.REJECT, bookingId: 1, reason: '  ' },
    { action: A.CANCEL_BY_MAINTENANCE, bookingId: 1, reason: 'Sửa ghế' },
  ]) assert.throws(() => validateCommand(command, admin), { status: 400 });
});

// Explicit test DB only. All writes, including the migration, stay inside a unique schema.
const url = process.env.TV4_TEST_DATABASE_URL;
test('BookingService PostgreSQL', { skip: !url && 'Set TV4_TEST_DATABASE_URL to run DB tests' }, async t => {
  const schema = 'tv4_' + randomUUID().replaceAll('-', '');
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  const old = process.env.DATABASE_URL;
  t.after(async () => {
    await closePool();
    if (old == null) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = old;
    try { await db.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE'); }
    finally { await db.end(); }
  });
  await db.query('CREATE SCHEMA ' + schema);
  const local = new URL(url);
  local.searchParams.set('options', '-c search_path=' + schema);
  process.env.DATABASE_URL = local.href;
  const pool = getPool();
  assert.equal((await pool.query('SELECT current_schema() AS name')).rows[0].name, schema);
  for (const path of ['migrations/001_initial.sql', 'migrations/002_nv01.sql', 'seeds/001_resources.sql'])
    await pool.query(await readFile(new URL('../../../../database/' + path, import.meta.url), 'utf8'));
  await pool.query(`
    INSERT INTO users(email,full_name,password_hash,role) VALUES
      ('s1@example.invalid','S1','disabled','STUDENT'), ('s2@example.invalid','S2','disabled','STUDENT'),
      ('admin@example.invalid','Admin','disabled','ADMIN');
  `);
  // Seed B starts an hour earlier than A. Match on local time across spaces.
  const { rows: [second] } = await pool.query(`
    SELECT s.id AS "seatId", t.id AS "slotId" FROM seats s
    JOIN desks d ON d.id=s.desk_id JOIN time_slots t ON t.space_id=d.space_id
    WHERE d.space_id<>$1 AND t.start_local=(SELECT start_local FROM time_slots WHERE id=$2)
    ORDER BY s.id LIMIT 1`, [query.spaceId, input.slotId]);
  assert.ok(second);
  const state = async b => (await pool.query('SELECT * FROM bookings WHERE id=$1', [b.id])).rows[0];
  t.beforeEach(async () => {
    await pool.query('DELETE FROM waitlists; DELETE FROM maintenance_blocks; DELETE FROM bookings');
  });

  await t.test('AC01.1–3 one aggregate, racing ranges and blocked middle slot', async () => {
    const range = { ...input, hours: 3 };
    const results = await Promise.allSettled([student, other].map(actor => createBooking(range, actor)));
    const [winner] = results.filter(r => r.status === 'fulfilled');
    assert.equal(results.filter(r => r.reason?.status === 409).length, 1);
    assert.equal(winner.value.slots.length, 3);
    assert.equal((await pool.query('SELECT * FROM reservations')).rowCount, 1);
    assert.equal((await pool.query('SELECT * FROM bookings')).rowCount, 3);
    await change(winner.value, A.CANCEL, winner.value.userId === student.id ? student : other);
    const middle = winner.value.slots[1];
    await pool.query(`INSERT INTO maintenance_blocks(seat_id,start_at,end_at,reason,created_by)
      VALUES(1,$1,$2,'test',3)`, [middle.startAt, middle.endAt]);
    await assert.rejects(createBooking(range, student), { code: 'MAINTENANCE_BLOCKED' });
    assert.equal((await getAvailability({ ...query, hours: 3 }, student)).seats[0].available, false);
    assert.equal((await pool.query('SELECT * FROM bookings')).rowCount, 3);
  });

  await t.test('AC01.4,6 extension, waiting priority, one check-in and early checkout', async () => {
    const order = await createBooking({ ...input, hours: 2 }, student);
    await change(order, A.APPROVE, admin);
    await scan(order, A.CHECK_IN, 0);
    await pool.query(`INSERT INTO waitlists(user_id,space_id,start_at,end_at)
      VALUES (2,1,$1,$1::timestamptz + interval '1 hour')`, [order.endAt]);
    const extend = hours => extendReservation(order.id, { hours }, student, at(order, 65));
    await assert.rejects(extend(1), { code: 'WAITLIST_PRIORITY' });
    await pool.query("UPDATE waitlists SET status='CANCELLED'");
    await assert.rejects(extend(3), { code: 'INVALID_SLOT' });
    const longer = await extend(2);
    assert.equal(longer.code, order.code);
    assert.equal(longer.slots.length, 4);
    assert.equal((await syncDueBookings(at(order, 135))).completed, 0);
    const done = await scan(order, A.CHECK_OUT, 136);
    assert.deepEqual(done.slots.map(s => s.status), ['COMPLETED','COMPLETED','COMPLETED','CANCELLED']);
    await createBooking({ ...input, slotId: 4 }, other, at(order, 140));
  });

  await t.test('AC01.5 conflict, injected rollback, self overlap and reapproval', async () => {
    const order = await createBooking({ ...input, hours: 3 }, student);
    await change(order, A.APPROVE, admin);
    await createBooking({ ...input, slotId: 4 }, other);
    const move = (hours, options) => rescheduleReservation(order.id, { ...input, slotId: 2, hours }, student, options);
    await assert.rejects(move(3), { status: 409 });
    await assert.rejects(withTransaction(async tx => {
      await move(2, { tx });
      throw new Error('rollback');
    }), /rollback/);
    assert.equal((await state(order)).status, S.CONFIRMED);
    assert.equal((await state(order)).slot_id, 1);
    const moved = await move(2);
    assert.equal(moved.code, order.code);
    assert.equal(moved.status, S.PENDING);
    assert.equal((await pool.query("SELECT * FROM booking_history WHERE action='RESCHEDULE'")).rowCount, 1);
  });

  await t.test('AC01.7 session deadlines and daily limit across spaces', async () => {
    const order = await createBooking({ ...input, hours: 4 }, student);
    await change(order, A.APPROVE, admin);
    await createBooking({ ...input, slotId: 5, hours: 2 }, student);
    await assert.rejects(createBooking({ ...input, ...second, slotId: second.slotId + 6 }, student),
      { code: 'DAILY_LIMIT' });
    await assert.rejects(scan(order, A.CHECK_IN, 15), { status: 409 });
    assert.equal((await state(order)).status, S.NO_SHOW);
    const next = await createBooking({ ...input, slotId: 2, hours: 3 }, other, at(order, 16));
    await change(next, A.APPROVE, admin);
    await scan(next, A.CHECK_IN, 14);
    assert.equal((await syncDueBookings(at(next, 179))).completed, 0);
    assert.equal((await syncDueBookings(at(next, 180))).completed, 1);
  });

  await t.test('NV01 opposing room moves lock resources in the same order', async () => {
    const left = await createBooking({ ...input, hours: 2 }, student);
    const right = await createBooking({ ...input, ...second, hours: 2 }, other);
    const moves = await Promise.allSettled([
      rescheduleReservation(left.id, { ...input, ...second, hours: 2 }, student),
      rescheduleReservation(right.id, { ...input, hours: 2 }, other),
    ]);
    assert.deepEqual(moves.map(r => r.reason?.code), ['SEAT_UNAVAILABLE', 'SEAT_UNAVAILABLE']);
    const moved = await rescheduleReservation(left.id,
      { ...input, ...second, slotId: second.slotId + 2, hours: 2 }, student);
    assert.equal(moved.spaceId, right.spaceId);
    assert.equal(moved.code, left.code);
  });

  await t.test('NV01 HELD consumes quota and blocks seat, concurrent daily cap across rooms', async () => {
    const slot = await getAvailability(query, student);
    await pool.query(`INSERT INTO bookings(code,user_id,seat_id,slot_id,start_at,end_at,status)
      VALUES ('BK-0000000001',1,1,1,$1,$2,'HELD')`, [slot.startAt, slot.endAt]);
    await assert.rejects(createBooking(input, other), { code: 'SEAT_UNAVAILABLE' });
    const results = await Promise.allSettled([
      createBooking({ ...input, slotId: 2, hours: 3 }, student),
      createBooking({ ...input, ...second, slotId: second.slotId + 4, hours: 3 }, student),
    ]);
    assert.equal(results.filter(r => r.reason?.code === 'DAILY_LIMIT').length, 1);
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  });

  await t.test('NV01 extension vs another user, original range survives a loss', async () => {
    const order = await createBooking({ ...input, hours: 2 }, student);
    await change(order, A.APPROVE, admin);
    await scan(order, A.CHECK_IN, 1);
    const options = at(order, 15);
    const [extended, fresh] = await Promise.allSettled([
      extendReservation(order.id, { hours: 2 }, student, options),
      createBooking({ ...input, slotId: 3, hours: 2 }, other, options),
    ]);
    assert.equal((extended.reason ?? fresh.reason).code, 'SEAT_UNAVAILABLE');
    const { rows } = await pool.query('SELECT * FROM reservations WHERE id=$1', [order.id]);
    assert.equal(rows[0].slots.length, extended.value ? 4 : 2);
    assert.equal(rows[0].status, S.IN_USE);
    await assert.rejects(extendReservation(order.id, { hours: 1 }, student, at(order, 240)),
      { code: 'INVALID_STATE' });
  });

  // Test-only users bound to separate endpoints. Production router keeps TV1 auth untouched.
  const app = express().use(express.json());
  for (const actor of [student, other, admin]) {
    app.post('/' + actor.id + '/bookings', requireTrustedOrigin,
      (req, res, next) => { req.user = actor; next(); }, requireRoles([ROLE.STUDENT]),
      validateRequest('createBooking'), (req, res, next) => createBookingHandler(req, res).catch(next));
  }
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  async function post(actor, body) {
    const res = await fetch('http://127.0.0.1:' + server.address().port + '/' + actor.id + '/bookings', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: process.env.APP_ORIGIN || 'http://localhost:5173' },
      body: JSON.stringify(body),
    });
    const payload = await res.json();
    validateResponseExample('createBooking', res.status, payload);
    return { status: res.status, ...payload };
  }

  for (const [actor, body, code] of [
    [other, input, 'SEAT_UNAVAILABLE'],
    [student, { ...input, ...second }, 'STUDENT_SLOT_CONFLICT'],
  ]) await t.test('concurrent HTTP POST ' + code, async () => {
    const results = await Promise.all([post(student, input), post(actor, body)]);
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
    assert.equal(results.find(r => r.status === 409).code, code);
    const { data } = results.find(r => r.status === 201);
    assert.equal(data.status, S.PENDING);
    assert.equal(data.startAt, tomorrow + 'T01:00:00.000Z');
    assert.equal((await pool.query('SELECT id FROM bookings')).rowCount, 1);
  });

  await t.test('availability, conflict, disabled resource, past and wrong slot', async () => {
    const b = await createBooking(input, student);
    const data = await getAvailability(query, student);
    validateResponseExample('getAvailability', 200, { data });
    assert.deepEqual(data.seats.map(s => s.reason), ['BOOKED', 'STUDENT_SLOT_CONFLICT', 'STUDENT_SLOT_CONFLICT']);
    assert.equal((await getAvailability(query, other)).seats[1].available, true);
    await assert.rejects(createBooking({ ...input, slotId: second.slotId }, other), { code: 'INVALID_SLOT' });
    await pool.query('UPDATE seats SET is_active=false WHERE id=2');
    await assert.rejects(createBooking({ ...input, seatId: 2 }, other), { status: 404 });
    assert.equal((await getAvailability(query, other)).seats[1].reason, 'INACTIVE');
    await pool.query('UPDATE seats SET is_active=true WHERE id=2');
    await assert.rejects(createBooking(input, other, at(b, 0)), { code: 'INVALID_TIME' });
    assert.equal((await getAvailability(query, other, at(b, 0))).seats[0].reason, 'PAST');
    assert.equal((await state(b)).status, S.EXPIRED);
  });

  await t.test('role, session, ownership, rejection and cancellation', async () => {
    assert.equal((await post(admin, input)).status, 403);
    assert.equal((await post(student, { ...input, userId: 2 })).status, 400);
    await assert.rejects(createBooking(input, { ...student, tokenVersion: 42 }), { status: 401 });
    await assert.rejects(createBooking(input, { ...student, isActive: false }), { status: 401 });
    const b = await createBooking(input, student);
    await assert.rejects(change(b, A.CANCEL, other), { status: 404 });
    await assert.rejects(change(b, A.APPROVE, student), { status: 403 });
    assert.equal((await change(b, A.REJECT, admin, {}, ' Hỏng bàn ')).reason, 'Hỏng bàn');
    await assert.rejects(change(b, A.APPROVE, admin), { status: 409 });
    const b2 = await createBooking(input, student);
    await change(b2, A.APPROVE, admin);
    assert.equal((await change(b2, A.CANCEL, student)).status, S.CANCELLED);
  });

  await t.test('day seven, disabled user in DB and caller-owned create transaction', async () => {
    const now = new Date('2030-01-01T17:00:00Z');
    const lastDay = { ...input, date: '2030-01-09' };
    await assert.rejects(createBooking({ ...input, date: '2030-01-10' }, student, { now }),
      { code: 'OUTSIDE_BOOKING_WINDOW' });
    await pool.query('UPDATE users SET is_active=false WHERE id=1');
    try {
      await assert.rejects(createBooking(lastDay, student, { now }), { code: 'ACCOUNT_DISABLED' });
    } finally {
      await pool.query('UPDATE users SET is_active=true WHERE id=1');
    }
    await assert.rejects(withTransaction(async tx => {
      const b = await createBooking(lastDay, student, { tx, now });
      assert.equal(b.startAt, '2030-01-09T01:00:00.000Z');
      assert.equal((await getAvailability({ ...query, date: lastDay.date }, other, { tx, now })).seats[0].reason, 'BOOKED');
      throw new Error('abort-create');
    }), /abort-create/);
    assert.equal((await pool.query('SELECT id FROM bookings')).rowCount, 0);
  });

  await t.test('late actions persist expiry or no-show, check-in at start and manual checkout', async () => {
    const b = await createBooking(input, student);
    await assert.rejects(change(b, A.APPROVE, admin, at(b, 0)), { status: 409 });
    assert.equal((await state(b)).status, S.EXPIRED);
    const b2 = await createBooking(input, student);
    await change(b2, A.APPROVE, admin);
    await assert.rejects(scan(b2, A.CHECK_IN, -1), { code: 'INVALID_TIME' });
    await assert.rejects(change(b2, A.CANCEL, student, at(b2, 0)), { status: 409 });
    await assert.rejects(scan(b2, A.CHECK_IN, 15), { status: 409 });
    assert.equal((await state(b2)).status, S.NO_SHOW);
    const b3 = await createBooking(input, student);
    await change(b3, A.APPROVE, admin);
    assert.equal((await scan(b3, A.CHECK_IN, 0)).checkedInAt, b3.startAt);
    assert.equal((await scan(b3, A.CHECK_OUT, 59)).status, S.COMPLETED);
    await assert.rejects(scan(b3, A.CHECK_OUT, 59), { code: 'INVALID_STATE' });
  });

  await t.test('sync rechecks state, exact end, no duplicate updates', async () => {
    const b = await createBooking(input, student);
    await change(b, A.APPROVE, admin);
    await scan(b, A.CHECK_IN, 14);
    const b2 = await createBooking({ ...input, seatId: 2 }, other);
    await change(b2, A.APPROVE, admin);
    await createBooking({ ...input, slotId: 2 }, student);
    const [first, second] = await Promise.all([syncDueBookings(at(b, 60)), syncDueBookings(at(b, 60))]);
    assert.deepEqual(first, { completed: 1, expired: 1, noShow: 1 });
    assert.deepEqual(second, { completed: 0, expired: 0, noShow: 0 });
    assert.equal((await state(b)).checked_out_at.toISOString(), b.endAt);
    await assert.rejects(scan(b, A.CHECK_OUT, 60), { status: 409 });
  });

  await t.test('maintenance cancellation rolls back and active block prevents rebooking', async () => {
    const b = await createBooking(input, student);
    const block = async tx => {
      await change(b, A.CANCEL_BY_MAINTENANCE, admin, { tx }, 'Bảo trì');
      await tx.query(`INSERT INTO maintenance_blocks(seat_id,start_at,end_at,reason,created_by)
        VALUES (1,$1,$2,'Bảo trì',3)`, [b.startAt, b.endAt]);
    };
    await assert.rejects(withTransaction(async tx => { await block(tx); throw new Error('rollback'); }), /rollback/);
    assert.equal((await state(b)).status, S.PENDING);
    assert.equal((await pool.query('SELECT id FROM maintenance_blocks')).rowCount, 0);
    await withTransaction(block);
    await assert.rejects(createBooking(input, other), { code: 'MAINTENANCE_BLOCKED' });
    assert.equal((await getAvailability(query, other)).seats[0].reason, 'MAINTENANCE');
    await pool.query('UPDATE maintenance_blocks SET active=false');
    assert.equal((await state(b)).status, S.CANCELLED);
    assert.equal((await getAvailability(query, other)).seats[0].available, true);
  });

  // Run on the integration branch once TV7's service is present.
  if (process.env.TV4_TEST_TV7 === '1') await t.test('TV7 maintenance vs simultaneous booking', async () => {
    const { createMaintenance, releaseMaintenance } = await import('../operations/service.js');
    const request = { ...input, reason: 'Kiểm tra bàn', expectedAffectedBookingIds: [], confirm: true };
    const [booking, maintenance] = await Promise.allSettled([
      createBooking(input, student), createMaintenance(request, admin),
    ]);
    let result;
    if (booking.status === 'fulfilled') {
      assert.equal(maintenance.reason?.code, 'IMPACT_CHANGED');
      result = await createMaintenance({ ...request, expectedAffectedBookingIds: [booking.value.id] }, admin);
      assert.deepEqual(result.cancelledBookingIds, [booking.value.id]);
    } else {
      assert.equal(booking.reason.code, 'MAINTENANCE_BLOCKED');
      assert.equal(maintenance.status, 'fulfilled');
      result = maintenance.value;
    }
    await assert.rejects(createBooking(input, other), { code: 'MAINTENANCE_BLOCKED' });
    await releaseMaintenance(result.block.id, admin);
    if (booking.value) assert.equal((await state(booking.value)).status, S.CANCELLED);
    assert.equal((await getAvailability(query, student)).seats[0].available, true);
    const confirmed = await createBooking(input, student);
    await change(confirmed, A.APPROVE, admin);
    const block = await createMaintenance({ ...request, expectedAffectedBookingIds: [confirmed.id] }, admin);
    assert.deepEqual(block.cancelledBookingIds, [confirmed.id]);
    await releaseMaintenance(block.block.id, admin);
    assert.equal((await state(confirmed)).status, S.CANCELLED);
  });
});
