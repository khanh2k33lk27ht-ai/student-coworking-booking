import { useEffect, useState } from 'react';
import { request } from '../services/api.js';
import { formatDateVi, quotaText } from '../features/discovery/utils.js';
import './quota-meter.css';

/** Daily quota of the signed-in student for a date. Display only: the server enforces the limit. */
export function useDailyQuota(date, reloadKey = 0) {
  const [state, setState] = useState({ quota: null, loading: false, error: null });
  useEffect(() => {
    if (!date) return undefined;
    const controller = new AbortController();
    setState((prev) => ({ ...prev, loading: true, error: null }));
    request('getMyBookingQuota', { query: { date }, signal: controller.signal })
      .then(({ data }) => setState({ quota: data, loading: false, error: null }))
      .catch((error) => {
        if (error.name !== 'AbortError') setState({ quota: null, loading: false, error });
      });
    return () => controller.abort();
  }, [date, reloadKey]);
  return state;
}

export default function QuotaMeter({ quota, loading, error, compact = false }) {
  if (error) {
    return <p className="qm qm-error" role="status">Chưa tải được hạn mức đặt chỗ. Hệ thống vẫn kiểm tra khi bạn gửi đơn.</p>;
  }
  if (!quota) return <p className="qm qm-loading" role="status">{loading ? 'Đang tải hạn mức…' : ''}</p>;
  const ratio = quota.limitSlots ? quota.usedSlots / quota.limitSlots : 0;
  const tone = quota.remainingSlots === 0 ? 'full' : ratio >= 2 / 3 ? 'low' : 'ok';
  return (
    <div className={`qm qm-${tone}${compact ? ' qm-compact' : ''}`} aria-live="polite">
      <div className="qm-head">
        <strong>Hạn mức ngày {formatDateVi(quota.date)}</strong>
        <span>{quotaText(quota)}</span>
      </div>
      <div
        className="qm-bar"
        role="progressbar"
        aria-label="Số giờ đã đặt trong ngày"
        aria-valuemin={0}
        aria-valuemax={quota.limitSlots}
        aria-valuenow={quota.usedSlots}
        aria-valuetext={quotaText(quota)}
      >
        {Array.from({ length: quota.limitSlots }, (_, i) => (
          <span key={i} className={i < quota.usedSlots ? 'is-used' : ''} />
        ))}
      </div>
      {quota.remainingSlots === 0 && !compact && (
        <p className="qm-note">
          Bạn đã đặt đủ {(quota.limitSlots * quota.slotMinutes) / 60} giờ trong ngày này. Hủy một đơn chưa bắt đầu hoặc chọn ngày khác.
        </p>
      )}
    </div>
  );
}
