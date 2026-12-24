import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Alert, Pagination } from '../../components/UiPrimitives.jsx';
import { request } from '../../services/api.js';
import { usePolling } from './usePolling.js';

export function Notifications() {
  const { pathname } = useLocation();
  const inQueue = pathname === '/student/waitlists';
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const { data, error } = usePolling('notifications', { page:inQueue ? page : 1, limit:5 }, revision);

  async function mark(id) {
    setBusy(true);
    try {
      await request('readNotification', { path:{id} });
      setRevision(n => n+1);
      setFailure('');
    } catch (err) { setFailure(err.message); }
    finally { setBusy(false); }
  }

  if (error) return <Alert tone="warning">Chưa tải được thông báo. Hệ thống sẽ thử lại.</Alert>;
  if (!data?.total) return null;
  // Only show the latest event per request as an actionable banner.
  const latest = data.items.find((n,index) => !n.readAt &&
    data.items.findIndex(previous => previous.waitlistId === n.waitlistId) === index);
  if (!inQueue) return latest && <Alert title="Danh sách chờ">
    {latest.message} <Link to="/student/waitlists" className="wl-link">Xem yêu cầu</Link>
  </Alert>;
  return <details className="ss-card wl-notices" open={expanded} onToggle={e => setExpanded(e.currentTarget.open)}>
    <summary>Thông báo ({data.total}){latest && ' · Có tin chưa đọc'}</summary>
    {failure && <Alert tone="error">{failure}</Alert>}
    {data.items.map(item => <div className="wl-line" key={item.id}>
      <div>#{item.waitlistId} · {item.message}
        <div className="ss-muted">{new Date(item.createdAt).toLocaleString('vi-VN',{ timeZone:'Asia/Ho_Chi_Minh' })}</div>
      </div>
      {item.readAt ? <small>Đã đọc</small> :
        <button disabled={busy} className="ss-btn ss-btn-secondary ss-btn-sm" onClick={() => mark(item.id)}>Đánh dấu đã đọc</button>}
    </div>)}
    <Pagination page={page} limit={5} total={data.total} onChange={setPage} />
  </details>;
}
