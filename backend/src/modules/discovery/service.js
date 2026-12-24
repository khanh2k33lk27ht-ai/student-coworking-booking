import { CONFIG } from '../../../../contracts/domain.js';
import { AppError } from '../../http/respond.js';
import * as defaultBookingService from '../booking/service.js';
import { createDiscoveryRepository } from './repository.js';
import { isFullHour, isWithinBookingWindow } from './time.js';

/**
 * Sync due bookings before availability lookups (contracts/booking-service.md section 6).
 * Transient sync failures must not block read requests; NOT_IMPLEMENTED must propagate cleanly as 501.
 */
async function syncBefore(bookingService) {
  try {
    await bookingService.syncDueBookings();
    return true;
  } catch (error) {
    if (error instanceof AppError && error.code === 'NOT_IMPLEMENTED') throw error;
    console.error('syncDueBookings (discovery) failed:', error?.code || error?.name);
  }
}

/**
 * Strict OpenAPI projection for Availability DTO so discovery can never leak
 * another student's identity, booking code or internal fields.
 */
function sanitizeAvailability(raw) {
  const seats = Array.isArray(raw?.seats)
    ? raw.seats.map((seat) => ({
        seatId: seat.seatId,
        seatCode: seat.seatCode,
        deskId: seat.deskId,
        deskCode: seat.deskCode,
        available: Boolean(seat.available),
        reason: seat.reason,
      }))
    : [];

  return {
    spaceId: raw.spaceId,
    date: raw.date,
    ...(raw.usedHours != null && { usedHours: raw.usedHours }),
    slotId: raw.slotId,
    startAt: raw.startAt,
    endAt: raw.endAt,
    seats,
  };
}

function validateListDateSlot({ date, startLocal, onlyAvailable }, now) {
  const hasDate = date !== undefined;
  const hasStart = startLocal !== undefined;

  if (onlyAvailable === true && (!hasDate || !hasStart)) {
    throw new AppError(
      400,
      'INVALID_INPUT',
      'Lọc chỉ còn chỗ trống yêu cầu chọn cả ngày và khung giờ',
      {
        issues: [
          ...(!hasDate ? [{ field: 'query/date', message: 'Bắt buộc khi onlyAvailable=true' }] : []),
          ...(!hasStart ? [{ field: 'query/startLocal', message: 'Bắt buộc khi onlyAvailable=true' }] : []),
        ],
      }
    );
  }

  if (hasDate !== hasStart) {
    throw new AppError(
      400,
      'INVALID_INPUT',
      'Ngày và khung giờ phải được truyền cùng nhau',
      {
        issues: [
          ...(!hasDate ? [{ field: 'query/date', message: 'Cần truyền kèm startLocal' }] : []),
          ...(!hasStart ? [{ field: 'query/startLocal', message: 'Cần truyền kèm date' }] : []),
        ],
      }
    );
  }

  if (!hasDate) return;

  if (!isWithinBookingWindow(date, now)) {
    throw new AppError(
      400,
      'OUTSIDE_BOOKING_WINDOW',
      `Ngày đặt phải nằm trong khoảng từ hôm nay đến +${CONFIG.MAX_BOOK_AHEAD_DAYS} ngày (giờ Việt Nam)`
    );
  }

  if (!isFullHour(startLocal)) {
    throw new AppError(
      400,
      'INVALID_SLOT',
      'Khung giờ phải bắt đầu vào giờ tròn (HH:00)'
    );
  }
}

export function createDiscoveryService({
  repository = createDiscoveryRepository(),
  bookingService = defaultBookingService,
  now = () => new Date(),
} = {}) {
  async function listSpaces(query = {}, actor) {
    const page = query.page ?? 1;
    const limit = query.limit ?? CONFIG.PAGE_LIMIT;
    const { q, amenityId, date, startLocal, onlyAvailable } = query;

    validateListDateSlot({ date, startLocal, onlyAvailable }, now());

    if (onlyAvailable === true) {
      const candidates = await repository.listCandidateSpacesForSlot({ q, amenityId, startLocal });
      if (!candidates.length) {
        return { items: [], meta: { page, limit, total: 0 } };
      }

      const alreadySynced = await syncBefore(bookingService);

      const availableSpaces = [];
      for (const candidate of candidates) {
        if (!candidate.slotId) continue;
        let availability;
        try {
          availability = await bookingService.getAvailability({
            spaceId: candidate.space.id, date, slotId: candidate.slotId,
            ...(query.hours && { hours: query.hours }),
            ...(query.excludeId && { excludeId: query.excludeId }),
          }, actor, { alreadySynced });
        } catch (error) {
          if (query.hours && error.code === 'INVALID_SLOT') continue;
          throw error;
        }
        if (availability.usedHours + (query.hours ?? 1) > CONFIG.MAX_DAILY_HOURS) continue;
        if (Array.isArray(availability?.seats) && availability.seats.some((seat) => seat.available === true)) {
          availableSpaces.push(candidate.space);
        }
      }

      const start = (page - 1) * limit;
      return {
        items: availableSpaces.slice(start, start + limit),
        meta: { page, limit, total: availableSpaces.length },
      };
    }

    const result = await repository.listSpaces({ page, limit, q, amenityId, startLocal });
    return {
      items: result.items,
      meta: { page, limit, total: result.total },
    };
  }

  async function getSpace(spaceId) {
    const detail = await repository.getSpaceById(spaceId);
    if (!detail) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy không gian học đang hoạt động');
    }
    return detail;
  }

  async function getAvailability({ spaceId, date, slotId, ...range }, actor) {
    const alreadySynced = await syncBefore(bookingService);
    const availability = await bookingService.getAvailability({ spaceId, date, slotId, ...range }, actor, { alreadySynced });
    return sanitizeAvailability(availability);
  }

  return { listSpaces, getSpace, getAvailability };
}
