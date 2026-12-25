// Pure frontend helpers (seat-map layouts, availability levels, quota text) run under node:test
// so they are covered by `npm test` without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LAYOUTS, layoutOf, groupDesks, splitSides, aisleAfter, podColumns, windowRows,
  seatLabel, seatTone, countTones,
} from '../../frontend/src/components/seat-map/layouts.js';
import {
  availabilityLevel, quotaText, locationLabel, spaceTypeMeta,
} from '../../frontend/src/features/discovery/utils.js';
import { LAYOUT_TYPE, SPACE_TYPE, CONFIG } from '../../contracts/domain.js';

const seat = (seatId, deskId, deskCode, seatCode, reason = 'AVAILABLE') =>
  ({ seatId, deskId, deskCode, seatCode, reason, available: reason === 'AVAILABLE' });

test('every contract layout has a renderer label; unknown layouts fall back to STANDARD', () => {
  assert.deepEqual(Object.keys(LAYOUTS).sort(), Object.values(LAYOUT_TYPE).sort());
  assert.equal(layoutOf('FOCUS_PODS'), 'FOCUS_PODS');
  assert.equal(layoutOf('NOPE'), 'STANDARD');
  assert.equal(layoutOf(undefined), 'STANDARD');
});

test('every space type has display metadata', () => {
  for (const type of Object.values(SPACE_TYPE)) assert.ok(spaceTypeMeta(type).label, type);
  assert.equal(spaceTypeMeta('UNKNOWN'), spaceTypeMeta('GENERAL'));
});

test('groupDesks keeps real seat IDs and sorts desks and seats naturally', () => {
  const desks = groupDesks([
    seat(5, 2, 'H10', 'H10-01'), seat(3, 1, 'H2', 'H2-10'), seat(2, 1, 'H2', 'H2-02'), seat(9, 3, 'H1', 'H1-01'),
  ]);
  assert.deepEqual(desks.map(d => d.deskCode), ['H1', 'H2', 'H10']);
  assert.deepEqual(desks[1].seats.map(s => s.seatId), [2, 3]);
  assert.deepEqual(groupDesks([]), []);
});

test('table, aisle, pod and window helpers', () => {
  assert.deepEqual(splitSides([1, 2, 3, 4, 5]), [[1, 2, 3], [4, 5]]);
  assert.equal(aisleAfter(8), 4);
  assert.equal(aisleAfter(5), 3);
  assert.equal(aisleAfter(2), -1);
  assert.equal(podColumns(12), 4);
  assert.equal(podColumns(1), 1);
  assert.equal(podColumns(7), 4);
  for (let n = 3; n <= 40; n++) {
    const c = podColumns(n);
    assert.ok(c >= 2 && c <= 6, `podColumns(${n}) = ${c}`);
  }
  assert.deepEqual(windowRows([1, 2, 3]), [[1, 2], [3]]);
});

test('seat labels and visual tones follow the API reason', () => {
  assert.equal(seatLabel('H1-03', 'H1'), '03');
  assert.equal(seatLabel('K01', 'K01'), 'K01');
  assert.equal(seatLabel('X-1', 'H1'), 'X-1');
  assert.equal(seatTone(seat(1, 1, 'A', 'A-1'), false), 'free');
  assert.equal(seatTone(seat(1, 1, 'A', 'A-1'), true), 'selected');
  assert.equal(seatTone(seat(1, 1, 'A', 'A-1', 'BOOKED'), true), 'booked', 'a booked seat is never shown as selected');
  assert.equal(seatTone(seat(1, 1, 'A', 'A-1', 'MAINTENANCE'), false), 'maintenance');
  assert.equal(seatTone(seat(1, 1, 'A', 'A-1', 'STUDENT_SLOT_CONFLICT'), false), 'mine');
  assert.equal(seatTone(seat(1, 1, 'A', 'A-1', 'INACTIVE'), false), 'off');
  assert.equal(seatTone(seat(1, 1, 'A', 'A-1', 'PAST'), false), 'off');
  assert.deepEqual(countTones([
    seat(1, 1, 'A', 'A-1'), seat(2, 1, 'A', 'A-2', 'BOOKED'), seat(3, 1, 'A', 'A-3', 'MAINTENANCE'), seat(4, 1, 'A', 'A-4'),
  ]), { free: 2, booked: 1, mine: 0, maintenance: 1, off: 0 });
});

test('availability level uses the share of free seats', () => {
  assert.equal(availabilityLevel(12, 12), 'high');
  assert.equal(availabilityLevel(5, 12), 'high');     // 41.7 % ≥ 40 %
  assert.equal(availabilityLevel(4, 12), 'low');      // 33.3 %
  assert.equal(availabilityLevel(0, 12), 'full');
  assert.equal(availabilityLevel(3, 0), 'closed');
  assert.equal(availabilityLevel(5, 5, { past: true }), 'closed');
});

test('quota text is expressed in hours', () => {
  const q = { date: '2026-12-26', limitSlots: CONFIG.MAX_DAILY_BOOKING_SLOTS, usedSlots: 4, remainingSlots: 2, slotMinutes: 60 };
  assert.equal(quotaText(q), 'Đã sử dụng 4/6 giờ – Còn 2 giờ đặt chỗ');
  assert.equal(quotaText(null), '');
});

test('location label prefers building and floor, falls back to location text', () => {
  assert.equal(locationLabel({ building: 'A', floor: 1, location: 'x' }), 'Tòa A · Tầng 1');
  assert.equal(locationLabel({ building: null, floor: 0, location: 'x' }), 'Tầng 0');
  assert.equal(locationLabel({ building: null, floor: null, location: 'Thư viện' }), 'Thư viện');
});
