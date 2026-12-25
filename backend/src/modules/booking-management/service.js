import { extensionFields } from '../booking/repository.js';
import { CONFIG, BOOKING_ACTION } from '../../../../contracts/domain.js';
import { getPool } from '../../config/database.js';
import { AppError } from '../../http/respond.js';
import {
  transitionBooking as defaultTransitionBooking,
  syncDueBookings as defaultSyncDueBookings,
} from '../booking/service.js';

// At most two extensions per session. Cancelled hours remain visible in history only.
const sessionColumns = `b.extended_from_id, b.extension_count, b.extended_at,
           root.code AS session_code, root.start_at AS session_start,
           COALESCE(second_ext.end_at, first_ext.end_at, root.end_at) AS session_end,
           COALESCE(second_ext.extension_count, first_ext.extension_count, 0) AS session_extensions`;
const sessionJoins = `LEFT JOIN bookings parent ON parent.id=b.extended_from_id
         JOIN bookings root ON root.id=COALESCE(parent.extended_from_id, parent.id, b.id)
         LEFT JOIN bookings first_ext ON first_ext.extended_from_id=root.id AND first_ext.status<>'CANCELLED'
         LEFT JOIN bookings second_ext ON second_ext.extended_from_id=first_ext.id AND second_ext.status<>'CANCELLED'`;

const toIso = (val) => (val ? new Date(val).toISOString() : null);

