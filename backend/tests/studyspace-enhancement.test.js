import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { resolveOperation } from '../../contracts/routes.js';
import { CONFIG } from '../../contracts/domain.js';
import { startServer } from '../src/start-server.js';
import { getPool, closePool } from '../src/config/database.js';
import { hashPassword } from '../src/modules/accounts/password.js';
import { validateResponseExample } from '../src/http/validation.js';
import { getDailyQuota } from '../src/modules/booking/service.js';
import { applyMigrations, applySeeds } from '../scripts/sql-files.js';
import { legacyFixtureSql } from './helpers/sql.js';

// Uses the same dedicated *_test database as the integration suite, each part in its own schema.
const url = process.env.E2E_TEST_DATABASE_URL;
const skip = !url && 'Set E2E_TEST_DATABASE_URL to a dedicated *_test DB';
const origin = 'http://localhost:5173';
const spec = JSON.parse(await readFile(new URL('../../contracts/openapi.json', import.meta.url), 'utf8'));
const definitions = Object.values(spec.paths).flatMap(Object.values);
const day = new Intl.DateTimeFormat('sv-SE', { timeZone: CONFIG.TIME_ZONE });
const plusDays = n => day.format(new Date(Date.now() + n * 86400000));

const ROOMS = {
  A101: { seats: 24, desks: 4, type: 'SILENT', layout: 'INDIVIDUAL_ROWS', hours: ['07:00', '22:00'] },
  A102: { seats: 24, desks: 4, type: 'GROUP', layout: 'TEAM_CLUSTERS', hours: ['07:00', '21:00'] },
  B201: { seats: 32, desks: 4, type: 'OPEN', layout: 'LONG_TABLES', hours: ['06:00', '22:00'] },
  B202: { seats: 20, desks: 4, type: 'COMPUTER', layout: 'COMPUTER_LAB', hours: ['08:00', '20:00'] },
  C301: { seats: 16, desks: 2, type: 'WINDOW', layout: 'WINDOW_LOUNGE', hours: ['07:00', '19:00'] },
  C302: { seats: 12, desks: 12, type: 'FOCUS', layout: 'FOCUS_PODS', hours: ['07:00', '22:00'] },
};

