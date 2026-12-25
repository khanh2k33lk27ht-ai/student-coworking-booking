import { CONFIG, DISCOVERY_SORT } from '../../../../contracts/domain.js';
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

/** amenityId (v1, single) and amenityIds (comma list) combine into one AND filter. */
export function parseAmenityIds({ amenityId, amenityIds }) {
  const ids = new Set(amenityId === undefined ? [] : [amenityId]);
  for (const part of typeof amenityIds === 'string' && amenityIds ? amenityIds.split(',') : []) ids.add(Number(part));
  return [...ids].sort((a, b) => a - b);
}

function validateCapacity({ minCapacity, maxCapacity }) {
  if (minCapacity !== undefined && maxCapacity !== undefined && minCapacity > maxCapacity) {
    throw new AppError(400, 'INVALID_INPUT', 'Sức chứa tối thiểu không được lớn hơn sức chứa tối đa', {
      issues: [{ field: 'query/minCapacity', message: 'Phải nhỏ hơn hoặc bằng maxCapacity' }],
    });
  }
}

const byName = (a, b) => a.name.localeCompare(b.name, 'vi') || a.id - b.id;
const SORTERS = {
  // Without a date and slot there is no live count: most capacity first is the closest proxy.
  [DISCOVERY_SORT.AVAILABLE_DESC]: (a, b) =>
    (b.availableSeats ?? b.capacity) - (a.availableSeats ?? a.capacity) || b.capacity - a.capacity || byName(a, b),
  [DISCOVERY_SORT.CAPACITY_ASC]: (a, b) => a.capacity - b.capacity || byName(a, b),
  [DISCOVERY_SORT.CAPACITY_DESC]: (a, b) => b.capacity - a.capacity || byName(a, b),
  [DISCOVERY_SORT.NAME_ASC]: byName,
};

export function sortSpaces(items, sort) {
  const compare = SORTERS[sort];
  return compare ? [...items].sort(compare) : [...items].sort((a, b) => a.id - b.id);
}

export function createDiscoveryService({
  repository = createDiscoveryRepository(),
  bookingService = defaultBookingService,
  now = () => new Date(),
} = {}) {
  /**
   * Filter on resources in SQL, add live seat counts from TV4 for the chosen date and slot,
   * filter on availability, sort, then paginate the complete list. A page is never filtered
   * on its own, so totals and page boundaries stay consistent.
   */
  async function listSpaces(query = {}, actor) {
    const page = query.page ?? 1;
    const limit = query.limit ?? CONFIG.PAGE_LIMIT;
    const { q, date, startLocal, onlyAvailable, spaceType, building, floor, minCapacity, maxCapacity, sort } = query;

    validateListDateSlot({ date, startLocal, onlyAvailable }, now());
    validateCapacity({ minCapacity, maxCapacity });

    let items = await repository.listCandidateSpaces({
      q, amenityIds: parseAmenityIds(query), spaceType, building, floor, minCapacity, maxCapacity, startLocal,
    });

    if (date !== undefined && items.length) {
      const alreadySynced = await syncBefore(bookingService);
      const summary = await bookingService.getSeatSummary(
        { spaceIds: items.map((space) => space.id), date, startLocal }, actor, { alreadySynced }
      );
      const bySpace = new Map(summary.map((row) => [row.spaceId, row]));
      items = items.map((space) => {
        const row = bySpace.get(space.id);
        return {
          ...space,
          availableSeats: row ? row.availableSeats : 0,
          hasOwnBooking: row ? row.myBooking : false,
          matchingSlotId: row ? row.slotId : space.matchingSlotId,
        };
      });
      // Same meaning as v1: the student can book at least one seat here at that time.
      if (onlyAvailable === true) items = items.filter((space) => space.availableSeats > 0 && !space.hasOwnBooking);
    }

    const sorted = sortSpaces(items, sort);
    const start = (page - 1) * limit;
    return {
      items: sorted.slice(start, start + limit),
      meta: { page, limit, total: sorted.length },
    };
  }

  async function getSpace(spaceId) {
    const detail = await repository.getSpaceById(spaceId);
    if (!detail) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy không gian học đang hoạt động');
    }
    return detail;
  }

  async function getAvailability({ spaceId, date, slotId }, actor) {
    const alreadySynced = await syncBefore(bookingService);
    const availability = await bookingService.getAvailability({ spaceId, date, slotId }, actor, { alreadySynced });
    return sanitizeAvailability(availability);
  }

  async function getSpaceCalendar({ spaceId }, actor) {
    const alreadySynced = await syncBefore(bookingService);
    return bookingService.getSpaceCalendar({ spaceId }, actor, { alreadySynced });
  }

  return { listSpaces, getSpace, getAvailability, getSpaceCalendar };
}
