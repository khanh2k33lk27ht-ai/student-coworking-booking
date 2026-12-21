export default function SpaceCard({ space, selected, onSelect }) {
  return (
    <button
      type="button"
      className={`disc-space-card${selected ? ' selected' : ''}`}
      onClick={() => onSelect(space.id)}
      aria-pressed={selected}
    >
      <div className="disc-space-top">
        <span className="disc-space-name">{space.name}</span>
        <span className="ss-badge ss-badge-primary">
          {space.opensAt} – {space.closesAt}
        </span>
      </div>
      <div className="disc-space-meta">{space.location}</div>
      {space.amenities?.length > 0 && (
        <div className="disc-tags" aria-label="Tiện ích">
          {space.amenities.map((amenity) => (
            <span key={amenity.id} className="disc-tag">
              {amenity.name}
            </span>
          ))}
        </div>
      )}
    </button>
  );
}
