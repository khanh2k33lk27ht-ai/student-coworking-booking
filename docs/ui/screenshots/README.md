# Minh chứng ảnh chụp UI — TV3

> Phân tách rõ trạng thái **live** (chạy backend thật) và ảnh **kiểm tra bố cục / prototype tĩnh** — không dùng dữ liệu mô phỏng làm minh chứng Pass API/PostgreSQL thật.

| Tệp | Loại | Mô tả |
|---|---|---|
| [01-live-dev-501.png](01-live-dev-501.png) | **Live DEV (Express + Vite thật)** | Chạy thực `backend/src/server.js` và `vite` ở chế độ DEV: banner cảnh báo `501 NOT_IMPLEMENTED` trên `GET /api/v1/me`, chỉ báo `API sẵn sàng`, danh sách không gian hiển thị đúng lỗi `501 AUTH_NOT_IMPLEMENTED` (không dùng dữ liệu giả). |
| [02-discovery-student-layout.png](02-discovery-student-layout.png) | Kiểm tra bố cục (chặn phản hồi DTO qua CDP) | Kiểm tra giao diện `/student/discovery` với DTO hợp lệ OpenAPI (chọn không gian, lọc tiện ích, lưới ghế theo bàn: trống / đang chọn / đã giữ / bảo trì, thanh tóm tắt + `Tiếp tục →`). Đã kiểm `HANDOFF_URL=/student/booking?seatId=3&slotId=2&date=2026-12-22&spaceId=1`. |
| [03-admin-role-guard-403.png](03-admin-role-guard-403.png) | Kiểm tra RouteGuard (chặn `/me` ADMIN qua CDP) | Tài khoản vai trò `ADMIN` truy cập `/student/discovery` bị chặn `403`, menu chỉ hiển thị route được phân quyền và nút quay về trang phù hợp. |
| [04-prototype-flow1-student.png](04-prototype-flow1-student.png) | Prototype tĩnh | Ảnh chụp [Luồng 1 — Sinh viên đặt chỗ](../prototypes/flow-1-student-booking.html). |
| [05-prototype-flow2-admin.png](05-prototype-flow2-admin.png) | Prototype tĩnh | Ảnh chụp [Luồng 2 — Quản trị viên vận hành](../prototypes/flow-2-admin-operations.html). |
| [06-discovery-mobile.png](06-discovery-mobile.png) | Kiểm tra responsive `390×844` (CDP) | Giao diện `/student/discovery` trên màn hình điện thoại: topbar không tràn, menu thu gọn, form lọc và thẻ xếp dọc gọn. |
