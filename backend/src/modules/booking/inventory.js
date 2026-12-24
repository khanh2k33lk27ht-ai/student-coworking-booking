import { CONFIG } from '../../../../contracts/domain.js';
import { AppError } from '../../http/respond.js';
import { invalidSlot, checkDate } from './rules.js';
import * as repo from './repository.js';

export const hour = CONFIG.SLOT_MINUTES * 60000;
export const clock = options => options.now ?? new Date();
export const dailyLimit = () => new AppError(409, 'DAILY_LIMIT', 'Vượt hạn mức ' + CONFIG.DAILY_SLOTS + ' giờ trong ngày.');
export const conflict = () => new AppError(409, 'STUDENT_SLOT_CONFLICT', 'Bạn đã có đơn hoặc đề nghị trong khung giờ này.');

export async function verifyUser(tx, actor) {
  const { rows: [user] } = await tx.query('SELECT role,is_active,token_version FROM users WHERE id=$1', [actor.id]);
  if (!user?.is_active) throw new AppError(401, 'ACCOUNT_DISABLED', 'Tài khoản không còn hoạt động.');
  if (user.role !== actor.role || (actor.tokenVersion != null && actor.tokenVersion !== user.token_version))
    throw new AppError(401, 'SESSION_EXPIRED', 'Vui lòng đăng nhập lại.');
}

// Never infer consecutive database IDs. Resolve each hour against the current opening hours.
export async function slotsFor(tx, spaceId, start, end) {
  const { rows } = await tx.query(`
    SELECT t.id FROM time_slots t JOIN spaces s ON s.id=t.space_id
    WHERE s.id=$1 AND s.is_active AND t.is_active
      AND t.start_local >= s.opens_at AND t.end_local <= s.closes_at
      AND t.start_local >= ($2::timestamptz AT TIME ZONE $4)::time
      AND t.end_local <= ($3::timestamptz AT TIME ZONE $4)::time
    ORDER BY t.start_local`, [spaceId, start, end, CONFIG.TIME_ZONE]);
  return rows.length === (end-start)/hour ? rows.map(r => r.id) : null;
}

export async function readRange(tx, { spaceId, slotId, date, slotCount = 1 }, now) {
  checkDate(date, now);
  if (!Number.isInteger(slotCount) || slotCount < 1 || slotCount > CONFIG.MAX_SLOTS) throw invalidSlot();
  const slot = await repo.readSlot(tx, { spaceId, slotId, date });
  const start = new Date(slot.startAt);
  const end = new Date(+start + slotCount * hour);
  const slots = await slotsFor(tx, spaceId, start, end);
  if (!slots) throw invalidSlot();
  return { start, end, slots };
}

export async function studentIssue(tx, userId, start, end, excludeOffer = null) {
  const { rows: [row] } = await tx.query(`
    SELECT count(*)::int AS used, bool_or(start_at >= $2 AND start_at < $3) AS overlap
    FROM booking_slots WHERE user_id=$1
      AND (start_at AT TIME ZONE $4)::date=($2::timestamptz AT TIME ZONE $4)::date
      AND status IN ('PENDING','CONFIRMED','IN_USE','HELD','COMPLETED')
      AND ($5::integer IS NULL OR offer_id IS DISTINCT FROM $5)`,
  [userId, start, end, CONFIG.TIME_ZONE, excludeOffer]);
  if (row.overlap) return conflict();
  if (row.used + (end-start)/hour > CONFIG.DAILY_SLOTS) return dailyLimit();
  return null;
}

export async function insertSlots(tx, { bookingId, offerId, userId, seatId, start, slots }) {
  await tx.query(`INSERT INTO booking_slots(booking_id,offer_id,user_id,seat_id,slot_id,start_at,end_at,status)
    SELECT $1,$2,$3,$4,slot_id,$5::timestamptz+(n-1)*interval '1 hour',
           $5::timestamptz+n*interval '1 hour',$7
    FROM unnest($6::int[]) WITH ORDINALITY AS hours(slot_id,n)`,
  [bookingId, offerId, userId, seatId, start, slots, bookingId ? 'PENDING' : 'HELD']);
}

export async function reserve(tx, { userId, seatId, start, end, slots, now, offerId }) {
  const booking = await repo.insertBooking(tx, {
    userId, seatId, slotId: slots[0], startAt: start, endAt: end, now,
  });
  if (offerId) {
    const result = await tx.query(`UPDATE booking_slots SET status='PENDING',booking_id=$1
      WHERE offer_id=$2 AND status='HELD' AND user_id=$3 AND seat_id=$4 AND slot_id=ANY($5::int[])`,
    [booking.id, offerId, userId, seatId, slots]);
    if (result.rowCount !== slots.length) throw new Error('Incomplete offer inventory');
  } else {
    await insertSlots(tx, { bookingId: booking.id, userId, seatId, start, slots });
  }
  return booking;
}
