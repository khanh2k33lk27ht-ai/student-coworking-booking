import { useRef, useState } from 'react';
import { request } from '../../services/api.js';
import { CODE_PATTERN, STATUS_LABEL, describeError, formatDateTime, normalizeCode } from './format.js';
import './check-in-out.css';

const DONE = { checkIn: 'Check-in thành công', checkOut: 'Check-out thành công' };

/** TV6 — Admin check-in / check-out bằng mã đặt chỗ. Gọi API theo operationId; không tự đổi trạng thái ở client. */
export default function Page() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const inputRef = useRef(null);
  const normalized = normalizeCode(code);
  const valid = CODE_PATTERN.test(normalized);
  const showInvalid = code !== '' && !valid;

  async function submit(operationId) {
    if (busy) return;
    if (!valid) { setError(describeError({ status: 400 }, operationId)); setResult(null); inputRef.current?.focus(); return; }
    setBusy(true); setError(''); setResult(null);
    try {
      const { data } = await request(operationId, { body: { code: normalized } });
      setResult({ operationId, booking: data });
      setCode('');
    } catch (e) {
      setError(describeError(e, operationId));
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  const b = result?.booking;
  return (
    <main className="module-page cio">
      <div>
        <h1>Check-in / out</h1>
        <p>Nhập mã đặt chỗ của sinh viên để check-in hoặc check-out.</p>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void submit('checkIn'); }}>
        <label htmlFor="booking-code">Mã đặt chỗ</label>
        <input id="booking-code" ref={inputRef} value={code} onChange={(e) => setCode(e.target.value)}
          placeholder="BK-AB12CD34EF" autoComplete="off" autoCapitalize="characters" spellCheck="false"
          aria-invalid={showInvalid} aria-describedby="code-hint" disabled={busy} maxLength={32} />
        <p id="code-hint" className="hint">{showInvalid ? 'Mã gồm BK- và 10 ký tự chữ in hoa hoặc số.' : 'Nhấn Enter để check-in.'}</p>
        <div className="actions">
          <button type="submit" disabled={busy || !valid}>{busy ? 'Đang xử lý…' : 'Check-in'}</button>
          <button type="button" className="secondary" disabled={busy || !valid} onClick={() => submit('checkOut')}>Check-out</button>
        </div>
      </form>
      <div aria-live="polite">
        {error && <div className="alert error" role="alert">{error}</div>}
        {b && (
          <section className="result">
            <h2>{DONE[result.operationId]}</h2>
            <dl>
              <dt>Mã đơn</dt><dd>{b.code}</dd>
              {b.extensionCount > 0 && <><dt>Gia hạn</dt><dd>Lần {b.extensionCount} · Đã trả chỗ cả phiên</dd></>}
              <dt>Trạng thái</dt><dd>{STATUS_LABEL[b.status] || b.status}</dd>
              <dt>Không gian</dt><dd>{b.spaceName}</dd>
              <dt>Bàn / ghế</dt><dd>{b.deskCode} / {b.seatCode}</dd>
              <dt>Thời gian</dt><dd>{formatDateTime(b.startAt)} – {formatDateTime(b.endAt)}</dd>
              <dt>Check-in lúc</dt><dd>{formatDateTime(b.checkedInAt)}</dd>
              <dt>Check-out lúc</dt><dd>{formatDateTime(b.checkedOutAt)}</dd>
            </dl>
          </section>
        )}
      </div>
    </main>
  );
}