async function withSchema(t, prefix) {
  const schema = prefix + '_' + randomUUID().replaceAll('-', '');
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await admin.query('CREATE SCHEMA ' + schema);
  const local = new URL(url);
  local.searchParams.set('options', '-c search_path=' + schema);
  const db = new pg.Client({ connectionString: local.href });
  await db.connect();
  t.after(async () => {
    await db.end();
    try { await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE'); } finally { await admin.end(); }
  });
  return { db, href: local.href };
}

const count = async (db, sql, params) => (await db.query(sql, params)).rows[0].n;
async function roomCounts(db) {
  const { rows } = await db.query(`
    SELECT s.code, s.space_type, s.layout_type, to_char(s.opens_at,'HH24:MI') AS opens, to_char(s.closes_at,'HH24:MI') AS closes,
      (SELECT count(*)::int FROM desks d WHERE d.space_id=s.id) AS desks,
      (SELECT count(*)::int FROM seats st JOIN desks d ON d.id=st.desk_id WHERE d.space_id=s.id) AS seats,
      (SELECT count(*)::int FROM time_slots t WHERE t.space_id=s.id AND t.is_active) AS slots,
      (SELECT count(*)::int FROM space_amenities sa WHERE sa.space_id=s.id) AS amenities
    FROM spaces s WHERE s.code IS NOT NULL ORDER BY s.code`);
  return rows;
}

test('Database: fresh migrate + official seed, re-runs and legacy upgrade', { skip }, async t => {
  await t.test('empty database gets exactly 6 rooms and 128 seats; seed and migrate are idempotent', async t => {
    const { db } = await withSchema(t, 'seed');
    assert.deepEqual(await applyMigrations(db), ['001_initial.sql', '002_space_metadata.sql', '003_booking_extensions.sql']);
    assert.deepEqual(await applyMigrations(db), []);
    for (let run = 0; run < 2; run++) {
      await applySeeds(db);
      assert.equal(await count(db, 'SELECT count(*)::int AS n FROM spaces'), 6);
      assert.equal(await count(db, 'SELECT count(*)::int AS n FROM seats'), 128);
      assert.equal(await count(db, 'SELECT count(*)::int AS n FROM amenities'), 7);
      const rooms = await roomCounts(db);
      assert.deepEqual(rooms.map(r => r.code), Object.keys(ROOMS));
      for (const room of rooms) {
        const want = ROOMS[room.code];
        const hours = Number(want.hours[1].slice(0, 2)) - Number(want.hours[0].slice(0, 2));
        assert.deepEqual([room.seats, room.desks, room.space_type, room.layout_type, room.opens, room.closes, room.slots],
          [want.seats, want.desks, want.type, want.layout, ...want.hours, hours], room.code);
        assert.ok(room.amenities >= 3, room.code);
      }
    }
    // Every slot is 60 minutes, on the hour, inside opening hours.
    assert.equal(await count(db, `SELECT count(*)::int AS n FROM time_slots t JOIN spaces s ON s.id=t.space_id
      WHERE t.start_local<s.opens_at OR t.end_local>s.closes_at OR t.end_local-t.start_local<>interval '1 hour'`), 0);
  });

  await t.test('database created before 002 upgrades in place and keeps rooms and bookings', async t => {
    const { db } = await withSchema(t, 'legacy');
    await db.query(await readFile(new URL('../../database/migrations/001_initial.sql', import.meta.url), 'utf8'));
    await db.query(await legacyFixtureSql());
    const { rows: [user] } = await db.query(`INSERT INTO users(email,full_name,password_hash) VALUES ('old@example.invalid','Old','x') RETURNING id`);
    const { rows: [slot] } = await db.query('SELECT id, start_local FROM time_slots ORDER BY id LIMIT 1');
    await db.query(`INSERT INTO bookings(code,user_id,seat_id,slot_id,start_at,end_at,status)
      VALUES ('BK-LEGACY0001',$1,1,$2,'2030-01-02T01:00:00Z','2030-01-02T02:00:00Z','COMPLETED')`, [user.id, slot.id]);
    const powerId = (await db.query(`SELECT id FROM amenities WHERE name='Ổ điện'`)).rows[0].id;

    assert.deepEqual(await applyMigrations(db), ['001_initial.sql (baseline)', '002_space_metadata.sql', '003_booking_extensions.sql']);
    const legacy = (await db.query(`SELECT space_type, layout_type, code FROM spaces ORDER BY id`)).rows;
    assert.deepEqual(legacy, [{ space_type: 'GENERAL', layout_type: 'STANDARD', code: null }, { space_type: 'GENERAL', layout_type: 'STANDARD', code: null }]);
    await applySeeds(db);
    await applySeeds(db);
    assert.equal(await count(db, 'SELECT count(*)::int AS n FROM spaces'), 8);
    assert.equal(await count(db, 'SELECT count(*)::int AS n FROM seats'), 128 + 5);
    assert.equal(await count(db, `SELECT count(*)::int AS n FROM bookings WHERE code='BK-LEGACY0001' AND status='COMPLETED'`), 1);
    // Renamed in place: same id, links kept, no duplicate power amenity.
    assert.equal((await db.query(`SELECT id FROM amenities WHERE name='Ổ cắm điện'`)).rows[0].id, powerId);
    assert.equal(await count(db, `SELECT count(*)::int AS n FROM amenities WHERE name IN ('Ổ điện','Máy chiếu')`), 1);
    assert.equal(await count(db, 'SELECT count(*)::int AS n FROM space_amenities WHERE amenity_id=$1', [powerId]), 1 + 6);
  });
});

function client(base) {
  let session = '';
  return async (name, { id, query, body, status, code } = {}) => {
    const op = resolveOperation(name, { id }, query);
    const response = await fetch(base + op.path, {
      method: op.method,
      headers: { Origin: origin, Cookie: session, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const result = await response.json();
    assert.ok([status ?? op.successStatus].flat().includes(response.status), name + ' ' + response.status + ' ' + result.code);
    validateResponseExample(name, response.status, result);
    if (!response.ok) {
      const errors = definitions.find(o => o.operationId === name)['x-error-codes'];
      assert.ok(errors[response.status].includes(result.code), name + ' ' + result.code);
      if (code) assert.equal(result.code, code);
    }
    if (name === 'login' && response.ok) session = response.headers.get('set-cookie').split(';')[0];
    return result;
  };
}

test('HTTP: daily quota, concurrency, combined filters and availability calendar', { skip }, async t => {
  const { db, href } = await withSchema(t, 'studyspace');
  await applyMigrations(db);
  await applySeeds(db);
  process.env.DATABASE_URL = href;
  process.env.JWT_SECRET = randomUUID() + randomUUID();
  process.env.APP_ORIGIN = origin;
  const password = randomUUID();
  await db.query(`INSERT INTO users(email,full_name,role,password_hash) VALUES ('qa-admin@example.invalid','QA','ADMIN',$1)`,
    [await hashPassword(password)]);
  const api = await startServer(0);
  t.after(async () => { await api.stop(); await closePool(); });
  const base = 'http://127.0.0.1:' + api.server.address().port + '/api/v1';
  const [admin, a, b] = [client(base), client(base), client(base)];
  await admin('login', { body: { email: 'qa-admin@example.invalid', password } });
  const ids = {};
  for (const [name, who] of [['a', a], ['b', b]]) {
    const body = { email: name + '@example.invalid', password };
    ids[name] = (await who('register', { body: { ...body, fullName: 'SV ' + name } })).data.id;
    await who('login', { body });
  }

  const rooms = {};
  for (const space of (await a('listSpaces', { query: { limit: 100 } })).data) rooms[space.code] = space;
  assert.deepEqual(Object.keys(rooms).sort(), Object.keys(ROOMS));
  const slotCache = {};
  async function slot(code, hour) {
    const id = rooms[code].id;
    slotCache[id] ??= (await a('getSpace', { id })).data.slots;
    return slotCache[id].find(s => s.startLocal === hour);
  }
  async function seatsOf(who, code, date, hour) {
    const id = rooms[code].id;
    return (await who('getAvailability', { id, query: { date, slotId: (await slot(code, hour)).id } })).data.seats;
  }
  async function key(code, date, hour, index = 0) {
    const seats = await seatsOf(a, code, date, hour);
    return { date, slotId: (await slot(code, hour)).id, seatId: seats.filter(s => s.reason !== 'BOOKED')[index].seatId };
  }
  const book = (who, body, status, errorCode) => who('createBooking', { body, status, code: errorCode });
  const quota = async (who, date) => (await who('getMyBookingQuota', { query: { date } })).data;
  const plan = [['A101', '07:00'], ['A102', '08:00'], ['B201', '09:00'], ['B202', '10:00'], ['C301', '11:00'], ['C302', '12:00']];
  const d1 = plusDays(1), d2 = plusDays(2), d3 = plusDays(3);
  const made = [];

  await t.test('6 hours in 6 different rooms succeed, the 7th is rejected with 409', async () => {
    assert.deepEqual(await quota(a, d1), { date: d1, limitSlots: 6, usedSlots: 0, remainingSlots: 6, slotMinutes: 60 });
    for (const [code, hour] of plan) made.push((await book(a, await key(code, d1, hour))).data);
    assert.equal(new Set(made.map(m => m.spaceId)).size, 6);
    assert.deepEqual(await quota(a, d1), { date: d1, limitSlots: 6, usedSlots: 6, remainingSlots: 0, slotMinutes: 60 });
    const denied = await book(a, await key('A101', d1, '13:00'), 409, 'DAILY_BOOKING_LIMIT_EXCEEDED');
    assert.deepEqual(denied.details.quota, { date: d1, limitSlots: 6, usedSlots: 6, remainingSlots: 0, slotMinutes: 60 });
    // Another day and another student are unaffected.
    await book(a, await key('A101', d2, '13:00'));
    await book(b, await key('A101', d1, '13:00'));
    assert.equal(await count(db, 'SELECT count(*)::int AS n FROM bookings WHERE user_id=$1', [ids.a]), 7);
  });

  await t.test('two rooms at the same hour are rejected even when the quota allows it', async () => {
    await book(b, await key('A102', d1, '13:00'), 409, 'STUDENT_SLOT_CONFLICT');
    assert.equal((await quota(b, d1)).usedSlots, 1);
  });

  await t.test('cancel returns the quota; REJECTED and EXPIRED free it, COMPLETED and NO_SHOW do not', async () => {
    await a('cancelMyBooking', { id: made[0].id, body: {} });
    assert.equal((await quota(a, d1)).remainingSlots, 1);
    const again = (await book(a, await key('A101', d1, '13:00'))).data;
    assert.equal((await quota(a, d1)).usedSlots, 6);
    await db.query(`UPDATE bookings SET status='COMPLETED' WHERE id=$1`, [made[1].id]);
    await db.query(`UPDATE bookings SET status='NO_SHOW' WHERE id=$1`, [made[2].id]);
    assert.equal((await quota(a, d1)).usedSlots, 6);
    await book(a, await key('A101', d1, '14:00'), 409, 'DAILY_BOOKING_LIMIT_EXCEEDED');
    await admin('rejectBooking', { id: made[3].id, body: { reason: 'Kiểm tra quota' } });
    await db.query(`UPDATE bookings SET status='EXPIRED' WHERE id=$1`, [made[4].id]);
    assert.deepEqual(await quota(a, d1), { date: d1, limitSlots: 6, usedSlots: 4, remainingSlots: 2, slotMinutes: 60 });
    await book(a, await key('B201', d1, '14:00'));
    await book(a, await key('B201', d1, '15:00'));
    await book(a, await key('B201', d1, '16:00'), 409, 'DAILY_BOOKING_LIMIT_EXCEEDED');
    assert.equal(again.status, 'PENDING');
  });

  await t.test('concurrent requests with one slot of quota left: at most one succeeds', async () => {
    for (const hour of ['07:00', '08:00', '09:00', '10:00', '11:00']) await book(b, await key('B201', d3, hour));
    const bodies = await Promise.all([['A101', '13:00'], ['A102', '14:00'], ['C302', '15:00']].map(([c, h]) => key(c, d3, h)));
    const results = await Promise.all(bodies.map(body => book(b, body, [201, 409])));
    assert.equal(results.filter(r => r.data).length, 1);
    assert.deepEqual(results.filter(r => !r.data).map(r => r.code), ['DAILY_BOOKING_LIMIT_EXCEEDED', 'DAILY_BOOKING_LIMIT_EXCEEDED']);
    assert.equal((await quota(b, d3)).usedSlots, 6);
  });

  await t.test('day boundary follows Asia/Ho_Chi_Minh, not UTC', async () => {
    const now = new Date('2030-01-01T17:30:00Z'); // 2030-01-02 00:30 in Vietnam
    const slotId = (await slot('A101', '07:00')).id;
    const seat = (await seatsOf(a, 'A101', d1, '07:00'))[5].seatId;
    // 23:00 local on 01-02 and 00:00 local on 01-03 are both 01-02 in UTC.
    await db.query(`INSERT INTO bookings(code,user_id,seat_id,slot_id,start_at,end_at,status) VALUES
      ('BK-BOUNDARY01',$1,$2,$3,'2030-01-02T16:00:00Z','2030-01-02T17:00:00Z','CONFIRMED'),
      ('BK-BOUNDARY02',$1,$2,$3,'2030-01-02T17:00:00Z','2030-01-02T18:00:00Z','CONFIRMED')`, [ids.b, seat, slotId]);
    const student = { id: ids.b, role: 'STUDENT', isActive: true };
    assert.equal((await getDailyQuota({ date: '2030-01-02' }, student, { now, alreadySynced: true })).usedSlots, 1);
    assert.equal((await getDailyQuota({ date: '2030-01-03' }, student, { now, alreadySynced: true })).usedSlots, 1);
    await db.query(`DELETE FROM bookings WHERE code LIKE 'BK-BOUNDARY%'`);
  });

  await t.test('combined filters, sorting and pagination over the full result', async () => {
    const codes = async query => (await a('listSpaces', { query: { limit: 100, ...query } })).data.map(s => s.code);
    const amenity = {};
    for (const space of Object.values(rooms)) for (const am of space.amenities) amenity[am.name] = am.id;
    assert.deepEqual(await codes({ q: 'lab' }), ['B202']);
    assert.deepEqual(await codes({ q: 'c30' }), ['C301', 'C302']);
    assert.deepEqual(await codes({ q: 'Tòa B' }), ['B201', 'B202']);
    assert.deepEqual(await codes({ spaceType: 'GROUP' }), ['A102']);
    assert.deepEqual(await codes({ building: 'c' }), ['C301', 'C302']);
    assert.deepEqual(await codes({ floor: 2 }), ['B201', 'B202']);
    assert.deepEqual(await codes({ amenityIds: String(amenity['Máy tính']) }), ['B202']);
    assert.deepEqual(await codes({ amenityIds: [amenity['Wi-Fi'], amenity['Bảng trắng']].join(',') }), ['A102', 'B201']);
    assert.deepEqual(await codes({ minCapacity: 20, maxCapacity: 24 }), ['A101', 'A102', 'B202']);
    assert.deepEqual(await codes({ building: 'A', minCapacity: 24, amenityIds: String(amenity['Không gian yên tĩnh']) }), ['A101']);
    assert.deepEqual(await codes({ sort: 'capacityDesc' }), ['B201', 'A101', 'A102', 'B202', 'C301', 'C302']);
    assert.deepEqual(await codes({ sort: 'capacityAsc' }), ['C302', 'C301', 'B202', 'A101', 'A102', 'B201']);
    assert.deepEqual(await codes({ sort: 'name' }), ['B202', 'C302', 'B201', 'A101', 'A102', 'C301']);
    const page = await a('listSpaces', { query: { sort: 'name', limit: 2, page: 3 } });
    assert.deepEqual([page.data.map(s => s.code), page.meta.total], [['A102', 'C301'], 6]);
    await a('listSpaces', { query: { minCapacity: 30, maxCapacity: 10 }, status: 400, code: 'INVALID_INPUT' });

    // Fill C302 at 18:00 with maintenance: it disappears from onlyAvailable everywhere, not just on one page.
    const c302 = await seatsOf(a, 'C302', d2, '18:00');
    const adminId = (await db.query(`SELECT id FROM users WHERE role='ADMIN'`)).rows[0].id;
    const startAt = new Date(d2 + 'T18:00:00+07:00');
    for (const seat of c302) await db.query(`INSERT INTO maintenance_blocks(seat_id,start_at,end_at,reason,created_by)
      VALUES ($1,$2,$3,'Bảo trì',$4)`, [seat.seatId, startAt, new Date(+startAt + 3600000), adminId]);
    await book(b, await key('B201', d2, '18:00'));
    const at = { date: d2, startLocal: '18:00' };
    const all = (await a('listSpaces', { query: { ...at, sort: 'availableDesc', limit: 100 } })).data;
    assert.deepEqual(all.map(s => [s.code, s.availableSeats]),
      [['B201', 31], ['A101', 24], ['A102', 24], ['B202', 20], ['C301', 16], ['C302', 0]]);
    assert.ok(all.every(s => s.matchingSlotId && s.hasOwnBooking === false));
    const free = await a('listSpaces', { query: { ...at, onlyAvailable: true, limit: 2, page: 3 } });
    assert.deepEqual([free.data.map(s => s.code), free.meta.total], [['C301'], 5]);
    assert.equal((await b('listSpaces', { query: { ...at, onlyAvailable: true } })).meta.total, 0);
    assert.equal((await a('listSpaces', { query: { ...at, spaceType: 'FOCUS', onlyAvailable: true } })).meta.total, 0);
    for (const s of all) {
      const seats = await seatsOf(a, s.code, d2, '18:00');
      assert.equal(s.availableSeats, seats.filter(x => x.available).length, s.code);
    }
  });

  await t.test('calendar: one request, consistent with the seat map, quota per day and roles', async () => {
    const id = rooms.C302.id;
    const calendar = (await a('getSpaceCalendar', { id })).data;
    assert.deepEqual([calendar.from, calendar.to, calendar.days.length, calendar.slots.length], [plusDays(0), plusDays(7), 8, 15]);
    assert.equal(calendar.days.filter(d => d.isToday).length, 1);
    for (const [index, dayEntry] of calendar.days.entries()) {
      assert.equal(dayEntry.date, plusDays(index));
      assert.deepEqual(dayEntry.quota, await quota(a, dayEntry.date));
      assert.equal(dayEntry.cells.length, 15);
    }
    const cell = (date, hour) => calendar.days.find(x => x.date === date).cells
      .find(c => c.slotId === calendar.slots.find(s => s.startLocal === hour).id);
    assert.deepEqual([cell(d2, '18:00').availableSeats, cell(d2, '18:00').totalSeats], [0, 12]);
    assert.deepEqual([cell(d1, '12:00').availableSeats, cell(d1, '12:00').myBooking], [11, true]);
    const mine = (await b('getSpaceCalendar', { id })).data;
    assert.equal(mine.days.find(x => x.date === d3).cells.find(c => c.slotId === calendar.slots.find(s => s.startLocal === '07:00').id).myBooking, true);
    // Physical availability in the calendar equals free seats on the seat map at the same moment.
    for (const [date, hour] of [[d1, '12:00'], [d2, '18:00'], [d3, '15:00'], [d1, '07:00']]) {
      const seats = await seatsOf(b, 'C302', date, hour);
      const physical = seats.filter(s => ['AVAILABLE', 'STUDENT_SLOT_CONFLICT'].includes(s.reason)).length;
      const fresh = (await b('getSpaceCalendar', { id })).data;
      const c = fresh.days.find(x => x.date === date).cells.find(x => x.slotId === fresh.slots.find(s => s.startLocal === hour).id);
      assert.equal(c.availableSeats, physical, date + ' ' + hour);
    }
    // A disabled seat leaves the total; started slots are PAST with nothing bookable.
    const c301 = await seatsOf(a, 'C301', d1, '07:00');
    await admin('adminPatchSeat', { id: c301[c301.length - 1].seatId, body: { isActive: false } });
    const lounge = (await a('getSpaceCalendar', { id: rooms.C301.id })).data;
    assert.ok(lounge.days.flatMap(x => x.cells).every(c => c.totalSeats === 15));
    for (const c of lounge.days[0].cells) {
      if (c.state === 'PAST') assert.equal(c.availableSeats, 0);
      else assert.ok(Date.parse(c.startAt) > Date.now());
    }
    await admin('getSpaceCalendar', { id, status: 403, code: 'FORBIDDEN' });
    await admin('getMyBookingQuota', { status: 403, code: 'FORBIDDEN' });
    await a('getSpaceCalendar', { id: 999999, status: 404, code: 'NOT_FOUND' });
    await a('getMyBookingQuota', { query: { date: plusDays(8) }, status: 400, code: 'OUTSIDE_BOOKING_WINDOW' });
    assert.equal((await a('getMyBookingQuota')).data.date, plusDays(0));
  });

  await t.test('admin room metadata: defaults, normalized code, uniqueness and layout choice', async () => {
    const body = { name: 'Phòng QA', location: 'Tòa D · Tầng 4', opensAt: '08:00', closesAt: '12:00' };
    const created = (await admin('adminCreateSpace', { body })).data;
    assert.deepEqual([created.code, created.spaceType, created.layoutType, created.building, created.floor],
      [null, 'GENERAL', 'STANDARD', null, null]);
    await admin('adminCreateSpace', { body: { ...body, name: 'Phòng QA 2', code: 'a101' }, status: 409, code: 'DUPLICATE_RESOURCE' });
    await admin('adminCreateSpace', { body: { ...body, name: 'Phòng QA 3', layoutType: 'ROUND' }, status: 400 });
    const patched = (await admin('adminPatchSpace', { id: created.id, body: {
      code: 'd401', spaceType: 'GROUP', layoutType: 'TEAM_CLUSTERS', building: ' D ', floor: 4 } })).data;
    assert.deepEqual([patched.code, patched.spaceType, patched.layoutType, patched.building, patched.floor],
      ['D401', 'GROUP', 'TEAM_CLUSTERS', 'D', 4]);
    await admin('adminPatchSpace', { id: created.id, body: { code: 'B201' }, status: 409, code: 'DUPLICATE_RESOURCE' });
    const listed = (await a('listSpaces', { query: { q: 'd401' } })).data;
    assert.deepEqual(listed.map(s => [s.code, s.layoutType, s.capacity]), [['D401', 'TEAM_CLUSTERS', 0]]);
    assert.equal((await admin('adminPatchSpace', { id: created.id, body: { code: null } })).data.code, null);
  });
});
