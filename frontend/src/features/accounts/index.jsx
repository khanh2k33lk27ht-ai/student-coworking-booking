import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { request } from '../../services/api.js';
import { ROLE } from '../../../../contracts/domain.js';
import Users from './Users.jsx';
import './accounts.css';

function Feedback({ error, notice }) {
  if (error) return <p role="alert" className="ac-error">
    {error.status ? error.message : 'Không thể kết nối máy chủ. Vui lòng thử lại.'}
    {error.status === 401 && error.code !== 'INVALID_CREDENTIALS' && <> <a href="/auth">Đăng nhập lại</a></>}
  </p>;
  return notice ? <p role="status" className="ac-notice">{notice}</p> : null;
}

function Password({ name, label, autoComplete }) {
  return <label>{label}
    <input type="password" name={name} autoComplete={autoComplete} minLength={8} maxLength={72} required />
  </label>;
}

function Name({ value = '' }) {
  return <label>Họ và tên
    <input name="fullName" autoComplete="name" defaultValue={value} maxLength={120} required pattern=".*\S.*" />
  </label>;
}

function Auth() {
  const { state, search } = useLocation();
  const [signup, setSignup] = useState(false);
  const [email, setEmail] = useState('');
  const [notice, setNotice] = useState(new URLSearchParams(search).has('changed') ? 'Đã đổi mật khẩu. Hãy đăng nhập lại.' : '');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const body = Object.fromEntries(new FormData(event.currentTarget));
    body.email = body.email.trim().toLowerCase();
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      if (signup) {
        const { data } = await request('register', { body });
        setEmail(data.email);
        setSignup(false);
        setNotice('Đã tạo tài khoản sinh viên. Hãy đăng nhập để tiếp tục.');
      } else {
        const { data } = await request('login', { body });
        const admin = data.role === ROLE.ADMIN;
        const from = state?.from;
        const allowed = typeof from === 'string' && (from.startsWith(admin ? '/admin/' : '/student/') || from === '/student/profile');
        // Remount TV3's shared session provider so it reads /me using the new HttpOnly cookie.
        window.location.replace(allowed ? from : admin ? '/admin/users' : '/student/discovery');
      }
    } catch (err) { setError(err); }
    finally { setBusy(false); }
  }

  return <section className="ac-card ac-login">
    <div className="ac-mark" aria-hidden="true">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
        <path d="M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14" />
      </svg>
    </div>
    <h1>{signup ? 'Tạo tài khoản sinh viên' : 'Đăng nhập StudySpace'}</h1>
    <p>{signup ? 'Dùng email của bạn để đăng ký chỗ học.' : 'Đăng nhập để đặt chỗ và theo dõi đơn của bạn.'}</p>
    <Feedback error={error} notice={notice} />
    <form onSubmit={submit} key={signup ? 'register' : 'login'}>
      {signup && <Name />}
      <label>Email
        <input type="email" name="email" value={email} onChange={e => setEmail(e.target.value)}
          maxLength={254} autoComplete="username" placeholder="ban@example.com" required />
      </label>
      <Password name="password" label="Mật khẩu" autoComplete={signup ? 'new-password' : 'current-password'} />
      {signup && <small>Mật khẩu gồm 8–72 ký tự.</small>}
      <button disabled={busy}>{busy ? 'Đang xử lý…' : signup ? 'Đăng ký' : 'Đăng nhập'}</button>
    </form>
    <div className="ac-switch">{signup ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'}{' '}
      <button className="ac-link" disabled={busy} onClick={() => {
        setSignup(!signup); setError(null); setNotice('');
      }}>{signup ? 'Đăng nhập' : 'Đăng ký'}</button>
    </div>
  </section>;
}

function Profile({ user, setUser }) {
  const [busy, setBusy] = useState('');
  const [feedback, setFeedback] = useState({});
  async function submit(event, operation) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const body = operation === 'logout' ? undefined : Object.fromEntries(new FormData(form));
    setBusy(operation);
    setFeedback({});
    try {
      const { data } = await request(operation, { body });
      if (operation === 'patchMe') {
        setUser(data);
        setFeedback({ operation, notice: 'Đã lưu họ tên.' });
      } else {
        form.reset();
        window.location.replace(operation === 'logout' ? '/auth' : '/auth?changed=1');
      }
    } catch (error) { setFeedback({ operation, error }); }
    finally { setBusy(''); }
  }
  return <>
    <div className="ac-heading">
      <h1>Hồ sơ cá nhân</h1>
      <form onSubmit={e => submit(e, 'logout')}><button className="ac-secondary" disabled={!!busy}>Đăng xuất</button></form>
    </div>
    {feedback.operation === 'logout' && <Feedback {...feedback} />}
    <div className="ac-panels">
      <section className="ac-card">
        <div className="ac-heading"><h2>Thông tin tài khoản</h2>
          <span className="ac-badge">{user.role === ROLE.ADMIN ? 'Quản trị viên' : 'Sinh viên'}</span>
        </div>
        <p>{user.email}</p>
        <form onSubmit={e => submit(e, 'patchMe')}>
          <Name key={user.fullName} value={user.fullName} />
          {feedback.operation === 'patchMe' && <Feedback {...feedback} />}
          <button disabled={!!busy}>Lưu thay đổi</button>
        </form>
      </section>
      <section className="ac-card">
        <h2>Đổi mật khẩu</h2>
        <p>Sau khi đổi mật khẩu, bạn cần đăng nhập lại trên mọi thiết bị.</p>
        <form onSubmit={e => submit(e, 'changePassword')}>
          <input type="hidden" name="email" autoComplete="username" value={user.email} disabled />
          <Password name="currentPassword" label="Mật khẩu hiện tại" autoComplete="current-password" />
          <Password name="newPassword" label="Mật khẩu mới (8–72 ký tự)" autoComplete="new-password" />
          {feedback.operation === 'changePassword' && <Feedback {...feedback} />}
          <button disabled={!!busy}>Đổi mật khẩu</button>
        </form>
      </section>
    </div>
  </>;
}

function PrivatePage({ admin }) {
  const [user, setUser] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    request('getMe', { signal: controller.signal }).then(({ data }) => setUser(data))
      .catch(err => { if (!controller.signal.aborted) setError(err); });
    return () => controller.abort();
  }, []);
  if (error) return <Feedback error={error} />;
  if (!user) return <p role="status">Đang tải tài khoản…</p>;
  if (admin && user.role !== ROLE.ADMIN) return <p role="alert">Chỉ quản trị viên được xem danh sách này. <Link to="/student/profile">Về hồ sơ</Link></p>;
  return admin ? <Users current={user} /> : <Profile user={user} setUser={setUser} />;
}

export default function AccountsPage() {
  const { pathname } = useLocation();
  return <main className="ac-page">
    {pathname === '/auth' ? <Auth /> : <PrivatePage key={pathname} admin={pathname === '/admin/users'} />}
  </main>;
}
