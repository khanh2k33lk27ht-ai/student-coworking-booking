# TV2 — Tài nguyên / CSDL
WBS 1.2; PBI-02. Quản lý không gian, bàn ghế, tiện ích, slot.
## Phạm vi / FR / User story
Bổ sung SRS phần module, Actor, tiêu chí chấp nhận và Use Case. Tuân thủ [business rules](../srs/business-rules.md).
## API Contract (operationId)
- `adminListSpaces`: GET /admin/spaces — Danh sách không gian admin
- `adminCreateSpace`: POST /admin/spaces — Tạo không gian
- `adminPatchSpace`: PATCH /admin/spaces/{id} — Sửa / vô hiệu không gian
- `adminGetResources`: GET /admin/spaces/{id}/resources — Chi tiết danh mục tài nguyên
- `adminCreateDesk`: POST /admin/desks — Thêm bàn
- `adminPatchDesk`: PATCH /admin/desks/{id} — Sửa / vô hiệu bàn
- `adminCreateSeat`: POST /admin/seats — Thêm ghế
- `adminPatchSeat`: PATCH /admin/seats/{id} — Sửa / vô hiệu ghế
- `adminListAmenities`: GET /admin/amenities — Danh sách tiện ích
- `adminCreateAmenity`: POST /admin/amenities — Thêm tiện ích
- `adminPatchAmenity`: PATCH /admin/amenities/{id} — Sửa / vô hiệu tiện ích
- `adminPutSlots`: PUT /admin/spaces/{id}/slots — Đồng bộ bộ slot
## Việc làm và tiêu chí nghiệm thu
- ERD/dictionary 10 bảng, migration/seed local chạy được và ID ổn định.
- CRUD space/desk/seat/amenity/slot; slot 60 phút trong giờ/mã unique; soft disable không phá lịch sử, transactions và khóa space/seat chung khi đổi cấu hình.
- Test cấu hình sai giờ, trùng mã, vô hiệu có booking tương lai; migration sạch và seed tài khoản phối hợp TV1.

**Bàn giao / phụ thuộc:** Cung cấp schema và seed sớm; review TV4/TV7. Không tự đổi enum/column từ contract.

## Test case module
| TC ID | US/FR | Input / steps | Expected | Actual | Status | Evidence SHA |
|---|---|---|---|---|---|---|
| TC-TBD | | | | | Not run | |
## Minh chứng / PR
Điền link PR và test thực, không tự ghi Pass. Đây là file riêng mỗi thành viên, tránh xung đột trên file docs tổng hợp.
