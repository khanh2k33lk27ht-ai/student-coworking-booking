import { useMemo, useState } from 'react';
import {
  LAYOUTS,
  SEAT_TONES,
  aisleAfter,
  countTones,
  groupDesks,
  layoutOf,
  podColumns,
  seatLabel,
  seatTone,
  splitSides,
  windowRows,
} from './layouts.js';
import './seat-map.css';

/**
 * Reusable seat map. `seats` is the availability response (seatId, seatCode, deskId, deskCode,
 * available, reason); `layoutType` picks how desks are drawn. Selecting a seat only changes
 * local UI state: availability changes only after a booking succeeds and the map is reloaded.
 */
export default function SeatMap({ layoutType, seats = [], selectedSeatId = null, onSelect, roomName }) {
  const desks = useMemo(() => groupDesks(seats), [seats]);
  const counts = useMemo(() => countTones(seats), [seats]);
  const [zoom, setZoom] = useState(1);
  const layout = layoutOf(layoutType);
  const Renderer = RENDERERS[layout];
  const seatProps = { selectedSeatId, onSelect };

  return (
    <div className="sm" data-layout={layout}>
      <div className="sm-toolbar">
        <div className="sm-layout-name">
          <strong>Sơ đồ: {LAYOUTS[layout].label}</strong>
          <span>{LAYOUTS[layout].hint}</span>
        </div>
        <div className="sm-zoom" role="group" aria-label="Thu phóng sơ đồ">
          <button type="button" onClick={() => setZoom((z) => Math.max(0.7, +(z - 0.15).toFixed(2)))} disabled={zoom <= 0.7} aria-label="Thu nhỏ">−</button>
          <button type="button" onClick={() => setZoom(1)} aria-label="Kích thước mặc định">{Math.round(zoom * 100)}%</button>
          <button type="button" onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.15).toFixed(2)))} disabled={zoom >= 1.6} aria-label="Phóng to">+</button>
        </div>
      </div>

      <div className="sm-viewport" tabIndex={0} aria-label={`Sơ đồ chỗ ngồi ${roomName || ''}. Cuộn để xem toàn bộ.`}>
        <div className={`sm-room sm-${layout.toLowerCase()}`} style={{ '--sm-zoom': zoom }} role="group" aria-label="Bàn và ghế">
          <Renderer desks={desks} seatProps={seatProps} />
        </div>
      </div>

      <SeatLegend counts={counts} />
    </div>
  );
}

export function SeatLegend({ counts }) {
  const items = ['free', 'selected', 'booked', 'maintenance', 'mine', 'off'];
  return (
    <ul className="sm-legend" aria-label="Chú thích trạng thái ghế">
      {items.map((tone) => (
        <li key={tone} className={tone === 'mine' && !counts?.mine ? 'is-dim' : ''}>
          <span className={`sm-swatch is-${tone}`} aria-hidden="true">{SEAT_TONES[tone].glyph}</span>
          {SEAT_TONES[tone].label}
          {counts && tone !== 'selected' && <span className="sm-legend-count">{counts[tone]}</span>}
        </li>
      ))}
    </ul>
  );
}

function Seat({ seat, deskCode, selectedSeatId, onSelect, variant = '' }) {
  const selected = seat.seatId === selectedSeatId;
  const tone = seatTone(seat, selected);
  const meta = SEAT_TONES[tone];
  const description = `Ghế ${seat.seatCode}, bàn ${deskCode}: ${meta.label}`;
  return (
    <button
      type="button"
      className={`sm-seat is-${tone}${variant ? ' sm-seat-' + variant : ''}`}
      disabled={!seat.available}
      aria-pressed={seat.available ? selected : undefined}
      aria-label={description}
      title={description}
      data-seat-id={seat.seatId}
      onClick={() => onSelect?.(selected ? null : seat.seatId)}
    >
      <span className="sm-seat-code">{seatLabel(seat.seatCode, deskCode)}</span>
      {meta.glyph && <span className="sm-seat-glyph" aria-hidden="true">{meta.glyph}</span>}
    </button>
  );
}

function SeatRow({ seats, desk, seatProps, variant, withAisle = false }) {
  const aisle = withAisle ? aisleAfter(seats.length) : -1;
  return seats.map((seat, i) => (
    <SeatSlot key={seat.seatId} aisleBefore={i === aisle}>
      <Seat seat={seat} deskCode={desk.deskCode} variant={variant} {...seatProps} />
    </SeatSlot>
  ));
}

function SeatSlot({ aisleBefore, children }) {
  return (
    <>
      {aisleBefore && <span className="sm-aisle-gap" aria-hidden="true" />}
      {children}
    </>
  );
}

const Aisle = ({ label = 'Lối đi', vertical = false }) => (
  <div className={`sm-aisle${vertical ? ' is-vertical' : ''}`} aria-hidden="true"><span>{label}</span></div>
);

