import { BOOKING_STATUS } from '../../../../contracts/domain.js';

const statusLabels = {
  HELD: ['Tạm giữ', '#64748b'],
  PENDING: ['Chờ duyệt', '#b26809'],
  CONFIRMED: ['Đã xác nhận', '#4165ca'],
  IN_USE: ['Đang sử dụng', '#10758c'],
  CANCELLED: ['Đã hủy', '#69798e'],
  REJECTED: ['Bị từ chối', '#b04473'],
  EXPIRED: ['Hết hạn', '#8153ad'],
  NO_SHOW: ['Vắng mặt', '#be4135'],
  COMPLETED: ['Hoàn thành', '#087963']
};

const icons = {
  total: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18M8 15h2m4 0h2',
  pending: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 7v5l3 2',
  active: 'M4 20v-7a2 2 0 0 1 4 0v2h8v-2a2 2 0 0 1 4 0v7M4 18h16M6 11V7q0-3 3-3h6q3 0 3 3v4',
  done: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M8 12l3 3 5-6',
  absent: 'M10 4a4 4 0 1 0 0 8 4 4 0 1 0 0-8M3 20q0-5 7-5l2 .2M16 14l6 6m0-6-6 6'
};

const number = value => value.toLocaleString('vi-VN');
const dateLabel = date => date.split('-').reverse().join('/');
const percent = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 1 });

function Metric({ label, value, icon, color }) {
  return <div className="db-card db-metric" style={{ '--accent': color }}>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" stroke="currentColor"
      fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={icons[icon]} />
    </svg>
    <span>{label}</span>
    <strong>{value}</strong>
  </div>;
}

function DailyChart({ daily }) {
  const peak = Math.max(1, ...daily.map(day => day.total));
  return <section className="db-card">
    <h2>Lượt đặt theo ngày</h2>
    <div className="db-chart" tabIndex={0} role="region" aria-label="Lượt đặt theo ngày">
      {daily.map(({ date, total }) => <div key={date} className="db-column"
        title={dateLabel(date) + ' · ' + number(total) + ' lượt'}>
        <b>{number(total)}</b>
        <div className={total === peak ? 'db-peak' : ''} style={{ height: 136 * total / peak }} />
        <time dateTime={date}>{dateLabel(date).slice(0, 5)}</time>
      </div>)}
    </div>
  </section>;
}

function SpaceList({ spaces, total }) {
  return <section className="db-card db-spaces">
    <h2>Lượt đặt theo không gian</h2>
    <ul>{spaces.map(space => <li key={space.spaceId}>
      <div><span>{space.spaceName}</span><b>{number(space.total)}</b></div>
      <div className="db-track"><div style={{ width: (space.total / total * 100) + '%' }} /></div>
    </li>)}</ul>
    <div><span>Tổng cộng</span><b>{number(total)}</b></div>
  </section>;
}

export default function Report({ stats, options }) {
  const { from, to, spaceId, total, byStatus, noShowRate, daily, spaces } = stats;
  const selected = spaceId === null ? 'Tất cả không gian' :
    spaces.find(s => s.spaceId === spaceId)?.spaceName ?? options?.find(s => s.id === spaceId)?.name;
  return <>
    <p className="db-range" role="status">
      {number(stats.seatSlots)} lượt ghế theo giờ ·
      {dateLabel(from)} – {dateLabel(to)} · {selected ?? ('Không gian #' + spaceId)}
    </p>
    <div className="db-kpis">
      <Metric label="Tổng lượt đặt" icon="total" color="#1e4fa5" value={number(total)} />
      <Metric label="Chờ duyệt" icon="pending" color={statusLabels.PENDING[1]} value={number(byStatus.PENDING)} />
      <Metric label="Đang sử dụng" icon="active" color={statusLabels.IN_USE[1]} value={number(byStatus.IN_USE)} />
      <Metric label="Hoàn thành" icon="done" color={statusLabels.COMPLETED[1]} value={number(byStatus.COMPLETED)} />
      <Metric label="Tỷ lệ vắng mặt" icon="absent" color={statusLabels.NO_SHOW[1]}
        value={noShowRate === null ? 'N/A' : percent.format(noShowRate)} />
    </div>
    {total === 0 ? <div className="db-card db-feedback" role="status">
      Không có lượt đặt nào trong phạm vi đã chọn.
    </div> : <div className="db-breakdown">
      <DailyChart daily={daily} />
      <SpaceList spaces={spaces} total={total} />
    </div>}
    <section className="db-card">
      <h2>Trạng thái đơn đặt chỗ</h2>
      <dl className="db-status">{Object.values(BOOKING_STATUS).map(key => {
        const [label, color] = statusLabels[key];
        return <div key={key}>
          <dt><span style={{ backgroundColor: color }} />{label}</dt>
          <dd>{number(byStatus[key])}</dd>
        </div>;
      })}</dl>
      <p className="db-note">Tỷ lệ vắng mặt tính trên các đơn vắng mặt, đang sử dụng và hoàn thành.
        N/A khi chưa có đơn thuộc ba trạng thái này.</p>
    </section>
  </>;
}
