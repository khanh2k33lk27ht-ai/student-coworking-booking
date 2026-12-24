import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createHandlers } from '../src/modules/operations/routes.js';
import { createViolationService } from '../src/modules/operations/violations.service.js';
import { createViolationRepository, toViolation } from '../src/modules/operations/violations.repository.js';
import { AppError } from '../src/http/respond.js';
import { makeRouter } from '../src/http/router.js';
import { errorHandler } from '../src/middleware/errors.js';
import { validateOperation, validateResponseExample } from '../src/http/validation.js';

// ---- helpers: repo in-memory CHỈ dùng trong test, không phải adapter production ----
const student = { id: 7, role: 'STUDENT', isActive: true };
const otherStudent = { id: 8, role: 'STUDENT', isActive: true };
const admin = { id: 1, role: 'ADMIN', isActive: true };
const ORIGIN = process.env.APP_ORIGIN || 'http://localhost:5173';

function memoryRepo({ bookings = { 100: 7, 101: 8 } } = {}) {
  const rows = [];
  const calls = [];
  let nextId = 1;
  return {
    rows, calls,
    async insertForOwner(input) {
      calls.push(['insertForOwner', input]);
      if (bookings[input.bookingId] !== input.reporterId) return null;
      const row = { id: nextId++, booking_id: input.bookingId, reporter_id: input.reporterId, description: input.description, status: 'OPEN', created_at: new Date('2030-01-02T01:00:00Z'), resolved_by: null, resolution_note: null, resolved_at: null };
      rows.push(row);
      return toViolation(row);
    },
    async list(query) {
      calls.push(['list', query]);
      const items = rows.filter((r) => (!query.status || r.status === query.status) && (!query.bookingId || r.booking_id === query.bookingId));
      return { items: items.map(toViolation), total: items.length };
    },
    async resolveOpen(id, input) {
      calls.push(['resolveOpen', id, input]);
      const row = rows.find((r) => r.id === id && r.status === 'OPEN');
      if (!row) return null;
      Object.assign(row, { status: 'RESOLVED', resolved_by: input.resolvedBy, resolution_note: input.resolutionNote, resolved_at: new Date('2030-01-02T02:00:00Z') });
      return toViolation(row);
    },
    async exists(id) { return rows.some((r) => r.id === id); },
  };
}
function setup() {
  const repo = memoryRepo();
  return { repo, handlers: createHandlers({ violations: createViolationService({ repo }) }) };
}
function fakeRes() {
  return { statusCode: 200, body: undefined, status(code) { this.statusCode = code; return this; }, json(payload) { this.body = payload; return this; } };
}
/** Chạy handler với request đã qua validateOperation thật, như makeRouter làm. */
async function call(handlers, id, user, raw) {
  const res = fakeRes();
  await handlers[id]({ user, validated: validateOperation(id, raw) }, res);
  return res;
}
const rejectsWith = (promise, status, code) => assert.rejects(promise, (e) => e instanceof AppError && e.status === status && e.code === code);
async function withApp(app, fn) {
  const server = app.listen(0, '127.0.0.1');
  try { await new Promise((r, j) => { server.once('listening', r); server.once('error', j); }); await fn('http://127.0.0.1:' + server.address().port); }
  finally { await new Promise((r) => server.close(r)); }
}

// ---- createViolation ----
test('createViolation: sinh viên báo trên đơn của mình → 201 OPEN, reporterId từ req.user, mô tả được trim, DTO đúng contract', async () => {
  const { repo, handlers } = setup();
  const res = await call(handlers, 'createViolation', student, { body: { bookingId: 100, description: '  Ghế bị hỏng  ' } });
  assert.equal(res.statusCode, 201);
  assert.equal(validateResponseExample('createViolation', 201, res.body), true);
  assert.deepEqual(repo.calls[0], ['insertForOwner', { bookingId: 100, reporterId: 7, description: 'Ghế bị hỏng' }]);
  assert.equal(res.body.data.status, 'OPEN');
  assert.equal(res.body.data.reporterId, 7);
  assert.equal(res.body.data.resolvedAt, null);
});

