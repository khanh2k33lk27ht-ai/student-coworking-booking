import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { CONFIG } from '../../../../contracts/domain.js';
import { Alert, EmptyState, ErrorState, Field, LoadingState, PageHeader, Pagination } from '../../components/UiPrimitives.jsx';
import { request } from '../../services/api.js';
import SpaceCard from './SpaceCard.jsx';
import SpaceDetailPanel from './SpaceDetailPanel.jsx';
import {
  SPACE_TYPE_META,
  addDaysLocal,
  deriveStartLocalOptions,
  describeDiscoveryError,
  formatDateVi,
  getBookingDateBounds,
  getTodayLocal,
  isDateInBookingWindow,
} from './utils.js';
import './discovery.css';

const PAGE_LIMIT = 12;
const CAPACITY_RANGES = [
  { value: '', label: 'Mọi sức chứa' },
  { value: '1-15', label: 'Nhỏ (≤ 15 ghế)' },
  { value: '16-24', label: 'Vừa (16–24 ghế)' },
  { value: '25-', label: 'Lớn (≥ 25 ghế)' },
];
const SORTS = [
  { value: '', label: 'Mặc định' },
  { value: 'availableDesc', label: 'Nhiều ghế trống nhất' },
  { value: 'capacityDesc', label: 'Sức chứa giảm dần' },
  { value: 'capacityAsc', label: 'Sức chứa tăng dần' },
  { value: 'name', label: 'Tên phòng (A–Z)' },
];
const hourNow = new Intl.DateTimeFormat('en-GB', { timeZone: CONFIG.TIME_ZONE, hour: '2-digit', hour12: false });

/** Next full hour today while rooms are open, otherwise 08:00 tomorrow. */
function defaultTime() {
  const next = Number(hourNow.format(new Date())) + 1;
  if (next <= 18) return { date: getTodayLocal(), time: String(next).padStart(2, '0') + ':00' };
  return { date: addDaysLocal(getTodayLocal(), 1), time: '08:00' };
}

/** Filters live in the URL so returning from the detail view (or reloading) keeps them. */
function readFilters(params) {
  const fallback = params.has('date') || params.has('time') || params.has('clear') ? { date: '', time: '' } : defaultTime();
  return {
    q: params.get('q') || '',
    type: params.get('type') || '',
    building: params.get('building') || '',
    floor: params.get('floor') || '',
    cap: params.get('cap') || '',
    amenities: (params.get('amenities') || '').split(',').filter(Boolean),
    date: params.get('date') ?? fallback.date,
    time: params.get('time') ?? fallback.time,
    avail: params.get('avail') === '1',
    sort: params.get('sort') || '',
    page: Math.max(1, Number(params.get('page')) || 1),
  };
}

function writeFilters(filters, extra = {}) {
  const next = new URLSearchParams();
  const set = (key, value) => value && next.set(key, value);
  set('q', filters.q.trim());
  set('type', filters.type);
  set('building', filters.building);
  set('floor', filters.floor);
  set('cap', filters.cap);
  set('amenities', filters.amenities.join(','));
  next.set('date', filters.date);
  next.set('time', filters.time);
  if (filters.avail) next.set('avail', '1');
  set('sort', filters.sort);
  if (filters.page > 1) next.set('page', String(filters.page));
  for (const [key, value] of Object.entries(extra)) if (value) next.set(key, String(value));
  return next;
}

function toQuery(filters) {
  const query = { page: filters.page, limit: PAGE_LIMIT };
  if (filters.q.trim()) query.q = filters.q.trim();
  if (filters.type) query.spaceType = filters.type;
  if (filters.building) query.building = filters.building;
  if (filters.floor !== '') query.floor = Number(filters.floor);
  if (filters.amenities.length) query.amenityIds = filters.amenities.join(',');
  if (filters.cap) {
    const [min, max] = filters.cap.split('-');
    if (min) query.minCapacity = Number(min);
    if (max) query.maxCapacity = Number(max);
  }
  if (filters.date && filters.time) {
    query.date = filters.date;
    query.startLocal = filters.time;
    if (filters.avail) query.onlyAvailable = true;
  }
  if (filters.sort) query.sort = filters.sort;
  return query;
}

