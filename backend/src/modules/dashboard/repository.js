import { CONFIG } from '../../../../contracts/domain.js';
import { getPool } from '../../config/database.js';

// One snapshot for all KPIs. Keep an empty space distinguishable from a missing ID.
export async function readCounts({ from, to, spaceId }, db = getPool()) {
  const { rows } = await db.query(`
    WITH counts AS (
      SELECT slot.space_id, b.status,
             to_char(b.start_at AT TIME ZONE $4, 'YYYY-MM-DD') AS day,
             count(*)::integer AS total, sum(jsonb_array_length(b.slots))::integer AS slots
      FROM reservations b
      JOIN time_slots slot ON slot.id = b.slot_id
      WHERE b.start_at >= ($1::date::timestamp AT TIME ZONE $4)
        AND b.start_at < (($2::date + 1)::timestamp AT TIME ZONE $4)
        AND ($3::integer IS NULL OR slot.space_id = $3)
      GROUP BY slot.space_id, b.status, day
    )
    SELECT s.id AS "spaceId", s.name AS "spaceName", c.day, c.status, c.total, c.slots
    FROM spaces s
    LEFT JOIN counts c ON c.space_id = s.id
    WHERE $3::integer IS NULL OR s.id = $3
    ORDER BY s.id
  `, [from, to, spaceId, CONFIG.TIME_ZONE]);
  return rows;
}
