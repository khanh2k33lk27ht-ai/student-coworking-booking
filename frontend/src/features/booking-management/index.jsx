import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { request } from '../../services/api.js';

const STATUS_OPTIONS = [
  'PENDING',
  'CONFIRMED',
  'IN_USE',
  'CANCELLED',
  'REJECTED',
  'EXPIRED',
  'NO_SHOW',
  'COMPLETED',
];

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

const INITIAL_MOCK_DATA = [
  {
    booking: {
      id: 101,
      code: 'BK-AB12CD34EF',
      userId: 1,
      spaceId: 1,
      spaceName: 'Khu A - Tự học',
      deskId: 1,
      deskCode: 'B01',
      seatId: 1,
      seatCode: 'G01',
      slotId: 1,
      startAt: '2026-12-25T01:00:00.000Z',
      endAt: '2026-12-25T02:00:00.000Z',
      status: 'PENDING',
      reason: null,
      checkedInAt: null,
      checkedOutAt: null,
      createdAt: '2026-12-21T03:00:00.000Z',
      updatedAt: '2026-12-21T03:00:00.000Z',
    },
    student: { id: 1, fullName: 'Nguyễn Văn A', email: 'a.nv@hust.edu.vn' },
  },
  {
    booking: {
      id: 102,
      code: 'BK-XY98ZW76PQ',
      userId: 1,
      spaceId: 2,
      spaceName: 'Khu B - Làm việc nhóm',
      deskId: 3,
      deskCode: 'B03',
      seatId: 5,
      seatCode: 'G05',
      slotId: 2,
      startAt: '2026-12-25T03:00:00.000Z',
      endAt: '2026-12-25T04:00:00.000Z',
      status: 'CONFIRMED',
      reason: null,
      checkedInAt: null,
      checkedOutAt: null,
      createdAt: '2026-12-21T04:00:00.000Z',
      updatedAt: '2026-12-21T04:30:00.000Z',
    },
    student: { id: 1, fullName: 'Nguyễn Văn A', email: 'a.nv@hust.edu.vn' },
  },
  {
    booking: {
      id: 103,
      code: 'BK-MN55OP44QR',
      userId: 2,
      spaceId: 1,
      spaceName: 'Khu A - Tự học',
      deskId: 2,
      deskCode: 'B02',
      seatId: 3,
      seatCode: 'G03',
      slotId: 4,
      startAt: '2026-12-26T07:00:00.000Z',
      endAt: '2026-12-26T08:00:00.000Z',
      status: 'PENDING',
      reason: null,
      checkedInAt: null,
      checkedOutAt: null,
      createdAt: '2026-12-21T05:00:00.000Z',
      updatedAt: '2026-12-21T05:00:00.000Z',
    },
    student: { id: 2, fullName: 'Trần Thị B', email: 'b.tt@hust.edu.vn' },
  },
  {
    booking: {
      id: 104,
      code: 'BK-KL11MN22OP',
      userId: 1,
      spaceId: 1,
      spaceName: 'Khu A - Tự học',
      deskId: 1,
      deskCode: 'B01',
      seatId: 2,
      seatCode: 'G02',
      slotId: 1,
      startAt: '2026-12-19T01:00:00.000Z',
      endAt: '2026-12-19T02:00:00.000Z',
      status: 'COMPLETED',
      reason: null,
      checkedInAt: '2026-12-19T01:02:00.000Z',
      checkedOutAt: '2026-12-19T01:58:00.000Z',
      createdAt: '2026-12-18T03:00:00.000Z',
      updatedAt: '2026-12-19T01:58:00.000Z',
    },
    student: { id: 1, fullName: 'Nguyễn Văn A', email: 'a.nv@hust.edu.vn' },
  },
];

