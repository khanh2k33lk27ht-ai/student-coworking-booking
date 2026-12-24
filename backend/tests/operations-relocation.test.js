import test from 'node:test';
import assert from 'node:assert/strict';
import { createRelocationService } from '../src/modules/operations/relocation.service.js';
import { BOOKING_ACTION, BOOKING_STATUS, ROLE } from '../../contracts/domain.js';

const admin = { id: 3, role: ROLE.ADMIN, isActive: true };
const student = { id: 1, role: ROLE.STUDENT, isActive: true };
const fixedNow = new Date('2030-01-01T00:00:00Z');
const slotStart = new Date('2030-01-02T01:00:00Z');
const slotEnd = new Date('2030-01-02T02:00:00Z');

function makeRepo(overrides = {}) {
  const calls = { blocks: [], relocations: [], history: [], notifications: [] };
  const repo = {
    async resolveTargetSeatIds() {
      return [{ id: 1, space_id: 1, desk_id: 1, code: 'G01', desk_code: 'B01', active: true }];
    },
    async findSlots() {
      return [{ id: 1, space_id: 1, start_local: '08:00', end_local: '09:00', is_active: true, in_hours: true }];
    },
    async slotWindow() {
      return { startAt: slotStart, endAt: slotEnd };
    },
    async findActiveBlocksForSeatsAt() {
      return [];
    },
    async findHoldingBookingsForSeatsAt() {
      return [];
    },
    async findCandidateSeats() {
      return [];
    },
    async insertBlockWithOperation(_db, data) {
      const block = { id: 100 + calls.blocks.length, ...data, active: true, createdAt: fixedNow.toISOString(), releasedAt: null };
      calls.blocks.push(block);
      return block;
    },
    async insertRelocationRecord(_db, data) {
      const rec = { id: 200 + calls.relocations.length, ...data, createdAt: fixedNow.toISOString() };
      calls.relocations.push(rec);
      return rec;
    },
    async insertBookingHistory(_db, data) {
      calls.history.push(data);
      return { id: 300 + calls.history.length, ...data, createdAt: fixedNow.toISOString() };
    },
    async insertNotification(_db, data) {
      calls.notifications.push(data);
      return { id: 400 + calls.notifications.length, ...data, readAt: null, createdAt: fixedNow.toISOString() };
    },
    async blockExists(_db, id) {
      return id === 100;
    },
    async listRelocationsByBlock() {
      return [{ id: 200, operationId: 'op-1', maintenanceBlockId: 100, bookingId: 10, oldSeatId: 1, newSeatId: 2, reason: 'Sửa ghế', actorId: 3, createdAt: fixedNow.toISOString() }];
    },
    async listNotifications(_db, userId) {
      return { items: [{ id: 1, userId, type: 'BOOKING_RELOCATED', bookingId: 10, message: 'Đã chuyển ghế', readAt: null, createdAt: fixedNow.toISOString() }], total: 1 };
    },
    async markNotificationRead(_db, id, userId) {
      return id === 1 ? { id, userId, type: 'BOOKING_RELOCATED', bookingId: 10, message: 'Đã chuyển ghế', readAt: fixedNow.toISOString(), createdAt: fixedNow.toISOString() } : null;
    },
    async getReservationHistory(_db, bookingId, actor) {
      return bookingId === 10 && actor.id === 1 ? [{ id: 1, bookingId: 10, actorId: 3, action: 'RELOCATED_BY_MAINTENANCE', oldSnapshot: { seatId: 1 }, newSnapshot: { seatId: 2 }, reason: 'Sửa ghế', createdAt: fixedNow.toISOString() }] : null;
    },
    ...overrides,
  };
  return { repo, calls };
}

