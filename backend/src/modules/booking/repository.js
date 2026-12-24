import { randomInt } from 'node:crypto';
import { ACTIVE_BOOKING_STATUSES, BOOKING_STATUS as S, CONFIG } from '../../../../contracts/domain.js';
import { AppError } from '../../http/respond.js';
import { invalidSlot, graceMs } from './rules.js';

export async function seatSpace(tx, seatId) {
  const { rows } = await tx.query(`SELECT d.space_id FROM seats s
    JOIN desks d ON s.desk_id=d.id WHERE s.id=$1`, [seatId]);
  if (!rows.length) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy ghế.');
  return rows[0].space_id;
}

// Both booking and discovery derive timestamps from the same local slot.
export async function readSlot(tx, { spaceId, slotId, date }) {
  const { rows: [row] } = await tx.query(`
    SELECT sp.is_active, (t.start_local+$3::date) AT TIME ZONE $4 AS start_at,
           (t.end_local+$3::date) AT TIME ZONE $4 AS end_at
    FROM spaces sp LEFT JOIN time_slots t ON t.space_id=sp.id AND t.id=$2 AND t.is_active
      AND t.start_local>=sp.opens_at AND t.end_local<=sp.closes_at
    WHERE sp.id=$1`, [spaceId, slotId, date, CONFIG.TIME_ZONE]);
  if (!row?.is_active) throw new AppError(404, 'NOT_FOUND', 'Không gian không còn hoạt động.');
  if (!row.start_at || row.end_at - row.start_at !== CONFIG.SLOT_MINUTES * 60000) throw invalidSlot();
  return { startAt: row.start_at.toISOString(), endAt: row.end_at.toISOString() };
}

export async function readSeats(tx, { spaceId, seatId, startAt, userId, now, excludeId }) {
  const { rows } = await tx.query(`
    SELECT s.id AS "seatId", s.code AS "seatCode", d.id AS "deskId", d.code AS "deskCode",
      CASE WHEN NOT (s.is_active AND d.is_active) THEN 'INACTIVE'
           WHEN $2::timestamptz <= $3::timestamptz THEN 'PAST'
           WHEN EXISTS (SELECT FROM maintenance_blocks WHERE active AND seat_id=s.id AND start_at=$2)
             THEN 'MAINTENANCE'
           WHEN EXISTS (SELECT FROM bookings WHERE reservation_id IS DISTINCT FROM $7 AND status=ANY($4) AND seat_id=s.id AND start_at=$2)
             THEN 'BOOKED'
           WHEN EXISTS (SELECT FROM bookings WHERE reservation_id IS DISTINCT FROM $7 AND status=ANY($4) AND user_id=$5 AND start_at=$2)
             THEN 'STUDENT_SLOT_CONFLICT'
           ELSE 'AVAILABLE' END AS reason
    FROM seats s JOIN desks d ON d.id=s.desk_id
    WHERE d.space_id=$1 AND ($6::integer IS NULL OR s.id=$6)
    ORDER BY d.id,s.id`, [spaceId, startAt, now, ACTIVE_BOOKING_STATUSES, userId, seatId, excludeId]);
  return rows.map(row => ({ ...row, available: row.reason === 'AVAILABLE' }));
}

export async function findBooking(tx, { bookingId, code }) {
  const { rows } = await tx.query(`
    SELECT b.*, d.space_id, sp.name AS space_name, d.id AS desk_id, d.code AS desk_code, s.code AS seat_code
    FROM reservations b JOIN seats s ON s.id=b.seat_id JOIN desks d ON d.id=s.desk_id
    JOIN spaces sp ON sp.id=d.space_id WHERE b.id=$1 OR b.code=$2`, [bookingId, code]);
  return rows[0];
}

export function toBooking(row) {
  return {
    slots: row.slots, id: row.id, code: row.code, userId: row.user_id, spaceId: row.space_id, spaceName: row.space_name,
    deskId: row.desk_id, deskCode: row.desk_code, seatId: row.seat_id, seatCode: row.seat_code,
    slotId: row.slot_id, startAt: row.start_at.toISOString(), endAt: row.end_at.toISOString(),
    status: row.status, reason: row.reason, checkedInAt: row.checked_in_at?.toISOString() ?? null,
    checkedOutAt: row.checked_out_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(),
  };
}

function newCode() {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  return 'BK-' + Array.from({ length: 10 }, () => alphabet[randomInt(alphabet.length)]).join('');
}

export async function insertBooking(tx, { userId, seatId, slotId, startAt, endAt, now }) {
  // ON CONFLICT handles code retries without leaving the transaction aborted.
  for (let attempt = 0; attempt < 5; attempt++) {
    const { rows } = await tx.query(`
      INSERT INTO bookings(code,user_id,seat_id,slot_id,start_at,end_at,status,created_at,updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8) ON CONFLICT (code) DO NOTHING RETURNING id`,
    [newCode(), userId, seatId, slotId, startAt, endAt, S.PENDING, now]);
    if (rows.length) return toBooking(await findBooking(tx, { bookingId: rows[0].id }));
  }
  throw new AppError(500, 'INTERNAL_ERROR', 'Không thể tạo mã đơn. Vui lòng thử lại.');
}

export async function saveTransition(tx, row, { status, reason, now, checkedInAt, checkedOutAt }) {
  await tx.query(`
    UPDATE bookings SET status=CASE
      WHEN $2 IN ('COMPLETED','NO_SHOW') AND start_at>$4 THEN 'CANCELLED'
      ELSE $2 END, reason=$3, updated_at=$4,
      checked_in_at=COALESCE($5,checked_in_at), checked_out_at=COALESCE($6,checked_out_at)
    WHERE reservation_id=$1`, [row.id, status, reason, now, checkedInAt, checkedOutAt]);
  return toBooking(await findBooking(tx, { bookingId: row.id }));
}

