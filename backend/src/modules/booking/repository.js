import { randomInt } from 'node:crypto';
import { ACTIVE_BOOKING_STATUSES, BOOKING_STATUS as S, CONFIG, DAILY_QUOTA_STATUSES } from '../../../../contracts/domain.js';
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

/**
 * The single definition of a seat's state for one start time. Seat map, discovery counts and
 * the calendar all use it, so they cannot disagree. Needs aliases s (seats) and d (desks).
 * Pass userId as NULL to get the physical state only (no STUDENT_SLOT_CONFLICT).
 */
export function seatStateSql({ startAt, now, statuses, userId }) {
  return `CASE WHEN NOT (s.is_active AND d.is_active) THEN 'INACTIVE'
           WHEN ${startAt} <= ${now} THEN 'PAST'
           WHEN EXISTS (SELECT FROM maintenance_blocks WHERE active AND seat_id=s.id AND start_at=${startAt})
             THEN 'MAINTENANCE'
           WHEN EXISTS (SELECT FROM bookings WHERE status=ANY(${statuses}) AND seat_id=s.id AND start_at=${startAt})
             THEN 'BOOKED'
           WHEN EXISTS (SELECT FROM bookings WHERE status=ANY(${statuses}) AND user_id=${userId} AND start_at=${startAt})
             THEN 'STUDENT_SLOT_CONFLICT'
           ELSE 'AVAILABLE' END`;
}

export async function readSeats(tx, { spaceId, seatId, startAt, userId, now }) {
  const state = seatStateSql({ startAt: '$2::timestamptz', now: '$3::timestamptz', statuses: '$4', userId: '$5' });
  const { rows } = await tx.query(`
    SELECT s.id AS "seatId", s.code AS "seatCode", d.id AS "deskId", d.code AS "deskCode",
      ${state} AS reason
    FROM seats s JOIN desks d ON d.id=s.desk_id
    WHERE d.space_id=$1 AND ($6::integer IS NULL OR s.id=$6)
    ORDER BY d.id,s.id`, [spaceId, startAt, now, ACTIVE_BOOKING_STATUSES, userId, seatId]);
  return rows.map(row => ({ ...row, available: row.reason === 'AVAILABLE' }));
}

/**
 * Seat counts per (space, local date, active slot) in one query, using seatStateSql.
 * availableSeats is physical availability: the caller's own bookings are reported separately
 * as myBooking and do not reduce it. totalSeats counts active seats in active desks.
 */
export async function readSeatSummary(db, { spaceIds, from, to, startLocal = null, now, userId }) {
  const state = seatStateSql({ startAt: 'c.start_at', now: '$5::timestamptz', statuses: '$6', userId: 'NULL' });
  const { rows } = await db.query(`
    WITH cells AS (
      SELECT sp.id AS space_id, t.id AS slot_id, t.start_local, t.end_local, day::date AS day,
             (t.start_local + day::date) AT TIME ZONE $7 AS start_at,
             (t.end_local + day::date) AT TIME ZONE $7 AS end_at
      FROM spaces sp
      JOIN time_slots t ON t.space_id=sp.id AND t.is_active
        AND t.start_local>=sp.opens_at AND t.end_local<=sp.closes_at
      CROSS JOIN generate_series($2::date::timestamp, $3::date::timestamp, interval '1 day') AS day
      WHERE sp.id=ANY($1::int[]) AND sp.is_active AND ($4::time IS NULL OR t.start_local=$4::time)
    )
    SELECT c.space_id, c.slot_id, to_char(c.day,'YYYY-MM-DD') AS date,
      to_char(c.start_local,'HH24:MI') AS start_local, to_char(c.end_local,'HH24:MI') AS end_local,
      c.start_at, c.end_at,
      count(st.state) FILTER (WHERE st.state<>'INACTIVE')::int AS total_seats,
      count(st.state) FILTER (WHERE st.state='AVAILABLE')::int AS available_seats,
      EXISTS (SELECT FROM bookings b WHERE b.user_id=$8 AND b.start_at=c.start_at AND b.status=ANY($6))
        AS my_booking
    FROM cells c
    LEFT JOIN LATERAL (
      SELECT ${state} AS state FROM seats s JOIN desks d ON d.id=s.desk_id WHERE d.space_id=c.space_id
    ) st ON true
    GROUP BY c.space_id, c.slot_id, c.day, c.start_local, c.end_local, c.start_at, c.end_at
    ORDER BY c.space_id, c.day, c.start_local, c.slot_id`,
  [spaceIds, from, to, startLocal, now, ACTIVE_BOOKING_STATUSES, CONFIG.TIME_ZONE, userId]);
  return rows.map(row => ({
    spaceId: row.space_id, slotId: row.slot_id, date: row.date,
    startLocal: row.start_local, endLocal: row.end_local,
    startAt: row.start_at.toISOString(), endAt: row.end_at.toISOString(),
    totalSeats: row.total_seats, availableSeats: row.available_seats, myBooking: row.my_booking,
  }));
}

