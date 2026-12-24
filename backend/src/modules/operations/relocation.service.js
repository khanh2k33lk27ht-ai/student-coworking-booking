import { createHash, randomUUID } from 'node:crypto';
import { AppError } from '../../http/respond.js';
import { withTransaction } from '../../config/database.js';
import { BOOKING_ACTION, BOOKING_STATUS, CONFIG } from '../../../../contracts/domain.js';
import { lockBookings, lockSeats, lockSpaces, lockUsers } from '../booking/locks.js';
import { relocateBooking, transitionBooking } from '../booking/service.js';
import { createRelocationRepository, defaultDb, makeEventKey } from './relocation.repository.js';

const TZ = CONFIG.TIME_ZONE;
const localDate = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
const addDays = (date, days) => {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const sortedUnique = (arr) => [...new Set(arr)].sort((a, b) => a - b);

function computeToken(payload) {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 24);
}

async function buildPlan(db, repo, { scopeType, targetIds, date, slotIds }, now) {
  const targets = await repo.resolveTargetSeatIds(db, scopeType, sortedUnique(targetIds));
  if (!targets.length) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy ghế hoặc bàn mục tiêu');
  const inactive = targets.find((t) => !t.active);
  if (inactive) throw new AppError(400, 'INVALID_INPUT', 'Tài nguyên mục tiêu đã ngừng hoạt động');
  const spaceIds = sortedUnique(targets.map((t) => t.space_id));
  if (spaceIds.length !== 1) throw new AppError(400, 'INVALID_INPUT', 'Các mục tiêu phải thuộc cùng một không gian');
  const spaceId = spaceIds[0];

  const slots = await repo.findSlots(db, spaceId, sortedUnique(slotIds));
  if (slots.length !== sortedUnique(slotIds).length) {
    throw new AppError(400, 'INVALID_SLOT', 'Khung giờ không hợp lệ cho không gian này');
  }
  for (const s of slots) {
    if (!s.is_active || !s.in_hours) throw new AppError(400, 'INVALID_SLOT', 'Khung giờ ngừng hoạt động hoặc ngoài giờ mở cửa');
  }

  const today = localDate(now);
  if (date < today || date > addDays(today, CONFIG.MAX_BOOK_AHEAD_DAYS)) {
    throw new AppError(400, 'OUTSIDE_BOOKING_WINDOW', 'Chỉ điều phối trong 7 ngày tới');
  }

  const targetSeatIds = targets.map((t) => t.id);
  const usedSeatsBySlot = new Map();
  const plan = [];
  let blockingReason = null;

  for (const slot of slots) {
    const win = await repo.slotWindow(db, date, slot.id);
    if (!win || win.startAt.getTime() <= now.getTime()) {
      throw new AppError(400, 'OUTSIDE_BOOKING_WINDOW', 'Khung giờ đã bắt đầu');
    }
    const activeBlocks = await repo.findActiveBlocksForSeatsAt(db, targetSeatIds, win.startAt);
    if (activeBlocks.length) blockingReason = 'MAINTENANCE_BLOCKED';

    const holdings = await repo.findHoldingBookingsForSeatsAt(db, targetSeatIds, win.startAt);
    const inUse = holdings.filter((b) => b.status === BOOKING_STATUS.IN_USE);
    if (inUse.length) blockingReason = 'RESOURCE_IN_USE';

    const affected = holdings.filter((b) => b.status === BOOKING_STATUS.PENDING || b.status === BOOKING_STATUS.CONFIRMED);
    const taken = usedSeatsBySlot.get(slot.id) ?? new Set(targetSeatIds);
    usedSeatsBySlot.set(slot.id, taken);

    for (const b of affected) {
      const candidates = await repo.findCandidateSeats(db, {
        spaceId,
        startAt: win.startAt,
        excludeSeatIds: [...taken],
        userId: b.user_id,
      });
      const sameDesk = candidates.find((c) => c.desk_id === b.desk_id);
      const chosen = sameDesk ?? candidates[0] ?? null;
      if (chosen) {
        taken.add(chosen.id);
        plan.push({
          bookingId: b.id, bookingCode: b.code, version: b.version ?? 1, status: b.status,
          userId: b.user_id, slotId: slot.id,
          oldSeatId: b.seat_id, oldSeatCode: b.seat_code, oldDeskCode: b.desk_code,
          action: 'RELOCATE', proposedSeatId: chosen.id, proposedSeatCode: chosen.seat_code,
          proposedDeskCode: chosen.desk_code, priority: sameDesk ? 'SAME_DESK' : 'SAME_SPACE',
        });
      } else {
        plan.push({
          bookingId: b.id, bookingCode: b.code, version: b.version ?? 1, status: b.status,
          userId: b.user_id, slotId: slot.id,
          oldSeatId: b.seat_id, oldSeatCode: b.seat_code, oldDeskCode: b.desk_code,
          action: 'CANCEL', proposedSeatId: null, proposedSeatCode: null,
          proposedDeskCode: null, priority: null,
        });
      }
    }
  }

  const relocateCount = plan.filter((p) => p.action === 'RELOCATE').length;
  const cancelCount = plan.filter((p) => p.action === 'CANCEL').length;
  const tokenPayload = plan.map((p) => [p.bookingId, p.version, p.action, p.proposedSeatId]);
  return {
    spaceId, targets, slots, blockingReason,
    preview: {
      allowed: blockingReason === null,
      blockingReason,
      previewToken: computeToken(tokenPayload),
      affectedBookings: plan,
      summary: { totalAffected: plan.length, relocateCount, cancelCount },
    },
  };
}

