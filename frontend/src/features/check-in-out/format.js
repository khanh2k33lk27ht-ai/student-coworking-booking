export const CODE_PATTERN = /^BK-[A-Z0-9]{10}$/;
const TZ = 'Asia/Ho_Chi_Minh';

/** Chuẩn hóa mã nhập tay: bỏ khoảng trắng hai đầu, in hoa. Backend vẫn kiểm tra lại. */
export const normalizeCode = (value) => String(value ?? '').trim().toUpperCase();

export const STATUS_LABEL = {
  PENDING: 'Chờ duyệt', CONFIRMED: 'Đã duyệt', IN_USE: 'Đang sử dụng', CANCELLED: 'Đã hủy',
  REJECTED: 'Bị từ chối', EXPIRED: 'Hết hạn', NO_SHOW: 'Vắng mặt', COMPLETED: 'Hoàn thành',
};

export function formatDateTime(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('vi-VN', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short' }).format(date);
}

const STATE_HINT = {
  checkIn: 'Chỉ check-in được đơn đã duyệt, từ giờ bắt đầu đến trước 15 phút sau giờ bắt đầu.',
  checkOut: 'Chỉ check-out được đơn đang sử dụng và trước giờ kết thúc.',
};

/** Chuyển lỗi API (status/code theo contract) thành thông báo cho admin. */
export function describeError(error, operationId) {
  switch (error?.status) {
    case 400:
      if (error.code === 'INVALID_TIME') return 'Chưa đến giờ sử dụng chỗ học. ' + (STATE_HINT[operationId] || '');
      return 'Mã không hợp lệ. Mã có dạng BK- và 10 ký tự chữ in hoa hoặc số.';
    case 401: return 'Phiên đăng nhập đã hết hạn hoặc tài khoản bị khóa. Hãy đăng nhập lại.';
    case 403: return 'Bạn không có quyền thực hiện thao tác này (cần tài khoản quản trị).';
    case 404: return 'Không tìm thấy đơn đặt chỗ với mã này.';
    case 409: return 'Đơn không ở trạng thái hoặc thời điểm phù hợp. ' + (STATE_HINT[operationId] || '');
    case 501: return 'Chức năng chưa sẵn sàng trên máy chủ.';
    default: return error?.message || 'Có lỗi xảy ra, vui lòng thử lại.';
  }
}
