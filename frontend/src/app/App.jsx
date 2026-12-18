import { Navigate, Route, Routes } from 'react-router-dom';
import AppLayout from '../layouts/AppLayout.jsx';
import { pages } from './routes.jsx';
export default function App() {
  return <Routes><Route element={<AppLayout />}>
    <Route path="/" element={<Navigate to="/student/discovery" replace />} />
    {pages.map(({ path, Page }) => <Route key={path} path={path} element={<Page />} />)}
    <Route path="*" element={<main><h1>Không tìm thấy trang</h1></main>} />
  </Route></Routes>;
}
