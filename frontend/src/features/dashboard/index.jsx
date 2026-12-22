import { useEffect, useState } from 'react';
import { CONFIG } from '../../../../contracts/domain.js';
import { request } from '../../services/api.js';
import Report from './Report.jsx';
import './dashboard.css';

async function listSpaces(signal) {
  const spaces = [];
  for (let page = 1; ; page++) {
    const { data, meta } = await request('adminListSpaces', {
      query: { page, limit: CONFIG.MAX_PAGE_LIMIT }, signal
    });
    spaces.push(...data);
    if (!data.length || meta.page * meta.limit >= meta.total) return spaces;
  }
}

const loadStats = async (signal, query) => (await request('getStats', { query, signal })).data;

function useResource(load, params) {
  const [result, setResult] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    load(signal, params).then(data => {
      if (!signal.aborted) setResult({ params, data });
    }).catch(error => {
      if (!signal.aborted) setResult({ params, error });
    });
    return () => controller.abort();
  }, [load, params]);
  return result.params === params ? result : {};
}

function message(error) {
  switch (error.status) {
    case 401: return 'Vui lòng đăng nhập để xem thống kê.';
    case 403: return 'Chỉ quản trị viên có quyền xem thống kê.';
    case 400: return 'Bộ lọc không hợp lệ. Vui lòng kiểm tra ngày và không gian.';
    case 404: return 'Không tìm thấy không gian học. Hãy chọn lại bộ lọc.';
    case 501: return error.code === 'AUTH_NOT_IMPLEMENTED'
      ? 'Chức năng xác thực chưa sẵn sàng.' : 'Chức năng này chưa được triển khai.';
    default: return !error.status || error.status === 502 || error.status === 503
      ? 'Không thể kết nối đến máy chủ.' : 'Máy chủ chưa thể xử lý yêu cầu.';
  }
}

const blank = { from: '', to: '', spaceId: '' };

export default function DashboardPage() {
  const [query, setQuery] = useState({});
  const [draft, setDraft] = useState(null);
  const [invalid, setInvalid] = useState('');
  const [revision, setRevision] = useState(0);
  const { data, error } = useResource(loadStats, query);
  const spaces = useResource(listSpaces, revision);
  const fields = draft ?? (data ? { ...blank, from: data.from, to: data.to } : blank);
  const loading = !data && !error;

  function change(event) {
    setDraft({ ...fields, [event.target.name]: event.target.value });
    setInvalid('');
  }

  function apply(event) {
    event.preventDefault();
    const { from, to, spaceId } = fields;
    if (!from || !to || from > to || Date.parse(to) - Date.parse(from) >= 31 * 86400000) {
      setInvalid('Chọn đủ ngày bắt đầu và kết thúc theo thứ tự, tối đa 31 ngày.');
      return;
    }
    if (loading && query.from === from && query.to === to && query.spaceId === (Number(spaceId) || undefined)) return;
    setInvalid('');
    setDraft(fields);
    setQuery({ from, to, ...(spaceId && { spaceId: Number(spaceId) }) });
  }

  function reset() {
    setDraft(null);
    setInvalid('');
    setQuery({});
    if (spaces.error) setRevision(n => n + 1);
  }

  return <main className="dashboard">
    <div className="db-title">
      <h1>Tổng quan đặt chỗ</h1>
      <span>Giờ Việt Nam · UTC+7</span>
    </div>
    <form className="db-card db-filters" onSubmit={apply}>
      <label>Từ ngày<input type="date" name="from" value={fields.from} onChange={change} /></label>
      <label>Đến ngày<input type="date" name="to" value={fields.to} onChange={change} /></label>
      <label>Không gian học
        <select name="spaceId" value={fields.spaceId} onChange={change} disabled={!spaces.data?.length}>
          <option value="">{!spaces.data && !spaces.error ? 'Đang tải…' : 'Tất cả không gian'}</option>
          {spaces.data?.map(space => <option key={space.id} value={space.id}>
            {space.name}{space.isActive ? '' : ' (đã ngừng hoạt động)'}
          </option>)}
        </select>
      </label>
      <button type="submit" disabled={loading && draft === null}>Áp dụng</button>
      <button className="db-secondary" type="button" onClick={reset}>Đặt lại</button>
      {invalid && <div className="db-warning" role="alert">{invalid}</div>}
      {spaces.error && !error && <div className="db-warning" role="alert">
        Không tải được danh sách không gian. {message(spaces.error)}{' '}
        <button type="button" className="db-link" onClick={() => setRevision(n => n + 1)}>Tải lại danh sách</button>
      </div>}
    </form>
    <div aria-busy={loading}>
      {loading && <div className="db-card db-feedback" role="status">Đang tải thống kê…</div>}
      {error && <div className="db-card db-feedback" role="alert">
        <h2>Không thể tải thống kê</h2>
        <p>{message(error)}</p>
        {error.status === 401 ? <a href="/auth">Đăng nhập</a> :
          error.status !== 403 && <button type="button" onClick={() => {
            setQuery({ ...query });
            if (spaces.error) setRevision(n => n + 1);
          }}>Thử lại</button>}
      </div>}
      {data && <Report stats={data} options={spaces.data} />}
    </div>
  </main>;
}
