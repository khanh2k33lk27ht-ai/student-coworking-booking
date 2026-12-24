import { useEffect, useState } from 'react';
import { request } from '../../services/api.js';
import { VIOLATION_STATUS_LABEL, describeError, formatDateTime } from './format.js';

const LIMIT = 20;

/** TV7 — Admin xem danh sách vi phạm (listViolations) và xử lý OPEN → RESOLVED kèm ghi chú (resolveViolation). */
export default function AdminViolations() {
  const [status, setStatus] = useState('OPEN');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [actionError, setActionError] = useState('');
  const [error, setError] = useState('');
  const [notes, setNotes] = useState({});
  const [busyId, setBusyId] = useState(null);

  const [revision, setRevision] = useState(0);
  const load = () => setRevision(n => n + 1);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    const { signal } = controller;
    async function fetchList() {
      setLoading(true);
      try {
        const query = { page, limit: LIMIT, ...(status ? { status } : {}) };
        const { data: items, meta } = await request('listViolations', { query, signal });
        if (signal.aborted) return;
        if (page > 1 && !items.length) { setPage(Math.max(1, Math.ceil(meta.total / LIMIT))); return; }
        setData({ items, total: meta.total });
      } catch (e) {
        if (signal.aborted) return;
        setError(describeError(e)); setData({ items: [], total: 0 });
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void fetchList();
    return () => controller.abort();
  }, [page, status, revision]);

  async function resolve(id) {
    const resolutionNote = (notes[id] || '').trim();
    if (busyId || !resolutionNote) return;
    setBusyId(id); setActionError('');
    try {
      await request('resolveViolation', { path: { id }, body: { resolutionNote } });
      setNotes((n) => ({ ...n, [id]: '' }));
      load();
    } catch (e) {
      setActionError(describeError(e, 'Không tìm thấy báo cáo vi phạm.'));
      if (e.status === 409) load();
    } finally {
      setBusyId(null);
    }
  }

  const pages = Math.max(1, Math.ceil(data.total / LIMIT));
  return (
    <main className="module-page ops">
      <div>
        <h1>Xử lý vi phạm</h1>
        <p>Báo cáo do sinh viên gửi. Xử lý bằng ghi chú; hệ thống không tự phạt sinh viên.</p>
      </div>
      <div className="toolbar">
        <label htmlFor="v-status">Trạng thái</label>
        <select id="v-status" value={status} onChange={(e) => { setActionError(''); setStatus(e.target.value); setPage(1); }}>
          <option value="OPEN">Chưa xử lý</option>
          <option value="RESOLVED">Đã xử lý</option>
          <option value="">Tất cả</option>
        </select>
        <button type="button" className="secondary" onClick={() => { setActionError(''); load(); }} disabled={loading}>Tải lại</button>
      </div>
      {actionError && <div className="alert error" role="alert">{actionError}</div>}
      {error && <div className="alert error" role="alert">{error}</div>}
      <div className="card table-wrap">
        <table>
          <thead><tr><th>#</th><th>Đơn</th><th>Người báo</th><th>Mô tả</th><th>Gửi lúc</th><th>Trạng thái</th><th>Xử lý</th></tr></thead>
          <tbody>
            {loading && <tr><td colSpan={7} className="muted">Đang tải…</td></tr>}
            {!loading && data.items.length === 0 && <tr><td colSpan={7} className="muted">Không có báo cáo nào.</td></tr>}
            {!loading && data.items.map((v) => (
              <tr key={v.id}>
                <td>{v.id}</td><td>#{v.bookingId}</td><td>#{v.reporterId}</td>
                <td className="wrap">{v.description}</td>
                <td>{formatDateTime(v.createdAt)}</td>
                <td><span className={'badge ' + v.status.toLowerCase()}>{VIOLATION_STATUS_LABEL[v.status]}</span></td>
                <td>
                  {v.status === 'OPEN' ? (
                    <div className="inline-form">
                      <input aria-label={'Ghi chú xử lý #' + v.id} maxLength={500} value={notes[v.id] || ''} placeholder="Ghi chú xử lý"
                        onChange={(e) => setNotes((n) => ({ ...n, [v.id]: e.target.value }))} disabled={busyId === v.id} />
                      <button type="button" onClick={() => void resolve(v.id)} disabled={!!busyId || !(notes[v.id] || '').trim()}>
                        {busyId === v.id ? 'Đang lưu…' : 'Đã xử lý'}
                      </button>
                    </div>
                  ) : (
                    <span className="wrap">{v.resolutionNote} <small className="muted">({formatDateTime(v.resolvedAt)}, admin #{v.resolvedBy})</small></span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="pager">
        <button type="button" className="secondary" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>Trước</button>
        <span>Trang {page}/{pages} · {data.total} báo cáo</span>
        <button type="button" className="secondary" disabled={page >= pages || loading} onClick={() => setPage((p) => p + 1)}>Sau</button>
      </div>
    </main>
  );
}
