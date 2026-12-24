import { BOOKING_ACTION as A, ROLE } from '../../../../contracts/domain.js';
import { getPool, withTransaction } from '../../config/database.js';
import { AppError } from '../../http/respond.js';
import { lockSpaces, lockSeats, lockUsers, lockBookings } from './locks.js';
import { checkDate, dueAction, invalidState, missing, nextStatus, requireActor, validateCommand } from './rules.js';
import * as repo from './repository.js';

const inTransaction = (tx, work) => tx ? work(tx) : withTransaction(work);
const seatConflict = () => new AppError(409, 'SEAT_UNAVAILABLE', 'Ghế này vừa được đặt. Hãy chọn ghế khác.');
const studentConflict = () => new AppError(409, 'STUDENT_SLOT_CONFLICT', 'Bạn đã có đơn trong khung giờ này.');
const clock = options => options.now ?? new Date();

async function verifyUser(tx, actor) {
  const { rows: [user] } = await tx.query('SELECT role,is_active,token_version FROM users WHERE id=$1', [actor.id]);
  if (!user?.is_active) throw new AppError(401, 'ACCOUNT_DISABLED', 'Tài khoản không còn hoạt động.');
  if (user.role !== actor.role || (actor.tokenVersion != null && actor.tokenVersion !== user.token_version))
    throw new AppError(401, 'SESSION_EXPIRED', 'Vui lòng đăng nhập lại.');
}

/** Only the authenticated actor supplies user identity. options.tx and options.now are internal. */
export async function createBooking({ seatId, slotId, date }, actor, options = {}) {
  requireActor(actor, ROLE.STUDENT);
  try {
    return await inTransaction(options.tx, async tx => {
      const spaceId = await repo.seatSpace(tx, seatId);
      await lockSpaces(tx, [spaceId]);
      await lockSeats(tx, [seatId]);
      await lockUsers(tx, [actor.id]);
      await verifyUser(tx, actor);
      const now = clock(options);
      checkDate(date, now);
      const slot = await repo.readSlot(tx, { spaceId, slotId, date });
      const [seat] = await repo.readSeats(tx, { spaceId, seatId, startAt: slot.startAt, userId: actor.id, now });
      if (!seat || seat.reason === 'INACTIVE') throw new AppError(404, 'NOT_FOUND', 'Ghế không còn hoạt động.');
      if (seat.reason === 'PAST') throw new AppError(400, 'INVALID_TIME', 'Khung giờ đã bắt đầu.');
      if (seat.reason === 'MAINTENANCE') throw new AppError(409, 'MAINTENANCE_BLOCKED', 'Ghế đang bảo trì.');
      if (seat.reason === 'STUDENT_SLOT_CONFLICT') throw studentConflict();
      if (!seat.available) throw seatConflict();
      return repo.insertBooking(tx, { seatId, slotId, userId: actor.id, ...slot, now });
    });
  } catch (error) {
    if (error.code === '23505') {
      if (error.constraint === 'bookings_active_seat_slot') throw seatConflict();
      if (error.constraint === 'bookings_active_user_slot') throw studentConflict();
    }
    throw error;
  }
}

export async function getAvailability({ spaceId, slotId, date }, actor, options = {}) {
  requireActor(actor, ROLE.STUDENT);
  checkDate(date, clock(options));
  if (!options.tx && !options.alreadySynced) await syncDueBookings(options);
  return inTransaction(options.tx, async tx => {
    await lockSpaces(tx, [spaceId]);
    await verifyUser(tx, actor);
    const now = clock(options);
    checkDate(date, now);
    const slot = await repo.readSlot(tx, { spaceId, slotId, date });
    const seats = await repo.readSeats(tx, { spaceId, startAt: slot.startAt, userId: actor.id, now });
    return { spaceId, slotId, date, ...slot, seats };
  });
}

