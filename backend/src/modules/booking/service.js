import { BOOKING_ACTION as A, CONFIG, ROLE } from '../../../../contracts/domain.js';
import { getPool, withTransaction } from '../../config/database.js';
import { AppError } from '../../http/respond.js';
import { lockSpaces, lockSeats, lockUsers, lockBookings } from './locks.js';
import { checkDate, dueAction, invalidSlot, invalidState, missing, nextStatus, requireActor, validateCommand } from './rules.js';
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

const localDay = new Intl.DateTimeFormat('sv-SE', { timeZone: CONFIG.TIME_ZONE });

function editable(row, actor, now, extending = false) {
  if (!row || row.user_id !== actor.id) throw missing();
  if (extending ? row.status !== 'IN_USE' || now >= row.end_at || now < row.start_at
    : !['PENDING', 'CONFIRMED'].includes(row.status) || now >= row.start_at) throw invalidState();
}

export const createBooking = (input, actor, options = {}) =>
  reserve('CREATE', null, input, actor, options);
export const rescheduleReservation = (id, input, actor, options = {}) =>
  reserve('RESCHEDULE', id, input, actor, options);
export const extendReservation = (id, input, actor, options = {}) =>
  reserve('EXTEND', id, input, actor, options);

async function reserve(action, id, input, actor, options) {
  requireActor(actor, ROLE.STUDENT);
  if (action !== 'CREATE' && (!Number.isInteger(id) || id < 1)) throw missing();
  const extending = action === 'EXTEND';
  const hours = input.hours ?? 1;
  try {
    return await inTransaction(options.tx, async tx => {
      const ref = id && await repo.findBooking(tx, { bookingId: id });
      if (id && ref?.user_id !== actor.id) throw missing();
      const seatId = extending ? ref.seat_id : input.seatId;
      const spaceId = await repo.seatSpace(tx, seatId);
      await lockSpaces(tx, ref ? [spaceId, ref.space_id] : [spaceId]);
      await lockSeats(tx, ref ? [seatId, ref.seat_id] : [seatId]);
      await lockUsers(tx, [actor.id]);
      if (id) await lockBookings(tx, [id]);
      await verifyUser(tx, actor);
      const row = id && await repo.findBooking(tx, { bookingId: id });
      const now = clock(options);
      if (id) {
        editable(row, actor, now, extending);
        if (row.seat_id !== ref.seat_id || +row.updated_at !== +ref.updated_at) throw invalidState();
        if (extending && row.slots.length + hours > CONFIG.MAX_SESSION_HOURS) throw invalidSlot();
      }
      const date = extending ? localDay.format(row.start_at) : input.date;
      checkDate(date, now);
      const slots = await repo.readRange(tx, { spaceId, date, hours, slotId: input.slotId,
        after: extending ? row.end_at : null });
      const excludeId = extending ? null : id;
      for (const { startAt } of slots) {
        const [seat] = await repo.readSeats(tx, { spaceId, seatId, startAt, userId: actor.id, now, excludeId });
        if (!seat || seat.reason === 'INACTIVE') throw new AppError(404, 'NOT_FOUND', 'Ghế không còn hoạt động.');
        if (seat.reason === 'PAST') throw new AppError(400, 'INVALID_TIME', 'Khung giờ đã bắt đầu.');
        if (seat.reason === 'MAINTENANCE') throw new AppError(409, 'MAINTENANCE_BLOCKED', 'Ghế đang bảo trì.');
        if (seat.reason === 'STUDENT_SLOT_CONFLICT') throw studentConflict();
        if (!seat.available) throw seatConflict();
      }
      if (await repo.usedHours(tx, actor.id, date, excludeId) + hours > CONFIG.MAX_DAILY_HOURS)
        throw new AppError(409, 'DAILY_LIMIT', 'Vượt hạn mức ' + CONFIG.MAX_DAILY_HOURS + ' giờ trong ngày.');
      if (extending && await repo.waitingPriority(tx, row, slots, now))
        throw new AppError(409, 'WAITLIST_PRIORITY', 'Khung giờ này được ưu tiên cho người đang chờ.');
      const before = row && repo.toBooking(row);
      let first = before;
      if (!id) first = await repo.insertBooking(tx, { seatId, userId: actor.id, ...slots.shift(), now });
      else if (!extending) first = await repo.moveFirstSlot(tx, id, seatId, slots.shift(), now);
      const booking = await repo.appendSlots(tx, first, slots, now);
      await repo.recordChange(tx, actor, action, before, booking, now);
      return booking;
    });
  } catch (error) {
    if (error.code === '23505') {
      if (error.constraint === 'bookings_active_seat_slot') throw seatConflict();
      if (error.constraint === 'bookings_active_user_slot') throw studentConflict();
    }
    throw error;
  }
}

export async function getAvailability({ spaceId, slotId, date, hours = 1, excludeId }, actor, options = {}) {
  requireActor(actor, ROLE.STUDENT);
  checkDate(date, clock(options));
  if (!options.tx && !options.alreadySynced) await syncDueBookings(options);
  return inTransaction(options.tx, async tx => {
    await lockSpaces(tx, [spaceId]);
    await verifyUser(tx, actor);
    const now = clock(options);
    checkDate(date, now);
    if (excludeId) editable(await repo.findBooking(tx, { bookingId: excludeId }), actor, now);
    const slots = await repo.readRange(tx, { spaceId, slotId, date, hours });
    const usedHours = await repo.usedHours(tx, actor.id, date, excludeId);
    const bySeat = new Map();
    for (const { startAt } of slots) {
      const seats = await repo.readSeats(tx, { spaceId, startAt, userId: actor.id, now, excludeId });
      for (const seat of seats) {
        if (bySeat.get(seat.seatId)?.available !== false) bySeat.set(seat.seatId, seat);
      }
    }
    return { spaceId, slotId, date, usedHours, startAt: slots[0].startAt,
      endAt: slots.at(-1).endAt, seats: [...bySeat.values()] };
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
    if (row.seat_id !== ref.seat_id || +row.start_at !== +ref.start_at || +row.end_at !== +ref.end_at) throw invalidState();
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
    await repo.recordChange(tx, actor, effective, repo.toBooking(row), booking, now);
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
