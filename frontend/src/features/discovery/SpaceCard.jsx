import { spaceImage } from './spaceImages.js';
import { AVAILABILITY_LEVEL_META, availabilityLevel, locationLabel, spaceTypeMeta } from './utils.js';

/**
 * Room card. availableSeats comes from listSpaces for the chosen date and start time
 * (computed by BookingService); without a time only the capacity is shown.
 */
export default function SpaceCard({ space, timeLabel, onOpen }) {
  const type = spaceTypeMeta(space.spaceType);
  const hasCount = space.availableSeats !== null && space.availableSeats !== undefined;
  const level = hasCount ? availabilityLevel(space.availableSeats, space.capacity) : null;
  const percent = hasCount && space.capacity ? Math.round((space.availableSeats / space.capacity) * 100) : 0;
  const titleId = `space-${space.id}-title`;

  return (
    <article className="disc-card" aria-labelledby={titleId}>
      <div className="disc-card-media">
        <img src={spaceImage(space.spaceType)} alt="" loading="lazy" width="320" height="180" />
        <span className="disc-card-type">{type.short}</span>
        <span className="disc-card-illus">Ảnh minh họa</span>
      </div>

      <div className="disc-card-body">
        <div className="disc-card-title">
          <h3 id={titleId}>{space.name}</h3>
          {space.code && <span className="disc-code">{space.code}</span>}
        </div>
        <p className="disc-card-meta">
          {type.label} · {locationLabel(space)} · {space.opensAt}–{space.closesAt}
        </p>
        {space.description && <p className="disc-card-desc">{space.description}</p>}

        <div className={`disc-avail${level ? ' is-' + level : ''}`}>
          <div className="disc-avail-text">
            {hasCount ? (
              <>
                <strong>{space.availableSeats}/{space.capacity}</strong> ghế trống
                {timeLabel && <span className="ss-muted"> · {timeLabel}</span>}
              </>
            ) : (
              <>
                <strong>{space.capacity}</strong> ghế
                <span className="ss-muted"> · chọn ngày và giờ để xem chỗ trống</span>
              </>
            )}
          </div>
          {hasCount && (
            <div
              className="disc-avail-bar"
              role="meter"
              aria-label={`Tỷ lệ ghế trống: ${AVAILABILITY_LEVEL_META[level].label}`}
              aria-valuemin={0}
              aria-valuemax={space.capacity}
              aria-valuenow={space.availableSeats}
            >
              <span style={{ width: percent + '%' }} />
            </div>
          )}
          {hasCount && space.hasOwnBooking && (
            <p className="disc-own">Bạn đã có đơn vào giờ này ở một phòng khác.</p>
          )}
        </div>

        {space.amenities?.length > 0 && (
          <ul className="disc-tags" aria-label="Tiện ích">
            {space.amenities.map((amenity) => (
              <li key={amenity.id} className="disc-tag">{amenity.name}</li>
            ))}
          </ul>
        )}

        <div className="disc-card-actions">
          <button type="button" className="ss-btn ss-btn-primary" onClick={() => onOpen(space)}>
            {hasCount && space.availableSeats > 0 ? 'Chọn chỗ' : 'Xem chi tiết'}
          </button>
        </div>
      </div>
    </article>
  );
}
