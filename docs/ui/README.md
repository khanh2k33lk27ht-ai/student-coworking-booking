# UI/UX & Shared Shell — TV3

Một ứng dụng React duy nhất (`frontend/`) gồm 2 khu vực **Sinh viên** và **Quản trị**, ánh xạ đúng **10 nhóm UI** / **13 route** theo WBS.

## 1. Quy ước kiến trúc dùng chung

| Tệp | Trách nhiệm |
|---|---|
| `frontend/src/app/routes.jsx` | Registry duy nhất cho 13 route (`path`, `label`, `shortTitle`, `group`, `roles`, `screenGroup`, `owner`, `Page`) và helper `getHomePathForRole(role)`. |
| `frontend/src/app/App.jsx` | Bọc `<AuthProvider>` và gắn `<RouteGuard roles={roles}>` cho từng route. Không tạo shell thứ hai. |
| `frontend/src/layouts/AppLayout.jsx` | Shell thống nhất StudySpace (topbar navy + role pill + health indicator + đăng xuất + sidebar lọc theo vai trò + responsive mobile drawer). |
| `frontend/src/components/AuthContext.jsx` | Quản lý phiên dựa trên `GET /api/v1/me` (cookie HttpOnly do TV1 cấp). **Không lưu JWT trong `localStorage`**. Chỉ bật `dev_preview` khi chạy Vite DEV và backend trả `501 AUTH_NOT_IMPLEMENTED`; bản production build luôn fail-closed. |
| `frontend/src/components/RouteGuard.jsx` | Chặn truy cập chưa đăng nhập (redirect `/auth`), sai vai trò (màn 403), lỗi mạng/5xx (fail-closed có nút thử lại). |
| `frontend/src/components/UiPrimitives.jsx` | Bộ component dùng chung cho TV1–TV8: `PageHeader`, `Alert`, `Badge`, `LoadingState`, `EmptyState`, `ErrorState`, `Field`, `Pagination`, `Tabs`, `Modal`. |
| `frontend/src/services/api.js` | Client chuẩn gọi `request(operationId, { path, query, body, signal })`, bổ sung `getErrorMessage(err)` và hook `setUnauthorizedHandler(fn)`. |
| `frontend/src/styles/global.css` | Biến CSS token (`--ss-*`) và class dùng chung. Tương thích với `.cio` (TV6), `.ops` (TV7) và `ModulePage` của các module chưa triển khai. |

### Quy ước cho các TV khác
1. **Gọi API:** luôn dùng `request(operationId, { path, query, body, signal })`, không hardcode URL `/api/v1/...`.
2. **Scoped CSS:** đặt stylesheet riêng trong `frontend/src/features/<module>/` và prefix toàn bộ selector (ví dụ `.disc`, `.cio`, `.ops`).
3. **Bàn giao TV3 → TV4:** khi sinh viên chọn ghế ở `/student/discovery` và bấm **Tiếp tục →**, TV3 điều hướng sang:
   `/student/booking?seatId=<id>&slotId=<id>&date=<YYYY-MM-DD>&spaceId=<id>`
   kèm `location.state` chứa `{ seatId, seatCode, deskId, deskCode, slotId, startLocal, endLocal, startAt, endAt, date, spaceId, spaceName, location }`.
   - Khi TV4 gặp xung đột `409` (`SEAT_UNAVAILABLE` / `MAINTENANCE_BLOCKED` / `STUDENT_SLOT_CONFLICT`), điều hướng ngược về `/student/discovery?spaceId=<id>&slotId=<id>&date=<YYYY-MM-DD>&conflict=1` (hoặc `state: { conflictMessage }`) để TV3 hiển thị cảnh báo và tải lại sơ đồ ghế.
4. **Danh mục 10 nhóm UI ↔ 13 route:**

| Nhóm | Route | Màn hình | Owner |
|---|---|---|---|
| 01 | `/auth` | Đăng nhập / đăng ký | TV1 |
| 02 | `/student/profile` | Hồ sơ cá nhân & đổi mật khẩu | TV1 |
| 03 | `/student/discovery` | Danh sách & bộ lọc không gian | TV3 |
| 04 | `/student/discovery` + `/student/booking` | Chi tiết, lưới ghế & xác nhận đặt | TV3 → TV4 |
| 05 | `/student/bookings`, `/student/violations` | Đơn cá nhân & báo vi phạm | TV5, TV7 |
| 06 | `/admin/users` | Quản lý tài khoản | TV1 |
| 07 | `/admin/resources` | Quản lý tài nguyên | TV2 |
| 08 | `/admin/bookings`, `/admin/check-in-out` | Quản lý đơn & check-in/out | TV5, TV6 |
| 09 | `/admin/maintenance`, `/admin/violations` | Bảo trì & xử lý vi phạm | TV7 |
| 10 | `/admin/dashboard` | Tổng quan thống kê | TV8 |

## 2. Design tokens tóm tắt
- **Topbar Navy:** `--ss-navy: #102a43`
- **Primary Action:** `--ss-primary: #1e4fa5`
- **Nền / Card / Viền:** `--ss-bg: #f3f6fb`, `--ss-surface: #ffffff`, `--ss-border: #dce3ee`
- **Trạng thái ghế:** `AVAILABLE` (xanh lá `#ecfdf5`/`#34d399`), `Đang chọn` (`#1e4fa5`), `BOOKED` (xám `#e2e8f0`), `MAINTENANCE` (vàng `#fff5e0`/`#f59e0b`), `STUDENT_SLOT_CONFLICT` (đỏ nhạt `#fef2f2`/`#fca5a5`), `PAST`/`INACTIVE` (xám mờ/viền đứt).

## 3. Tài sản thiết kế
- **10 nhóm Wireframe SVG:** [wireframes/README.md](wireframes/README.md)
- **2 Prototype bấm được (HTML tĩnh, dữ liệu minh họa):**
  - [Luồng 1 — Sinh viên đặt chỗ](prototypes/flow-1-student-booking.html)
  - [Luồng 2 — Quản trị viên vận hành](prototypes/flow-2-admin-operations.html)
- **Ảnh chụp UI thật:** [screenshots/](screenshots/) (ghi rõ trạng thái live dev vs dữ liệu minh họa kiểm thử bố cục trong `docs/modules/tv3.md`).
