import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createHandlers } from '../src/modules/operations/routes.js';
import { createOperationsService } from '../src/modules/operations/service.js';
import { createMaintenanceRepository } from '../src/modules/operations/maintenance.repository.js';
import { AppError } from '../src/http/respond.js';
import { makeRouter } from '../src/http/router.js';
import { errorHandler } from '../src/middleware/errors.js';
import { validateOperation, validateResponseExample } from '../src/http/validation.js';

// ---- Fixture in-memory CHỈ dùng trong test (không phải adapter production) ----
// "Bây giờ" = 2030-01-01 10:00 giờ VN. Slot 1 = 08:00–09:00 của space 1.
const NOW = new Date('2030-01-01T03:00:00Z');
const admin = { id: 1, role: 'ADMIN', isActive: true };
const ORIGIN = process.env.APP_ORIGIN || 'http://localhost:5173';
const SLOTS = { 1: { spaceId: 1, hour: 8, active: true }, 2: { spaceId: 2, hour: 8, active: true }, 3: { spaceId: 1, hour: 9, active: false } };
const SEATS = { 1: 1, 2: 1 }; // seatId → spaceId
const startOf = (date, hour) => new Date(`${date}T${String(hour).padStart(2, '0')}:00:00+07:00`);

function booking(id, { userId, seatId = 1, date = '2030-01-02', status = 'PENDING' }) {
  const startAt = startOf(date, 8);
  return {
    id, code: `BK-AAAAAAAA${String(id).padStart(2, '0')}`, userId, spaceId: 1, spaceName: 'Không gian mẫu A', deskId: 1, deskCode: 'B01',
    seatId, seatCode: 'G0' + seatId, slotId: 1, startAt: startAt.toISOString(), endAt: new Date(startAt.getTime() + 3600e3).toISOString(),
    status, reason: null, checkedInAt: null, checkedOutAt: null, createdAt: '2029-12-31T00:00:00.000Z', updatedAt: '2029-12-31T00:00:00.000Z',
  };
}

function setup({ bookings = [], blocks = [], transitionError } = {}) {
  const state = { bookings: bookings.map((b) => ({ ...b })), blocks: blocks.map((b) => ({ ...b })) };
  const log = [];
  const tx = { name: 'tx' };
  const repo = {
    async findContext(db, { seatId, slotId, date }) {
      log.push(['findContext', db === tx ? 'tx' : 'pool']);
      if (!SEATS[seatId]) return null;
      const slot = SLOTS[slotId];
      const startAt = slot ? startOf(date, slot.hour) : null;
      return { seatId, spaceId: SEATS[seatId], slotFound: !!slot, slotSpaceId: slot?.spaceId ?? null, slotActive: slot?.active ?? null, slotInHours: true, startAt, endAt: startAt && new Date(startAt.getTime() + 3600e3) };
    },
    async findActiveBlock(_db, { seatId, startAt }) {
      return state.blocks.find((b) => b.seatId === seatId && b.startAt === startAt.toISOString() && b.active) || null;
    },
    async findHoldingBookings(_db, { seatId, startAt }) {
      return state.bookings.filter((b) => b.seatId === seatId && b.startAt === startAt.toISOString() && ['PENDING', 'CONFIRMED', 'IN_USE'].includes(b.status)).sort((a, b) => a.id - b.id);
    },
    async insertBlock(db, { seatId, startAt, endAt, reason, createdBy }) {
      log.push(['insertBlock', db === tx ? 'tx' : 'pool']);
      const block = { id: state.blocks.length + 1, seatId, startAt: startAt.toISOString(), endAt: endAt.toISOString(), reason, active: true, createdBy, createdAt: NOW.toISOString(), releasedAt: null };
      state.blocks.push(block);
      return { ...block };
    },
    async list(_db, query) { log.push(['list', query]); return { items: state.blocks.map((b) => ({ ...b })), total: state.blocks.length }; },
    async releaseActive(_db, id) {
      const block = state.blocks.find((b) => b.id === id && b.active);
      if (!block) return null;
      Object.assign(block, { active: false, releasedAt: NOW.toISOString() });
      return { ...block };
    },
    async exists(_db, id) { return state.blocks.some((b) => b.id === id); },
  };
  // Transaction giả: snapshot để mô phỏng ROLLBACK khi lỗi.
  const withTx = async (work) => {
    log.push(['BEGIN']);
    const snapshot = structuredClone(state);
    try { const value = await work(tx); log.push(['COMMIT']); return value; }
    catch (error) { Object.assign(state, snapshot); log.push(['ROLLBACK']); throw error; }
  };
  const lock = (name) => async (db, ids) => { log.push([name, [...ids].sort((a, b) => a - b), db === tx ? 'tx' : 'pool']); };
  // Thay cho TV4 transitionBooking trong test: chỉ đổi state in-memory.
  const transitions = [];
  const transition = async (command, actor, options) => {
    transitions.push({ command, actor, inTx: options?.tx === tx });
    if (transitionError) throw transitionError;
    state.bookings.find((b) => b.id === command.bookingId).status = 'CANCELLED';
  };
  const service = createOperationsService({
    repo, db: { name: 'pool' }, withTx, transition, clock: () => NOW,
    locks: { lockSpaces: lock('lockSpaces'), lockSeats: lock('lockSeats'), lockUsers: lock('lockUsers'), lockBookings: lock('lockBookings') },
  });
  return { state, log, transitions, service, handlers: createHandlers({ operations: service }) };
}

