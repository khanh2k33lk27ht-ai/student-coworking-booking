import { CONFIG } from '../../../../contracts/domain.js';
import { lockSpaces, lockSeats, lockUsers, lockWaitlists, lockOffers, lockSlots } from '../booking/locks.js';

const active = "w.status IN ('WAITING','OFFERED')";
const queue = `SELECT w.*,o.id AS offer_id,o.seat_id,o.expires_at,u.is_active,u.role
  FROM waitlists w JOIN users u ON u.id=w.user_id
  LEFT JOIN waitlist_offers o ON o.waitlist_id=w.id`;

// All queue writers first own the space. Lock all participants in ID order, then read FIFO again.
export async function lockQueue(tx, spaceId, { seatId, userId } = {}) {
  await lockSpaces(tx, [spaceId]);
  const { rows } = await tx.query(queue + ' WHERE w.space_id=$1 AND ' + active, [spaceId]);
  const seats = rows.length
    ? (await tx.query('SELECT s.id FROM seats s JOIN desks d ON d.id=s.desk_id WHERE d.space_id=$1', [spaceId])).rows.map(s => s.id)
    : seatId ? [seatId] : [];
  await lockSeats(tx, seats);
  await lockUsers(tx, [...rows.map(w => w.user_id), ...(userId ? [userId] : [])]);
  await lockEntries(tx, rows);
  if (!rows.length) return [];
  return (await tx.query(queue + ' WHERE w.space_id=$1 AND ' + active + ' ORDER BY w.created_at,w.id', [spaceId])).rows;
}

export async function lockEntries(tx, rows) {
  await lockWaitlists(tx, rows.map(w => w.id));
  const offers = rows.map(w => w.offer_id).filter(Boolean);
  await lockOffers(tx, offers);
  if (offers.length) {
    const slots = await tx.query('SELECT id FROM booking_slots WHERE offer_id=ANY($1::int[])', [offers]);
    await lockSlots(tx, slots.rows.map(s => s.id));
  }
}

export async function heldAt(tx, seatId, startAt) {
  const { rows } = await tx.query(queue + ` JOIN booking_slots h ON h.offer_id=o.id
    WHERE h.seat_id=$1 AND h.start_at=$2 AND h.status='HELD'`, [seatId, startAt]);
  return rows;
}

export async function notify(tx, w, type, message, now) {
  await tx.query(`INSERT INTO notifications(user_id,waitlist_id,offer_id,type,message,created_at)
    VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(waitlist_id,type) DO NOTHING`,
  [w.user_id, w.id, w.offer_id, type, message, now]);
}

export async function finish(tx, w, status, now, reason, bookingId = null) {
  if (w.offer_id) {
    if (!bookingId) await tx.query("UPDATE booking_slots SET status='RELEASED' WHERE offer_id=$1 AND status='HELD'", [w.offer_id]);
    await tx.query(`UPDATE waitlist_offers SET status=$2,responded_at=$3,booking_id=$4
      WHERE id=$1 AND status='OFFERED'`, [w.offer_id, status, now, bookingId]);
  }
  await tx.query('UPDATE waitlists SET status=$2,ended_at=$3,updated_at=$3,end_reason=$4 WHERE id=$1',
    [w.id, status, now, reason]);
  await notify(tx, w, status, reason, now);
}

export async function entries(db, { userId, id, spaceId, date, status, q, page=1, limit=20 } = {}) {
  const admin = !userId;
  const { rows: [result] } = await db.query(`
    WITH filtered AS (
      SELECT w.id, w.space_id AS "spaceId", s.name AS "spaceName", w.status,
        w.start_at AS "startAt",w.end_at AS "endAt",w.created_at AS "createdAt",
        w.updated_at AS "updatedAt",w.ended_at AS "endedAt",w.end_reason AS "endReason",
        o.id AS "offerId", o.offered_at AS "offeredAt", o.expires_at AS "expiresAt",
        o.responded_at AS "respondedAt", se.code AS "seatCode", d.code AS "deskCode",
        b.id AS "bookingId", b.code AS "bookingCode",
        ${admin ? 'u.full_name AS "studentName",u.email,' : ''}
        CASE WHEN w.status='WAITING' THEN 1+(SELECT count(*) FROM waitlists p
          WHERE p.space_id=w.space_id AND p.status='WAITING'
          AND p.start_at < w.end_at AND p.end_at > w.start_at
          AND (p.created_at,p.id)<(w.created_at,w.id)) END AS position
      FROM waitlists w JOIN spaces s ON s.id=w.space_id JOIN users u ON u.id=w.user_id
      LEFT JOIN waitlist_offers o ON o.waitlist_id=w.id
      LEFT JOIN seats se ON se.id=o.seat_id LEFT JOIN desks d ON d.id=se.desk_id
      LEFT JOIN bookings b ON b.id=o.booking_id
      WHERE ($1::int IS NULL OR w.user_id=$1) AND ($2::int IS NULL OR w.id=$2)
        AND ($3::int IS NULL OR w.space_id=$3)
        AND ($4::date IS NULL OR (w.start_at AT TIME ZONE $5)::date=$4)
        AND ($6::text IS NULL OR w.status=$6)
        AND ($7::text IS NULL OR strpos(lower(concat_ws(' ',s.name,u.full_name,u.email,b.code)),lower(trim($7)))>0)
    )
    SELECT (SELECT count(*)::int FROM filtered) AS total,
      (SELECT count(*)::int FROM filtered WHERE "offerId" IS NOT NULL) AS issued,
      (SELECT count(*)::int FROM filtered WHERE "offerId" IS NOT NULL AND status='EXPIRED') AS expired_offers,
      (SELECT CASE WHEN count("offeredAt")>0 THEN greatest(0,round(avg(extract(epoch FROM ("offeredAt"-"createdAt"))))::int) END FROM filtered) AS wait_seconds,
      (SELECT json_agg(f) FROM (SELECT * FROM filtered ORDER BY (status='OFFERED') DESC,id DESC LIMIT $8 OFFSET $9) f) AS items,
      (SELECT json_object_agg(status,n) FROM (SELECT status,count(*) AS n FROM filtered GROUP BY status) g) AS counts`,
  [userId, id, spaceId, date, CONFIG.TIME_ZONE, status, q, limit, (page-1)*limit]);
  const data = { items: result.items ?? [], total: result.total, serverNow: new Date() };
  if (admin) {
    data.counts = { WAITING:0, OFFERED:0, ACCEPTED:0, DECLINED:0, EXPIRED:0, CANCELLED:0, ...result.counts };
    data.expiredOffers = result.expired_offers;
    data.acceptanceRate = result.issued ? data.counts.ACCEPTED / result.issued : null;
    data.averageWaitSeconds = result.wait_seconds;
  }
  return data;
}

const fields = `id,type,message,waitlist_id AS "waitlistId",offer_id AS "offerId",
  created_at AS "createdAt",read_at AS "readAt"`;

export async function notifications(db, userId, { page, limit }) {
  const { rows } = await db.query(`SELECT ${fields} FROM notifications WHERE user_id=$1
    ORDER BY id DESC LIMIT $2 OFFSET $3`, [userId, limit, (page-1)*limit]);
  const count = await db.query('SELECT count(*)::int AS n FROM notifications WHERE user_id=$1', [userId]);
  return { items: rows, total: count.rows[0].n, serverNow: new Date() };
}

export async function readNotification(db, userId, id) {
  const { rows } = await db.query(`UPDATE notifications SET read_at=coalesce(read_at,clock_timestamp())
    WHERE user_id=$1 AND id=$2 RETURNING ${fields}`, [userId, id]);
  return rows[0];
}
