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
import { createBooking, getAvailability, transitionBooking, syncDueBookings } from './service.js';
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
  for (const path of ['migrations/001_initial.sql', 'migrations/002_waitlist.sql', 'seeds/001_resources.sql'])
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
    await pool.query('DELETE FROM maintenance_blocks; DELETE FROM bookings');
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
