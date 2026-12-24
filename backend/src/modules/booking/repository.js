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

export async function readSeats(tx, { spaceId, seatId, startAt, endAt, userId, now, excludeOffer }) {
  const { rows } = await tx.query(`
    SELECT s.id AS "seatId", s.code AS "seatCode", d.id AS "deskId", d.code AS "deskCode",
      CASE WHEN NOT (s.is_active AND d.is_active) THEN 'INACTIVE'
           WHEN $2::timestamptz <= $3::timestamptz THEN 'PAST'
           WHEN EXISTS (SELECT FROM maintenance_blocks WHERE active AND seat_id=s.id AND start_at >= $2 AND start_at < $7)
             THEN 'MAINTENANCE'
           WHEN EXISTS (SELECT FROM booking_slots WHERE status=ANY($4) AND seat_id=s.id AND start_at >= $2 AND start_at < $7
                        AND ($8::int IS NULL OR offer_id IS DISTINCT FROM $8))
             THEN 'BOOKED'
           WHEN EXISTS (SELECT FROM booking_slots WHERE status=ANY($4) AND user_id=$5 AND start_at >= $2 AND start_at < $7
                        AND ($8::int IS NULL OR offer_id IS DISTINCT FROM $8))
             THEN 'STUDENT_SLOT_CONFLICT'
           ELSE 'AVAILABLE' END AS reason
    FROM seats s JOIN desks d ON d.id=s.desk_id
    WHERE d.space_id=$1 AND ($6::integer IS NULL OR s.id=$6)
    ORDER BY d.id,s.id`, [spaceId, startAt, now, [...ACTIVE_BOOKING_STATUSES, 'HELD'], userId, seatId, endAt, excludeOffer]);
  return rows.map(row => ({ ...row, available: row.reason === 'AVAILABLE' }));
}

export async function findBooking(tx, { bookingId, code }) {
  const { rows } = await tx.query(`
    SELECT b.*, d.space_id, sp.name AS space_name, d.id AS desk_id, d.code AS desk_code, s.code AS seat_code
    FROM bookings b JOIN seats s ON s.id=b.seat_id JOIN desks d ON d.id=s.desk_id
    JOIN spaces sp ON sp.id=d.space_id WHERE b.id=$1 OR b.code=$2`, [bookingId, code]);
  return rows[0];
}

export function toBooking(row) {
  return {
    id: row.id, code: row.code, userId: row.user_id, spaceId: row.space_id, spaceName: row.space_name,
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
  const { rows } = await tx.query(`
    UPDATE bookings SET status=$2, reason=$3, updated_at=$4,
      checked_in_at=COALESCE($5,checked_in_at), checked_out_at=COALESCE($6,checked_out_at)
    WHERE id=$1 RETURNING *`, [row.id, status, reason, now, checkedInAt, checkedOutAt]);
  await tx.query(`UPDATE booking_slots SET status=CASE
    WHEN $2='COMPLETED' AND start_at > $3 THEN 'CANCELLED' ELSE $2 END
    WHERE booking_id=$1`, [row.id, status, now]);
  return toBooking({ ...row, ...rows[0] });
}

export async function dueCandidates(db, now) {
  const { rows } = await db.query(`
    SELECT id,status,start_at,end_at FROM bookings WHERE
      (status=$1 AND start_at<=$4) OR (status=$2 AND start_at<=$5) OR (status=$3 AND end_at<=$4)
    ORDER BY id`, [S.PENDING, S.CONFIRMED, S.IN_USE, now, new Date(+now - graceMs)]);
  return rows;
}
