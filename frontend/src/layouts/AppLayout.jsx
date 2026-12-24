import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { getPageMeta, pages } from '../app/routes.jsx';
import { useAuth } from '../components/AuthContext.jsx';
import { Alert } from '../components/UiPrimitives.jsx';
import { request } from '../services/api.js';

const GROUPS = ['Chung', 'Sinh viên', 'Quản trị'];

export default function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { status, user, error: authError, isAuthenticated, isDevPreview, logout } = useAuth();
  const [health, setHealth] = useState({ ok: null, label: 'Đang kiểm tra…' });
  const [navOpen, setNavOpen] = useState(false);

  const currentPage = getPageMeta(location.pathname);

  useEffect(() => {
    let active = true;
    request('health')
      .then(() => {
        if (active) setHealth({ ok: true, label: 'API sẵn sàng' });
      })
      .catch(() => {
        if (active) setHealth({ ok: false, label: 'API chưa kết nối' });
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setNavOpen(false);
  }, [location.pathname]);

  const visiblePages = useMemo(() => {
    if (isDevPreview) return pages;
    if (isAuthenticated && user?.role) {
      return pages.filter((p) => p.roles.includes('PUBLIC') || p.roles.includes(user.role));
    }
    return pages.filter((p) => p.roles.includes('PUBLIC'));
  }, [isAuthenticated, isDevPreview, user]);

  async function handleLogout() {
    await logout();
    navigate('/auth', { replace: true });
  }

  const roleBadge = isAuthenticated
    ? user?.role === 'ADMIN'
      ? { label: 'Quản trị viên', short: 'QT', cls: 'admin' }
      : { label: 'Sinh viên', short: 'SV', cls: 'student' }
    : null;

  return (
    <div className="ss-shell">
      <header className="ss-topbar">
        <div className="ss-topbar-left">
          <button
            type="button"
            className="ss-nav-toggle"
            aria-label="Mở hoặc đóng menu điều hướng"
            aria-expanded={navOpen}
            onClick={() => setNavOpen((v) => !v)}
          >
            ☰
          </button>
          <Link to="/" className="ss-brand">
            StudySpace
          </Link>
          <span className="ss-topbar-sep" aria-hidden="true">|</span>
          <span className="ss-topbar-section">{currentPage?.shortTitle || 'Nhóm 1'}</span>
        </div>

        <div className="ss-topbar-right">
          <span className={`ss-health ${health.ok === true ? 'is-ok' : health.ok === false ? 'is-down' : ''}`} aria-live="polite">
            <span className="ss-health-dot" aria-hidden="true" />
            <span className="ss-health-text">{health.label}</span>
          </span>

          {roleBadge ? (
            <div className="ss-user-bar">
              <Link to="/student/profile" className="ss-user-link" title={user.email}>
                <span className="ss-user-name">{user.fullName}</span>
                <span className={`ss-role-pill ${roleBadge.cls}`}>{roleBadge.short}</span>
              </Link>
              <button type="button" className="ss-topbar-btn" onClick={handleLogout}>
                Đăng xuất
              </button>
            </div>
          ) : (
            <Link to="/auth" className="ss-topbar-btn">
              Đăng nhập
            </Link>
          )}
        </div>
      </header>

      <div className="ss-workspace">
        <aside className={`ss-sidebar${navOpen ? ' is-open' : ''}`} aria-label="Điều hướng chính">
          {GROUPS.map((group) => {
            const items = visiblePages.filter((p) => p.group === group);
            if (!items.length) return null;
            return (
              <section key={group} className="ss-nav-group">
                <h2>{group}</h2>
                {items.map((p) => (
                  <NavLink key={p.path} to={p.path} className={({ isActive }) => (isActive ? 'active' : '')}>
                    {p.label}
                  </NavLink>
                ))}
              </section>
            );
          })}
          {status === 'unauthenticated' && (
            <p className="ss-sidebar-hint">Đăng nhập để xem đầy đủ chức năng sinh viên hoặc quản trị viên.</p>
          )}
        </aside>

        <div className="ss-content">
          {isDevPreview && (
            <div className="ss-banner-wrap">
              <Alert tone="warning" title="Chế độ xem trước phát triển (DEV)">
                Backend <code>GET /api/v1/me</code> đang trả <code>501 {authError?.code || 'NOT_IMPLEMENTED'}</code> (TV1 chưa hoàn tất).
                Menu hiển thị đủ 13 route để nhóm kiểm tra giao diện; bản build production sẽ khóa chặt phân quyền.
              </Alert>
            </div>
          )}
          <Outlet />
        </div>
      </div>
    </div>
  );
}
