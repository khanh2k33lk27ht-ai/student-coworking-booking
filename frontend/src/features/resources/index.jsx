import { useEffect, useMemo, useState } from 'react';
import { request } from '../../services/api.js';
import { LAYOUTS } from '../../components/seat-map/layouts.js';
import { SPACE_TYPE_META } from '../discovery/utils.js';
import './resources.css';

const tabs=[['spaces','Không gian'],['desks','Bàn và ghế'],['amenities','Tiện ích'],['slots','Khung giờ']];
const message=(e)=>e?.message||'Có lỗi xảy ra';
function Field({label,...props}){return <label className="resource-field"><span>{label}</span><input {...props}/></label>;}
function Select({label,options,...props}){return <label className="resource-field"><span>{label}</span><select {...props}>{options.map(([value,text])=><option key={value} value={value}>{text}</option>)}</select></label>;}
const typeOptions=Object.entries(SPACE_TYPE_META).map(([k,m])=>[k,m.label]);
const layoutOptions=Object.entries(LAYOUTS).map(([k,m])=>[k,m.label+' – '+m.hint]);
// Room metadata (contract v1.1). Blank code/building/floor are stored as null.
const spaceBody=f=>({name:f.name,location:f.location,description:f.description||null,rules:f.rules||null,opensAt:f.opensAt,closesAt:f.closesAt,
 amenityIds:f.amenityIds||[],code:f.code.trim()?f.code.trim().toUpperCase():null,spaceType:f.spaceType,layoutType:f.layoutType,
 building:f.building.trim()||null,floor:f.floor===''?null:Number(f.floor)});