test('createViolation: đơn của người khác hoặc không tồn tại → 404 NOT_FOUND, không tạo bản ghi', async () => {
  const { repo, handlers } = setup();
  await rejectsWith(call(handlers, 'createViolation', student, { body: { bookingId: 101, description: 'x' } }), 404, 'NOT_FOUND');
  await rejectsWith(call(handlers, 'createViolation', otherStudent, { body: { bookingId: 100, description: 'x' } }), 404, 'NOT_FOUND');
  await rejectsWith(call(handlers, 'createViolation', student, { body: { bookingId: 999, description: 'x' } }), 404, 'NOT_FOUND');
  assert.equal(repo.rows.length, 0);
});

test('createViolation: mô tả toàn khoảng trắng → 400 INVALID_INPUT, không gọi DB', async () => {
  const { repo, handlers } = setup();
  await rejectsWith(call(handlers, 'createViolation', student, { body: { bookingId: 100, description: '   ' } }), 400, 'INVALID_INPUT');
  assert.equal(repo.calls.length, 0);
});

test('createViolation: body chỉ nhận {bookingId, description}; không nhận reporterId/status/userId', () => {
  assert.deepEqual(validateOperation('createViolation', { body: { bookingId: 1, description: 'a' } }).body, { bookingId: 1, description: 'a' });
  for (const body of [{}, { bookingId: 1 }, { description: 'a' }, { bookingId: '1', description: 'a' }, { bookingId: 0, description: 'a' },
    { bookingId: 1, description: '' }, { bookingId: 1, description: 'a'.repeat(501) },
    { bookingId: 1, description: 'a', reporterId: 9 }, { bookingId: 1, description: 'a', status: 'RESOLVED' }]) {
    assert.throws(() => validateOperation('createViolation', { body }), /Dữ liệu không hợp lệ/, JSON.stringify(body));
  }
});

// ---- listViolations ----
test('listViolations: trả envelope {data, meta}, mặc định page 1 limit 20, lọc status/bookingId', async () => {
  const { repo, handlers } = setup();
  await call(handlers, 'createViolation', student, { body: { bookingId: 100, description: 'a' } });
  await call(handlers, 'createViolation', otherStudent, { body: { bookingId: 101, description: 'b' } });
  await call(handlers, 'resolveViolation', admin, { path: { id: '1' }, body: { resolutionNote: 'ok' } });

  const all = await call(handlers, 'listViolations', admin, { query: {} });
  assert.equal(validateResponseExample('listViolations', 200, all.body), true);
  assert.deepEqual(all.body.meta, { page: 1, limit: 20, total: 2 });
  assert.deepEqual(repo.calls.at(-1), ['list', { page: 1, limit: 20, status: undefined, bookingId: undefined }]);

  const open = await call(handlers, 'listViolations', admin, { query: { status: 'OPEN' } });
  assert.deepEqual(open.body.data.map((v) => v.id), [2]);
  const byBooking = await call(handlers, 'listViolations', admin, { query: { bookingId: '100', page: '2', limit: '5' } });
  assert.deepEqual(repo.calls.at(-1), ['list', { page: 2, limit: 5, status: undefined, bookingId: 100 }]);
  assert.deepEqual(byBooking.body.meta, { page: 2, limit: 5, total: 1 });
});

test('listViolations: query sai bị từ chối (status lạ, limit > 100, page 0, key lạ)', () => {
  for (const query of [{ status: 'CLOSED' }, { limit: '101' }, { page: '0' }, { bookingId: 'abc' }, { reporterId: '1' }]) {
    assert.throws(() => validateOperation('listViolations', { query }), /Dữ liệu không hợp lệ/, JSON.stringify(query));
  }
});

// ---- resolveViolation ----
test('resolveViolation: OPEN → RESOLVED, ghi admin + ghi chú + thời điểm', async () => {
  const { handlers } = setup();
  await call(handlers, 'createViolation', student, { body: { bookingId: 100, description: 'a' } });
  const res = await call(handlers, 'resolveViolation', admin, { path: { id: '1' }, body: { resolutionNote: ' Đã thay ghế ' } });
  assert.equal(res.statusCode, 200);
  assert.equal(validateResponseExample('resolveViolation', 200, res.body), true);
  assert.equal(res.body.data.status, 'RESOLVED');
  assert.equal(res.body.data.resolvedBy, 1);
  assert.equal(res.body.data.resolutionNote, 'Đã thay ghế');
  assert.ok(res.body.data.resolvedAt);
});