export default function DiscoveryPage() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const dateBounds = useMemo(() => getBookingDateBounds(), []);
  const filters = useMemo(() => readFilters(searchParams), [searchParams]);
  const detailId = Number(searchParams.get('spaceId')) || null;

  const [qInput, setQInput] = useState(filters.q);
  const [facets, setFacets] = useState({ amenities: [], buildings: [], floors: [], types: [], hours: [] });
  const [result, setResult] = useState({ items: [], meta: { page: 1, limit: PAGE_LIMIT, total: 0 } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [conflictNotice, setConflictNotice] = useState(() => {
    if (location.state?.conflictMessage) return location.state.conflictMessage;
    return searchParams.get('conflict') === '1' ? 'Ghế bạn chọn trước đó không còn khả dụng. Sơ đồ đã được làm mới để bạn chọn lại.' : '';
  });

  const update = useCallback((patch, { push = false } = {}) => {
    const next = { ...filters, page: 1, ...patch };
    setSearchParams(writeFilters(next), { replace: !push });
  }, [filters, setSearchParams]);

  // Filter options from all active rooms (students cannot read the admin catalogue).
  useEffect(() => {
    const controller = new AbortController();
    request('listSpaces', { query: { page: 1, limit: 100 }, signal: controller.signal })
      .then(({ data }) => {
        const amenities = new Map();
        for (const sp of data) for (const am of sp.amenities || []) amenities.set(am.id, am);
        setFacets({
          amenities: [...amenities.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi')),
          buildings: [...new Set(data.map((sp) => sp.building).filter(Boolean))].sort(),
          floors: [...new Set(data.map((sp) => sp.floor).filter((f) => f !== null && f !== undefined))].sort((a, b) => a - b),
          types: [...new Set(data.map((sp) => sp.spaceType))],
          hours: deriveStartLocalOptions(data),
        });
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  // Debounced keyword search.
  useEffect(() => setQInput(filters.q), [filters.q]);
  useEffect(() => {
    if (qInput.trim() === filters.q.trim()) return undefined;
    const timer = setTimeout(() => update({ q: qInput }), 350);
    return () => clearTimeout(timer);
  }, [qInput, filters.q, update]);

  // Seat counts need both a date and a start time; a date alone simply shows capacities.
  const timeError = filters.date && !isDateInBookingWindow(filters.date)
    ? `Ngày phải nằm từ ${formatDateVi(dateBounds.min)} đến ${formatDateVi(dateBounds.max)}.`
    : '';

  useEffect(() => {
    if (detailId) return undefined;
    if (timeError) {
      setLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    request('listSpaces', { query: toQuery(filters), signal: controller.signal })
      .then((payload) => setResult({ items: payload.data, meta: payload.meta }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setError(err);
        setResult({ items: [], meta: { page: 1, limit: PAGE_LIMIT, total: 0 } });
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filters, detailId, timeError, reloadTick]);

  // The detail view may change its own date; the list's date filter is restored on "back".
  const listDateRef = useRef(null);

  const openSpace = (space) => {
    listDateRef.current = searchParams.has('date') ? searchParams.get('date') : null;
    const params = writeFilters(filters, {
      spaceId: space.id,
      slotId: filters.time ? space.matchingSlotId : null,
    });
    setSearchParams(params);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const closeDetail = () => {
    const next = new URLSearchParams(searchParams);
    for (const key of ['spaceId', 'slotId', 'conflict']) next.delete(key);
    if (listDateRef.current !== null) next.set('date', listDateRef.current);
    listDateRef.current = null;
    setConflictNotice('');
    setSearchParams(next);
  };

  const handleDetailSelection = useCallback(({ date, slotId }) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (date) next.set('date', date);
      if (slotId) next.set('slotId', String(slotId));
      else next.delete('slotId');
      return next.toString() === prev.toString() ? prev : next;
    }, { replace: true });
  }, [setSearchParams]);

  const resetFilters = () => {
    setQInput('');
    setSearchParams(new URLSearchParams({ clear: '1' }), { replace: true });
  };

  const hasFilter = Boolean(filters.q || filters.type || filters.building || filters.floor !== '' || filters.cap
    || filters.amenities.length || filters.avail || filters.sort);
  const timeLabel = filters.date && filters.time ? `${formatDateVi(filters.date)} lúc ${filters.time}` : '';
  const hours = facets.hours.length ? facets.hours : deriveStartLocalOptions([]);

  if (detailId) {
    return (
      <main className="ss-page disc">
        <SpaceDetailPanel
          key={detailId}
          spaceId={detailId}
          initialDate={filters.date || undefined}
          initialStartLocal={filters.time || undefined}
          initialSlotId={Number(searchParams.get('slotId')) || undefined}
          conflictNotice={conflictNotice}
          onClearConflict={() => setConflictNotice('')}
          onSelectionStateChange={handleDetailSelection}
          onBack={closeDetail}
        />
      </main>
    );
  }

  return (
    <main className="ss-page disc">
      <PageHeader
        title="Tìm chỗ học"
        description="Lọc phòng theo loại, vị trí, tiện ích và sức chứa. Chọn ngày và giờ để xem số ghế còn trống theo thời gian thực."
      />

      <form className="ss-card disc-filters" onSubmit={(e) => { e.preventDefault(); update({ q: qInput }); }} aria-label="Bộ lọc phòng học">
        <div className="disc-filter-grid">
          <Field label="Từ khóa" htmlFor="disc-q">
            <input id="disc-q" className="ss-input" type="search" placeholder="Tên, mã phòng, tòa nhà…" value={qInput}
              maxLength={120} onChange={(e) => setQInput(e.target.value)} />
          </Field>
          <Field label="Ngày sử dụng" htmlFor="disc-date">
            <input id="disc-date" className="ss-input" type="date" min={dateBounds.min} max={dateBounds.max} value={filters.date}
              onChange={(e) => update({ date: e.target.value, time: filters.time || (e.target.value ? hours[0] : '') })} />
          </Field>
          <Field label="Khung giờ" htmlFor="disc-time">
            <select id="disc-time" className="ss-select" value={filters.time}
              onChange={(e) => update({ time: e.target.value, date: e.target.value ? filters.date || dateBounds.min : '', avail: e.target.value ? filters.avail : false })}>
              <option value="">Không chọn giờ</option>
              {hours.map((h) => <option key={h} value={h}>{h} – {String(Number(h.slice(0, 2)) + 1).padStart(2, '0')}:00</option>)}
            </select>
          </Field>
          <Field label="Loại không gian" htmlFor="disc-type">
            <select id="disc-type" className="ss-select" value={filters.type} onChange={(e) => update({ type: e.target.value })}>
              <option value="">Tất cả loại</option>
              {Object.entries(SPACE_TYPE_META).filter(([key]) => !facets.types.length || facets.types.includes(key)).map(([key, meta]) => (
                <option key={key} value={key}>{meta.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Tòa nhà" htmlFor="disc-building">
            <select id="disc-building" className="ss-select" value={filters.building} onChange={(e) => update({ building: e.target.value })}>
              <option value="">Mọi tòa</option>
              {facets.buildings.map((b) => <option key={b} value={b}>Tòa {b}</option>)}
            </select>
          </Field>
          <Field label="Tầng" htmlFor="disc-floor">
            <select id="disc-floor" className="ss-select" value={filters.floor} onChange={(e) => update({ floor: e.target.value })}>
              <option value="">Mọi tầng</option>
              {facets.floors.map((f) => <option key={f} value={String(f)}>Tầng {f}</option>)}
            </select>
          </Field>
          <Field label="Sức chứa" htmlFor="disc-cap">
            <select id="disc-cap" className="ss-select" value={filters.cap} onChange={(e) => update({ cap: e.target.value })}>
              {CAPACITY_RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </Field>
          <Field label="Sắp xếp" htmlFor="disc-sort">
            <select id="disc-sort" className="ss-select" value={filters.sort} onChange={(e) => update({ sort: e.target.value })}>
              {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </Field>
        </div>

        <div className="disc-filter-row">
          <div className="disc-amenity-bar" role="group" aria-label="Tiện ích (chọn nhiều, phòng phải có đủ)">
            <span className="disc-amenity-label">Tiện ích</span>
            {facets.amenities.map((amenity) => {
              const id = String(amenity.id);
              const active = filters.amenities.includes(id);
              return (
                <button key={id} type="button" className={`disc-chip${active ? ' active' : ''}`} aria-pressed={active}
                  onClick={() => update({ amenities: active ? filters.amenities.filter((x) => x !== id) : [...filters.amenities, id] })}>
                  {active ? '✓ ' : ''}{amenity.name}
                </button>
              );
            })}
          </div>
          <div className="disc-filter-end">
            <label className="disc-check">
              <input type="checkbox" checked={filters.avail} disabled={!filters.date || !filters.time}
                onChange={(e) => update({ avail: e.target.checked })} />
              Chỉ phòng còn chỗ
            </label>
            <button type="button" className="ss-btn ss-btn-secondary ss-btn-sm" onClick={resetFilters} disabled={!hasFilter && !filters.date}>
              Xóa bộ lọc
            </button>
          </div>
        </div>
        {timeError && <Alert tone="warning">{timeError}</Alert>}
      </form>

      <section aria-label="Kết quả" className="disc-results">
        <div className="disc-list-head">
          <h2>{loading ? 'Đang tìm phòng…' : `${result.meta.total} phòng phù hợp`}</h2>
          {timeLabel && <span className="ss-muted">Số ghế trống tính cho {timeLabel}</span>}
        </div>

        {loading ? (
          <LoadingState label="Đang tải danh sách phòng…" />
        ) : error ? (
          <ErrorState title="Không thể tải danh sách phòng" message={describeDiscoveryError(error)} code={error.code}
            onRetry={() => setReloadTick((n) => n + 1)} />
        ) : timeError ? null : result.items.length === 0 ? (
          <EmptyState
            title="Không tìm thấy phòng phù hợp"
            description={filters.avail ? 'Không còn phòng trống vào giờ này. Thử khung giờ khác hoặc bỏ lọc “Chỉ phòng còn chỗ”.' : 'Thử bỏ bớt điều kiện lọc hoặc đổi từ khóa.'}
            action={<button type="button" className="ss-btn ss-btn-secondary" onClick={resetFilters}>Xóa bộ lọc</button>}
          />
        ) : (
          <>
            <div className="disc-grid">
              {result.items.map((space) => (
                <SpaceCard key={space.id} space={space} timeLabel={timeLabel} onOpen={openSpace} />
              ))}
            </div>
            <Pagination page={result.meta.page} limit={result.meta.limit} total={result.meta.total}
              onChange={(page) => setSearchParams(writeFilters({ ...filters, page }), { replace: true })} />
          </>
        )}
      </section>
    </main>
  );
}
