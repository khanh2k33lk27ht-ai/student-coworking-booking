import { createHash } from 'node:crypto';
import { getPool } from '../../config/database.js';
import { CONFIG } from '../../../../contracts/domain.js';

const TZ = CONFIG.TIME_ZONE;
const iso = (v) => (v == null ? null : new Date(v).toISOString());
export const defaultDb = { query: (...args) => getPool().query(...args) };

export const toRelocation = (r) => ({
  id: r.id,
  operationId: r.operation_id,
  maintenanceBlockId: r.maintenance_block_id ?? null,
  bookingId: r.booking_id,
  oldSeatId: r.old_seat_id,
  newSeatId: r.new_seat_id,
  reason: r.reason,
  actorId: r.actor_id,
  createdAt: iso(r.created_at),
});

export const toNotification = (r) => ({
  id: r.id,
  userId: r.user_id,
  type: r.type,
  bookingId: r.booking_id ?? null,
  message: r.message,
  readAt: iso(r.read_at),
  createdAt: iso(r.created_at),
});

export const toHistory = (r) => ({
  id: r.id,
  bookingId: r.booking_id ?? null,
  actorId: r.actor_id ?? null,
  action: r.action,
  oldSnapshot: r.old_snapshot ?? null,
  newSnapshot: r.new_snapshot ?? null,
  reason: r.reason ?? null,
  createdAt: iso(r.created_at),
});

export function makeEventKey(parts) {
  return createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 48);
}

