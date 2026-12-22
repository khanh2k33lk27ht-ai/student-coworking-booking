const TZ = 'Asia/Ho_Chi_Minh';

export const BOOKING_STATUS_LABEL = {
  PENDING: 'Chờ duyệt', CONFIRMED: 'Đã duyệt', IN_USE: 'Đang sử dụng', CANCELLED: 'Đã hủy',
  REJECTED: 'Bị từ chối', EXPIRED: 'Hết hạn', NO_SHOW: 'Vắng mặt', COMPLETED: 'Hoàn thành',
};
export const VIOLATION_STATUS_LABEL = { OPEN: 'Chưa xử lý', RESOLVED: 'Đã xử lý' };
export const BLOCKING_REASON_LABEL = {
  MAINTENANCE_BLOCKED: 'Ghế đã có bảo trì trong khung giờ này.',
  RESOURCE_IN_USE: 'Ghế đang có sinh viên sử dụng trong khung giờ này.',
};

export function formatDateTime(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('vi-VN', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short' }).format(date);
}

/** Ngày hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD (giá trị mặc định cho ô ngày; backend vẫn kiểm lại). */
export const todayLocal = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

/** Chuyển lỗi API (status/code theo contract) thành thông báo tiếng Việt. */
const CODE_MESSAGE = {
  OUTSIDE_BOOKING_WINDOW: 'Chỉ đặt bảo trì cho khung giờ chưa bắt đầu, từ hôm nay đến 7 ngày tới.',
  INVALID_SLOT: 'Khung giờ không thuộc không gian của ghế hoặc đã ngừng hoạt động.',
  IMPACT_CHANGED: 'Danh sách đơn bị ảnh hưởng đã thay đổi. Đã xem trước lại, hãy kiểm tra và xác nhận lần nữa.',
  MAINTENANCE_BLOCKED: 'Ghế đã có bảo trì trong khung giờ này.',
  RESOURCE_IN_USE: 'Ghế đang được sử dụng trong khung giờ này, không thể bảo trì.',
  AUTH_NOT_IMPLEMENTED: 'Máy chủ chưa có chức năng đăng nhập.',
  NOT_IMPLEMENTED: 'Chức năng chưa sẵn sàng trên máy chủ.',
};
export function describeError(error, notFound = 'Không tìm thấy dữ liệu.') {
  if (error?.code && CODE_MESSAGE[error.code]) return CODE_MESSAGE[error.code];
  switch (error?.status) {
    case 400: return 'Dữ liệu không hợp lệ: ' + (error.details?.issues?.map((i) => i.field + ' ' + i.message).join('; ') || error.message);
    case 401: return 'Phiên đăng nhập đã hết hạn hoặc tài khoản bị khóa. Hãy đăng nhập lại.';
    case 403: return 'Bạn không có quyền thực hiện thao tác này.';
    case 404: return notFound;
    case 409: return error.code === 'INVALID_STATE' ? 'Bản ghi đã ở trạng thái cuối, không thể thao tác lại.' : error.message;
    default: return error?.message || 'Có lỗi xảy ra, vui lòng thử lại.';
  }
}
