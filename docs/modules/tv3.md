# TV3 — Tìm chỗ học
WBS 1.3; PBI-03. Danh sách, chi tiết, trạng thái khả dụng.
## Phạm vi / FR / User story
Bổ sung SRS phần module, Actor, tiêu chí chấp nhận và Use Case. Tuân thủ [business rules](../srs/business-rules.md).
## API Contract (operationId)
- `listSpaces`: GET /spaces — Tìm / lọc không gian
- `getSpace`: GET /spaces/{id} — Chi tiết không gian
- `getAvailability`: GET /spaces/{id}/availability — Khả dụng của ghế
## Việc làm và tiêu chí nghiệm thu
- Danh sách/chi tiết active, filter q/amenity/date/startLocal/onlyAvailable; lựa chọn slot và chuyền seatId + slotId + date sang TV4.
- Khả dụng gọi TV4 getAvailability, không tự suy đoán hoặc hiển thị người đặt khác; xử lý loading/empty/error/409.
- UI layout/nav/form dùng chung, wireframe 10 nhóm màn và 2 luồng prototype, test state/role.

**Bàn giao / phụ thuộc:** Có thể code mock data theo DTO trong lúc TV2/TV4 chưa có service thật.

## Test case module
| TC ID | US/FR | Input / steps | Expected | Actual | Status | Evidence SHA |
|---|---|---|---|---|---|---|
| TC-TBD | | | | | Not run | |
## Minh chứng / PR
Điền link PR và test thực, không tự ghi Pass. Đây là file riêng mỗi thành viên, tránh xung đột trên file docs tổng hợp.
