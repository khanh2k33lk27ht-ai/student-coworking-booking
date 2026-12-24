import { describeError, normalizeCode } from '../../frontend/src/features/check-in-out/format.js';
import { startServer } from '../src/start-server.js';
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createHandlers } from '../src/modules/check-in-out/routes.js';
import { createSyncJob } from '../src/jobs/sync-due-bookings.js';
import { AppError } from '../src/http/respond.js';
import { makeRouter } from '../src/http/router.js';
import { errorHandler } from '../src/middleware/errors.js';
import { validateOperation } from '../src/http/validation.js';
import { CONFIG } from '../../contracts/domain.js';

// ---- helpers (mock service chỉ dùng trong test, không phải adapter production) ----
const admin = { id: 1, role: 'ADMIN', isActive: true };
const CODE = 'BK-AB12CD34EF';
const bookingDto = (status) => ({ id: 10, code: CODE, status });
function fakeRes() {
  return { statusCode: 200, body: undefined, status(code) { this.statusCode = code; return this; }, json(payload) { this.body = payload; return this; } };
}
const reqWith = (code = CODE) => ({ user: admin, validated: { body: { code } } });
function fakeService({ transition, sync } = {}) {
  const calls = [];
  return {
    calls,
    syncDueBookings: async (...a) => { calls.push(['sync', ...a]); return sync ? sync() : { expired: 0, noShow: 0, completed: 0 }; },
    transitionBooking: async (...a) => { calls.push(['transition', ...a]); return transition ? transition(...a) : bookingDto('IN_USE'); },
  };
}
async function withApp(app, fn) {
  const server = app.listen(0, '127.0.0.1');
  try { await new Promise((r, j) => { server.once('listening', r); server.once('error', j); }); await fn('http://127.0.0.1:' + server.address().port); }
  finally { await new Promise((r) => server.close(r)); }
}

// ---- handlers ----
test('checkIn: đồng bộ trước, rồi transition CHECK_IN theo mã với actor từ req.user', async () => {
  const service = fakeService({ transition: async () => bookingDto('IN_USE') });
  const res = fakeRes();
  await createHandlers({ service }).checkIn(reqWith(), res);
  assert.deepEqual(service.calls.map((c) => c[0]), ['sync', 'transition']);
  assert.deepEqual(service.calls[1].slice(1), [{ code: CODE, action: 'CHECK_IN' }, admin]);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { data: bookingDto('IN_USE') });
});

test('checkOut: transition CHECK_OUT theo mã', async () => {
  const service = fakeService({ transition: async () => bookingDto('COMPLETED') });
  const res = fakeRes();
  await createHandlers({ service }).checkOut(reqWith(), res);
  assert.deepEqual(service.calls[1].slice(1), [{ code: CODE, action: 'CHECK_OUT' }, admin]);
  assert.equal(res.body.data.status, 'COMPLETED');
});

test('lỗi nghiệp vụ từ service (404 sai mã, 409 sai trạng thái) được giữ nguyên để errorHandler trả đúng mã', async () => {
  for (const [status, code] of [[404, 'NOT_FOUND'], [409, 'INVALID_STATE']]) {
    const service = fakeService({ transition: async () => { throw new AppError(status, code, 'lỗi'); } });
    await assert.rejects(createHandlers({ service }).checkIn(reqWith(), fakeRes()), (e) => e instanceof AppError && e.status === status && e.code === code);
  }
});

test('sync lỗi tạm thời không chặn check-in (transition vẫn kiểm giờ trong transaction)', async () => {
  const errors = mock.method(console, 'error', () => {});
  try {
    const service = fakeService({ sync: async () => { throw new Error('db down'); } });
    const res = fakeRes();
    await createHandlers({ service }).checkIn(reqWith(), res);
    assert.equal(res.statusCode, 200);
    assert.equal(service.calls.at(-1)[0], 'transition');
  } finally { errors.mock.restore(); }
});

test('service chưa triển khai: lỗi NOT_IMPLEMENTED đi tiếp, không gọi transition', async () => {
  const service = fakeService({ sync: async () => { throw new AppError(501, 'NOT_IMPLEMENTED', 'chưa'); } });
  await assert.rejects(createHandlers({ service }).checkOut(reqWith(), fakeRes()), (e) => e.status === 501);
  assert.equal(service.calls.some((c) => c[0] === 'transition'), false);
});

// ---- validation theo OpenAPI ----
test('body chỉ nhận đúng {code} định dạng BK-XXXXXXXXXX', () => {
  for (const id of ['checkIn', 'checkOut']) {
    assert.equal(validateOperation(id, { body: { code: CODE } }).body.code, CODE);
    for (const body of [{}, { code: 'bk-ab12cd34ef' }, { code: 'BK-SHORT' }, { code: ` ${CODE}` }, { code: CODE, userId: 9 }, { code: CODE, status: 'IN_USE' }, { code: 123 }]) {
      assert.throws(() => validateOperation(id, { body }), /Dữ liệu không hợp lệ/, id + ' ' + JSON.stringify(body));
    }
  }
});