function fakeRes() {
  return { statusCode: 200, body: undefined, status(code) { this.statusCode = code; return this; }, json(payload) { this.body = payload; return this; } };
}
async function call(handlers, id, raw, user = admin) {
  const res = fakeRes();
  await handlers[id]({ user, validated: validateOperation(id, raw) }, res);
  return res;
}
const rejectsWith = (promise, status, code) => assert.rejects(promise, (e) => e instanceof AppError && e.status === status && e.code === code);
const body = (extra = {}) => ({ seatId: 1, slotId: 1, date: '2030-01-02', reason: 'Sửa bàn', confirm: true, expectedAffectedBookingIds: [], ...extra });
async function withApp(app, fn) {
  const server = app.listen(0, '127.0.0.1');
  try { await new Promise((r, j) => { server.once('listening', r); server.once('error', j); }); await fn('http://127.0.0.1:' + server.address().port); }
  finally { await new Promise((r) => server.close(r)); }
}

// ---- previewMaintenance ----
test('preview: liệt kê đơn PENDING/CONFIRMED bị ảnh hưởng, không khóa và không ghi DB; DTO đúng contract', async () => {
  const { log, transitions, handlers } = setup({ bookings: [booking(11, { userId: 7 }), booking(12, { userId: 8, status: 'CANCELLED' }), booking(13, { userId: 9, seatId: 2 })] });
  const res = await call(handlers, 'previewMaintenance', { query: { seatId: '1', slotId: '1', date: '2030-01-02' } });
  assert.equal(validateResponseExample('previewMaintenance', 200, res.body), true);
  assert.equal(res.body.data.allowed, true);
  assert.equal(res.body.data.blockingReason, null);
  assert.deepEqual(res.body.data.affectedBookingIds, [11]);
  assert.equal(res.body.data.affectedBookings[0].code, 'BK-AAAAAAAA11');
  assert.equal(log.some(([op]) => op === 'BEGIN' || op.startsWith('lock') || op === 'insertBlock'), false);
  assert.equal(transitions.length, 0);
});

test('preview: đã có block active → allowed=false MAINTENANCE_BLOCKED; có đơn IN_USE → RESOURCE_IN_USE', async () => {
  const blocked = setup({ blocks: [{ id: 1, seatId: 1, startAt: startOf('2030-01-02', 8).toISOString(), active: true }] });
  const r1 = await call(blocked.handlers, 'previewMaintenance', { query: { seatId: '1', slotId: '1', date: '2030-01-02' } });
  assert.deepEqual([r1.body.data.allowed, r1.body.data.blockingReason], [false, 'MAINTENANCE_BLOCKED']);
  const inUse = setup({ bookings: [booking(11, { userId: 7, status: 'IN_USE' })] });
  const r2 = await call(inUse.handlers, 'previewMaintenance', { query: { seatId: '1', slotId: '1', date: '2030-01-02' } });
  assert.deepEqual([r2.body.data.allowed, r2.body.data.blockingReason, r2.body.data.affectedBookingIds], [false, 'RESOURCE_IN_USE', []]);
});

test('preview: ghế không tồn tại 404; slot khác space / ngừng hoạt động / không có → 400 INVALID_SLOT', async () => {
  const { handlers } = setup();
  await rejectsWith(call(handlers, 'previewMaintenance', { query: { seatId: '99', slotId: '1', date: '2030-01-02' } }), 404, 'NOT_FOUND');
  for (const slotId of ['2', '3', '99']) {
    await rejectsWith(call(handlers, 'previewMaintenance', { query: { seatId: '1', slotId, date: '2030-01-02' } }), 400, 'INVALID_SLOT');
  }
});

