import { CONFIG } from '../../../../contracts/domain.js';
import { makeRouter } from '../../http/router.js';
import { getPool, withTransaction } from '../../config/database.js';
import { AppError, ok, created, list } from '../../http/respond.js';
import { lockSpaces, lockSeats } from '../booking/locks.js';

const fail=(status,code,message,details)=>{throw new AppError(status,code,message,details);};
const hhmm=(v)=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const mapSpace=r=>({id:r.id,code:r.code??null,name:r.name,spaceType:r.space_type??'GENERAL',layoutType:r.layout_type??'STANDARD',building:r.building??null,floor:r.floor??null,location:r.location,description:r.description,rules:r.rules,opensAt:String(r.opens_at).slice(0,5),closesAt:String(r.closes_at).slice(0,5),isActive:r.is_active,amenities:r.amenities||[]});
// Optional room metadata (migration 002). Omitted on create: DB defaults GENERAL / STANDARD / NULL.
const META=[['code','code'],['spaceType','space_type'],['layoutType','layout_type'],['building','building'],['floor','floor']];
const metaValue=(field,value)=>field==='code'&&typeof value==='string'?value.trim().toUpperCase():field==='building'&&typeof value==='string'?(value.trim()||null):value;
async function assertUniqueCode(db,code,id=null){
 if(code==null)return;
 const dup=await db.query('SELECT 1 FROM spaces WHERE code=$1 AND id IS DISTINCT FROM $2',[code,id]);
 if(dup.rowCount)fail(409,'DUPLICATE_RESOURCE','Mã phòng đã tồn tại');
}
async function writeMeta(db,id,b){
 const sets=[],args=[id];
 for(const [field,column] of META) if(b[field]!==undefined){args.push(metaValue(field,b[field]));sets.push(column+'=$'+args.length);}
 if(sets.length)await db.query('UPDATE spaces SET '+sets.join(',')+' WHERE id=$1',args);
}
const mapDesk=r=>({id:r.id,spaceId:r.space_id,code:r.code,isActive:r.is_active});
const mapSeat=r=>({id:r.id,deskId:r.desk_id,code:r.code,isActive:r.is_active});
const mapAmenity=r=>({id:r.id,name:r.name,isActive:r.is_active});
const mapSlot=r=>({id:r.id,spaceId:r.space_id,startLocal:String(r.start_local).slice(0,5),endLocal:String(r.end_local).slice(0,5),isActive:r.is_active});

