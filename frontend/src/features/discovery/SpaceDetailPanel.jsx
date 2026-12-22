import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, EmptyState, ErrorState, Field, LoadingState } from '../../components/UiPrimitives.jsx';
import { request } from '../../services/api.js';
import {
  SEAT_REASON_META,
  buildBookingHandoffUrl,
  describeDiscoveryError,
  formatDateVi,
  getBookingDateBounds,
  groupSeatsByDesk,
  isDateInBookingWindow,
} from './utils.js';

export default function SpaceDetailPanel({
  spaceId,
  initialDate,
  initialStartLocal,
  initialSlotId,
  conflictNotice,
  onClearConflict,
  onSelectionStateChange,
}) {
  const navigate = useNavigate();
  const dateBounds = useMemo(() => getBookingDateBounds(), []);
  const pendingSlotRef = useRef({ slotId: initialSlotId, startLocal: initialStartLocal, forSpaceId: spaceId });

  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(null);
  const [detailReloadTick, setDetailReloadTick] = useState(0);

  const [date, setDate] = useState(() =>
    isDateInBookingWindow(initialDate) ? initialDate : dateBounds.min
  );
  const [slotId, setSlotId] = useState(initialSlotId ? Number(initialSlotId) : null);

  const [availability, setAvailability] = useState(null);
  const [availLoading, setAvailLoading] = useState(false);
  const [availError, setAvailError] = useState(null);
  const [selectedSeatId, setSelectedSeatId] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Remember latest startLocal filter for subsequent space switches without re-fetching current space.
  useEffect(() => {
    if (pendingSlotRef.current.forSpaceId !== spaceId) {
      pendingSlotRef.current = { slotId: initialSlotId, startLocal: initialStartLocal, forSpaceId: spaceId };
    }
  }, [spaceId, initialSlotId, initialStartLocal]);

  // Sync external filter date when student changes date filter explicitly.
  useEffect(() => {
    if (initialDate && isDateInBookingWindow(initialDate)) {
      setDate(initialDate);
    }
  }, [initialDate]);

  // Sync active slot when student explicitly changes the startLocal filter dropdown.
  useEffect(() => {
    if (!initialStartLocal || !detail?.slots?.length) return;
    const match = detail.slots.find((s) => s.startLocal === initialStartLocal);
    if (match && match.id !== slotId) {
      setSlotId(match.id);
      setSelectedSeatId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialStartLocal]);

  // Load space detail + active time slots only when selected space changes (or retry clicked).
  useEffect(() => {
    if (!spaceId) {
      setDetail(null);
      setAvailability(null);
      setSelectedSeatId(null);
      return undefined;
    }

    const controller = new AbortController();
    setDetailLoading(true);
    setDetailError(null);
    setAvailability(null);
    setSelectedSeatId(null);

    request('getSpace', { path: { id: spaceId }, signal: controller.signal })
      .then(({ data }) => {
        setDetail(data);
        const slots = data?.slots || [];
        const preferred = pendingSlotRef.current;
        let chosenSlot = null;
        if (preferred.forSpaceId === spaceId && preferred.slotId) {
          chosenSlot = slots.find((s) => s.id === Number(preferred.slotId)) || null;
        }
        if (!chosenSlot && initialStartLocal) {
          chosenSlot = slots.find((s) => s.startLocal === initialStartLocal) || null;
        }
        if (!chosenSlot && slots.length > 0) {
          chosenSlot = slots[0];
        }
        pendingSlotRef.current = { slotId: null, startLocal: null, forSpaceId: spaceId };
        setSlotId(chosenSlot ? chosenSlot.id : null);
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setDetailError(err);
        setDetail(null);
        setSlotId(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailLoading(false);
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spaceId, detailReloadTick]);

  // Notify parent when date/slot changes so URL stays shareable/reload-safe.
  useEffect(() => {
    if (spaceId && date) {
      onSelectionStateChange?.({ spaceId, date, slotId });
    }
  }, [spaceId, date, slotId, onSelectionStateChange]);

  // Load seat availability strictly via TV3 -> TV4 getAvailability API.
  useEffect(() => {
    if (!spaceId || !slotId || !isDateInBookingWindow(date)) {
      setAvailability(null);
      setSelectedSeatId(null);
      return undefined;
    }

    const controller = new AbortController();
    setAvailLoading(true);
    setAvailError(null);

    request('getAvailability', {
      path: { id: spaceId },
      query: { date, slotId },
      signal: controller.signal,
    })
      .then(({ data }) => {
        setAvailability(data);
        setSelectedSeatId((prev) => {
          if (!prev) return null;
          const stillFree = data?.seats?.some((s) => s.seatId === prev && s.available);
          return stillFree ? prev : null;
        });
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

  const activeSlot = useMemo(
    () => detail?.slots?.find((s) => s.id === slotId) || null,
    [detail, slotId]
  );

  const desks = useMemo(() => groupSeatsByDesk(availability?.seats || []), [availability]);
  const selectedSeat = useMemo(
    () => availability?.seats?.find((s) => s.seatId === selectedSeatId && s.available) || null,
    [availability, selectedSeatId]
  );

  const availableCount = useMemo(
    () => (availability?.seats || []).filter((s) => s.available).length,
    [availability]
  );
  const totalSeats = availability?.seats?.length || 0;
  const hasStudentConflict = useMemo(
    () => (availability?.seats || []).some((s) => s.reason === 'STUDENT_SLOT_CONFLICT'),
    [availability]
  );

  const extraLegendReasons = useMemo(() => {
    const reasons = new Set((availability?.seats || []).map((s) => s.reason));
    return ['STUDENT_SLOT_CONFLICT', 'PAST', 'INACTIVE'].filter((r) => reasons.has(r));
  }, [availability]);

  const handleRefresh = useCallback(() => {
    onClearConflict?.();
    setReloadTick((n) => n + 1);
  }, [onClearConflict]);

  const handleContinue = () => {
    if (!detail?.space || !activeSlot || !selectedSeat) return;
    const url = buildBookingHandoffUrl({
      seatId: selectedSeat.seatId,
      slotId: activeSlot.id,
      date,
      spaceId: detail.space.id,
    });
    navigate(url, {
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
        location: detail.space.location,
      },
    });
  };

  if (!spaceId) {
    return (
      <section className="ss-card">
        <EmptyState
          title="Chọn một không gian học"
          description="Chọn không gian ở danh sách bên trái để xem nội quy, khung giờ và sơ đồ ghế còn trống."
        />
      </section>
    );
  }

  if (detailLoading) {
    return (
      <section className="ss-card">
        <LoadingState label="Đang tải chi tiết không gian…" />
      </section>
    );
  }

  if (detailError) {
    return (
      <section className="ss-card">
        <ErrorState
          title="Không thể tải chi tiết không gian"
          message={describeDiscoveryError(detailError)}
          code={detailError.code}
          onRetry={() => setDetailReloadTick((n) => n + 1)}
        />
      </section>
    );
  }

  if (!detail?.space) return null;
  const { space, slots } = detail;

  return (
    <section className="ss-card disc-detail" aria-label={`Chi tiết ${space.name}`}>
      <div className="disc-detail-head">
        <div>
          <h2>{space.name}</h2>
          <p className="disc-space-meta">
            {space.location} · Giờ mở cửa {space.opensAt} – {space.closesAt}
          </p>
        </div>
        {space.amenities?.length > 0 && (
          <div className="disc-tags">
            {space.amenities.map((a) => (
              <span key={a.id} className="disc-tag">
                {a.name}
              </span>
            ))}
          </div>
        )}
      </div>

      {(space.description || space.rules) && (
        <div className="disc-detail-info">
          {space.description && <p className="ss-muted">{space.description}</p>}
          {space.rules && (
            <div className="disc-rules">
              <strong>Nội quy:</strong> {space.rules}
            </div>
          )}
        </div>
      )}

      {conflictNotice && (
        <Alert tone="warning" title="Ghế vừa có thay đổi trạng thái (409)">
          {conflictNotice}{' '}
          <button type="button" className="ss-btn ss-btn-secondary ss-btn-sm" onClick={handleRefresh}>
            Tải lại sơ đồ ghế
          </button>
        </Alert>
      )}

      {!slots.length ? (
        <EmptyState
          title="Chưa có khung giờ hoạt động"
          description="Không gian này hiện chưa mở khung giờ đặt chỗ nào."
        />
      ) : (
        <>
          <div className="disc-picker-controls">
            <Field
              label="Ngày đặt"
              htmlFor="disc-detail-date"
              hint={`Từ ${formatDateVi(dateBounds.min)} đến ${formatDateVi(dateBounds.max)}`}
            >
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
              <label>Khung giờ (60 phút)</label>
              <div className="disc-slots" role="group" aria-label="Chọn khung giờ">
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
                    {slot.startLocal} – {slot.endLocal}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="disc-seat-section">
            <div className="disc-seat-head">
              <div>
                <h3>Chọn ghế</h3>
                <p className="disc-seat-summary">
                  {activeSlot ? `${formatDateVi(date)} · ${activeSlot.startLocal} – ${activeSlot.endLocal}` : 'Chọn khung giờ'}
                  {availability && ` · ${availableCount}/${totalSeats} ghế còn trống`}
                </p>
              </div>
              <button
                type="button"
                className="ss-btn ss-btn-secondary ss-btn-sm"
                disabled={availLoading || !slotId}
                onClick={handleRefresh}
              >
                {availLoading ? 'Đang tải…' : 'Làm mới khả dụng'}
              </button>
            </div>

            {hasStudentConflict && (
              <Alert tone="warning" title="Bạn đã có đơn giữ chỗ trong khung giờ này">
                Mỗi sinh viên chỉ giữ tối đa một ghế cho mỗi khung giờ (BR01–03). Hãy chọn ngày hoặc khung giờ khác.
              </Alert>
            )}

            {!isDateInBookingWindow(date) ? (
              <Alert tone="error" title="Ngày không hợp lệ">
                Vui lòng chọn ngày từ {formatDateVi(dateBounds.min)} đến {formatDateVi(dateBounds.max)}.
              </Alert>
            ) : availLoading ? (
              <LoadingState label="Đang kiểm tra trạng thái ghế…" />
            ) : availError ? (
              <ErrorState
                title="Không thể kiểm tra khả dụng ghế"
                message={describeDiscoveryError(availError)}
                code={availError.code}
                onRetry={handleRefresh}
              />
            ) : desks.length === 0 ? (
              <EmptyState
                title="Chưa có ghế trong không gian này"
                description="Vui lòng chọn không gian khác hoặc quay lại sau."
              />
            ) : (
              <>
                <div className="disc-desks" role="group" aria-label="Sơ đồ bàn và ghế">
                  {desks.map((desk) => (
                    <div key={desk.deskId} className="disc-desk-row">
                      <span className="disc-desk-label">Bàn {desk.deskCode}</span>
                      <div className="disc-seat-grid">
                        {desk.seats.map((seat) => {
                          const meta = SEAT_REASON_META[seat.reason] || {
                            label: seat.available ? 'Còn trống' : 'Không khả dụng',
                            short: seat.available ? 'Trống' : 'Khóa',
                            cls: seat.available ? 'available' : 'inactive',
                          };
                          const isSelected = seat.seatId === selectedSeatId && seat.available;
                          return (
                            <button
                              key={seat.seatId}
                              type="button"
                              disabled={!seat.available}
                              aria-pressed={isSelected}
                              title={`Bàn ${desk.deskCode} · Ghế ${seat.seatCode}: ${meta.label}`}
                              className={`disc-seat ${isSelected ? 'selected' : meta.cls}`}
                              onClick={() => setSelectedSeatId(isSelected ? null : seat.seatId)}
                            >
                              <span>{seat.seatCode}</span>
                              <small>{isSelected ? 'Đang chọn' : meta.short}</small>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="disc-legend" aria-label="Chú thích trạng thái ghế">
                  <span className="disc-legend-item"><i className="disc-swatch available" />Còn trống</span>
                  <span className="disc-legend-item"><i className="disc-swatch selected" />Đang chọn</span>
                  <span className="disc-legend-item"><i className="disc-swatch booked" />Đã giữ</span>
                  <span className="disc-legend-item"><i className="disc-swatch maintenance" />Bảo trì</span>
                  {extraLegendReasons.map((reason) => (
                    <span key={reason} className="disc-legend-item">
                      <i className={`disc-swatch ${SEAT_REASON_META[reason].cls}`} />
                      {SEAT_REASON_META[reason].label}
                    </span>
                  ))}
                </div>

                <div className="disc-selection-bar">
                  <div className="disc-selection-text">
                    {selectedSeat && activeSlot ? (
                      <>
                        Đã chọn <strong>Bàn {selectedSeat.deskCode}, ghế {selectedSeat.seatCode}</strong> ({formatDateVi(date)} ·{' '}
                        {activeSlot.startLocal} – {activeSlot.endLocal})
                      </>
                    ) : (
                      <span className="ss-muted">Chọn một ghế còn trống để tiếp tục bước xác nhận đặt chỗ.</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="ss-btn ss-btn-primary"
                    disabled={!selectedSeat || !activeSlot || availLoading}
                    onClick={handleContinue}
                  >
                    Tiếp tục →
                  </button>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
