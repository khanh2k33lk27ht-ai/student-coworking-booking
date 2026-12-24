import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Modal } from '../../components/UiPrimitives.jsx';
import { request } from '../../services/api.js';
import { CONFIG } from '../../../../contracts/domain.js';

export default function JoinWaitlist({ input, name, range, refresh }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState(null);
  const [error, setError] = useState(null);

  async function submit() {
    if (busy) return;
    setBusy(true);
    try {
      const { data } = await request('joinWaitlist', { body:input });
      setJoined(data);
      setOpen(false);
    } catch (err) { setError(err); }
    finally { setBusy(false); }
  }

  if (joined) return <Alert tone="success" title="Đã đăng ký chờ">
    Vị trí tham khảo #{joined.position}. Chưa giữ ghế.{' '}
    <Link className="wl-link" to="/student/waitlists">Theo dõi yêu cầu</Link>
  </Alert>;

  return <div className="wl-join">
    <strong>Không còn ghế trống suốt khoảng giờ này.</strong>
    <button className="ss-btn ss-btn-primary" onClick={() => { setError(null); setOpen(true); }}>
      Tham gia danh sách chờ
    </button>
    <Modal open={open} title="Xác nhận đăng ký chờ" onClose={() => !busy && setOpen(false)}
      footer={<>
        <button className="ss-btn ss-btn-secondary" disabled={busy} onClick={() => setOpen(false)}>Đóng</button>
        {error?.code === 'SEAT_AVAILABLE'
          ? <button className="ss-btn ss-btn-primary" onClick={refresh}>Tải lại sơ đồ</button>
          : <button className="ss-btn ss-btn-primary" disabled={busy} onClick={submit}>
            {busy ? 'Đang gửi…' : 'Xác nhận đăng ký'}
          </button>}
      </>}>
      <strong>{name}</strong>
      <p>{input.date.split('-').reverse().join('/')} · {range}</p>
      <p>Khi có ghế, bạn có tối đa {CONFIG.OFFER_MINUTES} phút để xác nhận trước giờ bắt đầu. Đăng ký chờ chưa giữ ghế.</p>
      {error && <Alert tone="error">{error.message}</Alert>}
    </Modal>
  </div>;
}
