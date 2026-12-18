# Tài khoản – TV1

Hồ sơ và tài khoản quản trị. Router đang trả HTTP 501 cho các nghiệp vụ chưa cài đặt. Thêm controller, repository và test khi triển khai. Bảo vệ API theo role/owner trên backend trước khi mở chức năng thật.

API nháp:
- `GET /api/v1/me`
- `PATCH /api/v1/me`
- `PATCH /api/v1/me/password`
- `GET /api/v1/admin/users`
- `PATCH /api/v1/admin/users/:id/status`
