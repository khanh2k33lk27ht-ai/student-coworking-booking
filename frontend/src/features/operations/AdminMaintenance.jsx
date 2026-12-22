import { useEffect, useState } from 'react';
import { request } from '../../services/api.js';
import { BLOCKING_REASON_LABEL, BOOKING_STATUS_LABEL, describeError, formatDateTime, todayLocal } from './format.js';

const LIMIT = 20;

/** TV7 — Admin bảo trì ghế/slot: xem trước ảnh hưởng → xác nhận (gửi expectedAffectedBookingIds) → danh sách và gỡ.
 * Client không tự hủy đơn; backend hủy nguyên tử và trả IMPACT_CHANGED nếu danh sách lệch.
 */
export default function AdminMaintenance() {
  const [form, setForm] = useState({ seatId: '', slotId: '', date: todayLocal(), reason: '' });
  const [impact, setImpact] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const [activeOnly, setActiveOnly] = useState(true);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [blocks, setBlocks] = useState({ items: [], total: 0 });
  const [listError, setListError] = useState('');
  const [releasingId, setReleasingId] = useState(null);

  const seatId = Number(form.seatId);
  const slotId = Number(form.slotId);
  const target = Number.isInteger(seatId) && seatId > 0 && Number.isInteger(slotId) && slotId > 0 && /^\d{4}-\d{2}-\d{2}$/.test(form.date);
  const change = (key) => (e) => { setForm((f) => ({ ...f, [key]: e.target.value })); setImpact(null); setResult(null); };

  const [revision, setRevision] = useState(0);
  const loadBlocks = () => setRevision(n => n + 1);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function fetchList() {
      setLoading(true); setListError('');
      try {
        const query = { page, limit: LIMIT, ...(activeOnly ? { active: true } : {}) };
        const { data, meta } = await request('listMaintenance', { query, signal });
        if (signal.aborted) return;
        if (page > 1 && !data.length) { setPage(Math.max(1, Math.ceil(meta.total / LIMIT))); return; }
        setBlocks({ items: data, total: meta.total });
      } catch (e) {
        if (signal.aborted) return;
        setListError(describeError(e)); setBlocks({ items: [], total: 0 });
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void fetchList();
    return () => controller.abort();
  }, [page, activeOnly, revision]);

  async function preview() {
    if (!target || busy) return;
    setBusy(true); setError(''); setResult(null);
    try {
      const { data } = await request('previewMaintenance', { query: { seatId, slotId, date: form.date } });
      setImpact(data);
    } catch (e) {
      setImpact(null); setError(describeError(e, 'Không tìm thấy ghế.'));
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!impact?.allowed || !form.reason.trim() || busy) return;
    setBusy(true); setError('');
    try {
      const body = { seatId, slotId, date: form.date, reason: form.reason.trim(), confirm: true, expectedAffectedBookingIds: impact.affectedBookingIds };
      const { data } = await request('createMaintenance', { body });
      setResult(data); setImpact(null); setForm((f) => ({ ...f, reason: '' }));
      loadBlocks();
    } catch (e) {
      setError(describeError(e, 'Không tìm thấy ghế.'));
      if (e.code === 'IMPACT_CHANGED') {
        try { setImpact((await request('previewMaintenance', { query: { seatId, slotId, date: form.date } })).data); }
        catch { setImpact(null); }
      }
    } finally {
      setBusy(false);
    }
  }

  async function release(id) {
    if (releasingId || !window.confirm('Gỡ bảo trì #' + id + '? Các đơn đã bị hủy sẽ KHÔNG được khôi phục.')) return;
    setReleasingId(id); setListError('');
    try { await request('releaseMaintenance', { path: { id } }); loadBlocks(); }
    catch (e) { setListError(describeError(e, 'Không tìm thấy bảo trì.')); }
    finally { setReleasingId(null); }
  }

  const pages = Math.max(1, Math.ceil(blocks.total / LIMIT));
  return (
    <main className="module-page ops">
      <div>
        <h1>Bảo trì</h1>
        <p>Chặn một ghế trong một khung giờ. Các đơn chờ duyệt / đã duyệt trùng giờ sẽ bị hủy kèm lý do.</p>
      </div>

      <section className="card">
        <h2>Tạo bảo trì</h2>
        <p className="hint">Tra ID ghế và khung giờ trong mục Tài nguyên. Chọn hai ID thuộc cùng một không gian.</p>
        <div className="grid">
          <label>ID ghế<input type="number" min="1" inputMode="numeric" value={form.seatId} onChange={change('seatId')} disabled={busy} /></label>
          <label>ID khung giờ<input type="number" min="1" inputMode="numeric" value={form.slotId} onChange={change('slotId')} disabled={busy} /></label>
          <label>Ngày<input type="date" value={form.date} onChange={change('date')} disabled={busy} /></label>
        </div>
        <div className="actions"><button type="button" className="secondary" onClick={() => void preview()} disabled={!target || busy}>{busy && !impact ? 'Đang xem…' : 'Xem trước ảnh hưởng'}</button></div>

        {impact && (
          <div className="impact">
            {impact.allowed ? (
              <p><strong>{impact.affectedBookings.length}</strong> đơn sẽ bị hủy.</p>
            ) : (
              <div className="alert error">Không thể bảo trì: {BLOCKING_REASON_LABEL[impact.blockingReason] || impact.blockingReason}</div>
            )}
            {impact.affectedBookings.length > 0 && (
              <table>
                <thead><tr><th>Mã đơn</th><th>Sinh viên</th><th>Ghế</th><th>Thời gian</th><th>Trạng thái</th></tr></thead>
                <tbody>{impact.affectedBookings.map((b) => (
                  <tr key={b.id}><td>{b.code}</td><td>#{b.userId}</td><td>{b.spaceName} {b.deskCode}/{b.seatCode}</td><td>{formatDateTime(b.startAt)}</td><td>{BOOKING_STATUS_LABEL[b.status] || b.status}</td></tr>
                ))}</tbody>
              </table>
            )}
            {impact.allowed && (
              <>
                <label htmlFor="m-reason">Lý do (gửi kèm khi hủy đơn)</label>
                <textarea id="m-reason" rows={2} maxLength={500} value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} disabled={busy} />
                <div className="actions"><button type="button" onClick={() => void confirm()} disabled={busy || !form.reason.trim()}>{busy ? 'Đang xử lý…' : 'Xác nhận bảo trì'}</button></div>
              </>
            )}
          </div>
        )}
        <div aria-live="polite">
          {error && <div className="alert error" role="alert">{error}</div>}
          {result && <div className="alert success">Đã tạo bảo trì #{result.block.id}. Đã hủy {result.cancelledBookingIds.length} đơn{result.cancelledBookingIds.length ? ': #' + result.cancelledBookingIds.join(', #') : ''}.</div>}
        </div>
      </section>

      <section className="card">
        <div className="toolbar">
          <h2>Danh sách bảo trì</h2>
          <label className="check"><input type="checkbox" checked={activeOnly} onChange={(e) => { setActiveOnly(e.target.checked); setPage(1); }} /> Chỉ đang hiệu lực</label>
        </div>
        {listError && <div className="alert error" role="alert">{listError}</div>}
        <div className="table-wrap">
          <table>
            <thead><tr><th>#</th><th>Ghế</th><th>Bắt đầu</th><th>Kết thúc</th><th>Lý do</th><th>Trạng thái</th><th></th></tr></thead>
            <tbody>
              {loading && <tr><td colSpan={7}>Đang tải…</td></tr>}
              {!loading && blocks.items.length === 0 && <tr><td colSpan={7} className="muted">Không có bảo trì nào.</td></tr>}
              {!loading && blocks.items.map((m) => (
                <tr key={m.id}>
                  <td>{m.id}</td><td>#{m.seatId}</td><td>{formatDateTime(m.startAt)}</td><td>{formatDateTime(m.endAt)}</td>
                  <td className="wrap">{m.reason}</td>
                  <td>{m.active ? <span className="badge open">Hiệu lực</span> : <span className="badge resolved">Đã gỡ {formatDateTime(m.releasedAt)}</span>}</td>
                  <td>{m.active && <button type="button" className="secondary" onClick={() => void release(m.id)} disabled={!!releasingId}>{releasingId === m.id ? 'Đang gỡ…' : 'Gỡ'}</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="pager">
          <button type="button" className="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Trước</button>
          <span>Trang {page}/{pages} · {blocks.total} bản ghi</span>
          <button type="button" className="secondary" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Sau</button>
        </div>
      </section>
    </main>
  );
}
