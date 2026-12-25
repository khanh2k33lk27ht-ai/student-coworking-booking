import { BOOKING_ACTION as A, CONFIG, ROLE } from '../../../../contracts/domain.js';
import { getPool, withTransaction } from '../../config/database.js';
import { AppError } from '../../http/respond.js';
import { lockSpaces, lockSeats, lockUsers, lockBookings } from './locks.js';
import { addDays, checkDate, dueAction, invalidState, localDate, missing, nextStatus, requireActor, validateCommand } from './rules.js';
import * as repo from './repository.js';

const inTransaction = (tx, work) => tx ? work(tx) : withTransaction(work);
const seatConflict = () => new AppError(409, 'SEAT_UNAVAILABLE', 'Ghế này vừa được đặt. Hãy chọn ghế khác.');
const studentConflict = () => new AppError(409, 'STUDENT_SLOT_CONFLICT', 'Bạn đã có đơn trong khung giờ này.');
const clock = options => options.now ?? new Date();

/** Daily quota DTO. One booking is one slot of CONFIG.SLOT_MINUTES. */
export function quotaDto(date, usedSlots) {
  const limitSlots = CONFIG.MAX_DAILY_BOOKING_SLOTS;
  return { date, limitSlots, usedSlots, remainingSlots: Math.max(0, limitSlots - usedSlots), slotMinutes: CONFIG.SLOT_MINUTES };
}
const dailyLimit = quota => new AppError(409, 'DAILY_BOOKING_LIMIT_EXCEEDED',
  'Bạn đã đặt đủ ' + quota.limitSlots * quota.slotMinutes / 60 + ' giờ trong ngày ' + quota.date.split('-').reverse().join('/')
  + '. Hủy một đơn chưa bắt đầu hoặc chọn ngày khác.', { quota });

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
      // BR-Q1: counted after the user lock, so concurrent requests by one student see each other.
      const used = (await repo.countDailyUsage(tx, { userId: actor.id, from: date, to: date, now })).get(date) ?? 0;
      if (used >= CONFIG.MAX_DAILY_BOOKING_SLOTS) throw dailyLimit(quotaDto(date, used));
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

/** Daily quota of the actor for one local date (default: today, Asia/Ho_Chi_Minh). */
export async function getDailyQuota({ date } = {}, actor, options = {}) {
  requireActor(actor, ROLE.STUDENT);
  const day = date ?? localDate(clock(options));
  checkDate(day, clock(options));
  if (!options.tx && !options.alreadySynced) await syncDueBookings(options);
  const db = options.tx ?? getPool();
  await verifyUser(db, actor);
  const used = await repo.countDailyUsage(db, { userId: actor.id, from: day, to: day, now: clock(options) });
  return quotaDto(day, used.get(day) ?? 0);
}

/**
 * Read-only seat counts for spaces at one local date and start time, for discovery filters
 * and sorting. Same seat state as getAvailability; createBooking re-checks everything.
 */
export async function getSeatSummary({ spaceIds, date, startLocal }, actor, options = {}) {
  requireActor(actor, ROLE.STUDENT);
  checkDate(date, clock(options));
  if (!spaceIds.length) return [];
  if (!options.tx && !options.alreadySynced) await syncDueBookings(options);
  const db = options.tx ?? getPool();
  await verifyUser(db, actor);
  return repo.readSeatSummary(db, { spaceIds, from: date, to: date, startLocal, now: clock(options), userId: actor.id });
}

/**
 * Availability calendar of one space for every day of the booking window: free seats per
 * active slot, the caller's own holds and daily quota. Reference only, never locks rows.
 */
