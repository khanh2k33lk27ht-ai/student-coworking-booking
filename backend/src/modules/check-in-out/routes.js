import { makeRouter } from '../../http/router.js';
import { ok, AppError } from '../../http/respond.js';
import { BOOKING_ACTION } from '../../../../contracts/domain.js';
import * as bookingService from '../booking/service.js';

/**
 * TV6 — Check-in / check-out bằng mã đặt chỗ (ADMIN).
 * Không UPDATE booking.status tại đây: mọi chuyển trạng thái đi qua BookingService.transitionBooking (TV4),
 * service tự khóa dữ liệu, kiểm tra khung giờ theo clock server và trả 404/409.
 */

/** Đồng bộ trạng thái quá hạn trước thao tác (contracts/booking-service.md mục 6).
 * Không mở transaction ở đây. Lỗi tạm thời của job đồng bộ không chặn thao tác, vì transitionBooking vẫn
 * kiểm tra lại giờ trong transaction; riêng NOT_IMPLEMENTED phải đi tiếp để API trả 501 đúng contract. */
async function syncBefore(service) {
  try { await service.syncDueBookings(); }
  catch (error) {
    if (error instanceof AppError && error.code === 'NOT_IMPLEMENTED') throw error;
    console.error('syncDueBookings (check-in/out) failed:', error?.code || error?.name);
  }
}

/** @param {{service?:typeof bookingService}} [deps] service inject được để test, mặc định dùng BookingService thật. */
export function createHandlers({ service = bookingService } = {}) {
  const run = (action) => async (req, res) => {
    // req.validated.body.code đã qua OpenAPI (^BK-[A-Z0-9]{10}$); actor chỉ lấy từ req.user, không từ body.
    const { code } = req.validated.body;
    await syncBefore(service);
    const booking = await service.transitionBooking({ code, action }, req.user);
    return ok(res, booking);
  };
  return {
    checkIn: run(BOOKING_ACTION.CHECK_IN),
    checkOut: run(BOOKING_ACTION.CHECK_OUT),
  };
}

export default makeRouter('check-in-out', createHandlers());
