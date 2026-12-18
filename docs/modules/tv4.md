# TV4 — Đặt chỗ
WBS 1.4; PBI-04. Tạo yêu cầu và khóa giao dịch, state service.
## Phạm vi / FR / User story
Bổ sung SRS phần module, Actor, tiêu chí chấp nhận và Use Case. Tuân thủ [business rules](../srs/business-rules.md).
## API Contract (operationId)
- `createBooking`: POST /bookings — Tạo đơn đặt chỗ
## Việc làm và tiêu chí nghiệm thu
- API tạo PENDING, sinh code unique, chuẩn hóa giờ UTC từ slot/date local, không nhận status/userId/price từ body.
- Implement getAvailability, transitionBooking, syncDueBookings; các TV khác chỉ gọi service. Lock space→seat→user→booking, unique index, transaction và rollback.
- Test 2 request đồng thời cùng ghế và cùng user, giáp ranh giờ, maintenance race với TV7, tất cả state guard; không pass giả.

**Bàn giao / phụ thuộc:** Chốt interface trước, ưu tiên triển khai service sớm. TV1 auth và TV2 schema là dependency.

## Test case module
| TC ID | US/FR | Input / steps | Expected | Actual | Status | Evidence SHA |
|---|---|---|---|---|---|---|
| TC-TBD | | | | | Not run | |
## Minh chứng / PR
Điền link PR và test thực, không tự ghi Pass. Đây là file riêng mỗi thành viên, tránh xung đột trên file docs tổng hợp.
