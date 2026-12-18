# TV8 — Thống kê
WBS 1.8; PBI-08. Dashboard, tích hợp, demo.
## Phạm vi / FR / User story
Bổ sung SRS phần module, Actor, tiêu chí chấp nhận và Use Case. Tuân thủ [business rules](../srs/business-rules.md).
## API Contract (operationId)
- `getStats`: GET /admin/stats — Dashboard
## Việc làm và tiêu chí nghiệm thu
- Dashboard tổng booking/trạng thái theo local date/space, denominator no-show như contract, zero => null; chỉ admin.
- Kiểm count theo fixture, filter invalid date range, quyền; UI bảng/thẻ gọn.
- Quản OpenAPI, Postman, tổng hợp pattern/README cài đặt, build, demo/release, thực hiện máy sạch.

**Bàn giao / phụ thuộc:** Mock Stats DTO; nối data real khi TV4/6 đã có state. Chỉ thay OpenAPI sau review.

## Test case module
| TC ID | US/FR | Input / steps | Expected | Actual | Status | Evidence SHA |
|---|---|---|---|---|---|---|
| TC-TBD | | | | | Not run | |
## Minh chứng / PR
Điền link PR và test thực, không tự ghi Pass. Đây là file riêng mỗi thành viên, tránh xung đột trên file docs tổng hợp.
