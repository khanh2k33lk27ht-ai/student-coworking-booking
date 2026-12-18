# Bảo trì – TV7

Xem ảnh hưởng, chặn và gỡ khung giờ. Router đang trả HTTP 501 cho các nghiệp vụ chưa cài đặt. Thêm controller, repository và test khi triển khai. Bảo vệ API theo role/owner trên backend trước khi mở chức năng thật.

API nháp:
- `GET /api/v1/admin/maintenance`
- `GET /api/v1/admin/maintenance/impact`
- `POST /api/v1/admin/maintenance`
- `PATCH /api/v1/admin/maintenance/:id/release`
