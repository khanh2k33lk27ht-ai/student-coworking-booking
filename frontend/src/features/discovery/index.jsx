import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  Alert,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PageHeader,
  Pagination,
} from '../../components/UiPrimitives.jsx';
import { request } from '../../services/api.js';
import SpaceCard from './SpaceCard.jsx';
import SpaceDetailPanel from './SpaceDetailPanel.jsx';
import {
  deriveStartLocalOptions,
  describeDiscoveryError,
  formatDateVi,
  getBookingDateBounds,
  isDateInBookingWindow,
} from './utils.js';
import { CONFIG } from '../../../../contracts/domain.js';
import './discovery.css';

const PAGE_LIMIT = 10;

export default function DiscoveryPage() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const editId = Number(searchParams.get('edit')) || null;
  const [duration, setDuration] = useState(() => {
    const n = Number(searchParams.get('hours'));
    return Number.isInteger(n) && n > 0 && n <= CONFIG.MAX_SESSION_HOURS ? n : 1;
  });
  const detailRef = useRef(null);
  const dateBounds = useMemo(() => getBookingDateBounds(), []);

  // Controlled filter inputs (only populate filterDate from URL when paired with startLocal)
  const [qInput, setQInput] = useState(() => searchParams.get('q') || '');
  const [appliedQ, setAppliedQ] = useState(() => searchParams.get('q') || '');
  const [amenityId, setAmenityId] = useState(() => searchParams.get('amenityId') || '');
  const [filterDate, setFilterDate] = useState(() =>
    searchParams.get('date') && searchParams.get('startLocal') ? searchParams.get('date') : ''
  );
  const [startLocal, setStartLocal] = useState(() => searchParams.get('startLocal') || '');
  const [onlyAvailable, setOnlyAvailable] = useState(() => searchParams.get('onlyAvailable') === 'true');
  const [page, setPage] = useState(() => Math.max(1, Number(searchParams.get('page')) || 1));
  const [filterError, setFilterError] = useState('');

  const [selectedSpaceId, setSelectedSpaceId] = useState(() => {
    const id = Number(searchParams.get('spaceId'));
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  // Preserve deep-linked spaceId (e.g. returning from TV4 409 conflict) even if it sits beyond page 1.
  const pinnedSpaceIdRef = useRef(selectedSpaceId);
  const [detailDate, setDetailDate] = useState(() => searchParams.get('date') || '');
  const [detailSlotId, setDetailSlotId] = useState(() => {
    const id = Number(searchParams.get('slotId'));
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  const [conflictNotice, setConflictNotice] = useState(() => {
    if (location.state?.conflictMessage) return location.state.conflictMessage;
    if (searchParams.get('conflict') === '1') {
      return 'Ghế bạn chọn trước đó không còn khả dụng. Sơ đồ đã được làm mới để bạn chọn lại.';
    }
    return '';
  });

  // Spaces & derived amenity/hour choices from real listSpaces responses
  const [spaces, setSpaces] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: PAGE_LIMIT, total: 0 });
  const [knownAmenities, setKnownAmenities] = useState([]);
  const [knownSpacesForHours, setKnownSpacesForHours] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  const hourOptions = useMemo(
    () => deriveStartLocalOptions(knownSpacesForHours.length ? knownSpacesForHours : spaces),
    [knownSpacesForHours, spaces]
  );

  // Build validated query matching OpenAPI listSpaces contract.
  const activeQuery = useMemo(() => {
    const query = { page, limit: PAGE_LIMIT };
    const trimmed = appliedQ.trim();
    if (trimmed) query.q = trimmed;
    if (amenityId) query.amenityId = Number(amenityId);
    if (filterDate && startLocal) {
      query.date = filterDate;
      query.startLocal = startLocal;
      if (onlyAvailable) {
        query.onlyAvailable = true;
        query.hours = duration;
        if (editId) query.excludeId = editId;
      }
    }
    return query;
  }, [page, appliedQ, amenityId, filterDate, startLocal, onlyAvailable, duration, editId]);

  // Fetch space list whenever active query changes.
  useEffect(() => {
    const hasDate = Boolean(filterDate);
    const hasStart = Boolean(startLocal);

    if (onlyAvailable && (!hasDate || !hasStart)) {
      setLoading(false);
      setFilterError('Để lọc "Chỉ còn chỗ trống", vui lòng chọn cả ngày và khung giờ.');
      return undefined;
    }
    if (hasDate !== hasStart) {
      setLoading(false);
      setFilterError('Ngày và khung giờ phải được chọn cùng nhau để lọc.');
      return undefined;
    }
    if (hasDate && !isDateInBookingWindow(filterDate)) {
      setLoading(false);
      setFilterError(`Ngày lọc phải nằm từ ${formatDateVi(dateBounds.min)} đến ${formatDateVi(dateBounds.max)}.`);
      return undefined;
    }
    setFilterError('');

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    request('listSpaces', { query: activeQuery, signal: controller.signal })
      .then((payload) => {
        const items = payload.data || [];
        setSpaces(items);
        setMeta(payload.meta || { page, limit: PAGE_LIMIT, total: items.length });

        // Accumulate amenities & hours from real API data (students cannot call /admin/amenities).
        setKnownAmenities((prev) => {
          const map = new Map(prev.map((a) => [a.id, a]));
          for (const sp of items) {
            for (const am of sp.amenities || []) {
              map.set(am.id, am);
            }
          }
          return [...map.values()].sort((a, b) => a.id - b.id);
        });
        if (items.length > 0 && !knownSpacesForHours.length) {
          setKnownSpacesForHours(items);
        }

        setSelectedSpaceId((prev) => {
          if (pinnedSpaceIdRef.current && prev === pinnedSpaceIdRef.current) return prev;
          if (items.length === 0) return null;
          if (prev && items.some((sp) => sp.id === prev)) return prev;
          return items[0].id;
        });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setError(err);
        setSpaces([]);
        setMeta({ page: 1, limit: PAGE_LIMIT, total: 0 });
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [activeQuery, filterDate, startLocal, onlyAvailable, dateBounds.min, dateBounds.max, page, reloadTick, knownSpacesForHours.length]);

  // Keep URL query synchronized with active filters & selected space.
  useEffect(() => {
    const next = new URLSearchParams();
    if (appliedQ.trim()) next.set('q', appliedQ.trim());
    if (amenityId) next.set('amenityId', amenityId);
    const activeDate = filterDate || detailDate;
    if (activeDate) next.set('date', activeDate);
    if (startLocal) next.set('startLocal', startLocal);
    if (onlyAvailable) next.set('onlyAvailable', 'true');
    if (page > 1) next.set('page', String(page));
    if (selectedSpaceId) next.set('spaceId', String(selectedSpaceId));
    if (duration > 1) next.set('hours', String(duration));
    if (editId) next.set('edit', String(editId));
    if (detailSlotId) next.set('slotId', String(detailSlotId));
    setSearchParams(next, { replace: true });
  }, [appliedQ, amenityId, filterDate, detailDate, startLocal, onlyAvailable, page, selectedSpaceId, detailSlotId, editId, duration, setSearchParams]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    pinnedSpaceIdRef.current = null;
    setPage(1);
    setAppliedQ(qInput);
  };

  const handleToggleOnlyAvailable = (checked) => {
    pinnedSpaceIdRef.current = null;
    setPage(1);
    setOnlyAvailable(checked);
    if (checked) {
      if (!filterDate) setFilterDate(dateBounds.min);
      if (!startLocal && hourOptions.length > 0) setStartLocal(hourOptions[0]);
    }
  };

  const handleToggleAmenity = (id) => {
    pinnedSpaceIdRef.current = null;
    setPage(1);
    const idStr = String(id);
    setAmenityId((prev) => (prev === idStr ? '' : idStr));
  };

  const handleResetFilters = () => {
    pinnedSpaceIdRef.current = null;
    setQInput('');
    setAppliedQ('');
    setAmenityId('');
    setFilterDate('');
    setStartLocal('');
    setOnlyAvailable(false);
    setDuration(1);
    setDetailDate('');
    setFilterError('');
    setPage(1);
  };

  const handleSelectSpace = (id) => {
    pinnedSpaceIdRef.current = null;
    setSelectedSpaceId(id);
    setDetailSlotId(null);
    if (window.innerWidth <= 1020) {
      detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleDetailSelectionChange = useCallback(({ date: nextDate, slotId: nextSlotId }) => {
    setDetailDate(nextDate || '');
    setDetailSlotId(nextSlotId ?? null);
  }, []);

  const hasActiveFilter = Boolean(appliedQ.trim() || amenityId || filterDate || startLocal || onlyAvailable);

  return (
    <main className="ss-page disc">
      <PageHeader
        title="Tìm chỗ học"
        description="Tìm không gian đang hoạt động, lọc theo ngày/khung giờ/tiện ích và chọn ghế trống để chuyển sang bước đặt chỗ."
      />

      <form className="ss-card disc-filters" onSubmit={handleSearchSubmit} aria-label="Bộ lọc không gian học">
        <div className="disc-filter-grid">
          <Field label="Tìm theo tên hoặc vị trí" htmlFor="disc-q">
            <input
              id="disc-q"
              className="ss-input"
              type="search"
              placeholder="Ví dụ: Phòng học A, Tầng 2…"
              value={qInput}
              maxLength={120}
              onChange={(e) => setQInput(e.target.value)}
            />
          </Field>

          <Field label="Ngày học" htmlFor="disc-filter-date">
            <input
              id="disc-filter-date"
              className="ss-input"
              type="date"
              min={dateBounds.min}
              max={dateBounds.max}
              value={filterDate}
              onChange={(e) => {
                pinnedSpaceIdRef.current = null;
                setPage(1);
                setFilterDate(e.target.value);
              }}
            />
          </Field>

          <Field label="Khung giờ bắt đầu" htmlFor="disc-filter-slot">
            <select
              id="disc-filter-slot"
              className="ss-select"
              value={startLocal}
              onChange={(e) => {
                pinnedSpaceIdRef.current = null;
                setPage(1);
                setStartLocal(e.target.value);
              }}
            >
              <option value="">Tất cả khung giờ</option>
              {hourOptions.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </Field>

          <div className="ss-actions">
            <button type="submit" className="ss-btn ss-btn-primary">
              Tìm kiếm
            </button>
            {hasActiveFilter && (
              <button type="button" className="ss-btn ss-btn-secondary" onClick={handleResetFilters}>
                Xóa lọc
              </button>
            )}
          </div>
        </div>

        <div className="disc-filter-row">
          <div className="disc-amenity-bar" role="group" aria-label="Lọc theo tiện ích">
            <span className="disc-amenity-label">Tiện ích:</span>
            <button
              type="button"
              className={`disc-chip${!amenityId ? ' active' : ''}`}
              onClick={() => {
                pinnedSpaceIdRef.current = null;
                setPage(1);
                setAmenityId('');
              }}
            >
              Tất cả
            </button>
            {knownAmenities.map((amenity) => (
              <button
                key={amenity.id}
                type="button"
                className={`disc-chip${amenityId === String(amenity.id) ? ' active' : ''}`}
                aria-pressed={amenityId === String(amenity.id)}
                onClick={() => handleToggleAmenity(amenity.id)}
              >
                {amenity.name}
              </button>
            ))}
          </div>

          <label>Thời lượng
            <select className="ss-select" value={duration} onChange={event => {
              setDuration(Number(event.target.value));
              setPage(1);
            }}>
              {Array.from({ length: CONFIG.MAX_SESSION_HOURS }, (_, i) =>
                <option key={i} value={i+1}>{i+1} giờ</option>)}
            </select>
          </label>
          <label className="disc-check">
            <input
              type="checkbox"
              checked={onlyAvailable}
              onChange={(e) => handleToggleOnlyAvailable(e.target.checked)}
            />
            Chỉ hiện không gian còn ghế trống
          </label>
        </div>

        {filterError && <Alert tone="warning">{filterError}</Alert>}
      </form>

      <div className="disc-layout">
        <section className="disc-list-col" aria-label="Danh sách không gian học">
          <div className="disc-list-head">
            <h2>Không gian học</h2>
            <span className="ss-muted">{meta.total} kết quả</span>
          </div>

          {loading ? (
            <LoadingState label="Đang tải danh sách không gian…" />
          ) : error ? (
            <ErrorState
              title="Không thể tải danh sách không gian"
              message={describeDiscoveryError(error)}
              code={error.code}
              onRetry={() => setReloadTick((n) => n + 1)}
            />
          ) : spaces.length === 0 ? (
            <EmptyState
              title="Không tìm thấy không gian phù hợp"
              description="Thử xóa bộ lọc, đổi từ khóa hoặc chọn ngày/khung giờ khác."
              action={
                hasActiveFilter ? (
                  <button type="button" className="ss-btn ss-btn-secondary" onClick={handleResetFilters}>
                    Đặt lại bộ lọc
                  </button>
                ) : null
              }
            />
          ) : (
            <>
              <div className="disc-cards">
                {spaces.map((space) => (
                  <SpaceCard
                    key={space.id}
                    space={space}
                    selected={space.id === selectedSpaceId}
                    onSelect={handleSelectSpace}
                  />
                ))}
              </div>
              <Pagination
                page={meta.page}
                limit={meta.limit}
                total={meta.total}
                onChange={(nextPage) => setPage(nextPage)}
              />
            </>
          )}
        </section>

        <div ref={detailRef}>
          <SpaceDetailPanel editId={editId} duration={duration} setDuration={setDuration}
            spaceId={selectedSpaceId}
            initialDate={filterDate || detailDate || undefined}
            initialStartLocal={startLocal || undefined}
            initialSlotId={detailSlotId || undefined}
            conflictNotice={conflictNotice}
            onClearConflict={() => setConflictNotice('')}
            onSelectionStateChange={handleDetailSelectionChange}
          />
        </div>
      </div>
    </main>
  );
}
