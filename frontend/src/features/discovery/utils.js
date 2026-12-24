import { CONFIG } from '../../../../contracts/domain.js';
import { getErrorMessage } from '../../services/api.js';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const vnDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: CONFIG.TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export const SEAT_REASON_META = Object.freeze({
  AVAILABLE: { label: 'Còn trống', short: 'Trống', cls: 'available' },
  BOOKED: { label: 'Đã giữ chỗ', short: 'Đã giữ', cls: 'booked' },
  MAINTENANCE: { label: 'Đang bảo trì', short: 'Bảo trì', cls: 'maintenance' },
  INACTIVE: { label: 'Ngừng hoạt động', short: 'Khóa', cls: 'inactive' },
  PAST: { label: 'Đã qua giờ bắt đầu', short: 'Hết giờ', cls: 'past' },
  STUDENT_SLOT_CONFLICT: { label: 'Bạn đã có đơn khung giờ này', short: 'Trùng giờ', cls: 'conflict' },
});

export function getTodayLocal(now = new Date()) {
  const parts = vnDateFormatter.formatToParts(now);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

export function addDaysLocal(dateStr, days) {
  const match = DATE_RE.exec(dateStr);
  if (!match) return dateStr;
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days));
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function formatDateVi(dateStr) {
  const match = DATE_RE.exec(dateStr || '');
  if (!match) return dateStr || '';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function getBookingDateBounds(now = new Date()) {
  const min = getTodayLocal(now);
  const max = addDaysLocal(min, CONFIG.MAX_BOOK_AHEAD_DAYS);
  return { min, max };
}

export function isDateInBookingWindow(dateStr, now = new Date()) {
  if (!DATE_RE.test(dateStr || '')) return false;
  const { min, max } = getBookingDateBounds(now);
  return dateStr >= min && dateStr <= max;
}

/** Derive full-hour startLocal choices from loaded active spaces, falling back to 07:00–21:00. */
export function deriveStartLocalOptions(spaces = []) {
  const hours = new Set();
  for (const space of spaces) {
    const startH = Number(String(space.opensAt || '').slice(0, 2));
    const endH = Number(String(space.closesAt || '').slice(0, 2));
    if (!Number.isInteger(startH) || !Number.isInteger(endH) || startH >= endH) continue;
    for (let h = startH; h < endH; h += 1) {
      hours.add(`${String(h).padStart(2, '0')}:00`);
    }
  }
  if (!hours.size) {
    for (let h = 7; h <= 21; h += 1) {
      hours.add(`${String(h).padStart(2, '0')}:00`);
    }
  }
  return [...hours].sort();
}

export function groupSeatsByDesk(seats = []) {
  const byDesk = new Map();
  for (const seat of seats) {
    const key = seat.deskId;
    if (!byDesk.has(key)) {
      byDesk.set(key, { deskId: seat.deskId, deskCode: seat.deskCode, seats: [] });
    }
    byDesk.get(key).seats.push(seat);
  }
  const desks = [...byDesk.values()].sort((a, b) => a.deskCode.localeCompare(b.deskCode, 'vi') || a.deskId - b.deskId);
  for (const desk of desks) {
    desk.seats.sort((a, b) => a.seatCode.localeCompare(b.seatCode, 'vi') || a.seatId - b.seatId);
  }
  return desks;
}

/** Canonical TV3 -> TV4 handoff URL carrying seatId, slotId, date (plus spaceId for refresh reload). */
export function buildBookingHandoffUrl({ seatId, slotId, date, spaceId, slotCount }) {
  const params = new URLSearchParams({
    seatId: String(seatId),
    slotId: String(slotId),
    date: String(date),
  });
  if (slotCount > 1) params.set('slotCount', String(slotCount));
  if (spaceId) params.set('spaceId', String(spaceId));
  return `/student/booking?${params.toString()}`;
}

export function describeDiscoveryError(error) {
  if (!error) return '';
  if (error.name === 'AbortError') return '';
  switch (error.code) {
    case 'OUTSIDE_BOOKING_WINDOW':
      return `Ngày chọn phải nằm từ hôm nay đến +${CONFIG.MAX_BOOK_AHEAD_DAYS} ngày (giờ Việt Nam).`;
    case 'INVALID_SLOT':
      return 'Khung giờ không hợp lệ hoặc không thuộc không gian này.';
    case 'NOT_FOUND':
      return 'Không gian học không tồn tại hoặc đã ngừng hoạt động.';
    case 'SEAT_UNAVAILABLE':
    case 'MAINTENANCE_BLOCKED':
    case 'STUDENT_SLOT_CONFLICT':
      return 'Trạng thái ghế đã thay đổi (409). Vui lòng tải lại và chọn ghế khác.';
    case 'FORBIDDEN':
      return 'Chỉ tài khoản Sinh viên mới truy cập được danh sách đặt chỗ học.';
    case 'NOT_IMPLEMENTED':
      return 'Dịch vụ tính khả dụng ghế (TV4 BookingService) chưa triển khai (501).';
    default:
      return getErrorMessage(error, 'Không thể tải dữ liệu chỗ học. Vui lòng thử lại.');
  }
}
