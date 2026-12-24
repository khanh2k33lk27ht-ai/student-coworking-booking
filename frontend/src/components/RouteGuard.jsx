import { Link, Navigate, useLocation } from 'react-router-dom';
import { getHomePathForRole } from '../app/routes.jsx';
import { useAuth } from './AuthContext.jsx';
import { ErrorState, LoadingState } from './UiPrimitives.jsx';

/**
 * Shared route guard paired with TV1's cookie-based /me endpoint.
 * Strictly fails closed on 401/403/network errors and in production builds.
 * In Vite DEV mode only, 501 AUTH_NOT_IMPLEMENTED permits layout preview with an explicit warning banner.
 */
export default function RouteGuard({ roles = ['PUBLIC'], children }) {
  const location = useLocation();
  const { status, user, error, refreshAuth } = useAuth();

  if (roles.includes('PUBLIC')) return children;
  if (status === 'loading') {
    return (
      <main className="ss-page">
        <LoadingState label="Đang kiểm tra phiên đăng nhập…" />
      </main>
    );
  }
  if (status === 'dev_preview' && import.meta.env.DEV) {
    return children;
  }
  if (status === 'unauthenticated') {
    return <Navigate to="/auth" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  if (status === 'error') {
    return (
      <main className="ss-page">
        <ErrorState
          title="Không thể xác minh phiên đăng nhập"
          message={
            error?.status === 501
              ? 'Dịch vụ xác thực (/api/v1/me) chưa được triển khai (501). Vui lòng hoàn thành TV1 trước khi dùng bản build.'
              : error?.message || 'Không thể kết nối máy chủ. Vui lòng thử lại.'
          }
          code={error?.code}
          onRetry={refreshAuth}
        />
      </main>
    );
  }

  if (!user || !roles.includes(user.role)) {
    const homePath = getHomePathForRole(user?.role);
    return (
      <main className="ss-page">
        <section className="ss-card ss-state" role="alert">
          <p className="ss-eyebrow">403 · Không có quyền</p>
          <h1>Bạn không có quyền truy cập trang này</h1>
          <p className="ss-muted">
            Tài khoản hiện tại có vai trò <strong>{user?.role || 'không xác định'}</strong>. Hãy quay lại khu vực được phân quyền.
          </p>
          <div className="ss-actions">
            <Link className="ss-btn ss-btn-primary" to={homePath}>
              Về trang phù hợp
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return children;
}
