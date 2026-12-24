import { afterRelease, revokeForMaintenance } from '../waitlist/service.js';
import { AppError } from '../../http/respond.js';
import { withTransaction } from '../../config/database.js';
import { BOOKING_ACTION, BOOKING_STATUS, CONFIG } from '../../../../contracts/domain.js';
import { lockBookings, lockSeats, lockSpaces, lockUsers } from '../booking/locks.js';
import { transitionBooking } from '../booking/service.js';
import { createMaintenanceRepository, defaultDb } from './maintenance.repository.js';

/** TV7 — OperationsService: preview / block / release bảo trì (BR07–08, contracts/booking-service.md mục 4).
 * - Preview không khóa, không ghi DB.
 * - Create: một transaction; khóa space → seat → user → booking (ID tăng); tính lại affected sau khóa;
 *   lệch expectedAffectedBookingIds → 409 IMPACT_CHANGED; hủy đơn qua TV4 transitionBooking(CANCEL_BY_MAINTENANCE, {tx}).
 *   Không bao giờ UPDATE bookings.status tại đây.
 * - Release chỉ đổi active=false/released_at; không phục hồi đơn đã hủy.
 * Thời gian hợp lệ giống đặt chỗ: ngày local hôm nay..+7, start > now (nên không có đơn đến hạn cần sync trước).
 */
const TZ = CONFIG.TIME_ZONE;
const HOLDING_AFFECTED = new Set([BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED]);
export const BLOCKING_REASON = Object.freeze({ MAINTENANCE_BLOCKED: 'MAINTENANCE_BLOCKED', RESOURCE_IN_USE: 'RESOURCE_IN_USE' });

const localDate = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
const addDays = (date, days) => {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const sortedIds = (ids) => [...new Set(ids)].sort((a, b) => a - b);
const sameIds = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);

function requireText(value, field) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw new AppError(400, 'INVALID_INPUT', 'Dữ liệu không hợp lệ', { issues: [{ field, message: 'Không được để trống' }] });
  return text;
}

/** Kiểm ghế/slot/khung giờ; trả {startAt,endAt}. Gọi lại sau khi khóa với clock server mới. */
function checkContext(ctx, { date }, now) {
  if (!ctx) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy ghế');
  if (!ctx.slotFound || ctx.slotSpaceId !== ctx.spaceId || !ctx.slotActive || !ctx.slotInHours) {
    throw new AppError(400, 'INVALID_SLOT', 'Khung giờ không thuộc không gian của ghế hoặc đã ngừng hoạt động');
  }
  const today = localDate(now);
  if (date < today || date > addDays(today, CONFIG.MAX_BOOK_AHEAD_DAYS) || ctx.startAt.getTime() <= now.getTime()) {
    throw new AppError(400, 'OUTSIDE_BOOKING_WINDOW', 'Chỉ đặt bảo trì cho khung giờ chưa bắt đầu, từ hôm nay đến 7 ngày tới');
  }
  return { startAt: ctx.startAt, endAt: ctx.endAt };
}

/** Tách đơn giữ chỗ thành affected (PENDING/CONFIRMED, sẽ bị hủy) và inUse (chặn bảo trì). */
function splitHolding(bookings) {
  return {
    affected: bookings.filter((b) => HOLDING_AFFECTED.has(b.status)),
    inUse: bookings.filter((b) => b.status === BOOKING_STATUS.IN_USE),
  };
}

/**
 * @param {object} [deps] inject để test; mặc định dùng DB, khóa và BookingService thật.
 */
