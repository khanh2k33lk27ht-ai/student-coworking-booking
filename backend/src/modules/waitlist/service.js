import { CONFIG, ROLE } from '../../../../contracts/domain.js';
import { getPool, withTransaction } from '../../config/database.js';
import { AppError } from '../../http/respond.js';
import { readSeats } from '../booking/repository.js';
import { requireActor } from '../booking/rules.js';
import { verifyUser, readRange, slotsFor, insertSlots, reserve, studentIssue, clock } from '../booking/inventory.js';
import * as repo from './repository.js';

const missing = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy yêu cầu.');
const invalid = () => new AppError(409, 'INVALID_STATE', 'Yêu cầu đã thay đổi. Hãy tải lại danh sách.');
const duplicate = () => new AppError(409, 'DUPLICATE_WAITLIST', 'Bạn đã đăng ký chờ khoảng giờ này.');
const activeStudent = w => w.is_active && w.role === ROLE.STUDENT;
export const deadline = (now, start) => new Date(Math.min(+start, +now + CONFIG.OFFER_MINUTES * 60000));
export const expired = (w, now) => now >= w.start_at || (w.status === 'OFFERED' && now >= w.expires_at);

async function eligible(tx, w, now) {
  if (!activeStudent(w) || expired(w, now)) return null;
  const { user_id:userId, space_id:spaceId, start_at:start, end_at:end, offer_id:offerId } = w;
  const slots = await slotsFor(tx, spaceId, start, end);
  if (!slots || await studentIssue(tx, userId, start, end, offerId)) return null;
  const seats = await readSeats(tx, { spaceId, userId, seatId:w.seat_id, startAt:start, endAt:end, now, excludeOffer:offerId });
  const seat = seats.find(s => s.available);
  return seat && { userId, start, end, slots, seatId:seat.seatId, offerId };
}

async function issue(tx, w, range, now) {
  const { rows: [offer] } = await tx.query(`INSERT INTO waitlist_offers(waitlist_id,seat_id,offered_at,expires_at)
    VALUES ($1,$2,$3,$4) RETURNING id`, [w.id, range.seatId, now, deadline(now, w.start_at)]);
  await insertSlots(tx, { ...range, offerId:offer.id });
  await tx.query("UPDATE waitlists SET status='OFFERED',updated_at=$2 WHERE id=$1", [w.id, now]);
  await repo.notify(tx, { ...w, offer_id:offer.id }, 'OFFERED', 'Có ghế dành cho bạn. Hãy xác nhận trước hạn.', now);
}

// Also called inside the direct-booking transaction, before checking the requested seat.
export async function allocateLocked(tx, spaceId, participant = {}, options = {}) {
  const queue = await repo.lockQueue(tx, spaceId, participant);
  for (const w of queue) {
    const now = clock(options);
    if (expired(w, now) || (w.status === 'OFFERED' && !activeStudent(w))) {
      const reason = !activeStudent(w) ? 'Tài khoản không còn đủ điều kiện.' : 'Đã hết thời gian chờ hoặc xác nhận.';
      await repo.finish(tx, w, 'EXPIRED', now, reason);
    } else if (w.status === 'OFFERED' && w.expires_at - now <= CONFIG.SYNC_INTERVAL_MS) {
      await repo.notify(tx, w, 'EXPIRING', 'Còn tối đa một phút để xác nhận giữ chỗ.', now);
    }
  }
  for (const w of queue) {
    if (w.status !== 'WAITING') continue;
    const range = await eligible(tx, w, clock(options));
    const now = clock(options);
    if (range && now < w.start_at) await issue(tx, w, range, now);
  }
}

export async function syncWaitlists(options = {}) {
  const { rows } = await getPool().query(`SELECT DISTINCT space_id FROM waitlists
    WHERE status IN ('WAITING','OFFERED') AND ($1::int IS NULL OR space_id=$1) ORDER BY space_id`, [options.spaceId]);
  for (const { space_id } of rows) {
    await withTransaction(tx => allocateLocked(tx, space_id, {}, options));
  }
}

// A failed post-commit allocation cannot undo its source operation. The next minute retries.
export async function afterRelease(options = {}) {
  try { await syncWaitlists(options); }
  catch (error) { console.error('Waitlist allocation failed, retry on next sync', error.code || error.name); }
}

async function entry(tx, userId, id) {
  return (await repo.entries(tx, { userId, id })).items[0];
}

