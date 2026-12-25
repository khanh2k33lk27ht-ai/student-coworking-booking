import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { EmptyState, ErrorState, Field, LoadingState, PageHeader } from '../../components/UiPrimitives.jsx';
import { request } from '../../services/api.js';
import {
  AVAILABILITY_LEVEL_META,
  availabilityLevel,
  describeDiscoveryError,
  formatDateVi,
  locationLabel,
  spaceTypeMeta,
} from '../discovery/utils.js';
import './calendar.css';

const weekday = new Intl.DateTimeFormat('vi-VN', { weekday: 'short', timeZone: 'UTC' });
const dayName = (date) => weekday.format(new Date(date + 'T00:00:00Z'));

/**
 * TV3 — Availability heatmap: days of the booking window × 60-minute slots for one room.
 * One getSpaceCalendar request per room; the numbers are a snapshot and the booking itself
 * is re-checked by BookingService.
 */
export default function CalendarPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [rooms, setRooms] = useState([]);
  const [roomsError, setRoomsError] = useState(null);
  const [calendar, setCalendar] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [fetchedAt, setFetchedAt] = useState(null);
  const spaceId = Number(searchParams.get('spaceId')) || rooms[0]?.id || null;
  const room = rooms.find((r) => r.id === spaceId) || null;

  useEffect(() => {
    const controller = new AbortController();
    request('listSpaces', { query: { page: 1, limit: 100, sort: 'name' }, signal: controller.signal })
      .then(({ data }) => setRooms(data))
      .catch((err) => { if (err.name !== 'AbortError') setRoomsError(err); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!spaceId) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    request('getSpaceCalendar', { path: { id: spaceId }, signal: controller.signal })
      .then(({ data }) => { setCalendar(data); setFetchedAt(new Date()); })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setError(err);
        setCalendar(null);
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [spaceId, reloadTick]);

  const grid = useMemo(() => {
    if (!calendar) return null;
    const bySlot = new Map(calendar.slots.map((slot) => [slot.id, new Map()]));
    for (const day of calendar.days) for (const cell of day.cells) bySlot.get(cell.slotId)?.set(day.date, cell);
    return bySlot;
  }, [calendar]);

  const openCell = (day, slot, cell) => {
    if (cell.state !== 'OPEN') return;
    const params = new URLSearchParams({ spaceId: String(spaceId), date: day.date, time: slot.startLocal, slotId: String(slot.id) });
    navigate('/student/discovery?' + params.toString());
  };

  return (
    <main className="ss-page cal">
      <PageHeader
        title="Lịch chỗ trống"
        description="Xem nhanh số ghế còn trống của một phòng theo ngày và khung giờ. Nhấn vào một ô để mở sơ đồ phòng đúng ngày và giờ đó."
        actions={
          <button type="button" className="ss-btn ss-btn-secondary" onClick={() => setReloadTick((n) => n + 1)} disabled={loading || !spaceId}>
            {loading ? 'Đang tải…' : 'Làm mới'}
          </button>
        }
      />

      <section className="ss-card cal-controls">
        <Field label="Phòng học" htmlFor="cal-room">
          <select id="cal-room" className="ss-select" value={spaceId || ''} disabled={!rooms.length}
            onChange={(e) => setSearchParams({ spaceId: e.target.value }, { replace: true })}>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>{r.code ? r.code + ' · ' : ''}{r.name}</option>
            ))}
          </select>
        </Field>
        {room && (
          <p className="cal-room-meta">
            {spaceTypeMeta(room.spaceType).label} · {locationLabel(room)} · {room.capacity} ghế · mở cửa {room.opensAt}–{room.closesAt}
          </p>
        )}
        <ul className="cal-legend" aria-label="Chú thích">
          {['high', 'low', 'full', 'closed'].map((level) => (
            <li key={level}><span className={`cal-swatch is-${level}`} aria-hidden="true" />{AVAILABILITY_LEVEL_META[level].label}</li>
          ))}
          <li><span className="cal-swatch is-mine" aria-hidden="true">★</span>Bạn đã có đơn giờ này</li>
        </ul>
        <p className="ss-muted">
          Ô xanh: còn từ 40% ghế trở lên. Ô vàng: còn dưới 40%. Ô đỏ: hết chỗ. Số liệu là ảnh chụp lúc tải
          {fetchedAt ? ` (${fetchedAt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })})` : ''}; hệ thống kiểm tra lại khi bạn đặt chỗ.
        </p>
      </section>

      {roomsError ? (
        <ErrorState title="Không thể tải danh sách phòng" message={describeDiscoveryError(roomsError)} code={roomsError.code} />
      ) : !rooms.length && !loading ? (
        <EmptyState title="Chưa có phòng học hoạt động" />
      ) : loading && !calendar ? (
        <LoadingState label="Đang tính lịch chỗ trống…" />
      ) : error ? (
        <ErrorState title="Không thể tải lịch chỗ trống" message={describeDiscoveryError(error)} code={error.code}
          onRetry={() => setReloadTick((n) => n + 1)} />
      ) : !calendar?.slots.length ? (
        <EmptyState title="Phòng chưa mở khung giờ nào" description="Chọn phòng khác để xem lịch." />
      ) : (
        <section className="ss-card cal-table-card" aria-busy={loading}>
          <div className="cal-scroll" tabIndex={0} aria-label="Bảng lịch chỗ trống, cuộn ngang để xem đủ các ngày">
            <table className="cal-table">
              <caption className="ss-visually-hidden">
                Số ghế trống trên tổng số ghế hoạt động của {room?.name}, từ {formatDateVi(calendar.from)} đến {formatDateVi(calendar.to)}
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="cal-corner">Khung giờ</th>
                  {calendar.days.map((day) => (
                    <th key={day.date} scope="col" className={day.isToday ? 'is-today' : ''}>
                      <span className="cal-day">{dayName(day.date)}</span>
                      <span className="cal-date">{formatDateVi(day.date).slice(0, 5)}</span>
                      {day.isToday && <span className="cal-today">Hôm nay</span>}
                      <span className={`cal-quota${day.quota.remainingSlots === 0 ? ' is-full' : ''}`}
                        title={`Bạn đã đặt ${day.quota.usedSlots}/${day.quota.limitSlots} giờ`}>
                        {day.quota.usedSlots}/{day.quota.limitSlots} giờ
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {calendar.slots.map((slot) => (
                  <tr key={slot.id}>
                    <th scope="row">{slot.startLocal}<small>–{slot.endLocal}</small></th>
                    {calendar.days.map((day) => {
                      const cell = grid.get(slot.id)?.get(day.date);
                      if (!cell) return <td key={day.date} className="cal-cell is-closed" aria-label="Không mở" />;
                      const past = cell.state === 'PAST';
                      const level = availabilityLevel(cell.availableSeats, cell.totalSeats, { past });
                      const label = past
                        ? `${formatDateVi(day.date)} ${slot.startLocal}: đã qua`
                        : `${formatDateVi(day.date)} ${slot.startLocal}: còn ${cell.availableSeats}/${cell.totalSeats} ghế${cell.myBooking ? ', bạn đã có đơn giờ này' : ''}`;
                      return (
                        <td key={day.date} className={day.isToday ? 'is-today' : ''}>
                          <button type="button" className={`cal-cell is-${level}${cell.myBooking ? ' is-mine' : ''}`}
                            disabled={past} aria-label={label} title={label} onClick={() => openCell(day, slot, cell)}>
                            {past ? '—' : <><strong>{cell.availableSeats}</strong><span>/{cell.totalSeats}</span></>}
                            {cell.myBooking && <i aria-hidden="true">★</i>}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}
