# TV5 — Quản lý đơn
WBS 1.5; PBI-05. Lịch cá nhân, hủy, duyệt và từ chối.
## Phạm vi / FR / User story
Bổ sung SRS phần module, Actor, tiêu chí chấp nhận và Use Case. Tuân thủ [business rules](../srs/business-rules.md).
## API Contract (operationId)
- `listMyBookings`: GET /me/bookings — Đơn cá nhân
- `getMyBooking`: GET /me/bookings/{id} — Chi tiết đơn cá nhân
- `cancelMyBooking`: POST /me/bookings/{id}/cancel — Hủy đơn cá nhân
- `adminListBookings`: GET /admin/bookings — Danh sách quản lý đơn
- `approveBooking`: POST /admin/bookings/{id}/approve — Duyệt đơn
- `rejectBooking`: POST /admin/bookings/{id}/reject — Từ chối đơn
## Việc làm và tiêu chí nghiệm thu
- Sinh viên list/detail/cancel chỉ đơn của mình; trả 404 sai owner; admin list có quyền, approve/reject trước giờ, reason reject.
- Dùng TV4 transitionBooking cho approve/reject/cancel; không update status trực tiếp. UI kết quả và trạng thái hiện hành.
- Viết SRS, US/AC và RTM gọn; test từng state, role, hủy nhả chỗ.

**Bàn giao / phụ thuộc:** Mock DTO và transitionBooking trong unit/dev; nối API thật khi TV4 hoàn thành.

## Test case module
| TC ID | US/FR | Input / steps | Expected | Actual | Status | Evidence SHA |
|---|---|---|---|---|---|---|
| TC-TBD | | | | | Not run | |
## Minh chứng / PR
Điền link PR và test thực, không tự ghi Pass. Đây là file riêng mỗi thành viên, tránh xung đột trên file docs tổng hợp.