test('preview: biên thời gian — slot đã bắt đầu hôm nay, hôm qua, quá +7 ngày → OUTSIDE_BOOKING_WINDOW; đúng +7 ngày hợp lệ', async () => {
  const { handlers } = setup();
  const q = (date) => ({ query: { seatId: '1', slotId: '1', date } });
  // Hôm nay 2030-01-01 lúc 10:00 VN: slot 08:00 đã qua.
  for (const date of ['2030-01-01', '2029-12-31', '2030-01-09']) {
    await rejectsWith(call(handlers, 'previewMaintenance', q(date)), 400, 'OUTSIDE_BOOKING_WINDOW');
  }
  assert.equal((await call(handlers, 'previewMaintenance', q('2030-01-08'))).body.data.allowed, true);
});

// ---- createMaintenance ----
test('create: khóa space → seat → user → booking (ID tăng) trong một tx, hủy qua transitionBooking cùng tx, rồi tạo block', async () => {
  const { state, log, transitions, handlers } = setup({ bookings: [booking(21, { userId: 9, status: 'CONFIRMED' }), booking(20, { userId: 7 })] });
  // Chỉ một đơn giữ chỗ trên ghế/slot được phép (unique index), nhưng fixture có 2 để kiểm thứ tự khóa.
  const res = await call(handlers, 'createMaintenance', { body: body({ reason: '  Sửa bàn ', expectedAffectedBookingIds: [21, 20] }) });
  assert.equal(res.statusCode, 201);
  assert.equal(validateResponseExample('createMaintenance', 201, res.body), true);
  assert.deepEqual(res.body.data.cancelledBookingIds, [20, 21]);
  assert.equal(res.body.data.block.reason, 'Sửa bàn');
  assert.equal(res.body.data.block.createdBy, 1);

  const order = log.filter(([op]) => ['BEGIN', 'lockSpaces', 'lockSeats', 'lockUsers', 'lockBookings', 'insertBlock', 'COMMIT'].includes(op));
  assert.deepEqual(order, [['BEGIN'], ['lockSpaces', [1], 'tx'], ['lockSeats', [1], 'tx'], ['lockUsers', [7, 9], 'tx'], ['lockBookings', [20, 21], 'tx'], ['insertBlock', 'tx'], ['COMMIT']]);
  // Đọc lại context sau khi khóa.
  assert.deepEqual(log.filter(([op]) => op === 'findContext').map(([, db]) => db), ['tx', 'tx']);
  assert.deepEqual(transitions.map((t) => [t.command, t.actor.id, t.inTx]), [
    [{ bookingId: 20, action: 'CANCEL_BY_MAINTENANCE', reason: 'Sửa bàn' }, 1, true],
    [{ bookingId: 21, action: 'CANCEL_BY_MAINTENANCE', reason: 'Sửa bàn' }, 1, true],
  ]);
  assert.deepEqual(state.bookings.map((b) => b.status), ['CANCELLED', 'CANCELLED']);
});

test('create: không có đơn ảnh hưởng → tạo block, không gọi transitionBooking', async () => {
  const { transitions, handlers } = setup();
  const res = await call(handlers, 'createMaintenance', { body: body() });
  assert.deepEqual(res.body.data.cancelledBookingIds, []);
  assert.equal(res.body.data.block.active, true);
  assert.equal(transitions.length, 0);
});

test('create: danh sách ảnh hưởng lệch preview (đơn mới xuất hiện / đơn cũ đã hủy) → 409 IMPACT_CHANGED, rollback, không hủy đơn nào', async () => {
  for (const expected of [[], [11, 12]]) {
    const { state, log, transitions, handlers } = setup({ bookings: [booking(11, { userId: 7 })] });
    await assert.rejects(call(handlers, 'createMaintenance', { body: body({ expectedAffectedBookingIds: expected }) }),
      (e) => e.status === 409 && e.code === 'IMPACT_CHANGED' && JSON.stringify(e.details.affectedBookingIds) === '[11]');
    assert.equal(transitions.length, 0);
    assert.equal(state.blocks.length, 0);
    assert.equal(state.bookings[0].status, 'PENDING');
    assert.deepEqual(log.at(-1), ['ROLLBACK']);
  }
});

