# Quản lý đơn – TV5

Lịch cá nhân, hủy, duyệt và từ chối. Router đang trả HTTP 501 cho các nghiệp vụ chưa cài đặt. Thêm controller, repository và test khi triển khai. Bảo vệ API theo role/owner trên backend trước khi mở chức năng thật.

API nháp:
- `GET /api/v1/me/bookings`
- `GET /api/v1/me/bookings/:id`
- `POST /api/v1/me/bookings/:id/cancel`
- `GET /api/v1/admin/bookings`
- `POST /api/v1/admin/bookings/:id/approve`
- `POST /api/v1/admin/bookings/:id/reject`
