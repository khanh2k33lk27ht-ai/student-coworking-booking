# Báo cáo vi phạm – TV7

Báo vi phạm, xem và xử lý phản ánh. Router đang trả HTTP 501 cho các nghiệp vụ chưa cài đặt. Thêm controller, repository và test khi triển khai. Bảo vệ API theo role/owner trên backend trước khi mở chức năng thật.

API nháp:
- `POST /api/v1/me/violations`
- `GET /api/v1/admin/violations`
- `PATCH /api/v1/admin/violations/:id`
