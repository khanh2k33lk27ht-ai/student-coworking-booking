export default function ModulePage({ title, owner, description }) {
  return <main className="module-page">
    <p className="owner">Phụ trách: {owner}</p>
    <h1>{title}</h1><p>{description}</p>
    <div className="empty">Chưa triển khai. Thành viên phụ trách thay thế trang này bằng màn hình của module, theo WBS và API contract.</div>
  </main>;
}
