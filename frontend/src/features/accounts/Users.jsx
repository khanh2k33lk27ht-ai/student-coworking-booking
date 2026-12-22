import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ROLE } from '../../../../contracts/domain.js';
import { request } from '../../services/api.js';

export default function Users({ current }) {
  const [query, setQuery] = useState({ page: 1, limit: 10 });
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    setResult(null);
    request('adminListUsers', { query, signal: controller.signal }).then(response => {
      if (controller.signal.aborted) return;
      if (!response.data.length && query.page > 1) {
        setQuery({ ...query, page: query.page - 1 });
      } else setResult(response);
    }).catch(err => { if (!controller.signal.aborted) setError(err); });
    return () => controller.abort();
  }, [query]);

  async function toggle(user) {
    const prompt = user.isActive
      ? 'Khóa ' + user.email + '? Tất cả phiên đăng nhập của tài khoản này sẽ kết thúc.'
      : 'Mở khóa ' + user.email + '?';
    if (busy || !window.confirm(prompt)) return;
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      const { data } = await request('adminSetUserStatus', {
        path: { id: user.id }, body: { isActive: !user.isActive },
      });
      if (data.id === current.id && !data.isActive) return window.location.replace('/auth');
      setNotice((data.isActive ? 'Đã mở khóa ' : 'Đã khóa ') + data.email + '.');
      setQuery({ ...query });
    } catch (err) { setError(err); }
    finally { setBusy(false); }
  }

  function search(event) {
    event.preventDefault();
    const filters = Object.fromEntries(new FormData(event.currentTarget));
    setNotice('');
    setQuery({ ...filters, q: filters.q.trim(), page: 1, limit: query.limit });
  }
  const pages = result ? Math.ceil(result.meta.total / query.limit) : 0;
  return <>
    <div className="ac-heading"><h1>Quản lý tài khoản</h1><Link to="/student/profile">Hồ sơ của tôi</Link></div>
    <section className="ac-card">
      <form className="ac-filters" onSubmit={search}>
        <label>Tìm tài khoản<input name="q" type="search" maxLength={120} placeholder="Họ tên hoặc email" /></label>
        <label>Vai trò<select name="role">
          <option value="">Tất cả vai trò</option>
          <option value={ROLE.STUDENT}>Sinh viên</option><option value={ROLE.ADMIN}>Quản trị viên</option>
        </select></label>
        <label>Trạng thái<select name="isActive">
          <option value="">Tất cả trạng thái</option>
          <option value="true">Hoạt động</option><option value="false">Đã khóa</option>
        </select></label>
        <button disabled={busy}>Tìm kiếm</button>
      </form>
      {notice && <p role="status" className="ac-notice">{notice}</p>}
      {error && <p role="alert" className="ac-error">{error.status ? error.message : 'Không thể tải dữ liệu. Vui lòng thử lại.'}
        {error.status === 401 && <> <a href="/auth">Đăng nhập lại</a></>}</p>}
      {!result && !error && <p role="status">Đang tải danh sách…</p>}
      {result && (result.data.length ? <>
        <div className="ac-table"><table>
          <thead><tr><th>Tài khoản</th><th>Vai trò</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
          <tbody>{result.data.map(user => <tr key={user.id}>
            <td><strong>{user.fullName}{user.id === current.id && ' (Bạn)'}</strong><small>{user.email}</small></td>
            <td>{user.role === ROLE.ADMIN ? 'Quản trị viên' : 'Sinh viên'}</td>
            <td><span className={'ac-badge' + (user.isActive ? '' : ' ac-locked')}>{user.isActive ? 'Hoạt động' : 'Đã khóa'}</span></td>
            <td><button disabled={busy} className="ac-secondary" onClick={() => toggle(user)}>
              {user.isActive ? 'Khóa' : 'Mở khóa'}
            </button></td>
          </tr>)}</tbody>
        </table></div>
        <div className="ac-heading ac-pagination">
          <span>{result.meta.total} tài khoản · Trang {query.page}/{pages}</span>
          <div>
            <button className="ac-secondary" disabled={busy || query.page === 1} onClick={() => setQuery({ ...query, page: query.page - 1 })}>Trước</button>
            <button className="ac-secondary" disabled={busy || query.page >= pages} onClick={() => setQuery({ ...query, page: query.page + 1 })}>Sau</button>
          </div>
        </div>
      </> : <p>Không tìm thấy tài khoản phù hợp.</p>)}
    </section>
  </>;
}
