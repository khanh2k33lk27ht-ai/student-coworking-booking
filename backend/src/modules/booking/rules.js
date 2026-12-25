import { BOOKING_ACTION as A, BOOKING_STATUS as S, CONFIG, ROLE } from '../../../../contracts/domain.js';
import { AppError } from '../../http/respond.js';

const localDay = new Intl.DateTimeFormat('sv-SE', { timeZone: CONFIG.TIME_ZONE });
/** YYYY-MM-DD of an instant in Asia/Ho_Chi_Minh. */
export const localDate = now => localDay.format(now);
/** Add whole days to a YYYY-MM-DD date (calendar arithmetic, no time zone involved). */
export const addDays = (date, days) => new Date(Date.parse(date + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
export const graceMs = CONFIG.CHECK_IN_GRACE_MINUTES * 60000;
export const invalidState = () => new AppError(409, 'INVALID_STATE', 'Trạng thái đơn không còn phù hợp. Hãy tải lại đơn.');
export const missing = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy đơn đặt chỗ.');
export const invalidSlot = () => new AppError(400, 'INVALID_SLOT', 'Khung giờ không hợp lệ cho không gian này.');

export function requireActor(actor, role) {
  if (!actor?.isActive || !Number.isInteger(actor.id) || actor.id < 1)
    throw new AppError(401, 'UNAUTHENTICATED', 'Vui lòng đăng nhập lại.');
  if (actor.role !== role) throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này.');
}

export function checkDate(date, now) {
  const day = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== date)
    throw new AppError(400, 'INVALID_INPUT', 'Ngày không hợp lệ.');
  const days = (day - Date.parse(localDate(now))) / 86400000;
  if (days < 0 || days > CONFIG.MAX_BOOK_AHEAD_DAYS)
    throw new AppError(400, 'OUTSIDE_BOOKING_WINDOW', 'Chỉ đặt từ hôm nay đến ' + CONFIG.MAX_BOOK_AHEAD_DAYS + ' ngày tới.');
}

export function dueAction(row, now) {
  if (row.status === S.PENDING && now >= row.start_at) return A.EXPIRE;
  if (row.status === S.CONFIRMED && !row.extended_from_id && +now >= +row.start_at + graceMs) return A.NO_SHOW;
  if (row.status === S.IN_USE && now >= row.end_at) return A.COMPLETE;
  return null;
}

const transitions = new Map([
  [A.APPROVE, { from: [S.PENDING], to: S.CONFIRMED, beforeStart: true }],
  [A.REJECT, { from: [S.PENDING], to: S.REJECTED, beforeStart: true, reason: true }],
  [A.CANCEL, { from: [S.PENDING, S.CONFIRMED], to: S.CANCELLED, beforeStart: true }],
  [A.CANCEL_BY_MAINTENANCE, { from: [S.PENDING, S.CONFIRMED], to: S.CANCELLED, beforeStart: true, reason: true }],
  [A.CHECK_IN, { from: [S.CONFIRMED], to: S.IN_USE, byCode: true }],
  [A.CHECK_OUT, { from: [S.IN_USE], to: S.COMPLETED, byCode: true }],
  [A.EXPIRE, { from: [S.PENDING], to: S.EXPIRED, system: true }],
  [A.NO_SHOW, { from: [S.CONFIRMED], to: S.NO_SHOW, system: true }],
  [A.COMPLETE, { from: [S.IN_USE], to: S.COMPLETED, system: true }],
]);

export function validateCommand({ action, code, bookingId, reason }, actor, tx) {
  const rule = transitions.get(action);
  if (!rule) throw new AppError(400, 'INVALID_INPUT', 'Thao tác không hợp lệ.');
  if (rule.system) {
    if (actor !== null) throw new AppError(403, 'FORBIDDEN', 'Chỉ hệ thống được cập nhật đơn đến hạn.');
  } else requireActor(actor, action === A.CANCEL ? ROLE.STUDENT : ROLE.ADMIN);
  if (action === A.CANCEL_BY_MAINTENANCE && !tx)
    throw new AppError(400, 'INVALID_INPUT', 'Cần giao dịch bảo trì.');
  const validKey = rule.byCode
    ? bookingId == null && typeof code === 'string' && /^BK-[A-Z0-9]{10}$/.test(code)
    : code == null && Number.isInteger(bookingId) && bookingId > 0;
  if (!validKey) throw new AppError(400, 'INVALID_INPUT', 'Mã hoặc ID đơn không hợp lệ.');
  if (rule.reason || reason !== undefined) {
    if (typeof reason !== 'string' || !reason.trim() || [...reason].length > 500)
      throw new AppError(400, 'INVALID_INPUT', 'Lý do cần từ 1 đến 500 ký tự.');
  }
  return rule;
}

export function nextStatus(row, action, now) {
  const rule = transitions.get(action);
  if (!rule.from.includes(row.status) || (rule.beforeStart && now >= row.start_at)) throw invalidState();
  const due = dueAction(row, now);
  if (rule.system ? due !== action : due !== null) throw invalidState();
  if (rule.byCode && now < row.start_at)
    throw new AppError(400, 'INVALID_TIME', 'Chưa đến giờ sử dụng chỗ học.');
  return rule.to;
}