function formatRange(startAt, endAt) {
  if (!startAt) return '-';
  const s = new Date(startAt);
  const e = endAt ? new Date(endAt) : null;
  const dateStr = s.toLocaleDateString('vi-VN');
  const startStr = s.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  const endStr = e ? e.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '';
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
  const { pathname } = useLocation();
  const isAdmin = pathname.startsWith('/admin');

  const [useMock, setUseMock] = useState(true);
  const [mockData, setMockData] = useState(INITIAL_MOCK_DATA);

  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0 });
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState(null);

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

  // Reset bộ lọc & modal khi đổi route giữa /student/bookings và /admin/bookings
  useEffect(() => {
    setStatus('');
    setDate('');
    setSpaceId('');
    setUserId('');
    setPage(1);
    setFeedback(null);
    setDetailBooking(null);
    setActionModal(null);
  }, [isAdmin]);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    try {
      if (useMock) {
        const filtered = mockData
          .filter((entry) => {
            const b = entry.booking;
            if (!isAdmin && b.userId !== 1) return false;
            if (status && b.status !== status) return false;
            if (date && !b.startAt.startsWith(date)) return false;
            if (isAdmin && spaceId && String(b.spaceId) !== spaceId) return false;
            if (isAdmin && userId && String(b.userId) !== userId) return false;
            return true;
          })
          .sort((a, b) => new Date(b.booking.startAt) - new Date(a.booking.startAt) || b.booking.id - a.booking.id);

        setItems(isAdmin ? filtered : filtered.map((e) => e.booking));
        setMeta({ page, limit: 20, total: filtered.length });
        return;
      }

      const query = { page, limit: 20 };
      if (status) query.status = status;
      if (date) query.date = date;
      if (isAdmin) {
        if (spaceId) query.spaceId = Number(spaceId);
        if (userId) query.userId = Number(userId);
      }

      const opId = isAdmin ? 'adminListBookings' : 'listMyBookings';
      const res = await request(opId, { query });
      setItems(res.data || []);
      setMeta(res.meta || { page, limit: 20, total: 0 });
    } catch (err) {
      setFeedback({ type: 'error', text: `${err.code ? `[${err.code}] ` : ''}${err.message}` });
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, useMock, mockData, status, date, spaceId, userId, page]);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  const handleViewDetail = async (booking) => {
    setFeedback(null);
    if (useMock || isAdmin) {
      setDetailBooking(booking);
      return;
    }
    try {
      const res = await request('getMyBooking', { path: { id: booking.id } });
      setDetailBooking(res.data);
    } catch (err) {
      setFeedback({ type: 'error', text: `${err.code ? `[${err.code}] ` : ''}${err.message}` });
    }
  };

  const handleApprove = async (booking) => {
    setSubmitting(true);
    setFeedback(null);
    try {
      if (useMock) {
        if (booking.status !== 'PENDING' || new Date(booking.startAt) <= new Date()) {
          throw new Error('Chỉ được duyệt đơn PENDING trước giờ bắt đầu.');
        }
        setMockData((prev) =>
          prev.map((e) =>
            e.booking.id === booking.id
              ? { ...e, booking: { ...e.booking, status: 'CONFIRMED', updatedAt: new Date().toISOString() } }
              : e
          )
        );
      } else {
        await request('approveBooking', { path: { id: booking.id } });
        await loadBookings();
      }
      setFeedback({ type: 'success', text: `Đã duyệt đơn ${booking.code} → CONFIRMED` });
    } catch (err) {
      setFeedback({ type: 'error', text: `${err.code ? `[${err.code}] ` : ''}${err.message}` });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmAction = async (e) => {
    e.preventDefault();
    if (!actionModal) return;

    const { type, booking } = actionModal;
    const trimmed = reasonInput.trim();
    if (type === 'reject' && !trimmed) {
      setFeedback({ type: 'error', text: 'Vui lòng nhập lý do từ chối.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      if (useMock) {
        if (new Date(booking.startAt) <= new Date()) {
          throw new Error('Không thể thao tác khi đã quá giờ bắt đầu.');
        }
        const nextStatus = type === 'cancel' ? 'CANCELLED' : 'REJECTED';
        setMockData((prev) =>
          prev.map((entry) =>
            entry.booking.id === booking.id
              ? {
                  ...entry,
                  booking: {
                    ...entry.booking,
                    status: nextStatus,
                    reason: trimmed || null,
                    updatedAt: new Date().toISOString(),
                  },
                }
              : entry
          )
        );
      } else if (type === 'cancel') {
        await request('cancelMyBooking', {
          path: { id: booking.id },
          body: trimmed ? { reason: trimmed } : {},
        });
        await loadBookings();
      } else {
        await request('rejectBooking', {
          path: { id: booking.id },
          body: { reason: trimmed },
        });
        await loadBookings();
      }

      setFeedback({
        type: 'success',
        text:
          type === 'cancel'
            ? `Đã hủy đơn ${booking.code} → CANCELLED`
            : `Đã từ chối đơn ${booking.code} → REJECTED`,
      });
      setActionModal(null);
      setReasonInput('');
    } catch (err) {
      setFeedback({ type: 'error', text: `${err.code ? `[${err.code}] ` : ''}${err.message}` });
    } finally {
      setSubmitting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil((meta.total || 0) / (meta.limit || 20)));
  const now = new Date();

  return (
    <main style={{ padding: 24, maxWidth: 1120, margin: '0 auto', fontFamily: 'system-ui, sans-serif' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>
            {isAdmin ? 'Quản lý đơn đặt chỗ (Admin)' : 'Lịch đặt chỗ của tôi (Sinh viên)'}
          </h1>
          <p style={{ margin: '4px 0 0', color: '#6b7280', fontSize: 14 }}>
            {isAdmin
              ? 'Xem danh sách đơn, duyệt hoặc từ chối đơn PENDING trước giờ bắt đầu.'
              : 'Theo dõi lịch cá nhân, xem chi tiết và hủy đơn trước giờ bắt đầu.'}
          </p>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={useMock}
            onChange={(e) => {
              setUseMock(e.target.checked);
              setPage(1);
              setFeedback(null);
            }}
          />
          Dùng dữ liệu mẫu (Mock)
        </label>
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
          disabled={loading}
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
      {feedback && (
        <div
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
            {items.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 7 : 6} style={{ padding: 24, textAlign: 'center', color: '#6b7280' }}>
                  {loading ? 'Đang tải dữ liệu...' : 'Không có đơn đặt chỗ nào.'}
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const b = item?.booking ?? item;
const student = item?.student ?? null;
if (!b?.id) return null;
                const beforeStart = new Date(b.startAt) > now;
                const canCancel = !isAdmin && beforeStart && (b.status === 'PENDING' || b.status === 'CONFIRMED');
                const canReview = isAdmin && beforeStart && b.status === 'PENDING';

                return (
                  <tr key={b.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                    <td style={{ padding: 12, fontWeight: 600 }}>{b.code}</td>
                    {isAdmin && (
                      <td style={{ padding: 12 }}>
                        <div>{student?.fullName}</div>
                        <div style={{ fontSize: 12, color: '#6b7280' }}>{student?.email}</div>
                      </td>
                    )}
                    <td style={{ padding: 12 }}>
                      <div>{b.spaceName}</div>
                      <div style={{ fontSize: 12, color: '#6b7280' }}>
                        Bàn {b.deskCode} - Ghế {b.seatCode}
                      </div>
                    </td>
                    <td style={{ padding: 12 }}>{formatRange(b.startAt, b.endAt)}</td>
                    <td style={{ padding: 12 }}>
                      <StatusBadge status={b.status} />
                    </td>
                    <td style={{ padding: 12, color: '#4b5563', maxWidth: 200 }}>{b.reason || '-'}</td>
                    <td style={{ padding: 12 }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          onClick={() => handleViewDetail(b)}
                          style={{ padding: '4px 10px', borderRadius: 4, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}
                        >
                          Chi tiết
                        </button>
                        {canCancel && (
                          <button
                            onClick={() => {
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
                              onClick={() => handleApprove(b)}
                              style={{ padding: '4px 10px', borderRadius: 4, border: 'none', background: '#16a34a', color: '#fff', cursor: 'pointer' }}
                            >
                              Duyệt
                            </button>
                            <button
                              disabled={submitting}
                              onClick={() => {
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
          <div style={{ background: '#fff', padding: 24, borderRadius: 8, width: 420, maxWidth: '90%' }}>
            <h3 style={{ marginTop: 0 }}>Chi tiết đơn {detailBooking.code}</h3>
            <p><strong>Trạng thái:</strong> <StatusBadge status={detailBooking.status} /></p>
            <p><strong>Không gian:</strong> {detailBooking.spaceName}</p>
            <p><strong>Vị trí:</strong> Bàn {detailBooking.deskCode} - Ghế {detailBooking.seatCode}</p>
            <p><strong>Thời gian:</strong> {formatRange(detailBooking.startAt, detailBooking.endAt)}</p>
            <p><strong>Lý do:</strong> {detailBooking.reason || 'Không có'}</p>
            <p><strong>Check-in:</strong> {detailBooking.checkedInAt ? new Date(detailBooking.checkedInAt).toLocaleString('vi-VN') : '-'}</p>
            <p><strong>Check-out:</strong> {detailBooking.checkedOutAt ? new Date(detailBooking.checkedOutAt).toLocaleString('vi-VN') : '-'}</p>
            <p><strong>Tạo lúc:</strong> {new Date(detailBooking.createdAt).toLocaleString('vi-VN')}</p>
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
            style={{ background: '#fff', padding: 24, borderRadius: 8, width: 420, maxWidth: '90%' }}
          >
            <h3 style={{ marginTop: 0 }}>
              {actionModal.type === 'cancel' ? 'Hủy đơn đặt chỗ' : 'Từ chối đơn đặt chỗ'} ({actionModal.booking.code})
            </h3>
            <label style={{ display: 'block', marginBottom: 6, fontSize: 14 }}>
              {actionModal.type === 'cancel' ? 'Lý do hủy (không bắt buộc):' : 'Lý do từ chối (bắt buộc):'}
            </label>
            <textarea
              rows={3}
              value={reasonInput}
              onChange={(e) => setReasonInput(e.target.value)}
              required={actionModal.type === 'reject'}
              placeholder="Nhập lý do..."
              style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #d1d5db', boxSizing: 'border-box' }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button
                type="button"
                onClick={() => setActionModal(null)}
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