test('resolveViolation: xử lý lần hai → 409 INVALID_STATE; id không tồn tại → 404; ghi chú trống → 400', async () => {
  const { repo, handlers } = setup();
  await call(handlers, 'createViolation', student, { body: { bookingId: 100, description: 'a' } });
  await call(handlers, 'resolveViolation', admin, { path: { id: '1' }, body: { resolutionNote: 'lần 1' } });
  await rejectsWith(call(handlers, 'resolveViolation', admin, { path: { id: '1' }, body: { resolutionNote: 'lần 2' } }), 409, 'INVALID_STATE');
  assert.equal(repo.rows[0].resolution_note, 'lần 1');
  await rejectsWith(call(handlers, 'resolveViolation', admin, { path: { id: '99' }, body: { resolutionNote: 'x' } }), 404, 'NOT_FOUND');
  await rejectsWith(call(handlers, 'resolveViolation', admin, { path: { id: '1' }, body: { resolutionNote: ' ' } }), 400, 'INVALID_INPUT');
});

test('resolveViolation: body chỉ nhận {resolutionNote}; không nhận status/resolvedBy', () => {
  for (const body of [{}, { resolutionNote: '' }, { resolutionNote: 'a', status: 'OPEN' }, { resolutionNote: 'a', resolvedBy: 2 }]) {
    assert.throws(() => validateOperation('resolveViolation', { path: { id: '1' }, body }), /Dữ liệu không hợp lệ/, JSON.stringify(body));
  }
});

// ---- repository: SQL tham số hóa và map DTO (fake db ghi lại câu lệnh; chưa phải test DB thật) ----
test('repository: insert gắn điều kiện chủ đơn; list phân trang + sort đúng contract; map Date → ISO', async () => {
  const queries = [];
  const row = { id: 3, booking_id: 100, reporter_id: 7, description: 'a', status: 'OPEN', created_at: new Date('2030-01-02T01:00:00Z'), resolved_by: null, resolution_note: null, resolved_at: null };
  const db = { async query(sql, params) { queries.push({ sql, params }); return { rows: sql.includes('count(*)') ? [{ total: 1 }] : [row] }; } };
  const repo = createViolationRepository(db);

  const created = await repo.insertForOwner({ bookingId: 100, reporterId: 7, description: 'a' });
  assert.match(queries[0].sql, /b\.id = \$1 AND b\.user_id = \$2/);
  assert.deepEqual(queries[0].params, [100, 7, 'a']);
  assert.equal(created.createdAt, '2030-01-02T01:00:00.000Z');

  const page = await repo.list({ status: 'OPEN', bookingId: 100, page: 3, limit: 10 });
  assert.deepEqual(queries[1].params, ['OPEN', 100]);
  assert.match(queries[2].sql, /ORDER BY created_at DESC, id DESC/);
  assert.deepEqual(queries[2].params, ['OPEN', 100, 10, 20]);
  assert.equal(page.total, 1);

  await repo.resolveOpen(3, { resolvedBy: 1, resolutionNote: 'ok' });
  assert.match(queries[3].sql, /WHERE id = \$1 AND status = 'OPEN'/);
  assert.deepEqual(queries[3].params, [3, 1, 'ok']);
});

// ---- guard của router (fail closed khi chưa có auth TV1) ----
test('router: write thiếu Origin → 403; có Origin hoặc GET nhưng chưa có phiên → không vào handler', async () => {
  const { repo, handlers } = setup();
  const app = express().use(express.json()).use('/api/v1', makeRouter('operations', handlers)).use(errorHandler);
  await withApp(app, async (base) => {
    const json = { 'Content-Type': 'application/json' };
    const writes = [['POST', '/me/violations', { bookingId: 100, description: 'a' }], ['PATCH', '/admin/violations/1', { resolutionNote: 'a' }]];
    for (const [method, path, body] of writes) {
      const noOrigin = await fetch(base + '/api/v1' + path, { method, headers: json, body: JSON.stringify(body) });
      assert.equal(noOrigin.status, 403, path);
      const withOrigin = await fetch(base + '/api/v1' + path, { method, headers: { ...json, Origin: ORIGIN }, body: JSON.stringify(body) });
      assert.ok([401, 501].includes(withOrigin.status), path + ' ' + withOrigin.status);
    }
    const read = await fetch(base + '/api/v1/admin/violations');
    assert.ok([401, 501].includes(read.status), 'GET ' + read.status);
  });
  assert.equal(repo.calls.length, 0);
});
