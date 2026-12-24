import { CONFIG } from '../../../contracts/domain.js';
import * as bookingService from '../modules/booking/service.js';

/**
 * TV6 — job đồng bộ trạng thái đến hạn (EXPIRE / NO_SHOW / COMPLETE) mỗi 60 giây.
 * Chỉ gọi BookingService.syncDueBookings (TV4); không ghi status bằng SQL riêng.
 * - Không chồng lượt: lượt đang chạy thì lượt sau bị bỏ qua (không xếp hàng).
 * - Lặp an toàn: service idempotent; lỗi một lượt không làm dừng job.
 * - Service chưa triển khai (NOT_IMPLEMENTED): ghi log một lần rồi tự dừng, tránh log 501 mỗi phút.
 * - Production không truyền `now` (service dùng clock server); `now` chỉ để test.
 */
export function createSyncJob({
  sync = bookingService.syncDueBookings,
  intervalMs = CONFIG.SYNC_INTERVAL_MS,
  logger = console,
} = {}) {
  let timer = null;
  let running = null;

  /** @param {{now?:Date}} [options] @returns {Promise<{skipped:true}|{expired:number,noShow:number,completed:number}|{failed:true,stopped?:true}>} */
  async function runOnce(options = {}) {
    if (running) return { skipped: true };
    running = Promise.resolve().then(() => sync(options));
    try {
      return await running;
    } catch (error) {
      if (error?.code === 'NOT_IMPLEMENTED') {
        stop();
        logger.warn('sync job: BookingService chưa triển khai, tạm dừng scheduler');
        return { failed: true, stopped: true };
      }
      logger.error('sync job failed:', error?.code || error?.name);
      return { failed: true };
    } finally {
      running = null;
    }
  }

  function start() {
    if (timer) return;
    timer = setInterval(() => { void runOnce(); }, intervalMs);
    timer.unref?.();
  }
  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
  }
  return { runOnce, start, stop, idle: () => running?.catch(() => {}), isRunning: () => running !== null, isStarted: () => timer !== null };
}

/** Dùng trong server.js: `const job = startSyncJob(); ... job.stop()` khi tắt server. */
export function startSyncJob(options) {
  const job = createSyncJob(options);
  job.start();
  return job;
}
