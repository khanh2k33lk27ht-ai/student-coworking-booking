import { useEffect, useState } from 'react';
import { request } from '../../services/api.js';
import { BLOCKING_REASON_LABEL, BOOKING_STATUS_LABEL, describeError, formatDateTime, todayLocal } from './format.js';

const LIMIT = 20;
const PRIORITY_LABEL = { SAME_DESK: 'Cùng bàn', SAME_SPACE: 'Cùng phòng' };

function parseIdList(text) {
  const parts = String(text || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return [];
  const nums = parts.map(Number);
  if (nums.some((n) => !Number.isInteger(n) || n < 1)) return null;
  return [...new Set(nums)];
}

export default function AdminMaintenance() {
  const [form, setForm] = useState({
    scopeType: 'SEAT',
    targetIdsText: '',
    slotIdsText: '',
    date: todayLocal(),
    reason: '',
  });
  const [previewData, setPreviewData] = useState(null);
  const [confirmCancellations, setConfirmCancellations] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const [activeOnly, setActiveOnly] = useState(true);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [blocks, setBlocks] = useState({ items: [], total: 0 });
  const [listError, setListError] = useState('');
  const [releasingId, setReleasingId] = useState(null);
  const [selectedBlockId, setSelectedBlockId] = useState(null);
  const [relocations, setRelocations] = useState([]);
  const [loadingRelocations, setLoadingRelocations] = useState(false);

  const targetIds = parseIdList(form.targetIdsText);
  const slotIds = parseIdList(form.slotIdsText);
  const validInput =
    Array.isArray(targetIds) && targetIds.length > 0 &&
    Array.isArray(slotIds) && slotIds.length > 0 &&
    /^\d{4}-\d{2}-\d{2}$/.test(form.date) &&
    form.reason.trim().length > 0;

  const change = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setPreviewData(null);
    setConfirmCancellations(false);
    setResult(null);
  };

  const [revision, setRevision] = useState(0);
  const loadBlocks = () => setRevision((n) => n + 1);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function fetchList() {
      setLoading(true);
      setListError('');
      try {
        const query = { page, limit: LIMIT, ...(activeOnly ? { active: true } : {}) };
        const { data, meta } = await request('listMaintenance', { query, signal });
        if (signal.aborted) return;
        if (page > 1 && !data.length) {
          setPage(Math.max(1, Math.ceil(meta.total / LIMIT)));
          return;
        }
        setBlocks({ items: data, total: meta.total });
      } catch (e) {
        if (signal.aborted) return;
        setListError(describeError(e));
        setBlocks({ items: [], total: 0 });
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void fetchList();
    return () => controller.abort();
  }, [page, activeOnly, revision]);

  async function preview() {
    if (!validInput || busy) return;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const body = {
        scopeType: form.scopeType,
        targetIds,
        date: form.date,
        slotIds,
        reason: form.reason.trim(),
      };
      const { data } = await request('previewMaintenanceRelocation', { body });
      setPreviewData(data);
      setConfirmCancellations(data.summary.cancelCount === 0);
    } catch (e) {
      setPreviewData(null);
      setError(describeError(e, 'Không thể xem trước điều phối.'));
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!previewData?.allowed || !validInput || busy) return;
    if (previewData.summary.cancelCount > 0 && !confirmCancellations) return;
    setBusy(true);
    setError('');
    try {
      const body = {
        scopeType: form.scopeType,
        targetIds,
        date: form.date,
        slotIds,
        reason: form.reason.trim(),
        previewToken: previewData.previewToken,
        confirmCancellations,
        decisions: previewData.affectedBookings.map((b) => ({
          bookingId: b.bookingId,
          version: b.version,
          action: b.action,
          newSeatId: b.proposedSeatId,
        })),
      };
      const { data } = await request('confirmMaintenanceRelocation', { body });
      setResult(data);
      setPreviewData(null);
      setConfirmCancellations(false);
      setForm((f) => ({ ...f, reason: '' }));
      loadBlocks();
    } catch (e) {
      setError(describeError(e, 'Không thể xác nhận điều phối.'));
      if (e.code === 'IMPACT_CHANGED') {
        try {
          const { data } = await request('previewMaintenanceRelocation', {
            body: { scopeType: form.scopeType, targetIds, date: form.date, slotIds, reason: form.reason.trim() },
          });
          setPreviewData(data);
          setConfirmCancellations(data.summary.cancelCount === 0);
        } catch {
          setPreviewData(null);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function release(id) {
    if (releasingId || !window.confirm('Gỡ bảo trì #' + id + '? Các đơn đã bị hủy sẽ KHÔNG được khôi phục.')) return;
    setReleasingId(id);
    setListError('');
    try {
      await request('releaseMaintenance', { path: { id } });
      loadBlocks();
    } catch (e) {
      setListError(describeError(e, 'Không tìm thấy bảo trì.'));
    } finally {
      setReleasingId(null);
    }
  }

  async function viewRelocations(blockId) {
    if (selectedBlockId === blockId) {
      setSelectedBlockId(null);
      setRelocations([]);
      return;
    }
    setSelectedBlockId(blockId);
    setLoadingRelocations(true);
    setListError('');
    try {
      const { data } = await request('listMaintenanceRelocations', { path: { id: blockId } });
      setRelocations(data);
    } catch (e) {
      setRelocations([]);
      setListError(describeError(e, 'Không thể tải danh sách điều phối.'));
    } finally {
      setLoadingRelocations(false);
    }
  }

  const pages = Math.max(1, Math.ceil(blocks.total / LIMIT));
  return (
    <main className="module-page ops">
      <div>
        <h1>Bảo trì & Điều phối chỗ ngồi</h1>
        <p>Tạo bảo trì theo ghế hoặc bàn. Hệ thống tự động đề xuất chuyển đơn sang ghế trống cùng bàn hoặc cùng phòng trước khi hủy.</p>
      </div>

      <section className="card">
        <h2>Tạo bảo trì có điều phối (NV07)</h2>
        <p className="hint">Có thể nhập nhiều ID cách nhau bằng dấu phẩy (ví dụ: 1, 2).</p>
        <div className="grid">
          <label>
            Phạm vi
            <select value={form.scopeType} onChange={change('scopeType')} disabled={busy}>
              <option value="SEAT">Theo ghế (SEAT)</option>
              <option value="DESK">Theo bàn (DESK)</option>
            </select>
          </label>
          <label>
            ID {form.scopeType === 'SEAT' ? 'ghế' : 'bàn'}
            <input type="text" placeholder="VD: 1, 2" value={form.targetIdsText} onChange={change('targetIdsText')} disabled={busy} />
          </label>
          <label>
            ID khung giờ
            <input type="text" placeholder="VD: 1, 2" value={form.slotIdsText} onChange={change('slotIdsText')} disabled={busy} />
          </label>
          <label>
            Ngày
            <input type="date" value={form.date} onChange={change('date')} disabled={busy} />
          </label>
        </div>
        <label htmlFor="m-reason">Lý do bảo trì</label>
        <textarea id="m-reason" rows={2} maxLength={500} value={form.reason} onChange={change('reason')} disabled={busy} />
        <div className="actions">
          <button type="button" className="secondary" onClick={() => void preview()} disabled={!validInput || busy}>
            {busy && !previewData ? 'Đang xem trước…' : 'Xem trước điều phối'}
          </button>
        </div>

        {previewData && (
          <div className="impact">
            {previewData.allowed ? (
              <p>
                Ảnh hưởng <strong>{previewData.summary.totalAffected}</strong> đơn: chuyển chỗ{' '}
                <strong>{previewData.summary.relocateCount}</strong> · hủy{' '}
                <strong>{previewData.summary.cancelCount}</strong>.
              </p>
            ) : (
              <div className="alert error">
                Không thể bảo trì: {BLOCKING_REASON_LABEL[previewData.blockingReason] || previewData.blockingReason}
              </div>
            )}

            {previewData.affectedBookings.length > 0 && (
              <table>
                <thead>
                  <tr>
                    <th>Mã đơn</th>
                    <th>Sinh viên</th>
                    <th>Trạng thái</th>
                    <th>Ghế cũ</th>
                    <th>Phương án</th>
                    <th>Ghế mới</th>
                    <th>Ưu tiên</th>
                  </tr>
                </thead>
                <tbody>
                  {previewData.affectedBookings.map((b) => (
                    <tr key={b.bookingId}>
                      <td>{b.bookingCode}</td>
                      <td>#{b.userId}</td>
                      <td>{BOOKING_STATUS_LABEL[b.status] || b.status}</td>
                      <td>{b.oldDeskCode}/{b.oldSeatCode}</td>
                      <td>{b.action === 'RELOCATE' ? 'Chuyển chỗ' : 'Hủy đơn'}</td>
                      <td>{b.proposedSeatId ? `${b.proposedDeskCode}/${b.proposedSeatCode}` : '—'}</td>
                      <td>{PRIORITY_LABEL[b.priority] || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {previewData.allowed && (
              <>
                {previewData.summary.cancelCount > 0 && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={confirmCancellations}
                      onChange={(e) => setConfirmCancellations(e.target.checked)}
                      disabled={busy}
                    />{' '}
                    Xác nhận hủy {previewData.summary.cancelCount} đơn không còn ghế thay thế
                  </label>
                )}
                <div className="actions">
                  <button
                    type="button"
                    onClick={() => void confirm()}
                    disabled={busy || (previewData.summary.cancelCount > 0 && !confirmCancellations)}
                  >
                    {busy ? 'Đang xử lý…' : 'Xác nhận điều phối & tạo bảo trì'}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        <div aria-live="polite">
          {error && <div className="alert error" role="alert">{error}</div>}
          {result && (
            <div className="alert success">
              Đã tạo {result.blocks.length} block bảo trì (mã thao tác {result.operationId.slice(0, 8)}). Chuyển chỗ{' '}
              {result.relocations.length} đơn, hủy {result.cancelledBookingIds.length} đơn.
            </div>
          )}
        </div>
      </section>

      <section className="card">
        <div className="toolbar">
          <h2>Danh sách bảo trì</h2>
          <label className="check">
            <input
              type="checkbox"
              checked={activeOnly}
              onChange={(e) => { setActiveOnly(e.target.checked); setPage(1); }}
            />{' '}
            Chỉ đang hiệu lực
          </label>
        </div>
        {listError && <div className="alert error" role="alert">{listError}</div>}
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Ghế</th>
                <th>Bắt đầu</th>
                <th>Kết thúc</th>
                <th>Lý do</th>
                <th>Trạng thái</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={7}>Đang tải…</td></tr>}
              {!loading && blocks.items.length === 0 && <tr><td colSpan={7} className="muted">Không có bảo trì nào.</td></tr>}
              {!loading && blocks.items.map((m) => (
                <tr key={m.id}>
                  <td>{m.id}</td>
                  <td>#{m.seatId}</td>
                  <td>{formatDateTime(m.startAt)}</td>
                  <td>{formatDateTime(m.endAt)}</td>
                  <td className="wrap">{m.reason}</td>
                  <td>
                    {m.active
                      ? <span className="badge open">Hiệu lực</span>
                      : <span className="badge resolved">Đã gỡ {formatDateTime(m.releasedAt)}</span>}
                  </td>
                  <td>
                    <button type="button" className="secondary" onClick={() => void viewRelocations(m.id)}>
                      {selectedBlockId === m.id ? 'Ẩn' : 'Điều phối'}
                    </button>{' '}
                    {m.active && (
                      <button type="button" className="secondary" onClick={() => void release(m.id)} disabled={!!releasingId}>
                        {releasingId === m.id ? 'Đang gỡ…' : 'Gỡ'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {selectedBlockId && (
          <div className="impact">
            <h3>Lịch sử điều phối của bảo trì #{selectedBlockId}</h3>
            {loadingRelocations ? (
              <p>Đang tải…</p>
            ) : relocations.length === 0 ? (
              <p className="muted">Không có đơn nào được chuyển chỗ trong block này.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Đơn</th>
                    <th>Ghế cũ</th>
                    <th>Ghế mới</th>
                    <th>Lý do</th>
                    <th>Thời điểm</th>
                  </tr>
                </thead>
                <tbody>
                  {relocations.map((r) => (
                    <tr key={r.id}>
                      <td>{r.id}</td>
                      <td>#{r.bookingId}</td>
                      <td>#{r.oldSeatId}</td>
                      <td>#{r.newSeatId}</td>
                      <td>{r.reason}</td>
                      <td>{formatDateTime(r.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        <div className="pager">
          <button type="button" className="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Trước</button>
          <span>Trang {page}/{pages} · {blocks.total} bản ghi</span>
          <button type="button" className="secondary" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Sau</button>
        </div>
      </section>
    </main>
  );
}