export async function getSpaceCalendar({ spaceId }, actor, options = {}) {
  requireActor(actor, ROLE.STUDENT);
  if (!options.tx && !options.alreadySynced) await syncDueBookings(options);
  const db = options.tx ?? getPool();
  await verifyUser(db, actor);
  const now = clock(options);
  const from = localDate(now);
  const to = addDays(from, CONFIG.MAX_BOOK_AHEAD_DAYS);
  const { rows: [space] } = await db.query('SELECT id FROM spaces WHERE id=$1 AND is_active', [spaceId]);
  if (!space) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy không gian học đang hoạt động.');
  const cells = await repo.readSeatSummary(db, { spaceIds: [spaceId], from, to, now, userId: actor.id });
  const usage = await repo.countDailyUsage(db, { userId: actor.id, from, to, now });
  const slots = new Map();
  const days = new Map();
  for (let i = 0; i <= CONFIG.MAX_BOOK_AHEAD_DAYS; i++) {
    const date = addDays(from, i);
    days.set(date, { date, isToday: i === 0, quota: quotaDto(date, usage.get(date) ?? 0), cells: [] });
  }
  for (const cell of cells) {
    if (!slots.has(cell.slotId)) slots.set(cell.slotId, { id: cell.slotId, startLocal: cell.startLocal, endLocal: cell.endLocal });
    days.get(cell.date).cells.push({
      slotId: cell.slotId, startAt: cell.startAt, endAt: cell.endAt,
      state: Date.parse(cell.startAt) <= +now ? 'PAST' : 'OPEN',
      availableSeats: cell.availableSeats, totalSeats: cell.totalSeats, myBooking: cell.myBooking,
    });
  }
  return {
    spaceId, from, to, today: from, slotMinutes: CONFIG.SLOT_MINUTES,
    slots: [...slots.values()].sort((a, b) => a.startLocal.localeCompare(b.startLocal)),
    days: [...days.values()],
  };
}

export async function extendBooking(bookingId, actor, options = {}) {
  requireActor(actor, ROLE.STUDENT);
  try {
    return await inTransaction(options.tx, async tx => {
      const ref = await repo.findBooking(tx, { bookingId });
      if (!ref || ref.user_id !== actor.id) throw missing();
      const { space_id: spaceId, seat_id: seatId } = ref;
      await lockSpaces(tx, [spaceId]);
      await lockSeats(tx, [seatId]);
      await lockUsers(tx, [actor.id]);
      await lockBookings(tx, [bookingId]);
      await verifyUser(tx, actor);
      const parent = await repo.findBooking(tx, { bookingId });
      const now = clock(options);
      const remaining = parent.end_at - now;
      if (parent.status !== 'IN_USE' || remaining <= 0 || now < parent.start_at) throw invalidState();
      if (remaining > CONFIG.EXTENSION_WINDOW_MINUTES * 60000)
        throw new AppError(409, 'EXTENSION_TOO_EARLY', 'Chỉ được gia hạn trong 15 phút cuối.');
      if (parent.extension_count >= CONFIG.MAX_EXTENSIONS)
        throw new AppError(409, 'EXTENSION_LIMIT', 'Phiên học đã gia hạn đủ 2 lần.');

      const date = localDate(parent.end_at);
      const { rows: [next] } = await tx.query(`
        SELECT t.id FROM time_slots t JOIN spaces sp ON sp.id=t.space_id
        WHERE t.space_id=$1 AND t.is_active AND sp.is_active
          AND t.start_local>=sp.opens_at AND t.end_local<=sp.closes_at
          AND t.start_local=($2::timestamptz AT TIME ZONE $3)::time`,
      [spaceId, parent.end_at, CONFIG.TIME_ZONE]);
      if (!next || date !== localDate(parent.start_at))
        throw new AppError(409, 'NO_NEXT_SLOT', 'Phòng không có khung giờ liền kề đang mở.');
      const slot = await repo.readSlot(tx, { spaceId, slotId: next.id, date });
      const [seat] = await repo.readSeats(tx, { spaceId, seatId, startAt: slot.startAt, userId: actor.id, now });
      if (seat?.reason === 'MAINTENANCE') throw new AppError(409, 'MAINTENANCE_BLOCKED', 'Ghế có lịch bảo trì.');
      if (seat?.reason === 'STUDENT_SLOT_CONFLICT') throw studentConflict();
      if (!seat?.available) throw new AppError(409, 'SEAT_UNAVAILABLE', 'Ghế không khả dụng hoặc đã được đặt cho giờ tiếp theo.');
      const used = (await repo.countDailyUsage(tx, { userId: actor.id, from: date, to: date, now })).get(date) ?? 0;
      const quota = quotaDto(date, used);
      if (!quota.remainingSlots) throw dailyLimit(quota);
      if (options.preview) return {
        eligible: true, bookingId, currentEndTime: slot.startAt, newEndTime: slot.endAt,
        extensionCount: parent.extension_count, remainingExtensions: CONFIG.MAX_EXTENSIONS - parent.extension_count,
        remainingDailyMinutes: quota.remainingSlots * quota.slotMinutes, extensionMinutes: quota.slotMinutes,
      };
      return repo.insertBooking(tx, { parent, seatId, userId: actor.id, slotId: next.id, ...slot, now });
    });
  } catch (error) {
    if (error.code === '23505') {
      if (error.constraint === 'bookings_active_user_slot') throw studentConflict();
      throw seatConflict();
    }
    if (options.preview && error.status === 409)
      return { eligible: false, reason: error.code, message: error.message };
    throw error;
  }
}

