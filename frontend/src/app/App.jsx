import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '../components/AuthContext.jsx';
import RouteGuard from '../components/RouteGuard.jsx';
import AppLayout from '../layouts/AppLayout.jsx';
import { getHomePathForRole, pages } from './routes.jsx';

function HomeRedirect() {
  const { status, user } = useAuth();
  if (status === 'loading') return null;
  if (status === 'authenticated') return <Navigate to={getHomePathForRole(user?.role)} replace />;
  return <Navigate to="/student/discovery" replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/" element={<HomeRedirect />} />
          {pages.map(({ path, roles, Page }) => (
            <Route
              key={path}
              path={path}
              element={
                <RouteGuard roles={roles}>
                  <Page />
                </RouteGuard>
              }
            />
          ))}
          <Route
            path="*"
            element={
              <main className="ss-page">
                <section className="ss-card ss-state">
                  <p className="ss-eyebrow">404</p>
                  <h1>Không tìm thấy trang</h1>
                  <p className="ss-muted">Đường dẫn bạn truy cập không tồn tại trong hệ thống.</p>
                  <div className="ss-actions">
                    <Link className="ss-btn ss-btn-primary" to="/">
                      Quay về trang chủ
                    </Link>
                  </div>
                </section>
              </main>
            }
          />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
