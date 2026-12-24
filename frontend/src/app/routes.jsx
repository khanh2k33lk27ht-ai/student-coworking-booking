// TV3 quản lý registry UI; các TV sở hữu feature riêng.
import WaitlistPage from '../features/waitlist/index.jsx';
import AccountsPage from '../features/accounts/index.jsx';
import ResourcesPage from '../features/resources/index.jsx';
import DiscoveryPage from '../features/discovery/index.jsx';
import BookingPage from '../features/booking/index.jsx';
import BookingManagementPage from '../features/booking-management/index.jsx';
import CheckInOutPage from '../features/check-in-out/index.jsx';
import OperationsPage from '../features/operations/index.jsx';
import DashboardPage from '../features/dashboard/index.jsx';

export const pages = [
  { path: '/auth', label: 'Đăng nhập / đăng ký', shortTitle: 'Tài khoản', group: 'Chung', roles: ['PUBLIC'], screenGroup: '01', owner: 'TV1', Page: AccountsPage },
  { path: '/student/profile', label: 'Hồ sơ', shortTitle: 'Hồ sơ cá nhân', group: 'Sinh viên', roles: ['STUDENT', 'ADMIN'], screenGroup: '02', owner: 'TV1', Page: AccountsPage },
  { path: '/student/discovery', label: 'Tìm chỗ học', shortTitle: 'Tìm chỗ học', group: 'Sinh viên', roles: ['STUDENT'], screenGroup: '03–04', owner: 'TV3', Page: DiscoveryPage },
  { path: '/student/booking', label: 'Đặt chỗ', shortTitle: 'Đặt chỗ', group: 'Sinh viên', roles: ['STUDENT'], screenGroup: '04', owner: 'TV4', Page: BookingPage },
  { path: '/student/bookings', label: 'Đơn của tôi', shortTitle: 'Đơn đặt chỗ', group: 'Sinh viên', roles: ['STUDENT'], screenGroup: '05', owner: 'TV5', Page: BookingManagementPage },
  { path: '/student/waitlists', label: 'Danh sách chờ', shortTitle: 'Danh sách chờ', group: 'Sinh viên', roles: ['STUDENT'], owner: 'NV02', Page: WaitlistPage },
  { path: '/student/violations', label: 'Báo vi phạm', shortTitle: 'Báo vi phạm', group: 'Sinh viên', roles: ['STUDENT'], screenGroup: '05', owner: 'TV7', Page: OperationsPage },
  { path: '/admin/users', label: 'Tài khoản', shortTitle: 'Quản lý tài khoản', group: 'Quản trị', roles: ['ADMIN'], screenGroup: '06', owner: 'TV1', Page: AccountsPage },
  { path: '/admin/resources', label: 'Tài nguyên', shortTitle: 'Tài nguyên', group: 'Quản trị', roles: ['ADMIN'], screenGroup: '07', owner: 'TV2', Page: ResourcesPage },
  { path: '/admin/bookings', label: 'Quản lý đơn', shortTitle: 'Quản lý đơn', group: 'Quản trị', roles: ['ADMIN'], screenGroup: '08', owner: 'TV5', Page: BookingManagementPage },
  { path: '/admin/waitlists', label: 'Danh sách chờ', shortTitle: 'Theo dõi hàng chờ', group: 'Quản trị', roles: ['ADMIN'], owner: 'NV02', Page: WaitlistPage },
  { path: '/admin/check-in-out', label: 'Check-in/out', shortTitle: 'Nhận và trả chỗ', group: 'Quản trị', roles: ['ADMIN'], screenGroup: '08', owner: 'TV6', Page: CheckInOutPage },
  { path: '/admin/maintenance', label: 'Bảo trì', shortTitle: 'Bảo trì ghế', group: 'Quản trị', roles: ['ADMIN'], screenGroup: '09', owner: 'TV7', Page: OperationsPage },
  { path: '/admin/violations', label: 'Xử lý vi phạm', shortTitle: 'Xử lý vi phạm', group: 'Quản trị', roles: ['ADMIN'], screenGroup: '09', owner: 'TV7', Page: OperationsPage },
  { path: '/admin/dashboard', label: 'Tổng quan', shortTitle: 'Thống kê', group: 'Quản trị', roles: ['ADMIN'], screenGroup: '10', owner: 'TV8', Page: DashboardPage },
];

export function getHomePathForRole(role) {
  if (role === 'ADMIN') return '/admin/dashboard';
  if (role === 'STUDENT') return '/student/discovery';
  return '/auth';
}

export function getPageMeta(pathname) {
  return pages.find((p) => p.path === pathname) || null;
}
