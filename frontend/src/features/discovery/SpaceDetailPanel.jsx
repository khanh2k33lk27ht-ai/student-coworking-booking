import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CONFIG } from '../../../../contracts/domain.js';
import { Alert, EmptyState, ErrorState, Field, LoadingState } from '../../components/UiPrimitives.jsx';
import QuotaMeter, { useDailyQuota } from '../../components/QuotaMeter.jsx';
import SeatMap from '../../components/seat-map/SeatMap.jsx';
import { request } from '../../services/api.js';
import { spaceImage } from './spaceImages.js';
import {
  buildBookingHandoffUrl,
  describeDiscoveryError,
  formatDateVi,
  getBookingDateBounds,
  getTodayLocal,
  isDateInBookingWindow,
  locationLabel,
  spaceTypeMeta,
} from './utils.js';

const clockHHMM = new Intl.DateTimeFormat('en-GB', { timeZone: CONFIG.TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false });

/** First slot that has not started yet (today) or the first slot (later days). */
function firstUpcomingSlot(slots, date) {
  if (date !== getTodayLocal()) return slots[0] || null;
  const now = clockHHMM.format(new Date());
  return slots.find((slot) => slot.startLocal > now) || slots[slots.length - 1] || null;
}

export default function SpaceDetailPanel({
  spaceId,
  initialDate,
  initialStartLocal,
  initialSlotId,
  conflictNotice,
  onClearConflict,
  onSelectionStateChange,
  onBack,
}) {
  const navigate = useNavigate();
  const dateBounds = useMemo(() => getBookingDateBounds(), []);

  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(true);
  const [detailError, setDetailError] = useState(null);
  const [detailReloadTick, setDetailReloadTick] = useState(0);

  const [date, setDate] = useState(() => (isDateInBookingWindow(initialDate) ? initialDate : dateBounds.min));
  const [slotId, setSlotId] = useState(initialSlotId ? Number(initialSlotId) : null);

  const [availability, setAvailability] = useState(null);
  const [availLoading, setAvailLoading] = useState(false);
  const [availError, setAvailError] = useState(null);
  const [selectedSeatId, setSelectedSeatId] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);
  const quota = useDailyQuota(isDateInBookingWindow(date) ? date : null, reloadTick);

  // Space detail and its active slots.
  useEffect(() => {
    const controller = new AbortController();
    setDetailLoading(true);
    setDetailError(null);
    request('getSpace', { path: { id: spaceId }, signal: controller.signal })
      .then(({ data }) => {
        setDetail(data);
        const slots = data?.slots || [];
        setSlotId((current) => {
          if (current && slots.some((s) => s.id === current)) return current;
          const byTime = initialStartLocal && slots.find((s) => s.startLocal === initialStartLocal);
          return (byTime || firstUpcomingSlot(slots, date))?.id ?? null;
        });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setDetailError(err);
        setDetail(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailLoading(false);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spaceId, detailReloadTick]);

  useEffect(() => {
    onSelectionStateChange?.({ spaceId, date, slotId });
  }, [spaceId, date, slotId, onSelectionStateChange]);

  // Seat states come only from getAvailability (TV4 BookingService).
  useEffect(() => {
    if (!slotId || !isDateInBookingWindow(date)) {
      setAvailability(null);
      return undefined;
    }
    const controller = new AbortController();
    setAvailLoading(true);
    setAvailError(null);
    request('getAvailability', { path: { id: spaceId }, query: { date, slotId }, signal: controller.signal })
      .then(({ data }) => {
        setAvailability(data);
        setSelectedSeatId((prev) => (prev && data?.seats?.some((s) => s.seatId === prev && s.available) ? prev : null));
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setAvailError(err);
        setAvailability(null);
        setSelectedSeatId(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setAvailLoading(false);
      });
    return () => controller.abort();
  }, [spaceId, date, slotId, reloadTick]);

  const activeSlot = useMemo(() => detail?.slots?.find((s) => s.id === slotId) || null, [detail, slotId]);
  const seats = availability?.seats || [];
  const selectedSeat = seats.find((s) => s.seatId === selectedSeatId && s.available) || null;
  const availableCount = seats.filter((s) => s.available).length;
  const physicalFree = seats.filter((s) => s.reason === 'AVAILABLE' || s.reason === 'STUDENT_SLOT_CONFLICT').length;
  const activeSeats = seats.filter((s) => s.reason !== 'INACTIVE').length;
  const hasStudentConflict = seats.some((s) => s.reason === 'STUDENT_SLOT_CONFLICT');
  const quotaFull = quota.quota?.remainingSlots === 0;

  const handleRefresh = useCallback(() => {
    onClearConflict?.();
    setReloadTick((n) => n + 1);
  }, [onClearConflict]);

  const handleContinue = () => {
    if (!detail?.space || !activeSlot || !selectedSeat) return;
    navigate(buildBookingHandoffUrl({ seatId: selectedSeat.seatId, slotId: activeSlot.id, date, spaceId: detail.space.id }), {
      state: {
        seatId: selectedSeat.seatId,
        seatCode: selectedSeat.seatCode,
        deskId: selectedSeat.deskId,
        deskCode: selectedSeat.deskCode,
        slotId: activeSlot.id,
        startLocal: activeSlot.startLocal,
        endLocal: activeSlot.endLocal,
        startAt: availability?.startAt || null,
        endAt: availability?.endAt || null,
        date,
        spaceId: detail.space.id,
        spaceName: detail.space.name,
        location: locationLabel(detail.space),
      },
    });
  };

  if (detailLoading && !detail) {
    return <section className="ss-card"><LoadingState label="Đang tải chi tiết phòng…" /></section>;
  }
  if (detailError) {
    return (
      <section className="ss-card">
        <ErrorState
          title="Không thể tải chi tiết phòng"
          message={describeDiscoveryError(detailError)}
          code={detailError.code}
          onRetry={() => setDetailReloadTick((n) => n + 1)}
        />
        <div className="ss-actions"><button type="button" className="ss-btn ss-btn-secondary" onClick={onBack}>← Danh sách phòng</button></div>
      </section>
    );
  }
  if (!detail?.space) return null;
  const { space, slots } = detail;
  const type = spaceTypeMeta(space.spaceType);

  return (
    <section className="disc-detail" aria-label={`Chi tiết ${space.name}`}>
      <div className="disc-detail-nav">
        <button type="button" className="ss-btn ss-btn-secondary ss-btn-sm" onClick={onBack}>← Danh sách phòng</button>
        <Link className="ss-btn ss-btn-ghost ss-btn-sm" to={`/student/calendar?spaceId=${space.id}`}>Xem lịch chỗ trống của phòng</Link>
      </div>

      <div className="ss-card disc-hero">
        <div className="disc-hero-media">
          <img src={spaceImage(space.spaceType)} alt="" width="320" height="180" />
          <span className="disc-card-illus">Ảnh minh họa</span>
        </div>
        <div className="disc-hero-info">
          <p className="ss-eyebrow">{type.label}</p>
          <h2>
            {space.name} {space.code && <span className="disc-code">{space.code}</span>}
          </h2>
          <dl className="disc-facts">
            <div><dt>Vị trí</dt><dd>{locationLabel(space)}</dd></div>
            <div><dt>Giờ mở cửa</dt><dd>{space.opensAt} – {space.closesAt}</dd></div>
            <div><dt>Sức chứa</dt><dd>{space.capacity} ghế</dd></div>
            <div>
              <dt>Ghế trống</dt>
              <dd>{availability ? `${physicalFree}/${activeSeats}` : '—'}{activeSlot && availability ? ` lúc ${activeSlot.startLocal}` : ''}</dd>
            </div>
          </dl>
          {space.description && <p className="disc-detail-desc">{space.description}</p>}
          {space.rules && <p className="disc-rules"><strong>Nội quy:</strong> {space.rules}</p>}
          {space.amenities?.length > 0 && (
            <ul className="disc-tags" aria-label="Tiện ích">
              {space.amenities.map((a) => <li key={a.id} className="disc-tag">{a.name}</li>)}
            </ul>
          )}
        </div>
      </div>

      {conflictNotice && (
        <Alert tone="warning" title="Ghế vừa có thay đổi trạng thái">
          {conflictNotice}{' '}
          <button type="button" className="ss-btn ss-btn-secondary ss-btn-sm" onClick={handleRefresh}>Tải lại sơ đồ ghế</button>
        </Alert>
      )}

      {!slots.length ? (
        <section className="ss-card">
          <EmptyState title="Chưa có khung giờ hoạt động" description="Phòng này hiện chưa mở khung giờ đặt chỗ nào." />
        </section>
      ) : (
        <div className="disc-booking-grid">
          <section className="ss-card disc-picker" aria-label="Chọn ngày và khung giờ">
            <Field label="Ngày sử dụng" htmlFor="disc-detail-date" hint={`Từ ${formatDateVi(dateBounds.min)} đến ${formatDateVi(dateBounds.max)}`}>
              <input
                id="disc-detail-date"
                className="ss-input"
                type="date"
                min={dateBounds.min}
                max={dateBounds.max}
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setSelectedSeatId(null);
                  onClearConflict?.();
                }}
              />
            </Field>
            <div className="ss-field">
              <span className="disc-label" id="disc-slot-label">Khung giờ (60 phút)</span>
              <div className="disc-slots" role="group" aria-labelledby="disc-slot-label">
                {slots.map((slot) => (
                  <button
                    key={slot.id}
                    type="button"
                    className={`disc-slot-btn${slot.id === slotId ? ' active' : ''}`}
                    aria-pressed={slot.id === slotId}
                    onClick={() => {
                      setSlotId(slot.id);
                      setSelectedSeatId(null);
                      onClearConflict?.();
                    }}
                  >
                    {slot.startLocal}
                  </button>
                ))}
              </div>
            </div>
            <QuotaMeter {...quota} />
            <ol className="disc-steps">
              <li>Chọn ngày và khung giờ.</li>
              <li>Nhấn một ghế <span className="disc-dot is-free" aria-hidden="true" /> còn trống trên sơ đồ.</li>
              <li>Kiểm tra thông tin rồi bấm <strong>Tiếp tục đặt chỗ</strong>.</li>
            </ol>
          </section>

          <section className="ss-card disc-map-card" aria-label="Sơ đồ chỗ ngồi">
            <div className="disc-seat-head">
              <div>
                <h3>Sơ đồ chỗ ngồi</h3>
                <p className="disc-seat-summary">
                  {activeSlot ? `${formatDateVi(date)} · ${activeSlot.startLocal} – ${activeSlot.endLocal}` : 'Chọn khung giờ'}
                  {availability && ` · ${availableCount} ghế bạn có thể đặt`}
                </p>
              </div>
              <button type="button" className="ss-btn ss-btn-secondary ss-btn-sm" disabled={availLoading || !slotId} onClick={handleRefresh}>
                {availLoading ? 'Đang tải…' : 'Làm mới'}
              </button>
            </div>

            {hasStudentConflict && (
              <Alert tone="warning" title="Bạn đã có đơn giữ chỗ trong khung giờ này">
                Mỗi sinh viên chỉ giữ một chỗ tại một thời điểm, kể cả ở phòng khác. Hãy chọn khung giờ khác.
              </Alert>
            )}

            {!isDateInBookingWindow(date) ? (
              <Alert tone="error" title="Ngày không hợp lệ">
                Vui lòng chọn ngày từ {formatDateVi(dateBounds.min)} đến {formatDateVi(dateBounds.max)}.
              </Alert>
            ) : availLoading && !availability ? (
              <LoadingState label="Đang kiểm tra trạng thái ghế…" />
            ) : availError ? (
              <ErrorState title="Không thể kiểm tra khả dụng ghế" message={describeDiscoveryError(availError)} code={availError.code} onRetry={handleRefresh} />
            ) : !seats.length ? (
              <EmptyState title="Phòng chưa có ghế" description="Vui lòng chọn phòng khác hoặc quay lại sau." />
            ) : (
              <SeatMap
                layoutType={space.layoutType}
                seats={seats}
                selectedSeatId={selectedSeatId}
                onSelect={setSelectedSeatId}
                roomName={space.name}
              />
            )}
          </section>

          <aside className={`ss-card disc-selection${selectedSeat ? ' has-seat' : ''}`} aria-live="polite" aria-label="Ghế đang chọn">
            {selectedSeat && activeSlot ? (
              <>
                <p className="ss-eyebrow">Ghế đang chọn</p>
                <h3>Ghế {selectedSeat.seatCode}</h3>
                <dl className="disc-facts disc-facts-tight">
                  <div><dt>Bàn</dt><dd>{selectedSeat.deskCode}</dd></div>
                  <div><dt>Phòng</dt><dd>{space.name}{space.code ? ` (${space.code})` : ''}</dd></div>
                  <div><dt>Ngày</dt><dd>{formatDateVi(date)}</dd></div>
                  <div><dt>Khung giờ</dt><dd>{activeSlot.startLocal} – {activeSlot.endLocal}</dd></div>
                </dl>
                {space.amenities?.length > 0 && (
                  <p className="ss-muted">Tiện ích: {space.amenities.map((a) => a.name).join(', ')}</p>
                )}
                {quotaFull && (
                  <Alert tone="error">Bạn đã dùng hết hạn mức ngày {formatDateVi(date)}. Hãy chọn ngày khác.</Alert>
                )}
                <div className="ss-actions">
                  <button type="button" className="ss-btn ss-btn-primary" disabled={availLoading || quotaFull} onClick={handleContinue}>
                    Tiếp tục đặt chỗ →
                  </button>
                  <button type="button" className="ss-btn ss-btn-secondary" onClick={() => setSelectedSeatId(null)}>Bỏ chọn</button>
                </div>
              </>
            ) : (
              <>
                <p className="ss-eyebrow">Ghế đang chọn</p>
                <p className="ss-muted">Chưa chọn ghế. Nhấn một ghế màu xanh lá trên sơ đồ để xem thông tin và tiếp tục.</p>
              </>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}
