import { useEffect, useState } from 'react';
import { request } from '../../services/api.js';
import { BOOKING_STATUS_LABEL, VIOLATION_STATUS_LABEL, describeError, formatDateTime } from './format.js';

/** TV7 — Sinh viên báo vi phạm gắn với đơn của chính mình (createViolation).
 */
export default function StudentViolations() {
  const [bookings, setBookings] = useState(null); // null = chưa tải / không tải được
  const [bookingId, setBookingId] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const items = [];
      for (let page = 1; ; page++) {
        const { data, meta } = await request('listMyBookings', { query: { page, limit: 100 }, signal });
        items.push(...data);
        if (!data.length || items.length >= meta.total) break;
      }
      if (!signal.aborted) setBookings(items);
    }
    load().catch(e => { if (!signal.aborted) setError(describeError(e)); });
    return () => controller.abort();
  }, []);

  const id = Number(bookingId);
  const valid = Number.isInteger(id) && id > 0 && description.trim() !== '' && description.length <= 500;

  async function submit(event) {
    event.preventDefault();
    if (!valid || busy) return;
    setBusy(true); setError(''); setCreated(null);
    try {
      const { data } = await request('createViolation', { body: { bookingId: id, description: description.trim() } });
      setCreated(data);
      setDescription('');
    } catch (e) {
      setError(describeError(e, 'Không tìm thấy đơn đặt chỗ của bạn với mã này.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="module-page ops">
      <div>
        <h1>Báo vi phạm</h1>
        <p>Báo sự cố hoặc vi phạm liên quan đến một đơn đặt chỗ của bạn. Quản trị viên sẽ xem và xử lý.</p>
      </div>
      <form className="card" onSubmit={submit}>
        <label htmlFor="v-booking">Đơn đặt chỗ</label>
        {bookings && bookings.length > 0 ? (
          <select id="v-booking" value={bookingId} onChange={(e) => setBookingId(e.target.value)} disabled={busy}>
            <option value="">— Chọn đơn —</option>
            {bookings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} · {b.spaceName} {b.deskCode}/{b.seatCode} · {formatDateTime(b.startAt)} · {BOOKING_STATUS_LABEL[b.status] || b.status}
              </option>
            ))}
          </select>
        ) : (
          <select id="v-booking" disabled>
            <option>{bookings ? 'Bạn chưa có đơn đặt chỗ.' : error ? 'Không tải được danh sách.' : 'Đang tải đơn…'}</option>
          </select>
        )}
        <label htmlFor="v-desc">Mô tả</label>
        <textarea id="v-desc" rows={4} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)}
          placeholder="Ví dụ: Ghế bị hỏng, ổ điện không hoạt động…" disabled={busy} />
        <p className="hint">{description.length}/500 ký tự</p>
        <div className="actions"><button type="submit" disabled={!valid || busy}>{busy ? 'Đang gửi…' : 'Gửi báo cáo'}</button></div>
      </form>
      <div aria-live="polite">
        {error && <div className="alert error" role="alert">{error}</div>}
        {created && (
          <div className="alert success">
            Đã gửi báo cáo #{created.id} cho đơn #{created.bookingId} — trạng thái: {VIOLATION_STATUS_LABEL[created.status]}.
          </div>
        )}
      </div>
    </main>
  );
}
