# Minh chứng ảnh chụp UI — TV3

> Phân tách rõ ảnh chụp **tích hợp thật trên PostgreSQL + Express + Vite** (`07`–`10`), ảnh **live DEV trước khi ghép TV1** (`01`), và ảnh **kiểm tra bố cục / prototype tĩnh** (`02`–`06`).

## 1. Ảnh chụp tích hợp thật (PostgreSQL 17.4 + Express + TV1/TV2/TV3/TV4/TV7 thật, không mock)

| Tệp | Ca kiểm thử | Mô tả |
|---|---|---|
| [07-real-db-student-discovery.png](07-real-db-student-discovery.png) | `TC-TV3-13`, `TC-TV3-14`, `TC-TV3-15` | Đăng nhập thật `student1@example.invalid` (cookie HttpOnly TV1) → `/student/discovery` tải dữ liệu thật từ PostgreSQL (`Không gian mẫu A`, `Phòng học B`), khung `09:00–10:00` ngày `25/12/2026`: `G01 Đã giữ` (đơn thật của `student2`), `G02 Bảo trì` (block thật TV7), `G03 Đang chọn`, không lộ thông tin sinh viên khác. |
| [08-real-db-booking-handoff-201.png](08-real-db-booking-handoff-201.png) | `TC-TV3-15` | Bấm **Tiếp tục →** từ TV3 chuyển sang TV4 (`/student/booking?seatId=3&slotId=2&date=2026-12-25&spaceId=1`) → xác nhận đặt thật qua `POST /api/v1/bookings` → nhận `201 Created`, mã đơn thật `BK-UTRXJK6TUA` (`PENDING`). |
| [09-real-db-409-conflict-return.png](09-real-db-409-conflict-return.png) | `TC-TV3-15` | Luồng tranh chấp thật `409 SEAT_UNAVAILABLE`: `student2` đặt `G03` (`10:00–11:00`) trước khi `student1` bấm xác nhận → TV4 báo `409` → bấm **Chọn lại chỗ** quay lại `/student/discovery?date=2026-12-25&spaceId=1&slotId=3` kèm cảnh báo `409` và sơ đồ ghế cập nhật thật (`G03 Đã giữ`, `G01`/`G02 Trống`). |
| [10-real-db-admin-guard-403.png](10-real-db-admin-guard-403.png) | `TC-TV3-12`, `TC-TV3-15` | Đăng xuất qua topbar → đăng nhập thật `admin@example.invalid` (`QT`) → truy cập `/student/discovery` bị `RouteGuard` chặn `403 · Không có quyền`, menu chỉ hiển thị các route được phân quyền. |

## 2. Ảnh lịch sử giai đoạn phát triển độc lập (trước khi TV1/TV2/TV4 merge `develop`)

| Tệp | Loại | Mô tả |
|---|---|---|
| [01-live-dev-501.png](01-live-dev-501.png) | Live DEV trước khi có TV1 | Trạng thái trước khi TV1 merge: banner cảnh báo DEV `501 NOT_IMPLEMENTED` trên `GET /api/v1/me` và lỗi `501 AUTH_NOT_IMPLEMENTED`. |
| [02-discovery-student-layout.png](02-discovery-student-layout.png) | Kiểm tra bố cục giai đoạn đầu (CDP) | Kiểm tra bố cục desktop giai đoạn đầu trước khi có DB thật. |
| [03-admin-role-guard-403.png](03-admin-role-guard-403.png) | Kiểm tra `RouteGuard` giai đoạn đầu (CDP) | Kiểm tra màn hình 403 giai đoạn đầu trước khi có TV1 thật. |
| [04-prototype-flow1-student.png](04-prototype-flow1-student.png) | Prototype tĩnh | Ảnh chụp [Luồng 1 — Sinh viên đặt chỗ](../prototypes/flow-1-student-booking.html). |
| [05-prototype-flow2-admin.png](05-prototype-flow2-admin.png) | Prototype tĩnh | Ảnh chụp [Luồng 2 — Quản trị viên vận hành](../prototypes/flow-2-admin-operations.html). |
| [06-discovery-mobile.png](06-discovery-mobile.png) | Kiểm tra responsive `390×844` (CDP) | Giao diện `/student/discovery` trên màn hình điện thoại: topbar không tràn, menu thu gọn, form lọc và thẻ xếp dọc gọn. |
