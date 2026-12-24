import { getPool } from '../../config/database.js';

/** TV7 — data access cho violation_reports. Chỉ SQL + map DTO; guard nghiệp vụ nằm ở violations.service.js. */
const COLUMNS = 'id, booking_id, reporter_id, description, status, created_at, resolved_by, resolution_note, resolved_at';
const iso = (value) => (value == null ? null : new Date(value).toISOString());

/** Row snake_case → Violation DTO (contracts/openapi.json), đủ mọi key nullable. */
export const toViolation = (row) => ({
  id: row.id,
  bookingId: row.booking_id,
  reporterId: row.reporter_id,
  description: row.description,
  status: row.status,
  createdAt: iso(row.created_at),
  resolvedBy: row.resolved_by ?? null,
  resolutionNote: row.resolution_note ?? null,
  resolvedAt: iso(row.resolved_at),
});

// Pool chỉ được lấy khi thật sự query, để import module không cần DATABASE_URL.
const defaultDb = { query: (...args) => getPool().query(...args) };

/** @param {{query:(sql:string,params?:unknown[])=>Promise<{rows:any[]}>}} [db] pool hoặc tx */
export function createViolationRepository(db = defaultDb) {
  return {
    /** Tạo OPEN chỉ khi booking thuộc reporter; null nếu đơn không tồn tại hoặc của người khác (một câu lệnh, không race). */
    async insertForOwner({ bookingId, reporterId, description }) {
      const { rows } = await db.query(
        `INSERT INTO violation_reports (booking_id, reporter_id, description)
         SELECT b.id, $2, $3 FROM reservations b WHERE b.id = $1 AND b.user_id = $2
         RETURNING ${COLUMNS}`,
        [bookingId, reporterId, description],
      );
      return rows[0] ? toViolation(rows[0]) : null;
    },

    /** Lọc status/bookingId, sắp xếp createdAt desc, id desc theo contract. */
    async list({ status, bookingId, page, limit }) {
      const where = [];
      const params = [];
      if (status) { params.push(status); where.push(`status = $${params.length}`); }
      if (bookingId) { params.push(bookingId); where.push(`booking_id = $${params.length}`); }
      const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const count = await db.query(`SELECT count(*)::int AS total FROM violation_reports ${clause}`, params);
      const { rows } = await db.query(
        `SELECT ${COLUMNS} FROM violation_reports ${clause}
         ORDER BY created_at DESC, id DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, (page - 1) * limit],
      );
      return { items: rows.map(toViolation), total: count.rows[0].total };
    },

    /** OPEN → RESOLVED nguyên tử; null nếu không có bản ghi OPEN với id này (đã RESOLVED hoặc không tồn tại). */
    async resolveOpen(id, { resolvedBy, resolutionNote }) {
      const { rows } = await db.query(
        `UPDATE violation_reports
         SET status = 'RESOLVED', resolved_by = $2, resolution_note = $3, resolved_at = now()
         WHERE id = $1 AND status = 'OPEN'
         RETURNING ${COLUMNS}`,
        [id, resolvedBy, resolutionNote],
      );
      return rows[0] ? toViolation(rows[0]) : null;
    },

    async exists(id) {
      const { rows } = await db.query('SELECT 1 FROM violation_reports WHERE id = $1', [id]);
      return rows.length > 0;
    },
  };
}