test('NV07 preview: ưu tiên cùng bàn (SAME_DESK), hết thì cùng phòng (SAME_SPACE), hết chỗ thì CANCEL', async () => {
  const { repo } = makeRepo({
    async resolveTargetSeatIds() {
      return [
        { id: 1, space_id: 1, desk_id: 1, code: 'G01', desk_code: 'B01', active: true },
        { id: 2, space_id: 1, desk_id: 1, code: 'G02', desk_code: 'B01', active: true },
        { id: 3, space_id: 1, desk_id: 1, code: 'G03', desk_code: 'B01', active: true },
      ];
    },
    async findHoldingBookingsForSeatsAt() {
      return [
        { id: 10, code: 'BK-AAAAAAAAAA', version: 1, user_id: 1, seat_id: 1, seat_code: 'G01', desk_id: 1, desk_code: 'B01', space_id: 1, slot_id: 1, start_at: slotStart, end_at: slotEnd, status: BOOKING_STATUS.CONFIRMED },
        { id: 11, code: 'BK-BBBBBBBBBB', version: 1, user_id: 2, seat_id: 2, seat_code: 'G02', desk_id: 1, desk_code: 'B01', space_id: 1, slot_id: 1, start_at: slotStart, end_at: slotEnd, status: BOOKING_STATUS.PENDING },
        { id: 12, code: 'BK-CCCCCCCCCC', version: 1, user_id: 4, seat_id: 3, seat_code: 'G03', desk_id: 1, desk_code: 'B01', space_id: 1, slot_id: 1, start_at: slotStart, end_at: slotEnd, status: BOOKING_STATUS.PENDING },
      ];
    },
    async findCandidateSeats(_db, { excludeSeatIds }) {
      const pool = [
        { id: 4, desk_id: 1, seat_code: 'G04', desk_code: 'B01' },
        { id: 5, desk_id: 2, seat_code: 'G05', desk_code: 'B02' },
      ];
      return pool.filter((s) => !excludeSeatIds.includes(s.id));
    },
  });

  const svc = createRelocationService({ repo, clock: () => fixedNow });
  const res = await svc.previewRelocation({ scopeType: 'DESK', targetIds: [1], date: '2030-01-02', slotIds: [1], reason: 'Sửa bàn' }, admin);

  assert.equal(res.allowed, true);
  assert.equal(res.summary.totalAffected, 3);
  assert.equal(res.summary.relocateCount, 2);
  assert.equal(res.summary.cancelCount, 1);
  assert.equal(res.affectedBookings[0].priority, 'SAME_DESK');
  assert.equal(res.affectedBookings[0].proposedSeatId, 4);
  assert.equal(res.affectedBookings[1].priority, 'SAME_SPACE');
  assert.equal(res.affectedBookings[1].proposedSeatId, 5);
  assert.equal(res.affectedBookings[2].action, 'CANCEL');
  assert.equal(res.affectedBookings[2].proposedSeatId, null);
});

test('NV07 preview: có đơn IN_USE trả allowed=false và RESOURCE_IN_USE', async () => {
  const { repo } = makeRepo({
    async findHoldingBookingsForSeatsAt() {
      return [{ id: 10, code: 'BK-AAAAAAAAAA', version: 1, user_id: 1, seat_id: 1, seat_code: 'G01', desk_id: 1, desk_code: 'B01', space_id: 1, slot_id: 1, start_at: slotStart, end_at: slotEnd, status: BOOKING_STATUS.IN_USE }];
    },
  });
  const svc = createRelocationService({ repo, clock: () => fixedNow });
  const res = await svc.previewRelocation({ scopeType: 'SEAT', targetIds: [1], date: '2030-01-02', slotIds: [1], reason: 'Sửa ghế' }, admin);
  assert.equal(res.allowed, false);
  assert.equal(res.blockingReason, 'RESOURCE_IN_USE');
});

test('NV07 confirm: lệch previewToken hoặc thiếu confirmCancellations trả 409 IMPACT_CHANGED', async () => {
  const { repo } = makeRepo({
    async findHoldingBookingsForSeatsAt() {
      return [{ id: 10, code: 'BK-AAAAAAAAAA', version: 1, user_id: 1, seat_id: 1, seat_code: 'G01', desk_id: 1, desk_code: 'B01', space_id: 1, slot_id: 1, start_at: slotStart, end_at: slotEnd, status: BOOKING_STATUS.CONFIRMED }];
    },
  });
  const svc = createRelocationService({ repo, withTx: (fn) => fn({}), clock: () => fixedNow });
  const preview = await svc.previewRelocation({ scopeType: 'SEAT', targetIds: [1], date: '2030-01-02', slotIds: [1], reason: 'Sửa ghế' }, admin);

  await assert.rejects(
    svc.confirmRelocation({ scopeType: 'SEAT', targetIds: [1], date: '2030-01-02', slotIds: [1], reason: 'Sửa ghế', previewToken: 'sai-token', confirmCancellations: true, decisions: [] }, admin),
    { status: 409, code: 'IMPACT_CHANGED' },
  );
  await assert.rejects(
    svc.confirmRelocation({ scopeType: 'SEAT', targetIds: [1], date: '2030-01-02', slotIds: [1], reason: 'Sửa ghế', previewToken: preview.previewToken, confirmCancellations: false, decisions: [] }, admin),
    { status: 409, code: 'IMPACT_CHANGED' },
  );
});

