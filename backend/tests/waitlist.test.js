import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import pg from 'pg';
import { closePool, getPool, withTransaction } from '../src/config/database.js';
import { createBooking, transitionBooking, syncDueBookings } from '../src/modules/booking/service.js';
import { deadline, expired, join, respond, syncWaitlists } from '../src/modules/waitlist/service.js';
import { createMaintenance, releaseMaintenance } from '../src/modules/operations/service.js';
import { startServer } from '../src/start-server.js';

const hour = 3600000;
const date = new Intl.DateTimeFormat('sv-SE',{ timeZone:'Asia/Ho_Chi_Minh' }).format(Date.now()+86400000);
const start = new Date(date+'T08:00:00+07:00');
const at = ms => ({ now:new Date(+start+ms) });
const [a,b,c,admin] = [1,2,3,4].map(id => ({ id, role:id===4?'ADMIN':'STUDENT', isActive:true }));
const key = (slotId=1, slotCount=1) => ({ spaceId:1, date, slotId, slotCount });
const book = (user=c, slotId=1, slotCount=1) => createBooking({ ...key(slotId,slotCount), seatId:1 },user);
const cancel = order => transitionBooking({ bookingId:order.id, action:'CANCEL' },c);
const count = async sql => (await getPool().query('SELECT count(*)::int AS n FROM '+sql)).rows[0].n;
const rows = async sql => (await getPool().query(sql)).rows;
const states = async () => (await rows('SELECT status FROM waitlists ORDER BY id')).map(r => r.status);
const offer = async () => (await rows("SELECT * FROM waitlist_offers WHERE status='OFFERED' ORDER BY id"))[0];

test('AC02.8 deadline is exclusive, capped at start and five minutes', () => {
  assert.deepEqual(deadline(at(-hour).now,start),at(-hour+300000).now);
  assert.deepEqual(deadline(at(-1000).now,start),start);
  const w = { start_at:start, expires_at:at(-5000).now, status:'OFFERED' };
  assert.equal(expired(w,at(-5001).now),false);
  assert.ok(expired(w,at(-5000).now));
  assert.ok(expired({ status:'WAITING', start_at:start },start));
});