// ---- guard của router (fail closed khi chưa có auth TV1) ----
test('POST /admin/check-in và /admin/check-out: thiếu Origin 403; có Origin nhưng chưa có phiên thì không vào handler', async () => {
  const service = fakeService();
  const app = express().use(express.json()).use('/api/v1', makeRouter('check-in-out', createHandlers({ service }))).use(errorHandler);
  await withApp(app, async (base) => {
    for (const path of ['/admin/check-in', '/admin/check-out']) {
      const noOrigin = await fetch(base + '/api/v1' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: CODE }) });
      assert.equal(noOrigin.status, 403, path);
      const withOrigin = await fetch(base + '/api/v1' + path, { method: 'POST', headers: { Origin: process.env.APP_ORIGIN || 'http://localhost:5173', 'Content-Type': 'application/json' }, body: JSON.stringify({ code: CODE }) });
      assert.equal(withOrigin.status, 401, path + ' ' + withOrigin.status);
    }
    assert.equal(service.calls.length, 0);
  });
});

// ---- job đồng bộ ----
const quietLogger = () => ({ warn: mock.fn(), error: mock.fn() });

test('job: lượt đang chạy thì lượt sau bị bỏ qua, xong rồi chạy lại được', async () => {
  let release; const gate = new Promise((r) => { release = r; });
  let n = 0;
  const job = createSyncJob({ sync: async () => { n += 1; await gate; return { expired: 0, noShow: 0, completed: 0 }; }, logger: quietLogger() });
  const first = job.runOnce();
  assert.equal(job.isRunning(), true);
  assert.deepEqual(await job.runOnce(), { skipped: true });
  release(); await first;
  assert.equal(job.isRunning(), false);
  await job.runOnce();
  assert.equal(n, 2);
});

test('job: chuyển now (chỉ để test) xuống service, không truyền khi production', async () => {
  const seen = [];
  const job = createSyncJob({ sync: async (o) => { seen.push(o); return { expired: 1, noShow: 0, completed: 0 }; }, logger: quietLogger() });
  const now = new Date('2030-01-02T01:15:00Z');
  assert.deepEqual(await job.runOnce({ now }), { expired: 1, noShow: 0, completed: 0 });
  await job.runOnce();
  assert.deepEqual(seen, [{ now }, {}]);
});

test('job: lỗi một lượt được log, không dừng; lượt sau vẫn chạy', async () => {
  const logger = quietLogger(); let n = 0;
  const job = createSyncJob({ sync: async () => { n += 1; if (n === 1) { const e = new Error('x'); e.code = '57P01'; throw e; } return { expired: 0, noShow: 0, completed: 0 }; }, logger });
  assert.deepEqual(await job.runOnce(), { failed: true });
  assert.equal(job.isRunning(), false);
  assert.equal((await job.runOnce()).failed, undefined);
  assert.equal(logger.error.mock.callCount(), 1);
  assert.deepEqual(logger.error.mock.calls[0].arguments, ['sync job failed:', '57P01']);
});

test('job: service NOT_IMPLEMENTED thì log một lần và tự dừng scheduler', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  try {
    const logger = quietLogger(); let n = 0;
    const job = createSyncJob({ sync: async () => { n += 1; throw new AppError(501, 'NOT_IMPLEMENTED', 'chưa'); }, logger });
    job.start();
    mock.timers.tick(CONFIG.SYNC_INTERVAL_MS);
    await new Promise((r) => setImmediate(r));
    assert.equal(job.isStarted(), false);
    mock.timers.tick(CONFIG.SYNC_INTERVAL_MS * 3);
    await new Promise((r) => setImmediate(r));
    assert.equal(n, 1);
    assert.equal(logger.warn.mock.callCount(), 1);
  } finally { mock.timers.reset(); }
});

test('job: chạy đúng mỗi 60 giây, start lặp không tạo timer thứ hai, stop dừng hẳn', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  try {
    let n = 0;
    const job = createSyncJob({ sync: async () => { n += 1; return { expired: 0, noShow: 0, completed: 0 }; }, logger: quietLogger() });
    assert.equal(CONFIG.SYNC_INTERVAL_MS, 60000);
    job.start(); job.start();
    mock.timers.tick(59999); await new Promise((r) => setImmediate(r)); assert.equal(n, 0);
    mock.timers.tick(1); await new Promise((r) => setImmediate(r)); assert.equal(n, 1);
    mock.timers.tick(60000); await new Promise((r) => setImmediate(r)); assert.equal(n, 2);
    job.stop();
    mock.timers.tick(180000); await new Promise((r) => setImmediate(r)); assert.equal(n, 2);
    assert.equal(job.isStarted(), false);
  } finally { mock.timers.reset(); }
});

test('HTTP lifecycle starts the minute job and drains an active pass on shutdown', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let finish;
  let calls = 0;
  const sync = () => new Promise(resolve => { calls++; finish = resolve; });
  const { job, stop } = await startServer(0, { sync });
  t.after(() => { finish?.(); return stop(); });
  assert.ok(job.isStarted());
  t.mock.timers.tick(60000);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 1);
  t.mock.timers.tick(60000);
  let closed = false;
  const stopping = stop().then(() => { closed = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(closed, false);
  assert.equal(job.isStarted(), false);
  finish();
  await stopping;
  await stop();
  t.mock.timers.tick(60000);
  assert.equal(calls, 1);
});

test('UI distinguishes an early arrival from an invalid booking code', () => {
  assert.equal(normalizeCode('  bk-ab12cd34ef  '), 'BK-AB12CD34EF');
  assert.match(describeError({ status: 400, code: 'INVALID_TIME' }, 'checkIn'), /Chưa đến giờ/);
  assert.match(describeError({ status: 400, code: 'INVALID_INPUT' }, 'checkIn'), /Mã không hợp lệ/);
});
