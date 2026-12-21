import { getPool } from '../../config/database.js';
import { formatTimeHHMM } from './time.js';

/** Escape LIKE pattern special characters so user keywords match literally. */
export function escapeLike(value) {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

function mapAmenities(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => ({ id: Number(item.id), name: item.name }));
}

function mapPublicSpace(row) {
  return {
    id: Number(row.id),
    name: row.name,
    location: row.location,
    description: row.description ?? null,
    rules: row.rules ?? null,
    opensAt: formatTimeHHMM(row.opens_at),
    closesAt: formatTimeHHMM(row.closes_at),
    amenities: mapAmenities(row.amenities),
  };
}

function mapTimeSlot(row) {
  return {
    id: Number(row.id),
    spaceId: Number(row.space_id),
    startLocal: formatTimeHHMM(row.start_local),
    endLocal: formatTimeHHMM(row.end_local),
    isActive: Boolean(row.is_active),
  };
}

function buildListFilters({ q, amenityId, startLocal }) {
  const where = ['s.is_active = true'];
  const params = [];

  const keyword = typeof q === 'string' ? q.trim() : '';
  if (keyword) {
    params.push(`%${escapeLike(keyword)}%`);
    const p = `$${params.length}`;
    where.push(`(s.name ILIKE ${p} ESCAPE '\\' OR s.location ILIKE ${p} ESCAPE '\\')`);
  }

  if (amenityId !== undefined) {
    params.push(amenityId);
    const p = `$${params.length}`;
    where.push(
      `EXISTS (
        SELECT 1
        FROM space_amenities sa_f
        JOIN amenities a_f ON a_f.id = sa_f.amenity_id
        WHERE sa_f.space_id = s.id
          AND sa_f.amenity_id = ${p}
          AND a_f.is_active = true
      )`
    );
  }

  let slotSelect = 'NULL::int AS matching_slot_id';
  if (startLocal !== undefined) {
    params.push(startLocal);
    const p = `$${params.length}`;
    where.push(
      `EXISTS (
        SELECT 1
        FROM time_slots ts_f
        WHERE ts_f.space_id = s.id
          AND ts_f.is_active = true
          AND ts_f.start_local = ${p}::time
          AND ts_f.start_local >= s.opens_at
          AND ts_f.end_local <= s.closes_at
      )`
    );
    slotSelect = `(
      SELECT ts_m.id
      FROM time_slots ts_m
      WHERE ts_m.space_id = s.id
        AND ts_m.is_active = true
        AND ts_m.start_local = ${p}::time
        AND ts_m.start_local >= s.opens_at
        AND ts_m.end_local <= s.closes_at
      ORDER BY ts_m.id ASC
      LIMIT 1
    ) AS matching_slot_id`;
  }

  return { whereSql: where.join(' AND '), params, slotSelect };
}

const AMENITIES_SUBQUERY = `
  COALESCE(
    (
      SELECT json_agg(json_build_object('id', a.id, 'name', a.name) ORDER BY a.id ASC)
      FROM space_amenities sa
      JOIN amenities a ON a.id = sa.amenity_id
      WHERE sa.space_id = s.id AND a.is_active = true
    ),
    '[]'::json
  ) AS amenities
`;

/**
 * TV3 — Read-only repository for active spaces, amenities and time slots.
 * Never queries bookings or maintenance_blocks directly; seat availability is owned by TV4 BookingService.
 */
export function createDiscoveryRepository(db = getPool) {
  const exec = (text, values) => (typeof db === 'function' ? db() : db).query(text, values);

  async function listSpaces({ page, limit, q, amenityId, startLocal }) {
    const { whereSql, params, slotSelect } = buildListFilters({ q, amenityId, startLocal });

    const countResult = await exec(`SELECT COUNT(*)::int AS total FROM spaces s WHERE ${whereSql}`, params);
    const total = Number(countResult.rows[0]?.total ?? 0);

    const offset = (page - 1) * limit;
    const dataParams = [...params, limit, offset];
    const limitIdx = dataParams.length - 1;
    const offsetIdx = dataParams.length;

    const rowsResult = await exec(
      `SELECT s.id, s.name, s.location, s.description, s.rules, s.opens_at, s.closes_at,
              ${AMENITIES_SUBQUERY},
              ${slotSelect}
       FROM spaces s
       WHERE ${whereSql}
       ORDER BY s.id ASC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      dataParams
    );

    return {
      items: rowsResult.rows.map(mapPublicSpace),
      total,
    };
  }

  /** Fetch all matching active spaces with their matching active slotId for onlyAvailable filtering via TV4. */
  async function listCandidateSpacesForSlot({ q, amenityId, startLocal }) {
    const { whereSql, params, slotSelect } = buildListFilters({ q, amenityId, startLocal });
    const result = await exec(
      `SELECT s.id, s.name, s.location, s.description, s.rules, s.opens_at, s.closes_at,
              ${AMENITIES_SUBQUERY},
              ${slotSelect}
       FROM spaces s
       WHERE ${whereSql}
       ORDER BY s.id ASC`,
      params
    );

    return result.rows.map((row) => ({
      space: mapPublicSpace(row),
      slotId: row.matching_slot_id == null ? null : Number(row.matching_slot_id),
    }));
  }

  async function getSpaceById(spaceId) {
    const spaceResult = await exec(
      `SELECT s.id, s.name, s.location, s.description, s.rules, s.opens_at, s.closes_at,
              ${AMENITIES_SUBQUERY}
       FROM spaces s
       WHERE s.id = $1 AND s.is_active = true`,
      [spaceId]
    );

    const spaceRow = spaceResult.rows[0];
    if (!spaceRow) return null;

    const slotsResult = await exec(
      `SELECT id, space_id, start_local, end_local, is_active
       FROM time_slots
       WHERE space_id = $1
         AND is_active = true
         AND start_local >= $2::time
         AND end_local <= $3::time
       ORDER BY start_local ASC, id ASC`,
      [spaceId, spaceRow.opens_at, spaceRow.closes_at]
    );

    return {
      space: mapPublicSpace(spaceRow),
      slots: slotsResult.rows.map(mapTimeSlot),
    };
  }

  return { listSpaces, listCandidateSpacesForSlot, getSpaceById };
}
