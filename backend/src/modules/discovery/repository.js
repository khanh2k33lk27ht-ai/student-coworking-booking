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

/** PublicSpace DTO. Seat counts for a date/slot are filled in by the service, never stored. */
export function mapPublicSpace(row) {
  return {
    id: Number(row.id),
    code: row.code ?? null,
    name: row.name,
    spaceType: row.space_type ?? 'GENERAL',
    layoutType: row.layout_type ?? 'STANDARD',
    building: row.building ?? null,
    floor: row.floor == null ? null : Number(row.floor),
    location: row.location,
    description: row.description ?? null,
    rules: row.rules ?? null,
    opensAt: formatTimeHHMM(row.opens_at),
    closesAt: formatTimeHHMM(row.closes_at),
    amenities: mapAmenities(row.amenities),
    capacity: Number(row.capacity ?? 0),
    availableSeats: null,
    hasOwnBooking: null,
    matchingSlotId: row.matching_slot_id == null ? null : Number(row.matching_slot_id),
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

/** Active seats in active desks: the room's bookable capacity. */
const CAPACITY_SUBQUERY = `(
  SELECT COUNT(*)::int FROM seats st_c JOIN desks dk_c ON dk_c.id = st_c.desk_id
  WHERE dk_c.space_id = s.id AND st_c.is_active = true AND dk_c.is_active = true
) AS capacity`;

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

const SPACE_COLUMNS = `s.id, s.code, s.name, s.space_type, s.layout_type, s.building, s.floor,
  s.location, s.description, s.rules, s.opens_at, s.closes_at`;

export function buildListFilters({ q, amenityIds = [], spaceType, building, floor, startLocal }) {
  const where = ['s.is_active = true'];
  const params = [];
  const add = (value) => {
    params.push(value);
    return `$${params.length}`;
  };

  const keyword = typeof q === 'string' ? q.trim() : '';
  if (keyword) {
    const p = add(`%${escapeLike(keyword)}%`);
    where.push(`(s.name ILIKE ${p} ESCAPE '\\' OR s.location ILIKE ${p} ESCAPE '\\'`
      + ` OR COALESCE(s.code, '') ILIKE ${p} ESCAPE '\\' OR COALESCE(s.building, '') ILIKE ${p} ESCAPE '\\')`);
  }

  // Every requested amenity must be linked and active (AND semantics).
  for (const amenityId of amenityIds) {
    const p = add(amenityId);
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

  if (spaceType !== undefined) where.push(`s.space_type = ${add(spaceType)}`);
  if (building !== undefined && building.trim()) where.push(`lower(s.building) = lower(${add(building.trim())})`);
  if (floor !== undefined) where.push(`s.floor = ${add(floor)}`);

  let slotSelect = 'NULL::int AS matching_slot_id';
  if (startLocal !== undefined) {
    const p = add(startLocal);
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

  return { whereSql: where.join(' AND '), params, slotSelect, add };
}

/**
 * TV3 — Read-only repository for active spaces, amenities and time slots.
 * Never queries bookings or maintenance_blocks; seat availability is owned by TV4 BookingService.
 */
export function createDiscoveryRepository(db = getPool) {
  const exec = (text, values) => (typeof db === 'function' ? db() : db).query(text, values);

  /**
   * Every active space matching the resource filters, ordered by id. Not paginated: the service
   * may still filter by live availability and sort, then paginates the complete result.
   */
  async function listCandidateSpaces({ minCapacity, maxCapacity, ...filters } = {}) {
    const { whereSql, params, slotSelect, add } = buildListFilters(filters);
    const outer = [];
    if (minCapacity !== undefined) outer.push(`x.capacity >= ${add(minCapacity)}`);
    if (maxCapacity !== undefined) outer.push(`x.capacity <= ${add(maxCapacity)}`);
    const result = await exec(
      `SELECT * FROM (
         SELECT ${SPACE_COLUMNS},
                ${AMENITIES_SUBQUERY},
                ${CAPACITY_SUBQUERY},
                ${slotSelect}
         FROM spaces s
         WHERE ${whereSql}
       ) x
       ${outer.length ? 'WHERE ' + outer.join(' AND ') : ''}
       ORDER BY x.id ASC`,
      params
    );
    return result.rows.map(mapPublicSpace);
  }

  async function getSpaceById(spaceId) {
    const spaceResult = await exec(
      `SELECT ${SPACE_COLUMNS},
              ${AMENITIES_SUBQUERY},
              ${CAPACITY_SUBQUERY}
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

  return { listCandidateSpaces, getSpaceById };
}