/**
 * Bookings that use a student's daily quota, per local date in [from, to].
 * A PENDING booking whose start has passed is due to expire, so it is not counted.
 */
export async function countDailyUsage(db, { userId, from, to, now }) {
  const { rows } = await db.query(`
    SELECT to_char((start_at AT TIME ZONE $4)::date,'YYYY-MM-DD') AS date, count(*)::int AS used
    FROM bookings
    WHERE user_id=$1 AND status=ANY($5)
      AND NOT (status=$6 AND start_at<=$7::timestamptz)
      AND start_at >= ($2::date::timestamp AT TIME ZONE $4)
      AND start_at < (($3::date + 1)::timestamp AT TIME ZONE $4)
    GROUP BY 1 ORDER BY 1`,
  [userId, from, to, CONFIG.TIME_ZONE, DAILY_QUOTA_STATUSES, S.PENDING, now]);
  return new Map(rows.map(row => [row.date, row.used]));
}

export async function findBooking(tx, { bookingId, code }) {
  const { rows } = await tx.query(`
    SELECT b.*, d.space_id, sp.name AS space_name, d.id AS desk_id, d.code AS desk_code, s.code AS seat_code
    FROM bookings b JOIN seats s ON s.id=b.seat_id JOIN desks d ON d.id=s.desk_id
    JOIN spaces sp ON sp.id=d.space_id WHERE b.id=$1 OR b.code=$2`, [bookingId, code]);
  return rows[0];
}

export function extensionFields(row) {
  return row.extended_from_id ? {
    extendedFromId: row.extended_from_id, extensionCount: row.extension_count,
    extendedAt: row.extended_at.toISOString(),
  } : {};
}

export function toBooking(row) {
  return {
    ...extensionFields(row),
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

export async function insertBooking(tx, { userId, seatId, slotId, startAt, endAt, now, parent }) {
  // ON CONFLICT handles code retries without leaving the transaction aborted.
  for (let attempt = 0; attempt < 5; attempt++) {
    const { rows } = await tx.query(`
      INSERT INTO bookings(code,user_id,seat_id,slot_id,start_at,end_at,status,created_at,updated_at,extended_from_id,extension_count,extended_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8,$9,$10,$11) ON CONFLICT (code) DO NOTHING RETURNING id`,
    [newCode(), userId, seatId, slotId, startAt, endAt, parent ? S.CONFIRMED : S.PENDING, now,
      parent?.id ?? null, parent ? parent.extension_count + 1 : 0, parent ? now : null]);
    if (rows.length) return toBooking(await findBooking(tx, { bookingId: rows[0].id }));
  }
  throw new AppError(500, 'INTERNAL_ERROR', 'Không thể tạo mã đơn. Vui lòng thử lại.');
}

export async function saveTransition(tx, row, { status, reason, now, checkedInAt, checkedOutAt }) {
  const { rows } = await tx.query(`
    UPDATE bookings SET status=$2, reason=$3, updated_at=$4,
      checked_in_at=COALESCE($5,checked_in_at), checked_out_at=COALESCE($6,checked_out_at)
    WHERE id=$1 RETURNING *`, [row.id, status, reason, now, checkedInAt, checkedOutAt]);
  return toBooking({ ...row, ...rows[0] });
}

export async function dueCandidates(db, now) {
  const { rows } = await db.query(`
    SELECT id,status,start_at,end_at FROM bookings WHERE
      (status=$1 AND start_at<=$4) OR (status=$2 AND extended_from_id IS NULL AND start_at<=$5) OR (status=$3 AND end_at<=$4)
    ORDER BY id`, [S.PENDING, S.CONFIRMED, S.IN_USE, now, new Date(+now - graceMs)]);
  return rows;
}
