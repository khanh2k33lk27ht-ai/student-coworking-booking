# Quản lý tài nguyên – TV2

Không gian, bàn, ghế, tiện ích và khung giờ. Router đang trả HTTP 501 cho các nghiệp vụ chưa cài đặt. Thêm controller, repository và test khi triển khai. Bảo vệ API theo role/owner trên backend trước khi mở chức năng thật.

API nháp:
- `GET /api/v1/admin/spaces`
- `POST /api/v1/admin/spaces`
- `PATCH /api/v1/admin/spaces/:id`
- `GET /api/v1/admin/spaces/:id/resources`
- `POST /api/v1/admin/desks`
- `PATCH /api/v1/admin/desks/:id`
- `POST /api/v1/admin/seats`
- `PATCH /api/v1/admin/seats/:id`
- `GET /api/v1/admin/amenities`
- `POST /api/v1/admin/amenities`
- `PATCH /api/v1/admin/amenities/:id`
- `PUT /api/v1/admin/spaces/:id/slots`
