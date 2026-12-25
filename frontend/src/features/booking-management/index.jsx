import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import Extension from './Extension.jsx';
import { request } from '../../services/api.js';

import { BOOKING_STATUS, CONFIG } from '../../../../contracts/domain.js';

const STATUS_OPTIONS = Object.values(BOOKING_STATUS);
const timeZone = CONFIG.TIME_ZONE;
const failure = err => ({ type: 'error', text: err.code ? `[${err.code}] ${err.message}` : err.message });

const STATUS_STYLE = {
  PENDING: { bg: '#fef3c7', text: '#92400e' },
  CONFIRMED: { bg: '#dbeafe', text: '#1e40af' },
  IN_USE: { bg: '#d1fae5', text: '#065f46' },
  CANCELLED: { bg: '#f3f4f6', text: '#374151' },
  REJECTED: { bg: '#fee2e2', text: '#991b1b' },
  EXPIRED: { bg: '#e5e7eb', text: '#4b5563' },
  NO_SHOW: { bg: '#fce7f3', text: '#9d174d' },
  COMPLETED: { bg: '#dcfce7', text: '#166534' },
};
function formatRange(startAt, endAt) {
  if (!startAt) return '-';
  const s = new Date(startAt);
  const e = endAt ? new Date(endAt) : null;
  const dateStr = s.toLocaleDateString('vi-VN', { timeZone });
  const startStr = s.toLocaleTimeString('vi-VN', { timeZone, hour: '2-digit', minute: '2-digit' });
  const endStr = e ? e.toLocaleTimeString('vi-VN', { timeZone, hour: '2-digit', minute: '2-digit' }) : '';
  return `${dateStr} (${startStr} - ${endStr})`;
}

function StatusBadge({ status }) {
  const style = STATUS_STYLE[status] || { bg: '#f3f4f6', text: '#111827' };
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 8px',
        borderRadius: 12,
        fontSize: 12,
        fontWeight: 600,
        backgroundColor: style.bg,
        color: style.text,
      }}
    >
      {status}
    </span>
  );
}