test('create: đã có block active → 409 MAINTENANCE_BLOCKED; có đơn IN_USE → 409 RESOURCE_IN_USE', async () => {
  const blocked = setup({ blocks: [{ id: 1, seatId: 1, startAt: startOf('2030-01-02', 8).toISOString(), active: true }] });
  await rejectsWith(call(blocked.handlers, 'createMaintenance', { body: body() }), 409, 'MAINTENANCE_BLOCKED');
  assert.equal(blocked.state.blocks.length, 1);
  const inUse = setup({ bookings: [booking(11, { userId: 7, status: 'IN_USE' })] });
  await rejectsWith(call(inUse.handlers, 'createMaintenance', { body: body() }), 409, 'RESOURCE_IN_USE');
  assert.equal(inUse.state.bookings[0].status, 'IN_USE');
});

test('create: transitionBooking lỗi giữa chừng → rollback toàn bộ, không tạo block (nguyên tử)', async () => {
  const { state, transitions, handlers } = setup({ bookings: [booking(11, { userId: 7 })], transitionError: new AppError(409, 'INVALID_STATE', 'x') });
  await rejectsWith(call(handlers, 'createMaintenance', { body: body({ expectedAffectedBookingIds: [11] }) }), 409, 'INVALID_STATE');
  assert.equal(transitions.length, 1);
  assert.equal(state.blocks.length, 0);
  assert.equal(state.bookings[0].status, 'PENDING');
});

test('create: TV4 chưa triển khai (501) → lỗi đi ra đúng 501, không tạo block', async () => {
  const { state, handlers } = setup({ bookings: [booking(11, { userId: 7 })], transitionError: new AppError(501, 'NOT_IMPLEMENTED', 'chưa') });
  await rejectsWith(call(handlers, 'createMaintenance', { body: body({ expectedAffectedBookingIds: [11] }) }), 501, 'NOT_IMPLEMENTED');
  assert.equal(state.blocks.length, 0);
});

test('create: kiểm lại thời gian sau khi khóa; ghế không tồn tại 404; reason toàn khoảng trắng 400', async () => {
  const { handlers } = setup();
  await rejectsWith(call(handlers, 'createMaintenance', { body: body({ date: '2030-01-01' }) }), 400, 'OUTSIDE_BOOKING_WINDOW');
  await rejectsWith(call(handlers, 'createMaintenance', { body: body({ seatId: 99 }) }), 404, 'NOT_FOUND');
  await rejectsWith(call(handlers, 'createMaintenance', { body: body({ reason: '   ' }) }), 400, 'INVALID_INPUT');
});

test('create: body theo contract — bắt buộc confirm:true và expectedAffectedBookingIds, không nhận key lạ', () => {
  assert.ok(validateOperation('createMaintenance', { body: body() }));
  for (const extra of [{ confirm: false }, { confirm: undefined }, { expectedAffectedBookingIds: undefined }, { expectedAffectedBookingIds: [1, 1] },
    { reason: '' }, { createdBy: 2 }, { startAt: '2030-01-02T01:00:00Z' }]) {
    const b = body(extra);
    for (const k of Object.keys(extra)) if (extra[k] === undefined) delete b[k];
    assert.throws(() => validateOperation('createMaintenance', { body: b }), /Dữ liệu không hợp lệ/, JSON.stringify(extra));
  }
});

// ---- releaseMaintenance ----
test('release: active → inactive, ghi releasedAt; không phục hồi đơn đã hủy; gỡ lần hai 409; id lạ 404', async () => {
  const { state, transitions, handlers } = setup({ bookings: [booking(11, { userId: 7 })] });
  await call(handlers, 'createMaintenance', { body: body({ expectedAffectedBookingIds: [11] }) });
  const res = await call(handlers, 'releaseMaintenance', { path: { id: '1' } });
  assert.equal(validateResponseExample('releaseMaintenance', 200, res.body), true);
  assert.equal(res.body.data.active, false);
  assert.ok(res.body.data.releasedAt);
  assert.equal(state.bookings[0].status, 'CANCELLED');
  assert.equal(transitions.length, 1);
  await rejectsWith(call(handlers, 'releaseMaintenance', { path: { id: '1' } }), 409, 'INVALID_STATE');
  await rejectsWith(call(handlers, 'releaseMaintenance', { path: { id: '99' } }), 404, 'NOT_FOUND');
});