export function createOperationsService({
  repo = createMaintenanceRepository(),
  db = defaultDb,
  withTx = withTransaction,
  locks = { lockSpaces, lockSeats, lockUsers, lockBookings },
  transition = transitionBooking,
  dispatch = afterRelease,
  clock = () => new Date(),
} = {}) {
  return {
    /** GET /admin/maintenance/impact — không khóa, không ghi. */
    async previewMaintenance({ seatId, slotId, date }, _actor, options = {}) {
      const ctx = await repo.findContext(db, { seatId, slotId, date });
      const { startAt } = checkContext(ctx, { date }, options.now ?? clock());
      const block = await repo.findActiveBlock(db, { seatId, startAt });
      const { affected, inUse } = splitHolding(await repo.findHoldingBookings(db, { seatId, startAt }));
      const blockingReason = block ? BLOCKING_REASON.MAINTENANCE_BLOCKED : inUse.length ? BLOCKING_REASON.RESOURCE_IN_USE : null;
      return {
        allowed: blockingReason === null,
        blockingReason,
        seatId,
        slotId,
        date,
        affectedBookingIds: affected.map((b) => b.id),
        affectedBookings: affected,
      };
    },

    /** POST /admin/maintenance — block + hủy đơn ảnh hưởng nguyên tử. */
    async createMaintenance(input, actor, options = {}) {
      const { seatId, slotId, date } = input;
      const reason = requireText(input.reason, 'body/reason');
      const expected = sortedIds(input.expectedAffectedBookingIds);
      const result = await withTx(async (tx) => {
        // 1. Đọc sơ bộ (chưa khóa) để biết space; 2. khóa space → seat; 3. đọc lại + kiểm giờ bằng clock sau khóa.
        const pre = await repo.findContext(tx, { seatId, slotId, date });
        if (!pre) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy ghế');
        await locks.lockSpaces(tx, [pre.spaceId]);
        await locks.lockSeats(tx, [seatId]);
        const ctx = await repo.findContext(tx, { seatId, slotId, date });
        const { startAt, endAt } = checkContext(ctx, { date }, options.now ?? clock());

        if (await repo.findActiveBlock(tx, { seatId, startAt })) {
          throw new AppError(409, 'MAINTENANCE_BLOCKED', 'Ghế đã có bảo trì trong khung giờ này');
        }
        const { affected, inUse } = splitHolding(await repo.findHoldingBookings(tx, { seatId, startAt }));
        if (inUse.length) throw new AppError(409, 'RESOURCE_IN_USE', 'Ghế đang được sử dụng trong khung giờ này');
        const actual = sortedIds(affected.map((b) => b.id));
        if (!sameIds(actual, expected)) {
          throw new AppError(409, 'IMPACT_CHANGED', 'Danh sách đơn bị ảnh hưởng đã thay đổi, hãy xem trước lại', { affectedBookingIds: actual });
        }

        // 4. Khóa user → booking theo ID tăng, hủy từng đơn qua TV4 trong cùng tx, rồi tạo block.
        // The block's created_by FK also takes a user lock. Acquire it in the same order.
        const held = await repo.heldAt(tx, seatId, startAt);
        await locks.lockUsers(tx, [actor.id, ...affected.map((b) => b.userId), ...held.map(w => w.user_id)]);
        await locks.lockBookings(tx, actual);
        checkContext(ctx, { date }, options.now ?? clock());
        await revokeForMaintenance(tx, held, options.now ?? clock());
        for (const bookingId of actual) {
          await transition({ bookingId, action: BOOKING_ACTION.CANCEL_BY_MAINTENANCE, reason }, actor, { tx, now: options.now });
        }
        try {
          const block = await repo.insertBlock(tx, { seatId, startAt, endAt, reason, createdBy: actor.id });
          return { block, cancelledBookingIds: actual };
        } catch (error) {
          // Phòng thủ: partial unique index maintenance_active_seat_slot.
          if (error?.code === '23505') throw new AppError(409, 'MAINTENANCE_BLOCKED', 'Ghế đã có bảo trì trong khung giờ này');
          throw error;
        }
      });
      await dispatch(options);
      return result;
    },

    /** PATCH /admin/maintenance/{id}/release — không phục hồi đơn; gỡ lặp → 409. */
    async releaseMaintenance(blockId, _actor) {
      const block = await withTx(async tx => {
        const target = await repo.blockTarget(tx, blockId);
        if (!target) return null;
        await locks.lockSpaces(tx, [target.space_id]);
        await locks.lockSeats(tx, [target.seat_id]);
        return repo.releaseActive(tx, blockId);
      });
      if (block) {
        await dispatch();
        return block;
      }
      if (await repo.exists(db, blockId)) throw new AppError(409, 'INVALID_STATE', 'Bảo trì đã được gỡ');
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bảo trì');
    },

    /** GET /admin/maintenance */
    async listMaintenance({ page, limit, from, to, seatId, active }) {
      if (from && to && from > to) {
        throw new AppError(400, 'INVALID_INPUT', 'Dữ liệu không hợp lệ', { issues: [{ field: 'query/to', message: 'Ngày kết thúc phải sau ngày bắt đầu' }] });
      }
      const { items, total } = await repo.list(db, { page, limit, from, to, seatId, active });
      return { items, meta: { page, limit, total } };
    },
  };
}

// Interface theo contracts/booking-service.md (TV7 sở hữu 3 hàm maintenance).
const defaultService = createOperationsService();
export const previewMaintenance = (input, actor, options) => defaultService.previewMaintenance(input, actor, options);
export const createMaintenance = (input, actor, options) => defaultService.createMaintenance(input, actor, options);
export const releaseMaintenance = (blockId, actor) => defaultService.releaseMaintenance(blockId, actor);