export default function BookingManagementPage() {
  const { pathname, state } = useLocation();
  const isAdmin = pathname.startsWith('/admin');
  const [revision, setRevision] = useState(0);
  const loadBookings = () => setRevision(value => value + 1);
  const detailRequest = useRef(null);
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0 });
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(() => state?.createdCode && !isAdmin
    ? { type: 'success', text: `Đã gửi đơn ${state.createdCode}. Sau khi được duyệt, hãy xuất trình mã trong ${CONFIG.CHECK_IN_GRACE_MINUTES} phút đầu của khung giờ.` }
    : null);
  const [listError, setListError] = useState(null);

  // Bộ lọc
  const [status, setStatus] = useState('');
  const [date, setDate] = useState('');
  const [spaceId, setSpaceId] = useState('');
  const [userId, setUserId] = useState('');
  const [page, setPage] = useState(1);

  // Modal
  const [detailBooking, setDetailBooking] = useState(null);
  const [actionModal, setActionModal] = useState(null); // { type: 'cancel'|'reject', booking }
  const [reasonInput, setReasonInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setListError(null);
    setDetailBooking(null);
    const query = { page, limit: CONFIG.PAGE_LIMIT, status, date };
    if (isAdmin) Object.assign(query, { spaceId, userId });
    request(isAdmin ? 'adminListBookings' : 'listMyBookings', { query, signal })
      .then(({ data, meta }) => {
        if (signal.aborted) return;
        const last = Math.max(1, Math.ceil(meta.total / meta.limit));
        if (page > last) return setPage(last);
        setItems(data);
        setMeta(meta);
      })
      .catch(err => {
        if (signal.aborted) return;
        setItems([]);
        setMeta({ page, limit: CONFIG.PAGE_LIMIT, total: 0 });
        setListError(failure(err).text);
      })
      .finally(() => { if (!signal.aborted) setLoading(false); });
    return () => {
      controller.abort();
      detailRequest.current?.abort();
    };
  }, [isAdmin, status, date, spaceId, userId, page, revision]);

  async function handleViewDetail(booking) {
    setFeedback(null);
    if (isAdmin) { setDetailBooking(booking); return; }
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    try {
      const { data } = await request('getMyBooking', { path: { id: booking.id }, signal: controller.signal });
      if (!controller.signal.aborted) setDetailBooking(data);
    } catch (err) {
      if (!controller.signal.aborted) setFeedback(failure(err));
    }
  }

  async function updateBooking(operation, booking, body) {
    if (submitting) return;
    detailRequest.current?.abort();
    setSubmitting(true);
    setFeedback(null);
    try {
      const { data } = await request(operation, { path: { id: booking.id }, body });
      setFeedback({ type: 'success', text: `Đã cập nhật đơn ${data.code} → ${data.status}` });
      setActionModal(null);
      loadBookings();
    } catch (err) {
      setFeedback(failure(err));
      if ([404, 409].includes(err.status)) {
        setActionModal(null);
        loadBookings();
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleConfirmAction(event) {
    event.preventDefault();
    const { type, booking } = actionModal;
    const reason = reasonInput.trim();
    if (type === 'reject' && !reason) return setFeedback({ type: 'error', text: 'Cần nhập lý do từ chối.' });
    return updateBooking(type === 'cancel' ? 'cancelMyBooking' : 'rejectBooking', booking, reason ? { reason } : {});
  }

  const totalPages = Math.max(1, Math.ceil((meta.total || 0) / (meta.limit || 20)));
  // Reload once at the end of the active slot so the successor can be extended.
  useEffect(() => {
    const ends = items.map(item => item.booking ?? item)
      .filter(b => b.status === 'IN_USE').map(b => Date.parse(b.endAt));
    if (!ends.length) return;
    const timer = setTimeout(() => setRevision(v => v + 1), Math.max(5000, Math.min(...ends) - Date.now() + 500));
    return () => clearTimeout(timer);
  }, [items]);

  const now = new Date();

  return (
    <main className="bookings-page">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>
            {isAdmin ? 'Quản lý đơn đặt chỗ' : 'Lịch đặt chỗ của tôi'}
          </h1>
          <p style={{ margin: '4px 0 0', color: '#6b7280', fontSize: 14 }}>
            {isAdmin
              ? 'Xem danh sách đơn, duyệt hoặc từ chối đơn PENDING trước giờ bắt đầu.'
              : 'Theo dõi lịch cá nhân, xem chi tiết và hủy đơn trước giờ bắt đầu.'}
          </p>
        </div>

      </div>

      {/* Bộ lọc */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 16, alignItems: 'flex-end' }}>
        <div>
          <label style={{ display: 'block', fontSize: 12, color: '#4b5563' }}>Trạng thái</label>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #d1d5db' }}
          >
            <option value="">Tất cả</option>
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 12, color: '#4b5563' }}>Ngày</label>
          <input
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setPage(1);
            }}
            style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #d1d5db' }}
          />
        </div>

        {isAdmin && (
          <>
            <div>
              <label style={{ display: 'block', fontSize: 12, color: '#4b5563' }}>Space ID</label>
              <input
                type="number"
                min="1"
                placeholder="VD: 1"
                value={spaceId}
                onChange={(e) => {
                  setSpaceId(e.target.value);
                  setPage(1);
                }}
                style={{ width: 90, padding: '6px 10px', borderRadius: 6, border: '1px solid #d1d5db' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, color: '#4b5563' }}>User ID</label>
              <input
                type="number"
                min="1"
                placeholder="VD: 1"
                value={userId}
                onChange={(e) => {
                  setUserId(e.target.value);
                  setPage(1);
                }}
                style={{ width: 90, padding: '6px 10px', borderRadius: 6, border: '1px solid #d1d5db' }}
              />
            </div>
          </>
        )}

        <button
          onClick={loadBookings}
          disabled={loading || submitting}
          style={{
            padding: '7px 14px',
            borderRadius: 6,
            border: '1px solid #d1d5db',
            background: '#fff',
            cursor: 'pointer',
          }}
        >
          {loading ? 'Đang tải...' : 'Tải lại'}
        </button>
      </div>

      {/* Thông báo kết quả / lỗi */}
      {listError && <p role="alert">{listError}</p>}
      {feedback && !actionModal && (
        <div role={feedback.type === 'error' ? 'alert' : 'status'}
          style={{
            padding: '10px 14px',
            borderRadius: 6,
            marginBottom: 16,
            fontSize: 14,
            backgroundColor: feedback.type === 'success' ? '#dcfce7' : '#fee2e2',
            color: feedback.type === 'success' ? '#166534' : '#991b1b',
          }}
        >
          {feedback.text}
        </div>
      )}

      {/* Bảng đơn */}
      <div style={{ overflowX: 'auto', border: '1px solid #e5e7eb', borderRadius: 8 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead>
            <tr style={{ backgroundColor: '#f9fafb', textAlign: 'left', borderBottom: '1px solid #e5e7eb' }}>
              <th style={{ padding: 12 }}>Mã đơn</th>
              {isAdmin && <th style={{ padding: 12 }}>Sinh viên</th>}
              <th style={{ padding: 12 }}>Vị trí</th>
              <th style={{ padding: 12 }}>Thời gian</th>
              <th style={{ padding: 12 }}>Trạng thái</th>
              <th style={{ padding: 12 }}>Lý do</th>
              <th style={{ padding: 12 }}>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {loading || items.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 7 : 6} style={{ padding: 24, textAlign: 'center', color: '#6b7280' }}>
                  {loading ? 'Đang tải dữ liệu...' : listError ? 'Hãy thử tải lại danh sách.' : 'Không có đơn đặt chỗ nào.'}
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const b = item?.booking ?? item;
                const student = item.student;
                const beforeStart = new Date(b.startAt) > now;
                const canCancel = !isAdmin && beforeStart && (b.status === 'PENDING' || b.status === 'CONFIRMED');
                const canReview = isAdmin && beforeStart && b.status === 'PENDING';

                return (
                  <tr key={b.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                    <td data-label="Mã đơn" style={{ padding: 12, fontWeight: 600 }}>{b.code}
                      {b.extensionCount > 0 && <div style={{ fontSize: 12 }}>Gia hạn lần {b.extensionCount} · Mã gốc {b.sessionCode}</div>}
                    </td>
                    {isAdmin && (
                      <td data-label="Sinh viên" style={{ padding: 12 }}>
                        <div>{student?.fullName}</div>
                        <div style={{ fontSize: 12, color: '#6b7280' }}>{student?.email}</div>
                      </td>
                    )}
                    <td data-label="Vị trí" style={{ padding: 12 }}>
                      <div>{b.spaceName}</div>
                      <div style={{ fontSize: 12, color: '#6b7280' }}>
                        Bàn {b.deskCode} - Ghế {b.seatCode}
                      </div>
                    </td>
                    <td data-label="Thời gian" style={{ padding: 12 }}>{formatRange(b.startAt, b.endAt)}</td>
                    <td data-label="Trạng thái" style={{ padding: 12 }}>
                      <StatusBadge status={b.status} />
                      {b.status === 'IN_USE' && b.sessionEndAt !== b.endAt && b.sessionExtensions > 0 &&
                        <div>Đã gia hạn đến {new Date(b.sessionEndAt).toLocaleTimeString('vi-VN', { timeZone, hour: '2-digit', minute: '2-digit' })}</div>}
                    </td>
                    <td data-label="Lý do" style={{ padding: 12, color: '#4b5563', maxWidth: 200 }}>{b.reason || '-'}</td>
                    <td data-label="Thao tác" style={{ padding: 12 }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          disabled={submitting}
                          onClick={() => handleViewDetail(b)}
                          style={{ padding: '4px 10px', borderRadius: 4, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}
                        >
                          Chi tiết
                        </button>
                        {!isAdmin && b.status === 'IN_USE' &&
                          <Extension booking={b} disabled={submitting} onSuccess={text => {
                            setFeedback({ type: 'success', text });
                            loadBookings();
                          }} />}
                        {canCancel && (
                          <button
                            disabled={submitting}
                            onClick={() => {
                              setFeedback(null);
                              detailRequest.current?.abort();
                              setActionModal({ type: 'cancel', booking: b });
                              setReasonInput('');
                            }}
                            style={{ padding: '4px 10px', borderRadius: 4, border: 'none', background: '#ef4444', color: '#fff', cursor: 'pointer' }}
                          >
                            Hủy đơn
                          </button>
                        )}
                        {canReview && (
                          <>
                            <button
                              disabled={submitting}
                              onClick={() => updateBooking('approveBooking', b)}
                              style={{ padding: '4px 10px', borderRadius: 4, border: 'none', background: '#16a34a', color: '#fff', cursor: 'pointer' }}
                            >
                              Duyệt
                            </button>
                            <button
                              disabled={submitting}
                              onClick={() => {
                                setFeedback(null);
                                detailRequest.current?.abort();
                                setActionModal({ type: 'reject', booking: b });
                                setReasonInput('');
                              }}
                              style={{ padding: '4px 10px', borderRadius: 4, border: 'none', background: '#dc2626', color: '#fff', cursor: 'pointer' }}
                            >
                              Từ chối
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Phân trang */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, fontSize: 14 }}>
        <span style={{ color: '#6b7280' }}>Tổng: {meta.total} đơn</span>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            style={{ padding: '4px 10px', borderRadius: 4, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}
          >
            Trước
          </button>
          <span>
            Trang {page} / {totalPages}
          </span>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            style={{ padding: '4px 10px', borderRadius: 4, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}
          >
            Sau
          </button>
        </div>
      </div>

      {/* Modal chi tiết */}
      {detailBooking && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.4)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 50,
          }}
        >
          <div style={{ background: '#fff', padding: 24, borderRadius: 8, width: 420, maxWidth: '90%', maxHeight: '90vh', overflow: 'auto', overflowWrap: 'anywhere' }}>
            <h3 style={{ marginTop: 0 }}>Chi tiết đơn {detailBooking.code}</h3>
            <p><strong>Trạng thái:</strong> <StatusBadge status={detailBooking.status} /></p>
            <p><strong>Không gian:</strong> {detailBooking.spaceName}</p>
            <p><strong>Vị trí:</strong> Bàn {detailBooking.deskCode} - Ghế {detailBooking.seatCode}</p>
            <p><strong>Thời gian:</strong> {formatRange(detailBooking.startAt, detailBooking.endAt)}</p>
            {(detailBooking.sessionExtensions > 0 || detailBooking.extensionCount > 0) && <>
              <p><strong>Phiên {detailBooking.sessionCode}</strong> · {detailBooking.sessionExtensions} lần gia hạn còn hiệu lực hoặc đã dùng</p>
              <p>{formatRange(detailBooking.sessionStartAt, detailBooking.sessionEndAt)}</p>
              {detailBooking.extendedAt && <p>Gia hạn lần {detailBooking.extensionCount} lúc {new Date(detailBooking.extendedAt).toLocaleString('vi-VN', { timeZone })}</p>}
              <p>Dùng mã gốc để trả chỗ. Các giờ gia hạn chưa bắt đầu sẽ được hủy khi trả chỗ sớm.</p>
            </>}
            <p><strong>Lý do:</strong> {detailBooking.reason || 'Không có'}</p>
            <p><strong>Check-in:</strong> {detailBooking.checkedInAt ? new Date(detailBooking.checkedInAt).toLocaleString('vi-VN', { timeZone }) : '-'}</p>
            <p><strong>Check-out:</strong> {detailBooking.checkedOutAt ? new Date(detailBooking.checkedOutAt).toLocaleString('vi-VN', { timeZone }) : '-'}</p>
            <p><strong>Tạo lúc:</strong> {new Date(detailBooking.createdAt).toLocaleString('vi-VN', { timeZone })}</p>
            <div style={{ textAlign: 'right', marginTop: 16 }}>
              <button
                onClick={() => setDetailBooking(null)}
                style={{ padding: '6px 14px', borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Hủy / Từ chối */}
      {actionModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.4)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 50,
          }}
        >
          <form
            onSubmit={handleConfirmAction}
            style={{ background: '#fff', padding: 24, borderRadius: 8, width: 420, maxWidth: '90%', maxHeight: '90vh', overflow: 'auto', overflowWrap: 'anywhere' }}
          >
            <h3 style={{ marginTop: 0 }}>
              {actionModal.type === 'cancel' ? 'Hủy đơn đặt chỗ' : 'Từ chối đơn đặt chỗ'} ({actionModal.booking.code})
            </h3>
            <label style={{ display: 'block', marginBottom: 6, fontSize: 14 }}>
              {actionModal.type === 'cancel' ? 'Lý do hủy (không bắt buộc):' : 'Lý do từ chối (bắt buộc):'}
            </label>
            {feedback?.type === 'error' && <p role="alert">{feedback.text}</p>}
            <textarea
              maxLength={500} rows={3} aria-label="Lý do"
              value={reasonInput}
              onChange={(e) => setReasonInput(e.target.value)}
              required={actionModal.type === 'reject'}
              placeholder="Nhập lý do..."
              style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #d1d5db', boxSizing: 'border-box' }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button
                type="button"
                disabled={submitting} onClick={() => setActionModal(null)}
                style={{ padding: '6px 14px', borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}
              >
                Hủy bỏ
              </button>
              <button
                type="submit"
                disabled={submitting}
                style={{ padding: '6px 14px', borderRadius: 6, border: 'none', background: '#dc2626', color: '#fff', cursor: 'pointer' }}
              >
                {submitting ? 'Đang xử lý...' : 'Xác nhận'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
