import { CONFIG } from '../../../../contracts/domain.js';

const LOCAL_OFFSET = '+07:00';
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const FULL_HOUR_RE = /^([01][0-9]|2[0-3]):00$/;
const TIME_PREFIX_RE = /^([01][0-9]|2[0-3]):([0-5][0-9])/;

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: CONFIG.TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Format a Date into YYYY-MM-DD in Asia/Ho_Chi_Minh. */
export function getLocalToday(now = new Date()) {
  const parts = dateFormatter.formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
}

/** Add whole days to a validated YYYY-MM-DD local date without DST drift. */
export function addLocalDays(dateStr, days) {
  const match = DATE_RE.exec(dateStr);
  if (!match) throw new Error(`Invalid local date: ${dateStr}`);
  const utc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days);
  const next = new Date(utc);
  const y = String(next.getUTCFullYear()).padStart(4, '0');
  const m = String(next.getUTCMonth() + 1).padStart(2, '0');
  const d = String(next.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** True when dateStr is between local today and local today + MAX_BOOK_AHEAD_DAYS inclusive. */
export function isWithinBookingWindow(dateStr, now = new Date()) {
  if (!DATE_RE.test(dateStr)) return false;
  const today = getLocalToday(now);
  const maxDate = addLocalDays(today, CONFIG.MAX_BOOK_AHEAD_DAYS);
  return dateStr >= today && dateStr <= maxDate;
}

/** True when startLocal is an exact hour HH:00 (60-minute round-hour slots per BR01). */
export function isFullHour(timeStr) {
  return FULL_HOUR_RE.test(timeStr);
}

/** Normalize PostgreSQL time string ('08:00:00' or '08:00') to 'HH:MM'. */
export function formatTimeHHMM(value) {
  if (typeof value !== 'string') return '';
  const match = TIME_PREFIX_RE.exec(value);
  return match ? `${match[1]}:${match[2]}` : value;
}

/** Convert local Asia/Ho_Chi_Minh date + HH:mm into UTC ISO string. */
export function localToUtcIso(dateStr, timeStr) {
  const hhmm = formatTimeHHMM(timeStr);
  return new Date(`${dateStr}T${hhmm}:00${LOCAL_OFFSET}`).toISOString();
}