export function createRelocationService({
  repo = createRelocationRepository(),
  db = defaultDb,
  withTx = withTransaction,
  locks = { lockSpaces, lockSeats, lockUsers, lockBookings },
  relocate = relocateBooking,
  transition = transitionBooking,
  clock = () => new Date(),
} = {}) {
  return {
    async previewRelocation(input, _actor, options = {}) {
      const now = options.now ?? clock();
      const { preview } = await buildPlan(db, repo, input, now);
      return preview;
    },

    async confirmRelocation(input, actor, options = {}) {
      const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
      if (!reason) throw new AppError(400, 'INVALID_INPUT', 'Lý do không được để trống');
      const now = options.now ?? clock();
      const operationId = randomUUID();

      return withTx(async (tx) => {
        const planData = await buildPlan(tx, repo, input, now);
        if (!planData.preview.allowed) {
          throw new AppError(409, planData.blockingReason, 'Không thể bảo trì do xung đột tài nguyên');
        }
        if (input.previewToken !== planData.preview.previewToken) {
          throw new AppError(409, 'IMPACT_CHANGED', 'Danh sách đơn bị ảnh hưởng đã thay đổi, hãy xem trước lại');
        }

        const decisionsMap = new Map((input.decisions ?? []).map((d) => [d.bookingId, d]));
        const finalItems = planData.preview.affectedBookings.map((item) => {
          const d = decisionsMap.get(item.bookingId);
          if (!d) return item;
          if (d.version !== item.version) {
            throw new AppError(409, 'IMPACT_CHANGED', 'Phiên bản đơn đã thay đổi, hãy xem trước lại');
          }
          return { ...item, action: d.action, proposedSeatId: d.action === 'RELOCATE' ? d.newSeatId : null };
        });

        const cancels = finalItems.filter((i) => i.action === 'CANCEL');
        if (cancels.length > 0 && !input.confirmCancellations) {
          throw new AppError(409, 'IMPACT_CHANGED', 'Cần xác nhận hủy các đơn không còn ghế thay thế');
        }

        const seatIdsToLock = sortedUnique([
          ...planData.targets.map((t) => t.id),
          ...finalItems.map((i) => i.oldSeatId),
          ...finalItems.map((i) => i.proposedSeatId).filter(Boolean),
        ]);
        const userIdsToLock = sortedUnique([actor.id, ...finalItems.map((i) => i.userId)]);
        const bookingIdsToLock = sortedUnique(finalItems.map((i) => i.bookingId));

        await locks.lockSpaces(tx, [planData.spaceId]);
        await locks.lockSeats(tx, seatIdsToLock);
        await locks.lockUsers(tx, userIdsToLock);
        await locks.lockBookings(tx, bookingIdsToLock);

        const blocks = [];
        const blockBySlot = new Map();
        for (const slot of planData.slots) {
          const win = await repo.slotWindow(tx, input.date, slot.id);
          for (const target of planData.targets) {
            const block = await repo.insertBlockWithOperation(tx, {
              seatId: target.id, startAt: win.startAt, endAt: win.endAt, reason, createdBy: actor.id, operationId,
            });
            blocks.push(block);
            blockBySlot.set(`${target.id}:${slot.id}`, block.id);
          }
        }

        const relocations = [];
        const cancelledBookingIds = [];

        for (const item of finalItems) {
          const oldSnap = { seatId: item.oldSeatId, status: item.status, version: item.version };
          if (item.action === 'RELOCATE') {
            const updated = await relocate(
              { bookingId: item.bookingId, newSeatId: item.proposedSeatId, expectedVersion: item.version },
              actor,
              { tx, now: () => now },
            );
            const rec = await repo.insertRelocationRecord(tx, {
              operationId,
              maintenanceBlockId: blockBySlot.get(`${item.oldSeatId}:${item.slotId}`) ?? null,
              bookingId: item.bookingId,
              oldSeatId: item.oldSeatId,
              newSeatId: item.proposedSeatId,
              reason,
              actorId: actor.id,
            });
            relocations.push(rec);
            await repo.insertBookingHistory(tx, {
              bookingId: item.bookingId, actorId: actor.id, action: 'RELOCATED_BY_MAINTENANCE',
              oldSnapshot: oldSnap, newSnapshot: { seatId: updated.seatId, status: updated.status, version: updated.version }, reason,
            });
            await repo.insertNotification(tx, {
              userId: item.userId, type: 'BOOKING_RELOCATED', bookingId: item.bookingId,
              message: `Đơn ${item.bookingCode} đã được chuyển sang ghế ${updated.seatCode} do bảo trì: ${reason}`,
              eventKey: makeEventKey(['RELOCATE', operationId, item.bookingId]),
            });
          } else {
            const updated = await transition(
              { bookingId: item.bookingId, action: BOOKING_ACTION.CANCEL_BY_MAINTENANCE, reason },
              actor,
              { tx, now: () => now },
            );
            cancelledBookingIds.push(item.bookingId);
            await repo.insertBookingHistory(tx, {
              bookingId: item.bookingId, actorId: actor.id, action: 'CANCELLED_BY_MAINTENANCE',
              oldSnapshot: oldSnap, newSnapshot: { seatId: updated.seatId, status: updated.status }, reason,
            });
            await repo.insertNotification(tx, {
              userId: item.userId, type: 'BOOKING_CANCELLED_MAINTENANCE', bookingId: item.bookingId,
              message: `Đơn ${item.bookingCode} đã bị hủy do bảo trì: ${reason}`,
              eventKey: makeEventKey(['CANCEL', operationId, item.bookingId]),
            });
          }
        }

        return { operationId, blocks, relocations, cancelledBookingIds };
      });
    },

    async listRelocations(blockId) {
      if (await repo.blockExists(db, blockId)) return repo.listRelocationsByBlock(db, blockId);
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bảo trì');
    },

    async listNotifications(actor, { page, limit }) {
      const { items, total } = await repo.listNotifications(db, actor.id, { page, limit });
      return { items, meta: { page, limit, total } };
    },

    async markNotificationRead(id, actor) {
      const item = await repo.markNotificationRead(db, id, actor.id);
      if (!item) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy thông báo');
      return item;
    },

    async getReservationHistory(bookingId, actor) {
      const rows = await repo.getReservationHistory(db, bookingId, actor);
      if (!rows) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy đơn đặt chỗ');
      return rows;
    },
  };
}