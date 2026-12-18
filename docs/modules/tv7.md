# TV7 — Bảo trì / vi phạm
WBS 1.7; PBI-07. Preview, block, release, báo và xử lý vi phạm.
## Phạm vi / FR / User story
Bổ sung SRS phần module, Actor, tiêu chí chấp nhận và Use Case. Tuân thủ [business rules](../srs/business-rules.md).
## API Contract (operationId)
- `listMaintenance`: GET /admin/maintenance — Danh sách bảo trì
- `previewMaintenance`: GET /admin/maintenance/impact — Xem trước ảnh hưởng
- `createMaintenance`: POST /admin/maintenance — Chặn ghế/slot
- `releaseMaintenance`: PATCH /admin/maintenance/{id}/release — Gỡ bảo trì
- `createViolation`: POST /me/violations — Gửi vi phạm
- `listViolations`: GET /admin/violations — Danh sách vi phạm
- `resolveViolation`: PATCH /admin/violations/{id} — Giải quyết vi phạm
## Việc làm và tiêu chí nghiệm thu
- Preview maintenance, xác nhận expectedAffectedBookingIds, tính lại under lock. Nếu danh sách thay đổi 409; block + cancel các đơn bị ảnh hưởng cùng tx, không block IN_USE.
- Release không phục hồi đơn. Student báo violation của mình; admin resolve có note, không tự phạt.
- Test maintenance-vs-booking race, rollback, release, quyền báo cáo và state resolve.

**Bàn giao / phụ thuộc:** Cùng TV2/4 review lock ordering. Dùng module operations, không tách 2 người/chỉnh booking status trực tiếp.

## Test case module
| TC ID | US/FR | Input / steps | Expected | Actual | Status | Evidence SHA |
|---|---|---|---|---|---|---|
| TC-TBD | | | | | Not run | |
## Minh chứng / PR
Điền link PR và test thực, không tự ghi Pass. Đây là file riêng mỗi thành viên, tránh xung đột trên file docs tổng hợp.
