# TV6 — Check-in / out
WBS 1.6; PBI-06. Mã đặt chỗ, thời gian, no-show, kiểm thử.
## Phạm vi / FR / User story
Bổ sung SRS phần module, Actor, tiêu chí chấp nhận và Use Case. Tuân thủ [business rules](../srs/business-rules.md).
## API Contract (operationId)
- `checkIn`: POST /admin/check-in — Check-in bằng mã
- `checkOut`: POST /admin/check-out — Check-out bằng mã
## Việc làm và tiêu chí nghiệm thu
- Admin check-in/out bằng mã, trước +15m và end; sai mã/sai trạng thái có lỗi rõ.
- Scheduler mỗi 60s gọi syncDueBookings, không overlap hoặc update status riêng; test clock injection đúng start/+15/end.
- Test Plan, actual/pass/fail/bug/evidence, tổng hợp 4 E2E trên bản tích hợp.

**Bàn giao / phụ thuộc:** Hợp đồng TV4 có sẵn; code UI/job/test trước rồi nối service thật.

## Test case module
| TC ID | US/FR | Input / steps | Expected | Actual | Status | Evidence SHA |
|---|---|---|---|---|---|---|
| TC-TBD | | | | | Not run | |
## Minh chứng / PR
Điền link PR và test thực, không tự ghi Pass. Đây là file riêng mỗi thành viên, tránh xung đột trên file docs tổng hợp.
