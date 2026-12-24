import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { request } from '../../services/api.js';
import { CONFIG } from '../../../../contracts/domain.js';
import './booking.css';

const time = new Intl.DateTimeFormat('vi-VN', { timeZone: CONFIG.TIME_ZONE, hour: '2-digit', minute: '2-digit' });
const messages = {
  SEAT_UNAVAILABLE: 'Ghế vừa được người khác đặt. Hãy chọn một ghế còn trống.',
  MAINTENANCE_BLOCKED: 'Ghế đang được bảo trì. Hãy chọn ghế khác.',
  STUDENT_SLOT_CONFLICT: 'Bạn đã có đơn trong khung giờ này. Hãy chọn giờ khác.',
  INVALID_TIME: 'Khung giờ đã bắt đầu. Hãy chọn giờ khác.',
  OUTSIDE_BOOKING_WINDOW: 'Ngày đã chọn nằm ngoài khoảng đặt chỗ. Hãy chọn ngày khác.',
  INVALID_SLOT: 'Không gian này không còn khung giờ bạn chọn.',
};

function parseSelection(search, state) {
  const validId = n => Number.isInteger(n) && n > 0 && n <= 2147483647;
  const params = new URLSearchParams(search);
  const seatId = Number(params.get('seatId'));
  const slotId = Number(params.get('slotId'));
  const hours = Number(params.get('hours') ?? 1);
  const editId = Number(params.get('edit')) || null;
  if (!validId(hours) || hours > CONFIG.MAX_SESSION_HOURS || (editId && !validId(editId))) return null;
  const date = params.get('date');
  const spaceId = Number(params.get('spaceId') || state?.spaceId);
  const day = new Date(date + 'T00:00:00Z');
  if (!validId(seatId) || !validId(slotId) || !Number.isFinite(+day) || day.toISOString().slice(0, 10) !== date)
    return null;
  const matches = state?.hours === hours && (state.current?.id ?? null) === editId && state?.seatId === seatId && state.slotId === slotId && state.date === date && state.spaceId === spaceId;
  return { seatId, slotId, date, hours, editId, spaceId: validId(spaceId) ? spaceId : null, detail: matches ? state : null };
}

function Summary({ selection, detail }) {
  const { seatId, slotId, date } = selection;
  const hours = detail?.startAt && detail?.endAt
    ? time.format(new Date(detail.startAt)) + ' – ' + time.format(new Date(detail.endAt))
    : detail?.startLocal ? detail.startLocal + ' – ' + detail.endLocal : 'Khung giờ #' + slotId;
  return <dl className="booking-summary">
    <div><dt>Không gian</dt><dd>{detail?.spaceName || 'Theo ghế đã chọn'}</dd></div>
    <div><dt>Bàn và ghế</dt><dd>{detail?.deskCode && 'Bàn ' + detail.deskCode + ' · '}Ghế {detail?.seatCode || '#' + seatId}</dd></div>
    <div><dt>Ngày học</dt><dd>{date.split('-').reverse().join('/')}</dd></div>
    <div><dt>Giờ Việt Nam</dt><dd>{hours}</dd></div>
  </dl>;
}