export async function join(input, actor, options = {}) {
  requireActor(actor, ROLE.STUDENT);
  const { spaceId } = input;
  const result = await withTransaction(async tx => {
    await allocateLocked(tx, spaceId, { userId:actor.id }, options);
    await verifyUser(tx, actor);
    const now = clock(options);
    const { start, end } = await readRange(tx, input, now);
    if (start <= clock(options)) throw new AppError(400, 'INVALID_TIME', 'Khung giờ đã bắt đầu.');
    const args = [actor.id, spaceId, start, end];
    const existing = await tx.query(`SELECT 1 FROM waitlists WHERE user_id=$1 AND space_id=$2
      AND start_at=$3 AND end_at=$4 AND status IN ('WAITING','OFFERED')`, args);
    if (existing.rowCount) return duplicate();
    const problem = await studentIssue(tx, actor.id, start, end);
    if (problem) return problem;
    const seats = await readSeats(tx, { spaceId, userId:actor.id, startAt:start, endAt:end, now });
    if (seats.some(s => s.available))
      return new AppError(409, 'SEAT_AVAILABLE', 'Đã có ghế trống. Hãy làm mới sơ đồ và đặt trực tiếp.');
    const created = clock(options);
    if (start <= created) throw new AppError(400, 'INVALID_TIME', 'Khung giờ đã bắt đầu.');
    const { rows: [w] } = await tx.query(`INSERT INTO waitlists(user_id,space_id,start_at,end_at,created_at,updated_at)
      VALUES ($1,$2,$3,$4,$5,$5) RETURNING id`, [...args, created]);
    return entry(tx, actor.id, w.id);
  });
  if (result instanceof AppError) throw result;
  return result;
}

export async function respond(action, id, actor, options = {}) {
  requireActor(actor, ROLE.STUDENT);
  const cancel = action === 'CANCELLED';
  if (!['ACCEPTED','DECLINED','CANCELLED'].includes(action)) throw invalid();
  const result = await withTransaction(async tx => {
    const { rows: [ref] } = await tx.query(`SELECT w.id,w.space_id FROM waitlists w
      LEFT JOIN waitlist_offers o ON o.waitlist_id=w.id WHERE w.user_id=$1
      AND ${cancel ? 'w' : 'o'}.id=$2`, [actor.id, id]);
    if (!ref) throw missing();
    const rows = await repo.lockQueue(tx, ref.space_id);
    const w = rows.find(item => item.id === ref.id && item.user_id === actor.id);
    if (!w || (!cancel && (w.status !== 'OFFERED' || w.offer_id !== id))) throw invalid();
    if (activeStudent(w)) await verifyUser(tx, actor);
    const range = action === 'ACCEPTED' && await eligible(tx, w, clock(options));
    const now = clock(options);
    if (expired(w, now) || !activeStudent(w) || (action === 'ACCEPTED' && !range)) {
      const message = expired(w, now) ? 'Đã quá hạn xác nhận.' : 'Đề nghị không còn đủ điều kiện.';
      await repo.finish(tx, w, 'EXPIRED', now, message);
      return { error:new AppError(409, 'OFFER_EXPIRED', message) };
    }
    const booking = range ? await reserve(tx, { ...range, now }) : null;
    const reason = booking ? 'Đã tạo đơn ' + booking.code + ', chờ duyệt.'
      : cancel ? 'Đã hủy yêu cầu.' : 'Đã từ chối đề nghị.';
    await repo.finish(tx, w, action, now, reason, booking?.id);
    return { data:await entry(tx, actor.id, w.id) };
  });
  if (!result.data?.bookingId) await afterRelease(options);
  if (result.error) throw result.error;
  return result.data;
}

export async function revokeForMaintenance(tx, rows, now) {
  await repo.lockEntries(tx, rows);
  for (const w of rows) await repo.finish(tx, w, 'EXPIRED', now, 'Đề nghị đã thu hồi do bảo trì.');
}

export function list(actor, query, admin = false) {
  requireActor(actor, admin ? ROLE.ADMIN : ROLE.STUDENT);
  return repo.entries(getPool(), { ...query, userId:admin ? undefined : actor.id });
}

export async function read(actor, id) {
  const item = await repo.readNotification(getPool(), actor.id, id);
  if (!item) throw missing();
  return item;
}

export const notifications = (actor, query) => repo.notifications(getPool(), actor.id, query);