export async function transitionBooking(command, actor, options = {}) {
  const { action, reason, bookingId, code } = command;
  const rule = validateCommand(command, actor, options.tx);
  const result = await inTransaction(options.tx, async tx => {
    const ref = await repo.findBooking(tx, { bookingId, code });
    if (!ref || (action === A.CANCEL && ref.user_id !== actor.id)) throw missing();
    await lockSpaces(tx, [ref.space_id]);
    await lockSeats(tx, [ref.seat_id]);
    // TV7 already holds owner and booking locks. Never acquire a new admin lock after those.
    const users = actor && action !== A.CANCEL_BY_MAINTENANCE ? [ref.user_id, actor.id] : [ref.user_id];
    await lockUsers(tx, users);
    await lockBookings(tx, [ref.id]);
    if (actor) await verifyUser(tx, actor);
    const row = await repo.findBooking(tx, { bookingId: ref.id });
    if (!row || (action === A.CANCEL && row.user_id !== actor.id)) throw missing();
    const now = clock(options);
    const due = dueAction(row, now);
    const effective = !rule.system && due ? due : action;
    const status = nextStatus(row, effective, now);
    const booking = await repo.saveTransition(tx, row, {
      status, now,
      reason: effective === A.REJECT || effective === A.CANCEL || effective === A.CANCEL_BY_MAINTENANCE
        ? reason?.trim() ?? null : null,
      checkedInAt: effective === A.CHECK_IN ? now : null,
      checkedOutAt: effective === A.COMPLETE ? row.end_at : effective === A.CHECK_OUT ? now : null,
    });
    return { booking, autoClosed: effective !== action };
  });
  // Commit the due transition before reporting a late action. A caller-owned tx controls its own rollback.
  if (result.autoClosed) throw invalidState();
  return result.booking;
}

async function syncPass(options) {
  const counts = { expired: 0, noShow: 0, completed: 0 };
  const now = clock(options);
  for (const row of await repo.dueCandidates(getPool(), now)) {
    const action = dueAction(row, now);
    if (!action) continue;
    try {
      await transitionBooking({ bookingId: row.id, action }, null, options);
      if (action === A.EXPIRE) counts.expired++;
      else if (action === A.NO_SHOW) counts.noShow++;
      else counts.completed++;
    } catch (error) {
      // A concurrent action or another server may have closed this row first.
      if (!(error instanceof AppError && error.code === 'INVALID_STATE')) throw error;
    }
  }
  return counts;
}

let lastSync = Promise.resolve();
export function syncDueBookings({ now } = {}) {
  const pass = lastSync.then(() => syncPass({ now }));
  lastSync = pass.catch(() => {});
  return pass;
}
export async function relocateBooking({ bookingId, newSeatId, expectedVersion }, actor, options = {}) {
  requireActor(actor, ROLE.ADMIN);
  if (!options.tx) throw new AppError(400, 'INVALID_INPUT', 'Cần giao dịch điều phối bảo trì.');
  if (!Number.isInteger(bookingId) || bookingId < 1 || !Number.isInteger(newSeatId) || newSeatId < 1) {
    throw new AppError(400, 'INVALID_INPUT', 'ID đơn hoặc ID ghế mới không hợp lệ.');
  }
  const tx = options.tx;
  const row = await repo.findBooking(tx, { bookingId });
  if (!row) throw missing();
  const now = clock(options);
  if (row.status !== 'PENDING' && row.status !== 'CONFIRMED') throw invalidState();
  if (now >= row.start_at || dueAction(row, now) !== null) throw invalidState();
  if (expectedVersion != null && row.version != null && row.version !== expectedVersion) {
    throw new AppError(409, 'IMPACT_CHANGED', 'Đơn đặt chỗ đã thay đổi, hãy xem trước lại.');
  }
  if (row.seat_id === newSeatId) {
    throw new AppError(400, 'INVALID_INPUT', 'Ghế mới trùng với ghế hiện tại.');
  }
  try {
    return await repo.saveSeatRelocation(tx, row, { newSeatId, now });
  } catch (error) {
    if (error.code === '23505' && error.constraint === 'bookings_active_seat_slot') throw seatConflict();
    throw error;
  }
}