function Confirmation({ selection }) {
  const { seatId, slotId, date, spaceId, hours, editId } = selection;
  const initialDetail = selection.detail;
  const [detail, setDetail] = useState(initialDetail);
  const navigate = useNavigate();
  const [loading, setLoading] = useState(Boolean(spaceId && !selection.detail));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const busy = useRef(false);
  const back = '/student/discovery?' + new URLSearchParams({ date, slotId, hours, ...(editId && { edit: editId }), ...(spaceId && { spaceId }) });
  const message = error && (messages[error.code] || (error.status ? error.message : 'Mất kết nối. Kiểm tra đơn của bạn trước khi thử lại.'));
  const blocked = error && ([400, 401, 403, 404, 409].includes(error.status) || (!detail && spaceId));

  useEffect(() => {
    if (initialDetail || !spaceId) return;
    const controller = new AbortController();
    const options = { path: { id: spaceId }, signal: controller.signal };
    Promise.all([
      request('getSpace', options),
      request('getAvailability', { ...options, query: { date, slotId, hours, ...(editId && { excludeId: editId }) } }),
      editId ? request('getMyBooking', { path: { id: editId }, signal: controller.signal }) : null,
    ]).then(([{ data: info }, { data: availability }, old]) => {
      if (controller.signal.aborted) return;
      const seat = availability.seats.find(item => item.seatId === seatId);
      setDetail({ ...seat, current: old?.data, spaceName: info.space.name, startAt: availability.startAt, endAt: availability.endAt });
      if (!seat?.available) {
        const code = { MAINTENANCE: 'MAINTENANCE_BLOCKED', PAST: 'INVALID_TIME', STUDENT_SLOT_CONFLICT: 'STUDENT_SLOT_CONFLICT' }[seat?.reason];
        setError({ status: 409, code: code || 'SEAT_UNAVAILABLE' });
      }
    }).catch(err => {
      if (!controller.signal.aborted) setError(err);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [initialDetail, spaceId, date, slotId, seatId, hours, editId]);

  async function submit(event) {
    event.preventDefault();
    if (busy.current || loading || blocked) return;
    busy.current = true;
    setSending(true);
    setError(null);
    try {
      const { data } = await request(editId ? 'rescheduleReservation' : 'createBooking', {
        path: editId ? { id: editId } : {}, body: { seatId, slotId, date, hours },
      });
      navigate('/student/bookings', { replace: true, state: { createdCode: data.code } });
    } catch (err) {
      setError(err);
    } finally {
      setSending(false);
      busy.current = false;
    }
  }

  if (loading) return <p role="status">Đang kiểm tra chỗ học…</p>;
  return <form onSubmit={submit} aria-busy={sending}>
    <h1>{editId ? 'Xác nhận đổi lịch' : 'Xác nhận đặt chỗ'}</h1>
    {editId && detail?.current && <>
      <h2>Lịch hiện tại · {detail.current.code}</h2>
      <Summary selection={{ ...selection, date: new Intl.DateTimeFormat('sv-SE', { timeZone: CONFIG.TIME_ZONE })
        .format(new Date(detail.current.startAt)) }} detail={detail.current} />
      <h2>Lịch mới · Chờ duyệt lại</h2>
    </>}
    <p>Kiểm tra chỗ ngồi và thời gian trước khi gửi yêu cầu.</p>
    <Summary selection={selection} detail={detail} />
    {error && <p role="alert" className="booking-error">{message}</p>}
    <div className="booking-actions">
      {!blocked && <button disabled={sending}>{sending ? 'Đang gửi…' : editId ? 'Đổi lịch và gửi duyệt' : 'Xác nhận đặt chỗ'}</button>}
      {error?.status === 401 && <Link className="booking-primary" to="/auth">Đăng nhập</Link>}
      {error && <Link to="/student/bookings">Xem đơn của tôi</Link>}
      {!sending && <Link to={back} state={error?.status === 409 ? { conflictMessage: message } : null}>
        {blocked ? 'Chọn lại chỗ' : 'Đổi chỗ'}
      </Link>}
    </div>
  </form>;
}

export default function BookingPage() {
  const location = useLocation();
  const selection = parseSelection(location.search, location.state);
  return <main className="booking-page">
    <div className="booking-panel">
      {selection ? <Confirmation key={location.key} selection={selection} /> : <>
        <h1>Đặt chỗ học</h1>
        <p>Chọn không gian, khung giờ và ghế trống để xem lại thông tin trước khi đặt.</p>
        <Link className="booking-primary" to="/student/discovery">Tìm chỗ học</Link>
      </>}
    </div>
  </main>;
}
