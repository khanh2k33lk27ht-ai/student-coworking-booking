import { useEffect, useRef, useState } from 'react';
import { request } from '../../services/api.js';
import { CONFIG } from '../../../../contracts/domain.js';
import './extension.css';

const time = value => new Date(value).toLocaleTimeString('vi-VN', {
  timeZone: CONFIG.TIME_ZONE, hour: '2-digit', minute: '2-digit',
});

export default function Extension({ booking, disabled, onSuccess }) {
  const dialog = useRef(null);
  const [now, setNow] = useState(Date.now);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const remaining = Math.ceil((Date.parse(booking.endAt) - now) / 60000);
  const hintId = `extension-hint-${booking.id}`;
  let blockedReason = '';
  if (booking.sessionEndAt && booking.sessionEndAt !== booking.endAt)
    blockedReason = 'Đã gia hạn giờ tiếp theo';
  else if (booking.extensionCount >= CONFIG.MAX_EXTENSIONS)
    blockedReason = `Đã đủ ${CONFIG.MAX_EXTENSIONS} lần gia hạn`;
  else if (remaining <= 0) blockedReason = 'Đã hết giờ';
  else if (remaining > CONFIG.EXTENSION_WINDOW_MINUTES)
    blockedReason = `Gia hạn từ ${time(Date.parse(booking.endAt) - CONFIG.EXTENSION_WINDOW_MINUTES * 60000)}`;
  const locked = disabled || busy || Boolean(blockedReason);
  const path = { id: booking.id };

  async function submit(confirm) {
    if (locked) return;
    setBusy(true);
    if (!confirm) {
      setPreview(null);
      dialog.current.showModal();
    }
    try {
      const { data } = await request(confirm ? 'extendBooking' : 'getExtensionEligibility', { path });
      if (confirm) {
        dialog.current?.close();
        onSuccess(`Đã gia hạn ghế ${booking.seatCode} đến ${time(data.endAt)}. Bạn không cần check-in lại.`);
      } else setPreview(data);
    } catch (error) {
      setPreview({ eligible: false, message: error.message || 'Chưa kết nối được máy chủ. Hãy tải lại danh sách.' });
    } finally {
      setBusy(false);
    }
  }

  return <>
    <div className="extension-action">
      <button className="extend-seat" disabled={locked} aria-describedby={hintId} onClick={() => submit(false)}>
        Gia hạn +60 phút
      </button>
      <small id={hintId}>{blockedReason || `Còn ${remaining} phút`}</small>
    </div>
    <dialog className="extend-dialog" ref={dialog} aria-label="Gia hạn chỗ học" onCancel={e => busy && e.preventDefault()}>
      <h3>Gia hạn chỗ học</h3>
      <p>{booking.spaceName} · Bàn {booking.deskCode} · Ghế {booking.seatCode}</p>
      {preview?.eligible && <>
        <strong>Thêm 60 phút · {time(preview.currentEndTime)} – {time(preview.newEndTime)}</strong>
        <p>Lần {preview.extensionCount + 1}/{CONFIG.MAX_EXTENSIONS} · Sau gia hạn còn {preview.remainingDailyMinutes - preview.extensionMinutes} phút trong ngày.</p>
        <p>Bạn tiếp tục ngồi tại ghế này và không cần check-in lại. Nếu trả chỗ sớm, giờ chưa bắt đầu sẽ được giải phóng.</p>
      </>}
      {busy && <p role="status">Đang xử lý…</p>}
      {preview?.message && <p role="alert">{preview.message}</p>}
      <footer>
        <button disabled={busy} onClick={() => dialog.current.close()}>Đóng</button>
        {preview?.eligible && <button className="extend-seat" disabled={locked} onClick={() => submit(true)}>Xác nhận gia hạn</button>}
      </footer>
    </dialog>
  </>;
}
