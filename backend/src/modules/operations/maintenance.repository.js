import { heldAt } from '../waitlist/repository.js';
import { getPool } from '../../config/database.js';
import { CONFIG } from '../../../../contracts/domain.js';

/** TV7 — data access cho maintenance_blocks và đọc booking bị ảnh hưởng (CHỈ ĐỌC; đổi trạng thái đi qua TV4).
 * Mọi hàm nhận `db` (pool hoặc tx) làm tham số đầu để service chạy chung một transaction.
 */
const TZ = CONFIG.TIME_ZONE;
const iso = (value) => (value == null ? null : new Date(value).toISOString());

const BLOCK_COLUMNS = 'id, seat_id, start_at, end_at, reason, active, created_by, created_at, released_at';
export const toBlock = (row) => ({
  id: row.id,
  seatId: row.seat_id,
  startAt: iso(row.start_at),
  endAt: iso(row.end_at),
  reason: row.reason,
  active: row.active,
  createdBy: row.created_by,
  createdAt: iso(row.created_at),
  releasedAt: iso(row.released_at),
});

const BOOKING_SELECT = `
  SELECT b.id, b.code, b.user_id, sp.id AS space_id, sp.name AS space_name, d.id AS desk_id, d.code AS desk_code,
         se.id AS seat_id, se.code AS seat_code, b.slot_id, b.start_at, b.end_at, b.status, b.reason,
         b.checked_in_at, b.checked_out_at, b.created_at, b.updated_at
  FROM bookings b
  JOIN seats se ON se.id = b.seat_id
  JOIN desks d ON d.id = se.desk_id
  JOIN spaces sp ON sp.id = d.space_id`;
export const toBooking = (row) => ({
  id: row.id,
  code: row.code,
  userId: row.user_id,
  spaceId: row.space_id,
  spaceName: row.space_name,
  deskId: row.desk_id,
  deskCode: row.desk_code,
  seatId: row.seat_id,
  seatCode: row.seat_code,
  slotId: row.slot_id,
  startAt: iso(row.start_at),
  endAt: iso(row.end_at),
  status: row.status,
  reason: row.reason ?? null,
  checkedInAt: iso(row.checked_in_at),
  checkedOutAt: iso(row.checked_out_at),
  createdAt: iso(row.created_at),
  updatedAt: iso(row.updated_at),
});

// Pool chỉ được lấy khi thật sự query, để import module không cần DATABASE_URL.
export const defaultDb = { query: (...args) => getPool().query(...args) };

export function createMaintenanceRepository() {
  return {
    heldAt,
    async blockTarget(db, id) {
      const { rows } = await db.query(`SELECT mb.seat_id,d.space_id FROM maintenance_blocks mb
        JOIN seats s ON s.id=mb.seat_id JOIN desks d ON d.id=s.desk_id WHERE mb.id=$1`, [id]);
      return rows[0];
    },
    /** Ghế → bàn → không gian, cùng slot và khung giờ UTC suy ra từ ngày local + slot. null nếu ghế không tồn tại. */
    async findContext(db, { seatId, slotId, date }) {
      const { rows } = await db.query(
        `SELECT se.id AS seat_id, sp.id AS space_id,
                ts.id AS slot_id, ts.space_id AS slot_space_id, ts.is_active AS slot_active,
                (ts.start_local >= sp.opens_at AND ts.end_local <= sp.closes_at) AS slot_in_hours,
                ($3::date + ts.start_local) AT TIME ZONE '${TZ}' AS start_at,
                ($3::date + ts.end_local) AT TIME ZONE '${TZ}' AS end_at
         FROM seats se
         JOIN desks d ON d.id = se.desk_id
         JOIN spaces sp ON sp.id = d.space_id
         LEFT JOIN time_slots ts ON ts.id = $2
         WHERE se.id = $1`,
        [seatId, slotId, date],
      );
      const row = rows[0];
      if (!row) return null;
      return {
        seatId: row.seat_id,
        spaceId: row.space_id,
        slotFound: row.slot_id != null,
        slotSpaceId: row.slot_space_id,
        slotActive: row.slot_active,
        slotInHours: row.slot_in_hours,
        startAt: row.start_at == null ? null : new Date(row.start_at),
        endAt: row.end_at == null ? null : new Date(row.end_at),
      };
    },

    async findActiveBlock(db, { seatId, startAt }) {
      const { rows } = await db.query(
        `SELECT ${BLOCK_COLUMNS} FROM maintenance_blocks WHERE seat_id = $1 AND start_at = $2 AND active`,
        [seatId, startAt],
      );
      return rows[0] ? toBlock(rows[0]) : null;
    },

    /** Đơn đang giữ chỗ (PENDING/CONFIRMED/IN_USE) của ghế tại start_at, id tăng. */
    async findHoldingBookings(db, { seatId, startAt }) {
      const { rows } = await db.query(
        `${BOOKING_SELECT}
         WHERE b.seat_id = $1 AND b.start_at <= $2 AND b.end_at > $2 AND b.status IN ('PENDING', 'CONFIRMED', 'IN_USE')
         ORDER BY b.id`,
        [seatId, startAt],
      );
      return rows.map(toBooking);
    },

    async insertBlock(db, { seatId, startAt, endAt, reason, createdBy }) {
      const { rows } = await db.query(
        `INSERT INTO maintenance_blocks (seat_id, start_at, end_at, reason, created_by)
         VALUES ($1, $2, $3, $4, $5) RETURNING ${BLOCK_COLUMNS}`,
        [seatId, startAt, endAt, reason, createdBy],
      );
      return toBlock(rows[0]);
    },

    /** from/to là ngày local inclusive; sắp xếp startAt desc, id desc theo contract. */
    async list(db, { from, to, seatId, active, page, limit }) {
      const where = [];
      const params = [];
      const add = (sql, value) => { params.push(value); where.push(sql.replace('?', `$${params.length}`)); };
      if (from) add(`start_at >= (?::date)::timestamp AT TIME ZONE '${TZ}'`, from);
      if (to) add(`start_at < (?::date + 1)::timestamp AT TIME ZONE '${TZ}'`, to);
      if (seatId) add('seat_id = ?', seatId);
      if (active !== undefined) add('active = ?', active);
      const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const count = await db.query(`SELECT count(*)::int AS total FROM maintenance_blocks ${clause}`, params);
      const { rows } = await db.query(
        `SELECT ${BLOCK_COLUMNS} FROM maintenance_blocks ${clause}
         ORDER BY start_at DESC, id DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, (page - 1) * limit],
      );
      return { items: rows.map(toBlock), total: count.rows[0].total };
    },

    /** active → inactive nguyên tử; null nếu không có block active với id này. Không đụng booking. */
    async releaseActive(db, id) {
      const { rows } = await db.query(
        `UPDATE maintenance_blocks SET active = false, released_at = now()
         WHERE id = $1 AND active RETURNING ${BLOCK_COLUMNS}`,
        [id],
      );
      return rows[0] ? toBlock(rows[0]) : null;
    },

    async exists(db, id) {
      const { rows } = await db.query('SELECT 1 FROM maintenance_blocks WHERE id = $1', [id]);
      return rows.length > 0;
    },
  };
}