async function spaceById(db,id,{lock=false}={}) {
 const q=await db.query(`SELECT * FROM spaces WHERE id=$1 ${lock?'FOR UPDATE':''}`,[id]);
 if(!q.rowCount)fail(404,'NOT_FOUND','Không tìm thấy không gian');
 return q.rows[0];
}
async function getSpaceDto(db,id) {
 const r=await db.query(`SELECT s.*,
 COALESCE((SELECT json_agg(json_build_object('id',a.id,'name',a.name,'isActive',a.is_active) ORDER BY a.name)
 FROM space_amenities sa JOIN amenities a ON a.id=sa.amenity_id WHERE sa.space_id=s.id),'[]'::json) amenities
 FROM spaces s WHERE s.id=$1`,[id]);
 if(!r.rowCount)fail(404,'NOT_FOUND','Không tìm thấy không gian');
 return mapSpace(r.rows[0]);
}
async function assertNoActiveImpact(db,seatIds,message='Tài nguyên đang có đặt chỗ hoặc lịch bảo trì trong tương lai') {
 if(!seatIds.length)return;
 const b=await db.query(`SELECT 1 FROM bookings WHERE seat_id=ANY($1::int[]) AND status IN ('PENDING','CONFIRMED','IN_USE') AND end_at>now() LIMIT 1`,[seatIds]);
 if(b.rowCount)fail(409,'RESOURCE_IN_USE',message);
 const m=await db.query(`SELECT 1 FROM maintenance_blocks WHERE seat_id=ANY($1::int[]) AND active=true AND end_at>now() LIMIT 1`,[seatIds]);
 if(m.rowCount)fail(409,'RESOURCE_IN_USE','Tài nguyên đang có lịch bảo trì');
}
async function seatsInSpace(db,spaceId){
 const r=await db.query('SELECT st.id FROM seats st JOIN desks d ON d.id=st.desk_id WHERE d.space_id=$1 ORDER BY st.id',[spaceId]);
 return r.rows.map(x=>x.id);
}
async function validateAmenities(db,ids=[]){
 if(!ids.length)return;
 const r=await db.query('SELECT id FROM amenities WHERE id=ANY($1::int[]) AND is_active=true ORDER BY id FOR SHARE',[ids]);
 if(r.rowCount!==new Set(ids).size)fail(400,'INVALID_INPUT','Danh sách tiện ích không hợp lệ hoặc đã vô hiệu hóa');
}
async function syncAmenities(db,spaceId,ids){
 await validateAmenities(db,ids);
 await db.query('DELETE FROM space_amenities WHERE space_id=$1',[spaceId]);
 if(ids.length)await db.query('INSERT INTO space_amenities(space_id,amenity_id) SELECT $1,x FROM unnest($2::int[]) x',[spaceId,ids]);
}
async function listSpaces(req,res){
 const {page=1,limit=20,q,isActive}=req.validated.query, db=getPool();
 const where=[],args=[];
 if(q?.trim()){args.push(q.trim());where.push(`(strpos(lower(s.name),lower($${args.length}))>0 OR strpos(lower(s.location),lower($${args.length}))>0)`);}
 if(isActive!==undefined){args.push(isActive);where.push(`s.is_active=$${args.length}`);}
 const clause=where.length?'WHERE '+where.join(' AND '):'';
 const count=await db.query(`SELECT count(*)::int total FROM spaces s ${clause}`,args);
 args.push(limit,(page-1)*limit);
 const rows=await db.query(`SELECT s.*,
 COALESCE((SELECT json_agg(json_build_object('id',a.id,'name',a.name,'isActive',a.is_active) ORDER BY a.name)
 FROM space_amenities sa JOIN amenities a ON a.id=sa.amenity_id WHERE sa.space_id=s.id),'[]'::json) amenities
 FROM spaces s ${clause} ORDER BY s.id LIMIT $${args.length-1} OFFSET $${args.length}`,args);
 return list(res,rows.rows.map(mapSpace),{page,limit,total:count.rows[0].total});
}
async function createSpace(req,res){
 const b=req.validated.body;
 if(!hhmm(b.opensAt)||!hhmm(b.closesAt)||b.opensAt>=b.closesAt)fail(400,'INVALID_INPUT','Giờ mở cửa phải trước giờ đóng cửa');
 const row=await withTransaction(async tx=>{
  const exists=await tx.query('SELECT id FROM spaces WHERE name=$1',[b.name]);
  if(exists.rowCount)fail(409,'DUPLICATE_RESOURCE','Tên không gian đã tồn tại');
  await assertUniqueCode(tx,b.code===undefined?null:metaValue('code',b.code));
  const r=await tx.query(`INSERT INTO spaces(name,location,description,rules,opens_at,closes_at,is_active)
   VALUES($1,$2,$3,$4,$5,$6,COALESCE($7,true)) RETURNING id`,
   [b.name,b.location,b.description??null,b.rules??null,b.opensAt,b.closesAt,b.isActive??true]);
  await writeMeta(tx,r.rows[0].id,b);
  if(b.amenityIds)await syncAmenities(tx,r.rows[0].id,b.amenityIds);
  return getSpaceDto(tx,r.rows[0].id);
 });
 return created(res,row);
}
async function patchSpace(req,res){
 const id=req.validated.path.id,b=req.validated.body;
 const row=await withTransaction(async tx=>{
  await lockSpaces(tx,[id]); const old=await spaceById(tx,id);
  const opens=b.opensAt??String(old.opens_at).slice(0,5), closes=b.closesAt??String(old.closes_at).slice(0,5);
  if(!hhmm(opens)||!hhmm(closes)||opens>=closes)fail(400,'INVALID_INPUT','Giờ mở cửa phải trước giờ đóng cửa');
  const changesHours=opens!==String(old.opens_at).slice(0,5)||closes!==String(old.closes_at).slice(0,5);
  if(b.isActive===false||changesHours){
   const seatIds=await seatsInSpace(tx,id); await lockSeats(tx,seatIds);
   await assertNoActiveImpact(tx,seatIds);
  }
  if(changesHours)await tx.query('UPDATE time_slots SET is_active=false WHERE space_id=$1 AND (start_local<$2 OR end_local>$3)',[id,opens,closes]);
  if(b.name&&b.name!==old.name){
   const dup=await tx.query('SELECT 1 FROM spaces WHERE name=$1 AND id<>$2',[b.name,id]);
   if(dup.rowCount)fail(409,'DUPLICATE_RESOURCE','Tên không gian đã tồn tại');
  }
  await tx.query(`UPDATE spaces SET name=$2,location=$3,description=$4,rules=$5,opens_at=$6,closes_at=$7,is_active=$8
   WHERE id=$1`,[id,b.name??old.name,b.location??old.location,b.description===undefined?old.description:b.description,
   b.rules===undefined?old.rules:b.rules,opens,closes,b.isActive??old.is_active]);
  if(b.code!==undefined)await assertUniqueCode(tx,metaValue('code',b.code),id);
  await writeMeta(tx,id,b);
  if(b.amenityIds)await syncAmenities(tx,id,b.amenityIds);
  return getSpaceDto(tx,id);
 });
 return ok(res,row);
}
async function getResources(req,res){
 const id=req.validated.path.id,db=getPool(),space=await getSpaceDto(db,id);
 const desks=await db.query('SELECT * FROM desks WHERE space_id=$1 ORDER BY id',[id]);
 const seats=await db.query('SELECT st.* FROM seats st JOIN desks d ON d.id=st.desk_id WHERE d.space_id=$1 ORDER BY st.id',[id]);
 const slots=await db.query('SELECT * FROM time_slots WHERE space_id=$1 ORDER BY start_local,id',[id]);
 return ok(res,{space,desks:desks.rows.map(mapDesk),seats:seats.rows.map(mapSeat),slots:slots.rows.map(mapSlot)});
}
async function createDesk(req,res){
 const b=req.validated.body;
 const row=await withTransaction(async tx=>{
  await lockSpaces(tx,[b.spaceId]);const sp=await spaceById(tx,b.spaceId);
  if(!sp.is_active)fail(400,'INVALID_INPUT','Không gian đã vô hiệu hóa');
  const r=await tx.query('INSERT INTO desks(space_id,code,is_active) VALUES($1,$2,COALESCE($3,true)) RETURNING *',[b.spaceId,b.code,b.isActive??true]);
  return mapDesk(r.rows[0]);
 });return created(res,row);
}
async function patchDesk(req,res){
 const id=req.validated.path.id,b=req.validated.body;
 const row=await withTransaction(async tx=>{
  const d=await tx.query('SELECT * FROM desks WHERE id=$1',[id]);if(!d.rowCount)fail(404,'NOT_FOUND','Không tìm thấy bàn');
  await lockSpaces(tx,[d.rows[0].space_id]);const {rows:[old]}=await tx.query('SELECT * FROM desks WHERE id=$1 FOR UPDATE',[id]);
  if(b.isActive===false){const ids=(await tx.query('SELECT id FROM seats WHERE desk_id=$1 ORDER BY id',[id])).rows.map(x=>x.id);await lockSeats(tx,ids);await assertNoActiveImpact(tx,ids);}
  const r=await tx.query('UPDATE desks SET code=$2,is_active=$3 WHERE id=$1 RETURNING *',[id,b.code??old.code,b.isActive??old.is_active]);
  return mapDesk(r.rows[0]);
 });return ok(res,row);
}
async function createSeat(req,res){
 const b=req.validated.body;
 const row=await withTransaction(async tx=>{
  const d=await tx.query('SELECT space_id FROM desks WHERE id=$1',[b.deskId]);if(!d.rowCount)fail(404,'NOT_FOUND','Không tìm thấy bàn');
  await lockSpaces(tx,[d.rows[0].space_id]);const parent=await tx.query('SELECT d.is_active AND s.is_active AS is_active FROM desks d JOIN spaces s ON s.id=d.space_id WHERE d.id=$1 FOR UPDATE OF d',[b.deskId]);
  if(!parent.rows[0].is_active)fail(400,'INVALID_INPUT','Bàn hoặc không gian đã vô hiệu hóa');
  const r=await tx.query('INSERT INTO seats(desk_id,code,is_active) VALUES($1,$2,COALESCE($3,true)) RETURNING *',[b.deskId,b.code,b.isActive??true]);
  return mapSeat(r.rows[0]);
 });return created(res,row);
}
async function patchSeat(req,res){
 const id=req.validated.path.id,b=req.validated.body;
 const row=await withTransaction(async tx=>{
  const s=await tx.query('SELECT st.*,d.space_id FROM seats st JOIN desks d ON d.id=st.desk_id WHERE st.id=$1',[id]);if(!s.rowCount)fail(404,'NOT_FOUND','Không tìm thấy ghế');
  await lockSpaces(tx,[s.rows[0].space_id]);await lockSeats(tx,[id]);
  if(b.isActive===false)await assertNoActiveImpact(tx,[id]);
  const r=await tx.query('UPDATE seats SET code=COALESCE($2,code),is_active=COALESCE($3,is_active) WHERE id=$1 RETURNING *',[id,b.code,b.isActive]);
  return mapSeat(r.rows[0]);
 });return ok(res,row);
}
async function listAmenities(req,res){
 const {page=1,limit=20,isActive}=req.validated.query,db=getPool(),args=[],where=[];
 if(isActive!==undefined){args.push(isActive);where.push(`is_active=$${args.length}`);}
 const clause=where.length?'WHERE '+where.join(' AND '):'';
 const count=await db.query(`SELECT count(*)::int total FROM amenities ${clause}`,args);
 args.push(limit,(page-1)*limit);
 const rows=await db.query(`SELECT * FROM amenities ${clause} ORDER BY id LIMIT $${args.length-1} OFFSET $${args.length}`,args);
 return list(res,rows.rows.map(mapAmenity),{page,limit,total:count.rows[0].total});
}
async function createAmenity(req,res){
 const b=req.validated.body,r=await getPool().query('INSERT INTO amenities(name,is_active) VALUES($1,COALESCE($2,true)) RETURNING *',[b.name,b.isActive??true]);
 return created(res,mapAmenity(r.rows[0]));
}
async function patchAmenity(req,res){
 const id=req.validated.path.id,b=req.validated.body;
 const row=await withTransaction(async tx=>{
  const a=await tx.query('SELECT * FROM amenities WHERE id=$1 FOR UPDATE',[id]);if(!a.rowCount)fail(404,'NOT_FOUND','Không tìm thấy tiện ích');
  if(b.isActive===false){
   const impact=await tx.query(`SELECT 1 FROM space_amenities sa JOIN spaces s ON s.id=sa.space_id
    WHERE sa.amenity_id=$1 AND s.is_active=true LIMIT 1`,[id]);
   if(impact.rowCount)fail(400,'INVALID_INPUT','Gỡ tiện ích khỏi các không gian trước khi vô hiệu hóa');
  }
  const r=await tx.query('UPDATE amenities SET name=$2,is_active=$3 WHERE id=$1 RETURNING *',[id,b.name??a.rows[0].name,b.isActive??a.rows[0].is_active]);
  return mapAmenity(r.rows[0]);
 });return ok(res,row);
}
async function putSlots(req,res){
 const id=req.validated.path.id,{slots}=req.validated.body;
 const seen=new Set();
 for(const s of slots){
  if(!hhmm(s.startLocal)||!hhmm(s.endLocal))fail(400,'INVALID_SLOT','Định dạng giờ phải là HH:mm');
  const start=Number(s.startLocal.slice(0,2))*60+Number(s.startLocal.slice(3)),end=Number(s.endLocal.slice(0,2))*60+Number(s.endLocal.slice(3));
  if(start%60!==0||end-start!==60)fail(400,'INVALID_SLOT','Mỗi khung giờ phải bắt đầu giờ tròn và kéo dài đúng 60 phút');
  if(seen.has(s.startLocal))fail(400,'INVALID_SLOT','Không được có khung giờ trùng');seen.add(s.startLocal);
 }
 await withTransaction(async tx=>{
  await lockSpaces(tx,[id]);
  const sp=await spaceById(tx,id);
  await lockSeats(tx,await seatsInSpace(tx,id));
  const {rows:current}=await tx.query('SELECT * FROM time_slots WHERE space_id=$1 ORDER BY id FOR UPDATE',[id]);
  const submitted=new Set();
  for(const slot of slots){
   if(slot.id && (submitted.has(slot.id)||!current.some(row=>row.id===slot.id)))
    fail(400,'INVALID_SLOT','ID khung giờ bị lặp hoặc không thuộc không gian');
   submitted.add(slot.id);
   if(slot.isActive && (slot.startLocal<mapSpace(sp).opensAt || slot.endLocal>mapSpace(sp).closesAt))
    fail(400,'INVALID_SLOT','Khung giờ nằm ngoài giờ mở cửa');
  }

  // A slot is identified by space and start time. Never move a historical booking to a new hour.
  const active=slots.filter(slot=>slot.isActive).map(slot=>slot.startLocal);
  const removed=current.filter(row=>row.is_active&&!active.includes(mapSlot(row).startLocal));
  if(removed.length){
   const impact=await tx.query(`SELECT 1 FROM bookings WHERE slot_id=ANY($1::int[])
    AND status IN ('PENDING','CONFIRMED','IN_USE') AND end_at>now() LIMIT 1`,[removed.map(row=>row.id)]);
   if(impact.rowCount)fail(409,'RESOURCE_IN_USE','Không thể thay đổi khung giờ đang có đặt chỗ');
   const maint=await tx.query(`SELECT 1 FROM maintenance_blocks mb
    JOIN seats st ON st.id=mb.seat_id JOIN desks d ON d.id=st.desk_id
    WHERE d.space_id=$1 AND mb.active AND mb.end_at>now()
      AND (mb.start_at AT TIME ZONE $2)::time=ANY($3::time[]) LIMIT 1`,
    [id,CONFIG.TIME_ZONE,removed.map(row=>row.start_local)]);
   if(maint.rowCount)fail(409,'RESOURCE_IN_USE','Không thể thay đổi khung giờ đang có lịch bảo trì');
   await tx.query('UPDATE time_slots SET is_active=false WHERE id=ANY($1::int[])',[removed.map(row=>row.id)]);
  }
  await tx.query(`INSERT INTO time_slots(space_id,start_local,end_local,is_active)
   SELECT $1, slot.start, slot.finish, slot.active
   FROM unnest($2::time[], $3::time[], $4::boolean[]) AS slot(start,finish,active)
   ON CONFLICT(space_id,start_local) DO UPDATE SET is_active=EXCLUDED.is_active
   WHERE time_slots.is_active IS DISTINCT FROM EXCLUDED.is_active`,
   [id,slots.map(s=>s.startLocal),slots.map(s=>s.endLocal),slots.map(s=>s.isActive)]);
 });
 return getResources({...req,validated:{path:{id}}},res);
}
const rawHandlers={
 adminListSpaces:listSpaces,adminCreateSpace:createSpace,adminPatchSpace:patchSpace,adminGetResources:getResources,
 adminCreateDesk:createDesk,adminPatchDesk:patchDesk,adminCreateSeat:createSeat,adminPatchSeat:patchSeat,
 adminListAmenities:listAmenities,adminCreateAmenity:createAmenity,adminPatchAmenity:patchAmenity,adminPutSlots:putSlots
};
const handlers=Object.fromEntries(Object.entries(rawHandlers).map(([id,handler])=>[id,async(req,res,next)=>{
 try{
  for (const field of ['name','location','code']) {
   const value=req.validated.body?.[field];
   if (typeof value==='string' && !value.trim()) fail(400,'INVALID_INPUT','Tên, vị trí hoặc mã không được để trống');
  }
  return await handler(req,res,next);
 }
 catch(error){
  if(error.code==='23505')throw new AppError(409,'DUPLICATE_RESOURCE','Mã hoặc tên tài nguyên đã tồn tại');
  if(error.code==='23503')throw new AppError(400,'INVALID_INPUT','Tham chiếu tài nguyên không hợp lệ');
  if(error.code==='23514')throw new AppError(400,'INVALID_INPUT','Dữ liệu vi phạm ràng buộc cơ sở dữ liệu');
  throw error;
 }
}]));
export default makeRouter('resources',handlers);