test('NV07 confirm: khóa đúng thứ tự, chuyển ghế và hủy đơn nguyên tử, ghi lịch sử và thông báo', async () => {
  const lockOrder = [];
  const relocated = [];
  const cancelled = [];
  const { repo, calls } = makeRepo({
    async resolveTargetSeatIds() {
      return [
        { id: 1, space_id: 1, desk_id: 1, code: 'G01', desk_code: 'B01', active: true },
        { id: 2, space_id: 1, desk_id: 1, code: 'G02', desk_code: 'B01', active: true },
      ];
    },
    async findHoldingBookingsForSeatsAt() {
      return [
        { id: 10, code: 'BK-AAAAAAAAAA', version: 1, user_id: 1, seat_id: 1, seat_code: 'G01', desk_id: 1, desk_code: 'B01', space_id: 1, slot_id: 1, start_at: slotStart, end_at: slotEnd, status: BOOKING_STATUS.CONFIRMED },
        { id: 11, code: 'BK-BBBBBBBBBB', version: 1, user_id: 2, seat_id: 2, seat_code: 'G02', desk_id: 1, desk_code: 'B01', space_id: 1, slot_id: 1, start_at: slotStart, end_at: slotEnd, status: BOOKING_STATUS.PENDING },
      ];
    },
    async findCandidateSeats(_db, { excludeSeatIds }) {
      return [{ id: 4, desk_id: 1, seat_code: 'G04', desk_code: 'B01' }].filter((s) => !excludeSeatIds.includes(s.id));
    },
  });

  const svc = createRelocationService({
    repo,
    withTx: (fn) => fn({}),
    locks: {
      lockSpaces: async (_tx, ids) => lockOrder.push(['spaces', ids]),
      lockSeats: async (_tx, ids) => lockOrder.push(['seats', ids]),
      lockUsers: async (_tx, ids) => lockOrder.push(['users', ids]),
      lockBookings: async (_tx, ids) => lockOrder.push(['bookings', ids]),
    },
    relocate: async (cmd) => {
      relocated.push(cmd);
      return { id: cmd.bookingId, seatId: cmd.newSeatId, seatCode: 'G04', status: BOOKING_STATUS.CONFIRMED, version: 2 };
    },
    transition: async (cmd) => {
      cancelled.push(cmd);
      return { id: cmd.bookingId, seatId: 2, status: BOOKING_STATUS.CANCELLED };
    },
    clock: () => fixedNow,
  });

  const preview = await svc.previewRelocation({ scopeType: 'DESK', targetIds: [1], date: '2030-01-02', slotIds: [1], reason: 'Sửa ổ cắm' }, admin);
  const result = await svc.confirmRelocation({
    scopeType: 'DESK', targetIds: [1], date: '2030-01-02', slotIds: [1],
    reason: 'Sửa ổ cắm', previewToken: preview.previewToken, confirmCancellations: true, decisions: [],
  }, admin);

  assert.deepEqual(lockOrder.map((x) => x[0]), ['spaces', 'seats', 'users', 'bookings']);
  assert.equal(result.blocks.length, 2);
  assert.equal(result.relocations.length, 1);
  assert.deepEqual(result.cancelledBookingIds, [11]);
  assert.equal(relocated[0].newSeatId, 4);
  assert.equal(cancelled[0].action, BOOKING_ACTION.CANCEL_BY_MAINTENANCE);
  assert.equal(calls.history.length, 2);
  assert.equal(calls.notifications.length, 2);
});

test('NV07 tra cứu relocations, notifications và reservation history', async () => {
  const { repo } = makeRepo();
  const svc = createRelocationService({ repo, clock: () => fixedNow });

  assert.equal((await svc.listRelocations(100)).length, 1);
  await assert.rejects(svc.listRelocations(999), { status: 404, code: 'NOT_FOUND' });

  const notifs = await svc.listNotifications(student, { page: 1, limit: 20 });
  assert.equal(notifs.meta.total, 1);
  assert.ok((await svc.markNotificationRead(1, student)).readAt);
  await assert.rejects(svc.markNotificationRead(99, student), { status: 404, code: 'NOT_FOUND' });

  assert.equal((await svc.getReservationHistory(10, student)).length, 1);
  await assert.rejects(svc.getReservationHistory(99, student), { status: 404, code: 'NOT_FOUND' });
});