function mapBookingRow(row) {
  return {
    ...extensionFields(row),
    ...((row.extended_from_id || row.session_extensions) && {
      sessionCode: row.session_code, sessionStartAt: toIso(row.session_start),
      sessionEndAt: toIso(row.session_end), sessionExtensions: row.session_extensions,
    }),
    id: Number(row.id),
    code: row.code,
    userId: Number(row.user_id),
    spaceId: Number(row.space_id),
    spaceName: row.space_name,
    deskId: Number(row.desk_id),
    deskCode: row.desk_code,
    seatId: Number(row.seat_id),
    seatCode: row.seat_code,
    slotId: Number(row.slot_id),
    startAt: toIso(row.start_at),
    endAt: toIso(row.end_at),
    status: row.status,
    reason: row.reason ?? null,
    checkedInAt: toIso(row.checked_in_at),
    checkedOutAt: toIso(row.checked_out_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapAdminBookingRow(row) {
  return {
    booking: mapBookingRow(row),
    student: {
      id: Number(row.student_id),
      fullName: row.student_full_name,
      email: row.student_email,
    },
  };
}

export function createBookingManagementService(deps = {}) {
  const query = deps.query || ((sql, params) => getPool().query(sql, params));
  const transitionBooking = deps.transitionBooking || defaultTransitionBooking;
  const syncDueBookings = deps.syncDueBookings || defaultSyncDueBookings;

  return {
    async listMyBookings({ page = 1, limit = 20, status, date }, actor) {
      await syncDueBookings();

      const conditions = ['b.user_id = $1'];
      const params = [actor.id];

      if (status) {
        params.push(status);
        conditions.push(`b.status = $${params.length}`);
      }
      if (date) {
        params.push(date);
        conditions.push(`b.start_at >= ($${params.length}::date::timestamp AT TIME ZONE '${CONFIG.TIME_ZONE}') AND b.start_at < (($${params.length}::date + 1)::timestamp AT TIME ZONE '${CONFIG.TIME_ZONE}')`);
      }

      const where = conditions.join(' AND ');
      const countRes = await query(
        `SELECT COUNT(*)::int AS total FROM bookings b WHERE ${where}`,
        params
      );
      const total = countRes.rows[0]?.total ?? 0;

      const offset = (page - 1) * limit;
      const listParams = [...params, limit, offset];
      const rowsRes = await query(
        `SELECT
           ${sessionColumns},
           b.id, b.code, b.user_id, b.seat_id, b.slot_id,
           b.start_at, b.end_at, b.status, b.reason,
           b.checked_in_at, b.checked_out_at, b.created_at, b.updated_at,
           s.code AS seat_code,
           d.id AS desk_id, d.code AS desk_code,
           sp.id AS space_id, sp.name AS space_name
         FROM bookings b
         ${sessionJoins}
         JOIN seats s ON s.id = b.seat_id
         JOIN desks d ON d.id = s.desk_id
         JOIN spaces sp ON sp.id = d.space_id
         WHERE ${where}
         ORDER BY b.start_at DESC, b.id DESC
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams
      );

      return {
        items: rowsRes.rows.map(mapBookingRow),
        meta: { page, limit, total },
      };
    },

    async getMyBooking(id, actor) {
      await syncDueBookings();

      const res = await query(
        `SELECT
           ${sessionColumns},
           b.id, b.code, b.user_id, b.seat_id, b.slot_id,
           b.start_at, b.end_at, b.status, b.reason,
           b.checked_in_at, b.checked_out_at, b.created_at, b.updated_at,
           s.code AS seat_code,
           d.id AS desk_id, d.code AS desk_code,
           sp.id AS space_id, sp.name AS space_name
         FROM bookings b
         ${sessionJoins}
         JOIN seats s ON s.id = b.seat_id
         JOIN desks d ON d.id = s.desk_id
         JOIN spaces sp ON sp.id = d.space_id
         WHERE b.id = $1 AND b.user_id = $2`,
        [id, actor.id]
      );

      if (!res.rows.length) {
        throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy đơn đặt chỗ');
      }
      return mapBookingRow(res.rows[0]);
    },

    async cancelMyBooking(id, reason, actor) {
      return transitionBooking(
        { bookingId: id, action: BOOKING_ACTION.CANCEL, ...(reason ? { reason } : {}) },
        actor
      );
    },

    async adminListBookings({ page = 1, limit = 20, status, date, spaceId, userId }) {
      await syncDueBookings();

      const conditions = [];
      const params = [];

      if (status) {
        params.push(status);
        conditions.push(`b.status = $${params.length}`);
      }
      if (date) {
        params.push(date);
        conditions.push(`b.start_at >= ($${params.length}::date::timestamp AT TIME ZONE '${CONFIG.TIME_ZONE}') AND b.start_at < (($${params.length}::date + 1)::timestamp AT TIME ZONE '${CONFIG.TIME_ZONE}')`);
      }
      if (spaceId) {
        params.push(spaceId);
        conditions.push(`sp.id = $${params.length}`);
      }
      if (userId) {
        params.push(userId);
        conditions.push(`b.user_id = $${params.length}`);
      }

      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const countRes = await query(
        `SELECT COUNT(*)::int AS total
         FROM bookings b
         JOIN seats s ON s.id = b.seat_id
         JOIN desks d ON d.id = s.desk_id
         JOIN spaces sp ON sp.id = d.space_id
         ${where}`,
        params
      );
      const total = countRes.rows[0]?.total ?? 0;

      const offset = (page - 1) * limit;
      const listParams = [...params, limit, offset];
      const rowsRes = await query(
        `SELECT
           ${sessionColumns},
           b.id, b.code, b.user_id, b.seat_id, b.slot_id,
           b.start_at, b.end_at, b.status, b.reason,
           b.checked_in_at, b.checked_out_at, b.created_at, b.updated_at,
           s.code AS seat_code,
           d.id AS desk_id, d.code AS desk_code,
           sp.id AS space_id, sp.name AS space_name,
           u.id AS student_id, u.full_name AS student_full_name, u.email AS student_email
         FROM bookings b
         ${sessionJoins}
         JOIN seats s ON s.id = b.seat_id
         JOIN desks d ON d.id = s.desk_id
         JOIN spaces sp ON sp.id = d.space_id
         JOIN users u ON u.id = b.user_id
         ${where}
         ORDER BY b.start_at DESC, b.id DESC
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams
      );

      return {
        items: rowsRes.rows.map(mapAdminBookingRow),
        meta: { page, limit, total },
      };
    },

    async approveBooking(id, actor) {
      return transitionBooking({ bookingId: id, action: BOOKING_ACTION.APPROVE }, actor);
    },

    async rejectBooking(id, reason, actor) {
      return transitionBooking({ bookingId: id, action: BOOKING_ACTION.REJECT, reason }, actor);
    },
  };
}

export const bookingManagementService = createBookingManagementService();