const url = process.env.E2E_TEST_DATABASE_URL;
test('NV02 PostgreSQL', { skip: !url && 'Set E2E_TEST_DATABASE_URL to a separate *_test database' }, async t => {
  const local = new URL(url);
  assert.match(local.pathname,/^\/\w+_test$/);
  assert.equal(local.search,'');
  const schema = 'nv02_'+randomUUID().replaceAll('-','');
  const db = new pg.Client({ connectionString:url });
  await db.connect();
  await db.query('CREATE SCHEMA '+schema);
  t.after(async () => {
    await closePool();
    try { await db.query('DROP SCHEMA '+schema+' CASCADE'); }
    finally { await db.end(); }
  });
  local.searchParams.set('options','-c search_path='+schema);
  process.env.DATABASE_URL = local.href;
  const sql = (text,args) => getPool().query(text,args);
  const script = async name => sql(await readFile(new URL('../../database/'+name,import.meta.url),'utf8'));
  assert.equal((await rows('SELECT current_schema() AS s'))[0].s,schema);
  await script('migrations/001_initial.sql');
  await script('seeds/001_resources.sql');
  await sql(`INSERT INTO users(email,full_name,password_hash,role)
    SELECT n||'@example.invalid','SV '||n,'unused',CASE WHEN n=4 THEN 'ADMIN' ELSE 'STUDENT' END
    FROM generate_series(1,4) AS n;
    UPDATE seats SET is_active=false WHERE id IN (2,3)`);
  await sql(`INSERT INTO bookings(user_id,seat_id,slot_id,start_at,end_at,code)
    VALUES(3,1,1,$1,$2,'BK-V100000001')`,[start,at(hour).now]);
  await script('migrations/002_waitlist.sql');
  await t.test('V1 migration preserves code, availability and transition',async () => {
    await assert.rejects(book(a),{ status:409 });
    assert.equal((await cancel({ id:1 })).code,'BK-V100000001');
    assert.equal(await count("booking_slots WHERE status='CANCELLED'"),1);
  });

  // Only reset the isolated, generated test schema.
  t.beforeEach(async () => {
    assert.equal((await rows('SELECT current_schema() AS s'))[0].s,schema);
    await sql(`TRUNCATE notifications,booking_slots,waitlist_offers,waitlists,violation_reports,bookings,maintenance_blocks;
      UPDATE users SET is_active=true; UPDATE seats SET is_active=(id NOT IN (2,3))`);
  });
  async function queue(n=2) {
    const order = await book(c,1,n);
    await join(key(1,n),a);
    await join(key(1,n),b);
    return order;
  }
  async function releaseWithoutEvent() {
    const order = await queue();
    await withTransaction(tx => transitionBooking({ bookingId:order.id, action:'CANCEL' },c,{ tx }));
  }

  await t.test('AC02.1–2 WAITING holds nothing, stable FIFO even on ties, release on rejection',async () => {
    const order = await queue();
    assert.deepEqual(await states(),['WAITING','WAITING']);
    assert.equal(await count('booking_slots'),2);
    await sql('UPDATE waitlists SET created_at=now()');
    await transitionBooking({ bookingId:order.id, action:'REJECT', reason:'Test' },admin);
    assert.deepEqual(await states(),['OFFERED','WAITING']);
    assert.equal(await count("booking_slots WHERE status='HELD'"),2);
  });
  await t.test('AC02.3 skip partial match, keep original priority',async () => {
    const one = await book(c,1,2);
    const two = await book(c,3);
    const first = await join(key(1,3),a);
    await join(key(1,2),b);
    await cancel(one);
    assert.deepEqual(await states(),['WAITING','OFFERED']);
    assert.equal(await count("booking_slots WHERE status='HELD' AND user_id=1"),0);
    await cancel(two);
    await respond('DECLINED',(await offer()).id,b);
    assert.equal((await offer()).waitlist_id,first.id);
    assert.equal(await count("booking_slots WHERE status='HELD'"),3);
  });
  await t.test('AC02.4/9/10 atomic accept, held conflict, one approval/check-in, early return',async () => {
    await cancel(await queue(3));
    await assert.rejects(book(c,2),{status:409});
    const { id } = await offer();
    const answers = await Promise.allSettled([respond('ACCEPTED',id,a),respond('ACCEPTED',id,a)]);
    assert.equal(answers.filter(r=>r.status==='fulfilled').length,1);
    const { bookingId,bookingCode:code } = answers.find(r=>r.value).value;
    assert.equal(await count("bookings WHERE status='PENDING'"),1);
    assert.equal(await count("booking_slots WHERE status='PENDING'"),3);
    await transitionBooking({ bookingId,action:'APPROVE' },admin);
    await join(key(2,2),c);
    await transitionBooking({ code,action:'CHECK_IN' },admin,at(0));
    await syncDueBookings(at(20*60000));
    assert.equal(await count("booking_slots WHERE status='IN_USE'"),3);
    await transitionBooking({ code,action:'CHECK_OUT' },admin,at(30*60000));
    assert.equal(await count("booking_slots WHERE status='COMPLETED'"),1);
    assert.equal(await count("booking_slots WHERE user_id=3 AND status='HELD'"),2);
    await assert.rejects(createBooking({ ...key(),seatId:1 },a,at(31*60000)),{code:'INVALID_TIME'});
  });
  for (const status of ['EXPIRED','NO_SHOW','COMPLETED']) {
    await t.test('Multi-hour reservation has one transition: '+status,async () => {
      const order = await book(c,1,3);
      await join(key(2,2),a);
      if (status!=='EXPIRED') await transitionBooking({bookingId:order.id,action:'APPROVE'},admin);
      if (status==='COMPLETED') {
        await transitionBooking({code:order.code,action:'CHECK_IN'},admin,at(0));
        await syncDueBookings(at(2*hour));
        assert.equal(await count("bookings WHERE status='IN_USE'"),1);
      }
      const now = status==='COMPLETED' ? 3*hour : status==='NO_SHOW' ? 900000 : 0;
      await syncDueBookings(at(now));
      await syncDueBookings(at(now));
      assert.equal((await rows('SELECT status FROM bookings'))[0].status,status);
      assert.deepEqual(await states(),[status==='COMPLETED'?'EXPIRED':'OFFERED']);
    });
  }
  for (const action of ['CANCELLED','DECLINED','EXPIRED']) {
    await t.test('AC02.5/8 next student after '+action, async () => {
      await cancel(await queue());
      const o = await offer();
      if (action==='EXPIRED') {
        await assert.rejects(respond('ACCEPTED',o.id,a,{now:o.expires_at}),{code:'OFFER_EXPIRED'});
      } else await respond(action,action==='CANCELLED'?o.waitlist_id:o.id,a);
      assert.deepEqual(await states(),[action,'OFFERED']);
      assert.equal(await count("booking_slots WHERE status='RELEASED'"),2);
    });
  }
  await t.test('AC02.6 two Node processes race to issue an offer', async () => {
    await releaseWithoutEvent();
    const worker = `import { syncWaitlists } from '${new URL('../src/modules/waitlist/service.js',import.meta.url)}';
      import { closePool } from '${new URL('../src/config/database.js',import.meta.url)}';
      try { await syncWaitlists(); } finally { await closePool(); }`;
    await Promise.all([1,2].map(() => promisify(execFile)(process.execPath,
      ['--input-type=module','-e',worker],{windowsHide:true})));
    assert.deepEqual(await states(),['OFFERED','WAITING']);
    assert.equal(await count('waitlist_offers'),1);
    assert.equal(await count('notifications'),1);
    assert.equal(await count("booking_slots WHERE status='HELD'"),2);
  });
  await t.test('AC02.7 disabled before accept releases to B',async () => {
    await cancel(await queue());
    await sql('UPDATE users SET is_active=false WHERE id=1');
    await assert.rejects(respond('ACCEPTED',(await offer()).id,a),{ status:409 });
    assert.deepEqual(await states(),['EXPIRED','OFFERED']);
  });
  await t.test('Accept vs scheduler at the boundary leaves exactly one outcome',async () => {
    await cancel(await queue());
    const o = await offer();
    const [answer, sync] = await Promise.allSettled([
      respond('ACCEPTED',o.id,a,{now:new Date(+o.expires_at-1)}),
      syncWaitlists({now:o.expires_at}),
    ]);
    assert.equal(sync.status,'fulfilled');
    const accepted = answer.status==='fulfilled';
    if (!accepted) assert.equal(answer.reason.status,409);
    assert.deepEqual(await states(),accepted?['ACCEPTED','WAITING']:['EXPIRED','OFFERED']);
    assert.equal(await count("bookings WHERE status='PENDING'"),accepted?1:0);
    assert.equal(await count("booking_slots WHERE status IN ('HELD','PENDING')"),2);
  });
  await t.test('AC02.8 exact start expires both requests',async () => {
    await cancel(await queue());
    await assert.rejects(respond('ACCEPTED',(await offer()).id,a,at(0)),{ status:409 });
    assert.deepEqual(await states(),['EXPIRED','EXPIRED']);
    assert.equal(await count("booking_slots WHERE status='HELD'"),0);
  });
  await t.test('Reminder retries are idempotent and a missed release cannot lose priority',async () => {
    await releaseWithoutEvent();
    await assert.rejects(join(key(1,2),a),{code:'DUPLICATE_WAITLIST'});
    const o = await offer();
    const now = new Date(+o.expires_at-45000);
    await Promise.all([syncWaitlists({now}),syncWaitlists({now})]);
    assert.equal(await count("notifications WHERE type='EXPIRING'"),1);
    assert.deepEqual(await states(),['OFFERED','WAITING']);
  });
  await t.test('Direct booking vs allocator after missed event',async () => {
    await releaseWithoutEvent();
    await Promise.all([assert.rejects(book(c),{status:409}),syncWaitlists()]);
    assert.deepEqual(await states(),['OFFERED','WAITING']);
    assert.equal(await count("bookings WHERE status='PENDING'"),0);
  });
  await t.test('Restart, repeated sync and accept vs expiry at the deadline',async () => {
    await cancel(await queue());
    const o = await offer();
    const api = await startServer(0);
    await api.stop();
    const restarted = await startServer(0);
    try {
      const opts = { now:o.expires_at };
      await Promise.all([restarted.job.runOnce(opts),assert.rejects(respond('ACCEPTED',o.id,a,opts),{status:409})]);
      await restarted.job.runOnce(opts);
      assert.deepEqual(await states(),['EXPIRED','OFFERED']);
      assert.equal(await count('notifications'),3);
    } finally { await restarted.stop(); }
  });
  await t.test('Quota includes HELD, serializes across rooms, rejects invalid ranges',async () => {
    await assert.rejects(book(a,1,5),{code:'INVALID_SLOT'});
    await assert.rejects(book(a,10,2),{code:'INVALID_SLOT'});
    await cancel(await queue());
    await book(a,3,3);
    const race = await Promise.allSettled([book(a,6), createBooking({ date,seatId:4,slotId:18 },a)]);
    assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
    assert.equal(race.find(r=>r.reason).reason.code,'DAILY_LIMIT');
    await assert.rejects(join(key(8),a),{code:'DAILY_LIMIT'});
    await assert.rejects(join(key(2),a),{code:'STUDENT_SLOT_CONFLICT'});
  });
  await t.test('Reopen resource and revoke HELD atomically for maintenance',async () => {
    await sql('UPDATE seats SET is_active=false WHERE id=1');
    await join(key(1,2),a);
    await join(key(1,2),b);
    await sql('UPDATE seats SET is_active=true WHERE id=1');
    await syncWaitlists();
    const { block } = await createMaintenance({ date,seatId:1,slotId:2,reason:'Bảo trì',
      confirm:true,expectedAffectedBookingIds:[] },admin);
    assert.deepEqual(await states(),['EXPIRED','WAITING']);
    assert.equal(await count("booking_slots WHERE status='HELD'"),0);
    await releaseMaintenance(block.id,admin);
    assert.deepEqual(await states(),['EXPIRED','OFFERED']);
  });
  await t.test('Rollback on allocation and acceptance notification failures',async () => {
    await releaseWithoutEvent();
    await sql("ALTER TABLE notifications ADD CONSTRAINT fail_offer CHECK(type <> 'OFFERED')");
    await assert.rejects(syncWaitlists(),{code:'23514'});
    assert.equal(await count('waitlist_offers'),0);
    assert.equal(await count("booking_slots WHERE status='HELD'"),0);
    await sql('ALTER TABLE notifications DROP CONSTRAINT fail_offer');
    await syncWaitlists();
    await sql("ALTER TABLE notifications ADD CONSTRAINT fail_accept CHECK(type <> 'ACCEPTED')");
    await assert.rejects(respond('ACCEPTED',(await offer()).id,a),{code:'23514'});
    assert.equal(await count("bookings WHERE status='PENDING'"),0);
    assert.equal(await count("booking_slots WHERE status='HELD'"),2);
    assert.deepEqual(await states(),['OFFERED','WAITING']);
    await sql('ALTER TABLE notifications DROP CONSTRAINT fail_accept');
  });
});
