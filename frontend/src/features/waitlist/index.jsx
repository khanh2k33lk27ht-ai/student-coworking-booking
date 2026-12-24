import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Alert, Badge, EmptyState, ErrorState, Field, LoadingState, PageHeader, Pagination } from '../../components/UiPrimitives.jsx';
import { request } from '../../services/api.js';
import { listSpaces } from '../../services/adminSpaces.js';
import { CONFIG } from '../../../../contracts/domain.js';
import { usePolling } from './usePolling.js';
import './waitlist.css';

const labels = {
  WAITING:'Đang chờ', OFFERED:'Đang giữ chỗ', ACCEPTED:'Đã xác nhận',
  DECLINED:'Đã từ chối', EXPIRED:'Hết hạn', CANCELLED:'Đã hủy',
};
const tones = { WAITING:'primary', OFFERED:'warning', ACCEPTED:'success' };
const local = (value, date=true) => {
  const instant = new Date(value);
  const options = { timeZone:CONFIG.TIME_ZONE };
  const time = instant.toLocaleTimeString('vi-VN', { ...options, timeStyle:'short' });
  return date ? instant.toLocaleDateString('vi-VN', options) + ' · ' + time : time;
};

function Countdown({ expiresAt, offset }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.ceil((Date.parse(expiresAt)-now-offset)/1000));
  return <strong className="wl-clock">
    {seconds ? 'Còn ' + Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2,'0') : 'Đang chờ máy chủ cập nhật'}
  </strong>;
}

