// TV3 quản lý registry route; các TV gửi PR thêm route khi cần.
import AuthPage from '../features/auth/index.jsx';
import UsersPage from '../features/users/index.jsx';
import ResourcesPage from '../features/resources/index.jsx';
import DiscoveryPage from '../features/discovery/index.jsx';
import BookingPage from '../features/booking/index.jsx';
import BookingManagementPage from '../features/booking-management/index.jsx';
import CheckInOutPage from '../features/check-in-out/index.jsx';
import MaintenancePage from '../features/maintenance/index.jsx';
import ViolationsPage from '../features/violations/index.jsx';
import DashboardPage from '../features/dashboard/index.jsx';
export const pages = [
  { path: "/auth", label: "Đăng nhập / đăng ký", group: "Chung", Page: AuthPage },
  { path: "/student/profile", label: "Hồ sơ", group: "Sinh viên", Page: UsersPage },
  { path: "/student/discovery", label: "Tìm chỗ học", group: "Sinh viên", Page: DiscoveryPage },
  { path: "/student/booking", label: "Đặt chỗ", group: "Sinh viên", Page: BookingPage },
  { path: "/student/bookings", label: "Đơn của tôi", group: "Sinh viên", Page: BookingManagementPage },
  { path: "/student/violations", label: "Báo vi phạm", group: "Sinh viên", Page: ViolationsPage },
  { path: "/admin/users", label: "Tài khoản", group: "Quản trị", Page: UsersPage },
  { path: "/admin/resources", label: "Tài nguyên", group: "Quản trị", Page: ResourcesPage },
  { path: "/admin/bookings", label: "Quản lý đơn", group: "Quản trị", Page: BookingManagementPage },
  { path: "/admin/check-in-out", label: "Check-in/out", group: "Quản trị", Page: CheckInOutPage },
  { path: "/admin/maintenance", label: "Bảo trì", group: "Quản trị", Page: MaintenancePage },
  { path: "/admin/violations", label: "Xử lý vi phạm", group: "Quản trị", Page: ViolationsPage },
  { path: "/admin/dashboard", label: "Tổng quan", group: "Quản trị", Page: DashboardPage },
];
