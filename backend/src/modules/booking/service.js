import { BOOKING_ACTION as A, ROLE } from '../../../../contracts/domain.js';
import { clock, conflict as studentConflict, verifyUser, readRange, studentIssue, reserve } from './inventory.js';
import { allocateLocked, afterRelease, syncWaitlists } from '../waitlist/service.js';
import { getPool, withTransaction } from '../../config/database.js';
import { AppError } from '../../http/respond.js';
import { lockSpaces, lockSeats, lockUsers, lockBookings } from './locks.js';
import { checkDate, dueAction, invalidState, missing, nextStatus, requireActor, validateCommand } from './rules.js';
import * as repo from './repository.js';

const inTransaction = (tx, work) => tx ? work(tx) : withTransaction(work);
const seatConflict = () => new AppError(409, 'SEAT_UNAVAILABLE', 'Ghế này vừa được đặt. Hãy chọn ghế khác.');

/** Only the authenticated actor supplies user identity. options.tx and options.now are internal. */
export async function createBooking({ seatId, slotId, date, slotCount }, actor, options = {}) {
  requireActor(actor, ROLE.STUDENT);
  try {
    const outcome = await inTransaction(options.tx, async tx => {
      const spaceId = await repo.seatSpace(tx, seatId);
      await allocateLocked(tx, spaceId, { seatId, userId:actor.id }, options);
      await verifyUser(tx, actor);
      const now = clock(options);
      const range = await readRange(tx, { spaceId, slotId, date, slotCount }, now);
      const [seat] = await repo.readSeats(tx, {
        spaceId, seatId, startAt:range.start, endAt:range.end, userId:actor.id, now,
      });
      // Preserve earlier FIFO allocations on a conflict with this request.
      if (!seat || seat.reason === 'INACTIVE') throw new AppError(404, 'NOT_FOUND', 'Ghế không còn hoạt động.');
      if (seat.reason === 'PAST') throw new AppError(400, 'INVALID_TIME', 'Khung giờ đã bắt đầu.');
      if (seat.reason === 'MAINTENANCE') return new AppError(409, 'MAINTENANCE_BLOCKED', 'Ghế đang bảo trì.');
      if (seat.reason === 'STUDENT_SLOT_CONFLICT') return studentConflict();
      if (seat.reason === 'BOOKED') return seatConflict();
      const problem = await studentIssue(tx, actor.id, range.start, range.end);
      if (problem) return problem;
      const created = clock(options);
      if (range.start <= created) throw new AppError(400, 'INVALID_TIME', 'Khung giờ đã bắt đầu.');
      return reserve(tx, { ...range, seatId, userId:actor.id, now:created });
    });
    if (outcome instanceof AppError) throw outcome;
    return outcome;
  } catch (error) {
    if (error.code === '23505') {
      if (['slots_active_seat','bookings_active_seat_slot'].includes(error.constraint)) throw seatConflict();
      if (['slots_active_user','bookings_active_user_slot'].includes(error.constraint)) throw studentConflict();
    }
    throw error;
  }
}

export async function getAvailability({ spaceId, slotId, date, slotCount }, actor, options = {}) {
  requireActor(actor, ROLE.STUDENT);
  checkDate(date, clock(options));
  if (!options.tx && !options.alreadySynced) await syncDueBookings(options);
  return inTransaction(options.tx, async tx => {
    await lockSpaces(tx, [spaceId]);
    await verifyUser(tx, actor);
    const now = clock(options);
    const range = await readRange(tx, { spaceId, slotId, date, slotCount }, now);
    const slot = { startAt:range.start.toISOString(), endAt:range.end.toISOString() };
    const seats = await repo.readSeats(tx, { spaceId, ...slot, userId: actor.id, now });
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
  if (!options.tx && !options.deferQueue && ['CANCELLED','REJECTED','COMPLETED','NO_SHOW','EXPIRED'].includes(result.booking.status))
    await afterRelease(options);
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
      await transitionBooking({ bookingId: row.id, action }, null, { ...options, deferQueue:true });
      if (action === A.EXPIRE) counts.expired++;
      else if (action === A.NO_SHOW) counts.noShow++;
      else counts.completed++;
    } catch (error) {
      // A concurrent action or another server may have closed this row first.
      if (!(error instanceof AppError && error.code === 'INVALID_STATE')) throw error;
    }
  }
  await syncWaitlists(options);
  return counts;
}

let lastSync = Promise.resolve();
export function syncDueBookings({ now } = {}) {
  const pass = lastSync.then(() => syncPass({ now }));
  lastSync = pass.catch(() => {});
  return pass;
}
