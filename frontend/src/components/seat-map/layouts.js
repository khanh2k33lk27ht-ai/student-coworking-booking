// Pure layout helpers for the seat map. Nothing here knows seat IDs: every layout is derived
// from the desks and seats the availability API returned, so admin changes show up as-is.

export const LAYOUTS = Object.freeze({
  STANDARD: { label: 'Tiêu chuẩn', hint: 'Mỗi bàn một hàng ghế' },
  INDIVIDUAL_ROWS: { label: 'Hàng cá nhân', hint: 'Bàn cá nhân có vách ngăn, lối đi giữa hàng' },
  TEAM_CLUSTERS: { label: 'Cụm bàn nhóm', hint: 'Mỗi bàn nhóm có ghế ở hai bên' },
  LONG_TABLES: { label: 'Bàn dài', hint: 'Bàn dài, ghế hai bên, lối đi giữa các bàn' },
  COMPUTER_LAB: { label: 'Phòng máy', hint: 'Dãy máy tính, mỗi vị trí một màn hình' },
  WINDOW_LOUNGE: { label: 'Dọc cửa sổ', hint: 'Hai dãy bàn dọc cửa sổ, lối đi trung tâm' },
  FOCUS_PODS: { label: 'Khoang tập trung', hint: 'Khoang học độc lập có vách ngăn' },
});

export const layoutOf = (type) => (LAYOUTS[type] ? type : 'STANDARD');

const natural = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });

/** Group availability seats by desk, desks and seats in natural code order (H2 before H10). */
export function groupDesks(seats = []) {
  const byDesk = new Map();
  for (const seat of seats) {
    if (!byDesk.has(seat.deskId)) byDesk.set(seat.deskId, { deskId: seat.deskId, deskCode: seat.deskCode, seats: [] });
    byDesk.get(seat.deskId).seats.push(seat);
  }
  const desks = [...byDesk.values()].sort((a, b) => natural.compare(a.deskCode, b.deskCode) || a.deskId - b.deskId);
  for (const desk of desks) desk.seats.sort((a, b) => natural.compare(a.seatCode, b.seatCode) || a.seatId - b.seatId);
  return desks;
}

/** Split a desk's seats over two sides of a table: the first side gets the extra seat. */
export function splitSides(seats) {
  const half = Math.ceil(seats.length / 2);
  return [seats.slice(0, half), seats.slice(half)];
}

/** Index after which a row gets its aisle (middle of the row; none for rows of 1–2). */
export function aisleAfter(count) {
  return count > 2 ? Math.ceil(count / 2) : -1;
}

/** Pods per row, 2–6 columns, slightly wider than tall; prefers full rows (12 pods → 4 × 3). */
export function podColumns(count) {
  if (count <= 2) return Math.max(1, count);
  const target = Math.sqrt(count * 1.5);
  const divisors = [2, 3, 4, 5, 6].filter((c) => count % c === 0);
  if (divisors.length) return divisors.reduce((best, c) => (Math.abs(c - target) < Math.abs(best - target) ? c : best));
  return Math.min(6, Math.max(2, Math.ceil(target)));
}

/** Split desks into two window rows (left and right of the central aisle). */
export function windowRows(desks) {
  const half = Math.ceil(desks.length / 2);
  return [desks.slice(0, half), desks.slice(half)];
}

/** Short label inside a seat: 'H1-03' on desk 'H1' shows '03'. */
export function seatLabel(seatCode, deskCode) {
  const prefix = deskCode + '-';
  return seatCode.startsWith(prefix) && seatCode.length > prefix.length ? seatCode.slice(prefix.length) : seatCode;
}

/** Visual state of a seat from the API reason. The selection is UI-only. */
export function seatTone(seat, selected) {
  if (selected && seat.available) return 'selected';
  switch (seat.reason) {
    case 'AVAILABLE': return 'free';
    case 'BOOKED': return 'booked';
    case 'STUDENT_SLOT_CONFLICT': return 'mine';
    case 'MAINTENANCE': return 'maintenance';
    default: return 'off';
  }
}

export const SEAT_TONES = Object.freeze({
  free: { label: 'Còn trống', glyph: '' },
  selected: { label: 'Đang chọn', glyph: '✓' },
  booked: { label: 'Đã được đặt', glyph: '✕' },
  mine: { label: 'Bạn đã có đơn giờ này', glyph: '!' },
  maintenance: { label: 'Đang bảo trì', glyph: '⚒' },
  off: { label: 'Ngừng hoạt động / đã qua giờ', glyph: '–' },
});

/** Count seats per tone, for the legend and the summary line. */
export function countTones(seats = []) {
  const counts = { free: 0, booked: 0, mine: 0, maintenance: 0, off: 0 };
  for (const seat of seats) counts[seatTone(seat, false)]++;
  return counts;
}