// ---- listMaintenance ----
test('list: envelope {data, meta}, mặc định page 1 limit 20, truyền filter đã chuẩn hóa; from > to → 400', async () => {
  const { log, handlers } = setup();
  await call(handlers, 'createMaintenance', { body: body() });
  const res = await call(handlers, 'listMaintenance', { query: { from: '2030-01-01', to: '2030-01-08', seatId: '1', active: 'true' } });
  assert.equal(validateResponseExample('listMaintenance', 200, res.body), true);
  assert.deepEqual(res.body.meta, { page: 1, limit: 20, total: 1 });
  assert.deepEqual(log.at(-1), ['list', { page: 1, limit: 20, from: '2030-01-01', to: '2030-01-08', seatId: 1, active: true }]);
  await rejectsWith(call(handlers, 'listMaintenance', { query: { from: '2030-01-08', to: '2030-01-01' } }), 400, 'INVALID_INPUT');
  for (const query of [{ active: 'yes' }, { from: '2030-02-30' }, { limit: '101' }]) {
    assert.throws(() => validateOperation('listMaintenance', { query }), /Dữ liệu không hợp lệ/, JSON.stringify(query));
  }
});

// ---- repository: SQL tham số hóa và map DTO (fake db ghi câu lệnh; chưa phải test DB thật) ----
test('repository: SQL tham số hóa, giờ theo Asia/Ho_Chi_Minh, sort đúng contract, release chỉ khi active, map DTO', async () => {
  const queries = [];
  const blockRow = { id: 5, seat_id: 1, start_at: new Date('2030-01-02T01:00:00Z'), end_at: new Date('2030-01-02T02:00:00Z'), reason: 'r', active: true, created_by: 1, created_at: new Date('2030-01-01T00:00:00Z'), released_at: null };
  const db = { async query(sql, params) { queries.push({ sql, params }); return { rows: sql.includes('count(*)') ? [{ total: 1 }] : [blockRow] }; } };
  const repo = createMaintenanceRepository();

  await repo.findContext(db, { seatId: 1, slotId: 2, date: '2030-01-02' });
  assert.match(queries[0].sql, /AT TIME ZONE 'Asia\/Ho_Chi_Minh'/);
  assert.deepEqual(queries[0].params, [1, 2, '2030-01-02']);

  const page = await repo.list(db, { from: '2030-01-01', to: '2030-01-03', seatId: 1, active: false, page: 2, limit: 10 });
  assert.deepEqual(queries[2].params, ['2030-01-01', '2030-01-03', 1, false, 10, 10]);
  assert.match(queries[2].sql, /ORDER BY start_at DESC, id DESC/);
  assert.equal(page.items[0].startAt, '2030-01-02T01:00:00.000Z');
  assert.equal(page.items[0].releasedAt, null);

  await repo.releaseActive(db, 5);
  assert.match(queries[3].sql, /WHERE id = \$1 AND active/);
  await repo.findHoldingBookings(db, { seatId: 1, startAt: new Date('2030-01-02T01:00:00Z') });
  assert.match(queries[4].sql, /status IN \('PENDING', 'CONFIRMED', 'IN_USE'\)/);
  assert.equal(queries.some((q) => /UPDATE bookings/i.test(q.sql)), false, 'TV7 không UPDATE bookings');
});

// ---- guard của router ----
test('router: 4 API bảo trì đã gắn handler; write thiếu Origin 403; chưa có phiên thì không vào handler', async () => {
  const { log, handlers } = setup();
  const app = express().use(express.json()).use('/api/v1', makeRouter('operations', handlers)).use(errorHandler);
  await withApp(app, async (base) => {
    const json = { 'Content-Type': 'application/json' };
    for (const [method, path, b] of [['POST', '/admin/maintenance', body()], ['PATCH', '/admin/maintenance/1/release', undefined]]) {
      const init = { method, headers: json, ...(b ? { body: JSON.stringify(b) } : {}) };
      assert.equal((await fetch(base + '/api/v1' + path, init)).status, 403, path);
      const withOrigin = await fetch(base + '/api/v1' + path, { ...init, headers: { ...json, Origin: ORIGIN } });
      assert.ok([401, 501].includes(withOrigin.status), path + ' ' + withOrigin.status);
      if (withOrigin.status === 501) assert.equal((await withOrigin.json()).code, 'AUTH_NOT_IMPLEMENTED', path);
    }
    for (const path of ['/admin/maintenance', '/admin/maintenance/impact?seatId=1&slotId=1&date=2030-01-02']) {
      const r = await fetch(base + '/api/v1' + path);
      assert.ok([401, 501].includes(r.status), path);
      if (r.status === 501) assert.equal((await r.json()).code, 'AUTH_NOT_IMPLEMENTED', path);
    }
  });
  assert.equal(log.length, 0);
});
