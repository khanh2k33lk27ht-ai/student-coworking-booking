import { useLocation } from 'react-router-dom';
import AdminMaintenance from './AdminMaintenance.jsx';
import AdminViolations from './AdminViolations.jsx';
import StudentViolations from './StudentViolations.jsx';
import './operations.css';

/** TV7 — Bảo trì / vi phạm. Một Page dùng cho 3 route trong app/routes.jsx, chọn màn theo đường dẫn. */
const SCREENS = {
  '/student/violations': StudentViolations,
  '/admin/maintenance': AdminMaintenance,
  '/admin/violations': AdminViolations,
};

export default function Page() {
  const { pathname } = useLocation();
  const Screen = SCREENS[pathname] || AdminMaintenance;
  return <Screen />;
}