function Filters({ apply }) {
  const [spaces, setSpaces] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    listSpaces(controller.signal).then(setSpaces).catch(err => {
      if (!controller.signal.aborted) setError(err.message);
    });
    return () => controller.abort();
  }, []);
  return <form className="ss-card wl-filters" onSubmit={e => {
    e.preventDefault();
    apply(Object.fromEntries([...new FormData(e.currentTarget)].filter(([,v]) => v)));
  }} onReset={() => apply({})}>
    <Field htmlFor="wl-search" label="Tìm kiếm">
      <input className="ss-input" type="search" name="q" id="wl-search" placeholder="Sinh viên, phòng, mã đơn" maxLength={120}/>
    </Field>
    <Field htmlFor="wl-room" label="Phòng" error={error}>
      <select className="ss-select" name="spaceId" id="wl-room">
        <option value="">Tất cả phòng</option>
        {spaces.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </Field>
    <Field htmlFor="wl-date" label="Ngày học"><input type="date" className="ss-input" id="wl-date" name="date"/></Field>
    <Field htmlFor="wl-status" label="Trạng thái">
      <select className="ss-select" name="status" id="wl-status">
        <option value="">Tất cả trạng thái</option>
        {Object.entries(labels).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </Field>
    <div className="ss-actions">
      <button className="ss-btn ss-btn-primary">Lọc</button>
      <button type="reset" className="ss-btn ss-btn-secondary">Xóa lọc</button>
    </div>
  </form>;
}

function Entry({ item, admin, act, busy, offset }) {
  const offered = item.status === 'OFFERED';
  return <article className={'ss-card wl-entry ' + (offered ? 'wl-offered' : '')}>
    <div className="wl-line">
      <h2>{item.spaceName} <small className="ss-muted">#{item.id}</small></h2>
      <Badge tone={tones[item.status]}>{labels[item.status]}</Badge>
    </div>
    <strong>{local(item.startAt)} – {local(item.endAt,false)}</strong>
    {admin && <div>{item.studentName} · {item.email}</div>}
    {item.position && <div>Vị trí tham khảo <strong>#{item.position}</strong></div>}
    {item.offerId && <div>Bàn {item.deskCode} · Ghế {item.seatCode} · Hạn xác nhận {local(item.expiresAt)}</div>}
    {item.endReason && <div>{item.endReason}</div>}
    {offered && <Countdown expiresAt={item.expiresAt} offset={offset}/>}
    {admin ? <details>
      <summary>Lịch sử xử lý</summary>
      <p>Đăng ký lúc {local(item.createdAt)}</p>
      {item.offeredAt && <p>Gửi đề nghị lúc {local(item.offeredAt)}</p>}
      {item.endedAt && <p>{labels[item.status]} lúc {local(item.endedAt)}</p>}
    </details> : <>
      <small className="ss-muted">Đăng ký lúc {local(item.createdAt)}</small>
      {item.bookingId && <Link className="wl-link" to={'/student/bookings?id='+item.bookingId}>Xem đơn {item.bookingCode}</Link>}
      {(offered || item.status === 'WAITING') && <div className="ss-actions">
        {offered && <>
          <button className="ss-btn ss-btn-primary" disabled={busy} onClick={() => act('acceptOffer',item.offerId)}>Chấp nhận</button>
          <button className="ss-btn ss-btn-secondary" disabled={busy} onClick={() => act('declineOffer',item.offerId)}>Từ chối</button>
        </>}
        <button className="ss-btn ss-btn-secondary" disabled={busy} onClick={() => act('cancelWaitlist',item.id)}>Hủy yêu cầu</button>
      </div>}
    </>}
  </article>;
}

export default function WaitlistPage() {
  const admin = useLocation().pathname === '/admin/waitlists';
  const [filters, setFilters] = useState({});
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState(false);
  const limit = 12;
  const refresh = () => setRevision(n => n+1);
  const { data, error, offset } = usePolling(admin ? 'adminWaitlists' : 'myWaitlists', { ...filters,page,limit }, revision);
  async function act(operation, id) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await request(operation, { path:{id} });
      setFeedback({ tone:'success', message:result.data.endReason });
    } catch (err) { setFeedback({ tone:'error', message:err.message }); }
    finally { setBusy(false); refresh(); }
  }

  return <main className="ss-page wl-page">
    <PageHeader title={admin ? 'Theo dõi danh sách chờ' : 'Danh sách chờ của tôi'}
      description={admin ? 'Các yêu cầu đủ điều kiện được xét theo thứ tự đăng ký.' :
        'Vị trí tính theo các yêu cầu cùng phòng có thời gian giao nhau. Bạn chỉ nhận đề nghị khi có một ghế trống suốt buổi.'}
      actions={<button className="ss-btn ss-btn-secondary" onClick={refresh}>Làm mới</button>}/>
    {admin && <Filters apply={query => { setFilters(query); setPage(1); }}/>}
    {feedback && <Alert tone={feedback.tone}>{feedback.message}</Alert>}
    {error ? <ErrorState message={error.message} onRetry={refresh}/> : !data ? <LoadingState/> : <>
      {admin && <>
      <section className="wl-counts" aria-label="Thống kê theo bộ lọc">
        {Object.entries({ TOTAL:'Tổng yêu cầu', ...labels }).map(([key,label]) =>
          <div className="ss-card" key={key}>{label}<strong>{key==='TOTAL' ? data.total : data.counts[key]}</strong></div>)}
      </section>
      <div className="wl-line ss-muted">
        <span>Đề nghị hết hạn hoặc thu hồi: {data.expiredOffers}</span>
        <span>Tỷ lệ chấp nhận trên số đề nghị: {data.acceptanceRate == null ? '—' :
          data.acceptanceRate.toLocaleString('vi-VN',{style:'percent', maximumFractionDigits:1})}</span>
        <span>Chờ trung bình đến khi có đề nghị: {data.averageWaitSeconds == null ? '—' :
          Math.floor(data.averageWaitSeconds/60) + ' phút ' + data.averageWaitSeconds%60 + ' giây'}</span>
      </div>
      </>}
      {!data.total ? <EmptyState title="Chưa có yêu cầu phù hợp"
        action={!admin && <Link className="wl-link" to="/student/discovery">Tìm chỗ học</Link>}/> :
        <section className="wl-entries">{data.items.map(item =>
          <Entry key={item.id} {...{item,admin,act,busy,offset}}/>)}</section>}
      <Pagination {...{page,limit}} total={data.total} onChange={setPage}/>
    </>}
  </main>;
}