export async function dueCandidates(db, now) {
  const { rows } = await db.query(`
    SELECT id,status,start_at,end_at FROM reservations WHERE
      (status=$1 AND start_at<=$4) OR (status=$2 AND start_at<=$5) OR (status=$3 AND end_at<=$4)
    ORDER BY id`, [S.PENDING, S.CONFIRMED, S.IN_USE, now, new Date(+now - graceMs)]);
  return rows;
}

export async function readRange(tx, { spaceId, slotId, date, hours, after }) {
  if (!Number.isInteger(hours) || hours < 1 || hours > CONFIG.MAX_SESSION_HOURS) throw invalidSlot();
  const { rows } = await tx.query(`
    SELECT t.id FROM time_slots t
    WHERE t.space_id=$1 AND t.start_local >= COALESCE(
      ($3::timestamptz AT TIME ZONE $4)::time,
      (SELECT start_local FROM time_slots WHERE id=$2 AND space_id=$1))
    ORDER BY t.start_local LIMIT $5`, [spaceId, slotId, after, CONFIG.TIME_ZONE, hours]);
  if (rows.length !== hours) throw invalidSlot();
  const slots = [];
  let expected = after?.toISOString();
  for (const { id } of rows) {
    const slot = await readSlot(tx, { spaceId, slotId: id, date });
    if (expected && expected !== slot.startAt) throw invalidSlot();
    slots.push({ slotId: id, ...slot });
    expected = slot.endAt;
  }
  return slots;
}

export async function usedHours(tx, userId, date, excludeId) {
  const { rows: [row] } = await tx.query(`
    SELECT count(*)::integer AS hours FROM bookings
    WHERE user_id=$1 AND (start_at AT TIME ZONE $2)::date=$3::date
      AND reservation_id IS DISTINCT FROM $4 AND status=ANY($5)`,
  [userId, CONFIG.TIME_ZONE, date, excludeId, [...ACTIVE_BOOKING_STATUSES, S.COMPLETED]]);
  return row.hours;
}

export async function appendSlots(tx, booking, slots, now) {
  for (const slot of slots) {
    await tx.query(`INSERT INTO bookings
      (reservation_id,user_id,seat_id,slot_id,start_at,end_at,status,checked_in_at,created_at,updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9)`,
    [booking.id, booking.userId, booking.seatId, slot.slotId, slot.startAt, slot.endAt,
      booking.status, booking.checkedInAt, now]);
  }
  return toBooking(await findBooking(tx, { bookingId: booking.id }));
}

export async function moveFirstSlot(tx, id, seatId, slot, now) {
  await tx.query('DELETE FROM bookings WHERE reservation_id=$1 AND id<>$1', [id]);
  await tx.query(`UPDATE bookings SET seat_id=$2,slot_id=$3,start_at=$4,end_at=$5,
    status='PENDING',updated_at=$6 WHERE id=$1`, [id, seatId, slot.slotId, slot.startAt, slot.endAt, now]);
  return toBooking(await findBooking(tx, { bookingId: id }));
}

export async function recordChange(tx, actor, action, before, booking, now) {
  await tx.query(`INSERT INTO booking_history
    (reservation_id,actor_id,action,old_snapshot,new_snapshot,reason,created_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7)`, [booking.id, actor?.id, action, before, booking, booking.reason, now]);
  if (!before) return;
  const released = before.slots.filter(old => ACTIVE_BOOKING_STATUSES.includes(old.status)
    && Date.parse(old.startAt) > +now && !booking.slots.some(current =>
      booking.seatId === before.seatId && Date.parse(current.startAt) === Date.parse(old.startAt)
      && ACTIVE_BOOKING_STATUSES.includes(current.status)));
  if (released.length) {
    await tx.query("SELECT pg_notify('reservation_released',$1)", [JSON.stringify({
      spaceId: before.spaceId, seatId: before.seatId, starts: released.map(slot => slot.startAt),
    })]);
  }
}

// NV02 owns queue allocation. Check whether this seat can currently serve an earlier request.
export async function waitingPriority(tx, row, slots, now) {
  const { rows } = await tx.query(`
    SELECT w.user_id,w.start_at,w.end_at FROM waitlists w JOIN users u ON u.id=w.user_id
    WHERE w.space_id=$1 AND w.status='WAITING' AND u.is_active AND w.created_at<=$2
      AND w.start_at>$2 AND w.start_at<$3 AND w.end_at>$4 ORDER BY w.created_at,w.id`,
  [row.space_id, now, slots.at(-1).endAt, row.end_at]);
  for (const w of rows) {
    const hours = (w.end_at - w.start_at) / 3600000;
    const date = new Intl.DateTimeFormat('sv-SE', { timeZone: CONFIG.TIME_ZONE }).format(w.start_at);
    if (await usedHours(tx, w.user_id, date) + hours > CONFIG.MAX_DAILY_HOURS) continue;
    let range;
    try {
      range = await readRange(tx, { spaceId: row.space_id, after: w.start_at, date, hours });
    } catch (err) {
      if (err.code === 'INVALID_SLOT') continue;
      throw err;
    }
    let feasible = true;
    for (const { startAt } of range) {
      const [seat] = await readSeats(tx, { spaceId: row.space_id, seatId: row.seat_id,
        startAt, userId: w.user_id, now });
      if (!seat?.available) { feasible = false; break; }
    }
    if (feasible) return true;
  }
  return false;
}
