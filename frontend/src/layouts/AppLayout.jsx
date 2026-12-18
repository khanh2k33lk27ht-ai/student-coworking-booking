import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { pages } from '../app/routes.jsx';
import { request } from '../services/api.js';
export default function AppLayout() {
  const [health, setHealth] = useState('Đang kiểm tra…');
  useEffect(() => {
    let active = true;
    request('health').then(() => { if (active) setHealth('Backend đang chạy'); })
      .catch(() => { if (active) setHealth('Backend chưa kết nối'); });
    return () => { active = false; };
  }, []);
  return <div className="shell">
    <aside><div className="brand">StudySpace <small>Nhóm 1</small></div>
      {['Chung','Sinh viên','Quản trị'].map(group => <section key={group}><h2>{group}</h2>{pages.filter(p => p.group === group).map(p => <NavLink key={p.path} to={p.path}>{p.label}</NavLink>)}</section>)}
    </aside>
    <div className="body"><header><strong>Repository starter</strong><span aria-live="polite">{health}</span></header>
      <div className="notice">Môi trường phát triển: menu xem trước module; chưa có xác thực hoặc chức năng thật.</div>
      <Outlet /></div>
  </div>;
}