export function createRelocationRepository() {
  return {
    async resolveTargetSeatIds(db, scopeType, targetIds) {
      if (scopeType === 'SEAT') {
        const { rows } = await db.query(
          `SELECT se.id, d.space_id, se.desk_id, se.code, d.code AS desk_code, se.is_active AND d.is_active AS active
           FROM seats se JOIN desks d ON d.id = se.desk_id WHERE se.id = ANY($1::int[]) ORDER BY se.id`,
          [targetIds],
        );
        return rows;
      }
      const { rows } = await db.query(
        `SELECT se.id, d.space_id, se.desk_id, se.code, d.code AS desk_code, se.is_active AND d.is_active AS active
         FROM seats se JOIN desks d ON d.id = se.desk_id WHERE d.id = ANY($1::int[]) ORDER BY se.id`,
        [targetIds],
      );
      return rows;
    },

    async findSlots(db, spaceId, slotIds) {
      const { rows } = await db.query(
        `SELECT ts.id, ts.space_id, ts.start_local, ts.end_local, ts.is_active,
                (ts.start_local >= sp.opens_at AND ts.end_local <= sp.closes_at) AS in_hours, sp.opens_at, sp.closes_at
         FROM time_slots ts JOIN spaces sp ON sp.id = ts.space_id
         WHERE ts.space_id = $1 AND ts.id = ANY($2::int[]) ORDER BY ts.id`,
        [spaceId, slotIds],
      );
      return rows;
    },

    async slotWindow(db, date, slotId) {
      const { rows } = await db.query(
        `SELECT ($1::date + ts.start_local) AT TIME ZONE '${TZ}' AS start_at,
                ($1::date + ts.end_local) AT TIME ZONE '${TZ}' AS end_at
         FROM time_slots ts WHERE ts.id = $2`,
        [date, slotId],
      );
      return rows[0] ? { startAt: new Date(rows[0].start_at), endAt: new Date(rows[0].end_at) } : null;
    },

    async findActiveBlocksForSeatsAt(db, seatIds, startAt) {
      const { rows } = await db.query(
        `SELECT id, seat_id FROM maintenance_blocks WHERE active AND seat_id = ANY($1::int[]) AND start_at = $2`,
        [seatIds, startAt],
      );
      return rows;
    },

    async findHoldingBookingsForSeatsAt(db, seatIds, startAt) {
      const { rows } = await db.query(
        `SELECT b.id, b.code, b.version, b.user_id, b.seat_id, se.code AS seat_code, d.id AS desk_id, d.code AS desk_code,
                d.space_id, b.slot_id, b.start_at, b.end_at, b.status
         FROM bookings b
         JOIN seats se ON se.id = b.seat_id
         JOIN desks d ON d.id = se.desk_id
         WHERE b.seat_id = ANY($1::int[]) AND b.start_at = $2
           AND b.status IN ('PENDING', 'CONFIRMED', 'IN_USE')
         ORDER BY b.id`,
        [seatIds, startAt],
      );
      return rows;
    },

    async findCandidateSeats(db, { spaceId, startAt, excludeSeatIds, userId }) {
      const { rows } = await db.query(
        `SELECT se.id, se.desk_id, se.code AS seat_code, d.code AS desk_code
         FROM seats se JOIN desks d ON d.id = se.desk_id
         WHERE d.space_id = $1 AND se.is_active AND d.is_active
           AND NOT (se.id = ANY($2::int[]))
           AND NOT EXISTS (SELECT 1 FROM maintenance_blocks mb WHERE mb.active AND mb.seat_id = se.id AND mb.start_at = $3)
           AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.seat_id = se.id AND b.start_at = $3 AND b.status IN ('PENDING', 'CONFIRMED', 'IN_USE'))
           AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.user_id = $4 AND b.start_at = $3 AND b.status IN ('PENDING', 'CONFIRMED', 'IN_USE'))
         ORDER BY d.id, se.id`,
        [spaceId, excludeSeatIds, startAt, userId],
      );
      return rows;
    },

    async insertBlockWithOperation(db, { seatId, startAt, endAt, reason, createdBy, operationId }) {
      const { rows } = await db.query(
        `INSERT INTO maintenance_blocks (seat_id, start_at, end_at, reason, created_by, operation_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, seat_id, start_at, end_at, reason, active, created_by, created_at, released_at, operation_id`,
        [seatId, startAt, endAt, reason, createdBy, operationId],
      );
      const r = rows[0];
      return {
        id: r.id, seatId: r.seat_id, startAt: iso(r.start_at), endAt: iso(r.end_at),
        reason: r.reason, active: r.active, createdBy: r.created_by,
        createdAt: iso(r.created_at), releasedAt: iso(r.released_at), operationId: r.operation_id,
      };
    },

    async insertRelocationRecord(db, rec) {
      const { rows } = await db.query(
        `INSERT INTO relocation_records
           (operation_id, maintenance_block_id, booking_id, old_seat_id, new_seat_id, reason, actor_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [rec.operationId, rec.maintenanceBlockId, rec.bookingId, rec.oldSeatId, rec.newSeatId, rec.reason, rec.actorId],
      );
      return toRelocation(rows[0]);
    },

    async insertBookingHistory(db, entry) {
      const { rows } = await db.query(
        `INSERT INTO booking_history (booking_id, actor_id, action, old_snapshot, new_snapshot, reason)
         VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6) RETURNING *`,
        [entry.bookingId, entry.actorId, entry.action, JSON.stringify(entry.oldSnapshot ?? null), JSON.stringify(entry.newSnapshot ?? null), entry.reason ?? null],
      );
      return toHistory(rows[0]);
    },

    async insertNotification(db, notif) {
      const { rows } = await db.query(
        `INSERT INTO notifications (user_id, type, booking_id, message, event_key)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (event_key) DO NOTHING RETURNING *`,
        [notif.userId, notif.type, notif.bookingId ?? null, notif.message, notif.eventKey],
      );
      return rows[0] ? toNotification(rows[0]) : null;
    },

    async listRelocationsByBlock(db, blockId) {
      const { rows } = await db.query(
        `SELECT rr.* FROM relocation_records rr
         JOIN maintenance_blocks mb ON mb.id = rr.maintenance_block_id
         WHERE rr.maintenance_block_id = $1
         ORDER BY rr.id ASC`,
        [blockId],
      );
      return rows.map(toRelocation);
    },

    async blockExists(db, blockId) {
      const { rows } = await db.query('SELECT 1 FROM maintenance_blocks WHERE id = $1', [blockId]);
      return rows.length > 0;
    },

    async listNotifications(db, userId, { page, limit }) {
      const count = await db.query('SELECT count(*)::int AS total FROM notifications WHERE user_id = $1', [userId]);
      const { rows } = await db.query(
        `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
        [userId, limit, (page - 1) * limit],
      );
      return { items: rows.map(toNotification), total: count.rows[0].total };
    },

    async markNotificationRead(db, id, userId) {
      const { rows } = await db.query(
        `UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND user_id = $2 RETURNING *`,
        [id, userId],
      );
      return rows[0] ? toNotification(rows[0]) : null;
    },

    async getReservationHistory(db, bookingId, actor) {
      if (actor.role !== 'ADMIN') {
        const { rows } = await db.query('SELECT user_id FROM bookings WHERE id = $1', [bookingId]);
        if (!rows.length || rows[0].user_id !== actor.id) return null;
      }
      const { rows } = await db.query(
        `SELECT * FROM booking_history WHERE booking_id = $1 ORDER BY created_at DESC, id DESC`,
        [bookingId],
      );
      return rows.map(toHistory);
    },
  };
}