function Status({active}){return <span className={`resource-status ${active?'is-on':'is-off'}`}>{active?'Hoạt động':'Tạm ngưng'}</span>;}
export default function ResourcesPage(){
 const [tab,setTab]=useState('spaces'),[spaces,setSpaces]=useState([]),[amenities,setAmenities]=useState([]),[detail,setDetail]=useState(null);
 const [selected,setSelected]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [form,setForm]=useState(null),[search,setSearch]=useState('');
 const [saving,setSaving]=useState(false);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  const {signal}=controller;
  async function listAll(operation){
   const items=[];
   for(let page=1; ;page++){
    const {data,meta}=await request(operation,{query:{page,limit:100},signal});
    items.push(...data);
    if(!data.length || items.length>=meta.total)return items;
   }
  }
  setLoading(true);
  Promise.all([listAll('adminListSpaces'),listAll('adminListAmenities')])
   .then(([rooms,extras])=>{if(!signal.aborted){setSpaces(rooms);setAmenities(extras);}})
   .catch(e=>{if(!signal.aborted)setError(message(e));})
   .finally(()=>{if(!signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[revision]);
 useEffect(()=>{
  setDetail(null);
  if(!selected)return;
  const controller=new AbortController();
  const {signal}=controller;
  request('adminGetResources',{path:{id:selected},signal})
   .then(({data})=>{if(!signal.aborted)setDetail(data);})
   .catch(e=>{if(!signal.aborted)setError(message(e));});
  return ()=>controller.abort();
 },[selected,revision]);
 const activeSpaces=useMemo(()=>spaces.filter(s=>!search||`${s.name} ${s.code||''} ${s.location}`.toLowerCase().includes(search.toLowerCase())),[spaces,search]);
 const run=async(fn,success)=>{
  if(saving)return;
  setSaving(true);setError('');setNotice('');
  try{await fn();setNotice(success);setRevision(n=>n+1);}
  catch(e){setError(message(e));}
  finally{setSaving(false);}
 };
 const openCreateSpace=()=>setForm({kind:'space',name:'',code:'',spaceType:'GENERAL',layoutType:'STANDARD',building:'',floor:'',location:'',description:'',rules:'',opensAt:'08:00',closesAt:'18:00',amenityIds:[]});
 const saveSpace=()=>run(async()=>{await request('adminCreateSpace',{body:spaceBody(form)});setForm(null);},'Đã tạo không gian.');
 const editSpace=(s)=>setForm({kind:'editSpace',id:s.id,name:s.name,code:s.code||'',spaceType:s.spaceType||'GENERAL',layoutType:s.layoutType||'STANDARD',building:s.building||'',floor:s.floor??'',location:s.location,description:s.description||'',rules:s.rules||'',opensAt:s.opensAt,closesAt:s.closesAt,amenityIds:s.amenities.map(a=>a.id)});
 const saveSpaceEdit=()=>run(async()=>{await request('adminPatchSpace',{path:{id:form.id},body:spaceBody(form)});setForm(null);},'Đã cập nhật không gian.');
 const editDesk=(d)=>setForm({kind:'editDesk',id:d.id,code:d.code});
 const saveDeskEdit=()=>run(async()=>{await request('adminPatchDesk',{path:{id:form.id},body:{code:form.code}});setForm(null);},'Đã cập nhật bàn.');
 const editSeat=(seat)=>setForm({kind:'editSeat',id:seat.id,code:seat.code});
 const saveSeatEdit=()=>run(async()=>{await request('adminPatchSeat',{path:{id:form.id},body:{code:form.code}});setForm(null);},'Đã cập nhật ghế.');
 const patchSpace=(space,body)=>run(async()=>{await request('adminPatchSpace',{path:{id:space.id},body});},'Đã cập nhật không gian.');
 const createAmenity=()=>setForm({kind:'amenity',name:''});
 const editAmenity=(a)=>setForm({kind:'editAmenity',id:a.id,name:a.name});
 const saveAmenityEdit=()=>run(async()=>{await request('adminPatchAmenity',{path:{id:form.id},body:{name:form.name}});setForm(null);},'Đã cập nhật tiện ích.');
 const saveAmenity=()=>run(async()=>{await request('adminCreateAmenity',{body:{name:form.name}});setForm(null);},'Đã thêm tiện ích.');
 const createDesk=()=>setForm({kind:'desk',spaceId:selected,code:''});
 const saveDesk=()=>run(async()=>{await request('adminCreateDesk',{body:{spaceId:Number(form.spaceId),code:form.code}});setForm(null);},'Đã thêm bàn.');
 const createSeat=(deskId)=>setForm({kind:'seat',deskId,code:''});
 const saveSeat=()=>run(async()=>{await request('adminCreateSeat',{body:{deskId:Number(form.deskId),code:form.code}});setForm(null);},'Đã thêm ghế.');
 const toggleSpace=(s)=>patchSpace(s,{isActive:!s.isActive});
 const toggleDesk=(d)=>run(async()=>{await request('adminPatchDesk',{path:{id:d.id},body:{isActive:!d.isActive}});},'Đã cập nhật trạng thái bàn.');
 const toggleSeat=(s)=>run(async()=>{await request('adminPatchSeat',{path:{id:s.id},body:{isActive:!s.isActive}});},'Đã cập nhật trạng thái ghế.');
 const toggleAmenity=(a)=>run(async()=>{await request('adminPatchAmenity',{path:{id:a.id},body:{isActive:!a.isActive}});},'Đã cập nhật tiện ích.');
 const [newSlotStart,setNewSlotStart]=useState('');const [newSlotEnd,setNewSlotEnd]=useState('');
 const saveSlots=()=>run(async()=>{const slots=[...detail.slots.map(s=>({id:s.id,startLocal:s.startLocal,endLocal:s.endLocal,isActive:s.isActive})),...(newSlotStart&&newSlotEnd?[{startLocal:newSlotStart,endLocal:newSlotEnd,isActive:true}]:[])];await request('adminPutSlots',{path:{id:selected},body:{slots}});setNewSlotStart('');setNewSlotEnd('');},'Đã lưu khung giờ.');
 const updateSlot=(id,isActive)=>setDetail(d=>({...d,slots:d.slots.map(s=>s.id===id?{...s,isActive}:s)}));
 return <main className="resources-page"><fieldset className="resource-controls" disabled={saving} aria-busy={saving}>
  <div className="resource-heading"><div><h1>Quản lý tài nguyên</h1><p>Quản lý không gian, bàn ghế, tiện ích và khung giờ sử dụng.</p></div><button className="resource-primary" onClick={()=>tab==='spaces'?openCreateSpace():tab==='amenities'?createAmenity():tab==='desks'?createDesk():null} disabled={tab==='slots'||(tab==='desks'&&!selected)}>＋ Thêm {tab==='spaces'?'không gian':tab==='amenities'?'tiện ích':'bàn'}</button></div>
  <div className="resource-tabs">{tabs.map(([id,label])=><button key={id} className={tab===id?'active':''} onClick={()=>{setTab(id);setForm(null);}}>{label}</button>)}</div>
  {error&&<div className="resource-alert error" role="alert">{error}</div>}{notice&&<div className="resource-alert success" role="status">{notice}</div>}
  {loading&&<p className="resource-muted">Đang tải dữ liệu…</p>}
  {form&&<section className="resource-card"><div className="resource-card-title"><h2>{form.kind==='space'?'Thêm không gian':form.kind==='editSpace'?'Chỉnh sửa không gian':form.kind==='amenity'?'Thêm tiện ích':form.kind==='editAmenity'?'Chỉnh sửa tiện ích':form.kind==='desk'?'Thêm bàn':form.kind==='editDesk'?'Chỉnh sửa bàn':form.kind==='editSeat'?'Chỉnh sửa ghế':'Thêm ghế'}</h2><button className="resource-link" onClick={()=>setForm(null)}>Đóng</button></div>
   {['space','editSpace'].includes(form.kind)&&<div className="resource-form"><Field label="Tên không gian" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/><Field label="Mã phòng (vd. A101)" value={form.code} maxLength={20} onChange={e=>setForm({...form,code:e.target.value})}/><Select label="Loại không gian" value={form.spaceType} options={typeOptions} onChange={e=>setForm({...form,spaceType:e.target.value})}/><Select label="Kiểu sơ đồ chỗ ngồi" value={form.layoutType} options={layoutOptions} onChange={e=>setForm({...form,layoutType:e.target.value})}/><Field label="Tòa nhà" value={form.building} maxLength={40} onChange={e=>setForm({...form,building:e.target.value})}/><Field label="Tầng" type="number" min={-5} max={99} value={form.floor} onChange={e=>setForm({...form,floor:e.target.value})}/><Field label="Địa điểm hiển thị" value={form.location} onChange={e=>setForm({...form,location:e.target.value})}/><Field label="Giờ mở cửa" type="time" value={form.opensAt} onChange={e=>setForm({...form,opensAt:e.target.value})}/><Field label="Giờ đóng cửa" type="time" value={form.closesAt} onChange={e=>setForm({...form,closesAt:e.target.value})}/><Field label="Mô tả" value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/><Field label="Nội quy" value={form.rules} onChange={e=>setForm({...form,rules:e.target.value})}/><div className="resource-field"><span>Tiện ích</span><div className="resource-checks">{amenities.filter(a=>a.isActive).map(a=><label key={a.id}><input type="checkbox" checked={(form.amenityIds||[]).includes(a.id)} onChange={e=>setForm({...form,amenityIds:e.target.checked?[...(form.amenityIds||[]),a.id]:(form.amenityIds||[]).filter(x=>x!==a.id)})}/>{a.name}</label>)}</div></div><button className="resource-primary" onClick={form.kind==='space'?saveSpace:saveSpaceEdit}>Lưu không gian</button></div>}
   {['amenity','editAmenity'].includes(form.kind)&&<div className="resource-form"><Field label="Tên tiện ích" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/><button className="resource-primary" onClick={form.kind==='amenity'?saveAmenity:saveAmenityEdit}>Lưu tiện ích</button></div>}
   {['desk','editDesk','editSeat','seat'].includes(form.kind)&&<div className="resource-form"><Field label={form.kind.includes('Seat')||form.kind==='seat'?'Mã ghế':'Mã bàn'} value={form.code} onChange={e=>setForm({...form,code:e.target.value})}/><button className="resource-primary" onClick={form.kind==='desk'?saveDesk:form.kind==='editDesk'?saveDeskEdit:form.kind==='editSeat'?saveSeatEdit:saveSeat}>Lưu</button></div>}
  </section>}
  {tab==='spaces'&&<section className="resource-card"><div className="resource-toolbar"><h2>Danh sách không gian</h2><input aria-label="Tìm không gian" placeholder="Tìm theo tên hoặc địa điểm…" value={search} onChange={e=>setSearch(e.target.value)}/></div><div className="resource-table-wrap"><table><thead><tr><th>Không gian</th><th>Loại · sơ đồ</th><th>Địa điểm</th><th>Giờ mở cửa</th><th>Trạng thái</th><th>Tiện ích</th><th>Thao tác</th></tr></thead><tbody>{!loading && !activeSpaces.length && <tr><td colSpan={7}>Không tìm thấy không gian.</td></tr>}{activeSpaces.map(s=><tr key={s.id} className={selected===s.id?'selected':''}><td><button className="resource-link" onClick={()=>{setSelected(s.id);setTab('desks');setForm(null);}}>{s.name}</button>{s.code&&<small> {s.code}</small>}</td><td>{SPACE_TYPE_META[s.spaceType]?.label||s.spaceType}<br/><small>{LAYOUTS[s.layoutType]?.label||s.layoutType}</small></td><td>{s.location}</td><td>{s.opensAt} – {s.closesAt}</td><td><Status active={s.isActive}/></td><td>{s.amenities.map(a=>a.name).join(', ')||'—'}</td><td><button className="resource-small" onClick={()=>editSpace(s)}>Chỉnh sửa</button> <button className="resource-small" onClick={()=>toggleSpace(s)}>{s.isActive?'Vô hiệu hóa':'Kích hoạt'}</button></td></tr>)}</tbody></table></div></section>}
  {tab==='desks'&&<><section className="resource-card"><div className="resource-toolbar"><h2>Bàn và ghế</h2><select aria-label="Chọn không gian" value={selected||''} onChange={e=>{setSelected(Number(e.target.value)||null);setForm(null);setNewSlotStart('');setNewSlotEnd('');}}><option value="">Chọn không gian…</option>{spaces.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></div>{detail?<div className="resource-table-wrap"><table><thead><tr><th>Bàn</th><th>Trạng thái</th><th>Số ghế</th><th>Thao tác</th></tr></thead><tbody>{detail.desks.map(d=><tr key={d.id}><td>{d.code}</td><td><Status active={d.isActive}/></td><td>{detail.seats.filter(s=>s.deskId===d.id).length}</td><td><button className="resource-small" onClick={()=>editDesk(d)}>Sửa</button> <button className="resource-small" onClick={()=>toggleDesk(d)}>{d.isActive?'Vô hiệu hóa':'Kích hoạt'}</button> <button className="resource-small" onClick={()=>createSeat(d.id)}>＋ Ghế</button></td></tr>)}</tbody></table><h3>Danh sách ghế</h3><table><thead><tr><th>Mã ghế</th><th>Bàn</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{detail.seats.map(s=><tr key={s.id}><td>{s.code} <small>#{s.id}</small></td><td>{detail.desks.find(d=>d.id===s.deskId)?.code}</td><td><Status active={s.isActive}/></td><td><button className="resource-small" onClick={()=>editSeat(s)}>Sửa</button> <button className="resource-small" onClick={()=>toggleSeat(s)}>{s.isActive?'Vô hiệu hóa':'Kích hoạt'}</button></td></tr>)}</tbody></table></div>:<p className="resource-muted">Chọn một không gian để xem bàn và ghế.</p>}</section></>}
  {tab==='amenities'&&<section className="resource-card"><h2>Danh mục tiện ích</h2><div className="resource-table-wrap"><table><thead><tr><th>Tên tiện ích</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{amenities.map(a=><tr key={a.id}><td>{a.name}</td><td><Status active={a.isActive}/></td><td><button className="resource-small" onClick={()=>editAmenity(a)}>Sửa</button> <button className="resource-small" onClick={()=>toggleAmenity(a)}>{a.isActive?'Vô hiệu hóa':'Kích hoạt'}</button></td></tr>)}</tbody></table></div></section>}
  {tab==='slots'&&<section className="resource-card"><div className="resource-toolbar"><h2>Khung giờ sử dụng</h2><select aria-label="Chọn không gian" value={selected||''} onChange={e=>{setSelected(Number(e.target.value)||null);setForm(null);setNewSlotStart('');setNewSlotEnd('');}}><option value="">Chọn không gian…</option>{spaces.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></div>{detail?<><p className="resource-muted">Mỗi khung giờ dài đúng 60 phút, bắt đầu vào giờ tròn. Khung giờ đã có đặt chỗ/bảo trì không thể thay đổi.</p><div className="resource-slot-grid">{detail.slots.map(s=><label className="resource-slot" key={s.id}><input type="checkbox" checked={s.isActive} onChange={e=>updateSlot(s.id,e.target.checked)}/><span>{s.startLocal} – {s.endLocal} <small>#{s.id}</small></span><Status active={s.isActive}/></label>)}</div><div className="resource-form resource-new-slot"><Field label="Giờ bắt đầu" type="time" value={newSlotStart} onChange={e=>{setNewSlotStart(e.target.value);setNewSlotEnd(e.target.value?`${String((Number(e.target.value.slice(0,2))+1)%24).padStart(2,'0')}:${e.target.value.slice(3)}`:'');}}/><Field label="Giờ kết thúc" type="time" value={newSlotEnd} onChange={e=>setNewSlotEnd(e.target.value)}/></div><button className="resource-primary" onClick={saveSlots}>Lưu khung giờ</button></>:<p className="resource-muted">Chọn không gian để quản lý khung giờ.</p>}</section>}
  <p className="resource-footnote">Vô hiệu hóa chỉ ngừng sử dụng tài nguyên; dữ liệu và lịch sử đặt chỗ không bị xóa. Các thay đổi bị từ chối nếu ảnh hưởng đặt chỗ hoặc bảo trì đang hoạt động.</p>
 </fieldset></main>;
}