// The space and seat locks serialize handover, manual checkout and maintenance.
async function successor(tx, row) {
  const { rows: [link] } = await tx.query(`
    SELECT id FROM bookings WHERE extended_from_id=$1 AND user_id=$2 AND seat_id=$3
      AND start_at=$4 AND status IN ('CONFIRMED','IN_USE','COMPLETED') FOR UPDATE`,
  [row.id, row.user_id, row.seat_id, row.end_at]);
  return link && repo.findBooking(tx, { bookingId: link.id });
}

async function handover(tx, row, now, early) {
  const next = await successor(tx, row);
  if (next?.status !== 'CONFIRMED') return;
  if (early) {
    await repo.saveTransition(tx, next, { status: 'CANCELLED', now, reason: 'Trả chỗ trước giờ gia hạn' });
    return;
  }
  // A delayed sync can span the entire extension. Never charge a no-show.
  const finished = now >= next.end_at;
  await repo.saveTransition(tx, next, {
    status: finished ? 'COMPLETED' : 'IN_USE', now, checkedInAt: next.start_at,
    checkedOutAt: finished ? next.end_at : null,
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
    let row = await repo.findBooking(tx, { bookingId: ref.id });
    if (action === A.CHECK_OUT) {
      while (row?.status === 'COMPLETED') row = await successor(tx, row);
      if (!row) throw invalidState();
    }
    if (row?.extended_from_id && (action === A.CHECK_IN || action === A.NO_SHOW)) throw invalidState();
    if (!row || (action === A.CANCEL && row.user_id !== actor.id)) throw missing();
    const now = clock(options);
    if (action === A.CHECK_OUT && row.status === 'IN_USE' && now >= row.end_at) {
      const next = await successor(tx, row);
      if (next?.status === 'CONFIRMED' && now < next.end_at) {
        await repo.saveTransition(tx, row, { status: 'COMPLETED', now, checkedOutAt: row.end_at });
        row = { ...next, status: 'IN_USE', checked_in_at: next.start_at };
      }
    }
    const due = dueAction(row, now);
    const effective = !rule.system && due ? due : action;
    const status = nextStatus(row, effective, now);
    const booking = await repo.saveTransition(tx, row, {
      status, now,
      reason: effective === A.REJECT || effective === A.CANCEL || effective === A.CANCEL_BY_MAINTENANCE
        ? reason?.trim() ?? null : null,
      checkedInAt: effective === A.CHECK_IN ? now : row.checked_in_at,
      checkedOutAt: effective === A.COMPLETE ? row.end_at : effective === A.CHECK_OUT ? now : null,
    });
    if (effective === A.COMPLETE || effective === A.CHECK_OUT)
      await handover(tx, row, now, effective === A.CHECK_OUT);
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
