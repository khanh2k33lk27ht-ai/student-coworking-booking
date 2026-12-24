import { BOOKING_STATUS, CONFIG } from '../../../../contracts/domain.js';
import { AppError } from '../../http/respond.js';
import { syncDueBookings } from '../booking/service.js';
import { readCounts } from './repository.js';

const dayMs = 86_400_000;
const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: CONFIG.TIME_ZONE });
const dateKey = ms => new Date(ms).toISOString().slice(0, 10);

// OpenAPI has checked date format, calendar validity and integer bounds.
// UTC here is only for arithmetic on calendar labels, never booking timestamps.
function filters({ from, to, spaceId = null }, now) {
  if (!from && !to) {
    to = localDate.format(now);
    from = dateKey(Date.parse(to) - 6 * dayMs);
  }
  if (!from || !to || from.startsWith('0000') || from > to ||
      Date.parse(to) - Date.parse(from) >= 31 * dayMs) {
    throw new AppError(400, 'INVALID_INPUT', 'Chọn đủ ngày bắt đầu và kết thúc theo thứ tự, tối đa 31 ngày.');
  }
  return { from, to, spaceId };
}

export async function getStats(query, { now = new Date(), sync = syncDueBookings, read = readCounts } = {}) {
  const range = filters(query, now);
  await sync();
  const rows = await read(range);
  if (range.spaceId !== null && !rows.length) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy không gian học.');
  }

  const byStatus = Object.fromEntries(Object.values(BOOKING_STATUS).map(status => [status, 0]));
  const days = new Map();
  const spaces = new Map();
  for (let ms = Date.parse(range.from); ms <= Date.parse(range.to); ms += dayMs) {
    days.set(dateKey(ms), 0);
  }
  let total = 0;
  for (const { spaceId, spaceName, day, status, total: count } of rows) {
    if (!day) continue;
    total += count;
    byStatus[status] += count;
    days.set(day, days.get(day) + count);
    if (!spaces.has(spaceId)) spaces.set(spaceId, { spaceId, spaceName, total: 0 });
    spaces.get(spaceId).total += count;
  }
  const denominator = byStatus.NO_SHOW + byStatus.IN_USE + byStatus.COMPLETED;
  return {
    ...range, total, byStatus, seatSlots: rows.reduce((n,r) => n + (r.slots ?? r.total ?? 0), 0),
    noShowRate: denominator ? byStatus.NO_SHOW / denominator : null,
    daily: Array.from(days, ([date, total]) => ({ date, total })),
    spaces: [...spaces.values()]
  };
}