function StandardLayout({ desks, seatProps }) {
  return desks.map((desk) => (
    <div key={desk.deskId} className="sm-std-row">
      <span className="sm-desk-tag">Bàn {desk.deskCode}</span>
      <div className="sm-std-table">
        <SeatRow seats={desk.seats} desk={desk} seatProps={seatProps} />
      </div>
    </div>
  ));
}

function IndividualRowsLayout({ desks, seatProps }) {
  return (
    <>
      <div className="sm-front" aria-hidden="true">Phía trước phòng</div>
      {desks.map((desk) => {
        const aisle = aisleAfter(desk.seats.length);
        return (
          <div key={desk.deskId} className="sm-row">
            <span className="sm-row-tag">Hàng {desk.deskCode}</span>
            <div className="sm-row-seats">
              {desk.seats.map((seat, i) => (
                <SeatSlot key={seat.seatId} aisleBefore={i === aisle}>
                  <div className="sm-carrel">
                    <span className="sm-carrel-desk" aria-hidden="true" />
                    <Seat seat={seat} deskCode={desk.deskCode} {...seatProps} />
                  </div>
                </SeatSlot>
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
}

function TeamClustersLayout({ desks, seatProps }) {
  return (
    <div className="sm-clusters">
      {desks.map((desk) => {
        const [top, bottom] = splitSides(desk.seats);
        return (
          <div key={desk.deskId} className="sm-cluster">
            <div className="sm-side"><SeatRow seats={top} desk={desk} seatProps={seatProps} /></div>
            <div className="sm-table"><span>Bàn {desk.deskCode}</span><small>{desk.seats.length} ghế</small></div>
            <div className="sm-side"><SeatRow seats={bottom} desk={desk} seatProps={seatProps} /></div>
          </div>
        );
      })}
    </div>
  );
}

function LongTablesLayout({ desks, seatProps }) {
  return desks.map((desk, index) => {
    const [top, bottom] = splitSides(desk.seats);
    return (
      <div key={desk.deskId} className="sm-long-wrap">
        {index > 0 && <Aisle />}
        <div className="sm-long">
          <div className="sm-side"><SeatRow seats={top} desk={desk} seatProps={seatProps} /></div>
          <div className="sm-table sm-table-long"><span>Bàn dài {desk.deskCode}</span></div>
          <div className="sm-side"><SeatRow seats={bottom} desk={desk} seatProps={seatProps} /></div>
        </div>
      </div>
    );
  });
}

function ComputerLabLayout({ desks, seatProps }) {
  return (
    <>
      <div className="sm-front" aria-hidden="true">Màn chiếu · Bàn hướng dẫn</div>
      {desks.map((desk) => {
        const aisle = aisleAfter(desk.seats.length);
        return (
          <div key={desk.deskId} className="sm-row">
            <span className="sm-row-tag">Dãy {desk.deskCode}</span>
            <div className="sm-row-seats">
              {desk.seats.map((seat, i) => (
                <SeatSlot key={seat.seatId} aisleBefore={i === aisle}>
                  <div className="sm-station">
                    <span className="sm-monitor" aria-hidden="true"><span /></span>
                    <Seat seat={seat} deskCode={desk.deskCode} {...seatProps} />
                  </div>
                </SeatSlot>
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
}

function WindowLoungeLayout({ desks, seatProps }) {
  const [near, far] = windowRows(desks);
  const block = (group, seatsFirst) => group.map((desk) => (
    <div key={desk.deskId} className={`sm-window-desk${seatsFirst ? ' is-flipped' : ''}`}>
      <div className="sm-table sm-table-long sm-table-thin"><span>Bàn {desk.deskCode}</span></div>
      <div className="sm-side"><SeatRow seats={desk.seats} desk={desk} seatProps={seatProps} /></div>
    </div>
  ));
  return (
    <>
      <div className="sm-window" aria-hidden="true"><span>Cửa sổ</span></div>
      {block(near, false)}
      <Aisle label="Lối đi trung tâm" />
      {block(far, true)}
      {far.length > 0 && <div className="sm-window" aria-hidden="true"><span>Cửa sổ</span></div>}
    </>
  );
}

function FocusPodsLayout({ desks, seatProps }) {
  const pods = desks.flatMap((desk) => desk.seats.map((seat) => ({ seat, desk })));
  return (
    <div className="sm-pods" style={{ '--sm-pod-cols': podColumns(pods.length) }}>
      {pods.map(({ seat, desk }) => (
        <div key={seat.seatId} className={`sm-pod is-${seatTone(seat, seat.seatId === seatProps.selectedSeatId)}`}>
          <span className="sm-pod-desk" aria-hidden="true" />
          <Seat seat={seat} deskCode={desk.deskCode} variant="pod" {...seatProps} />
        </div>
      ))}
    </div>
  );
}

const RENDERERS = {
  STANDARD: StandardLayout,
  INDIVIDUAL_ROWS: IndividualRowsLayout,
  TEAM_CLUSTERS: TeamClustersLayout,
  LONG_TABLES: LongTablesLayout,
  COMPUTER_LAB: ComputerLabLayout,
  WINDOW_LOUNGE: WindowLoungeLayout,
  FOCUS_PODS: FocusPodsLayout,
};
