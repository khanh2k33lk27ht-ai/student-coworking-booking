# TV7 — Bảo trì / vi phạm

## Bản tích hợp ngày 23/12/2026

Ca O1–O7 đã chạy. Khi tạo block, khóa cả admin tạo block và người đặt theo ID trước booking, kiểm giờ lại sau khóa. Preview lệch trả 409. Edge xác nhận hủy, gỡ, báo vi phạm và xử lý qua DB thật.

Mã tích hợp ban đầu `cc0059c`, hồi quy cuối `c907ca8`. Xem [báo cáo 51 ca](../testing/test-report.md) và [log thực thi](../testing/evidence/npm-test-c907ca8.txt). Kết quả có ngày hoặc SHA khác là lịch sử kiểm thử của nhánh module.

WBS 1.7; PBI-07. Preview, block, release, báo và xử lý vi phạm.

## Phạm vi / FR / User story
Tuân thủ [business rules](../srs/business-rules.md) BR07–BR09 và [BookingService](../../contracts/booking-service.md) mục 4.

| ID | User story | Tiêu chí chấp nhận (AC) |
|---|---|---|
| US-7.1 | Là ADMIN, tôi muốn **xem trước** ảnh hưởng khi bảo trì một ghế/slot/ngày, để biết đơn nào sẽ bị hủy. | Không ghi DB, không khóa. Trả `affectedBookingIds` (PENDING/CONFIRMED). Có block active → `allowed=false, blockingReason=MAINTENANCE_BLOCKED`; có IN_USE → `RESOURCE_IN_USE`. Slot sai space/ngừng → 400 INVALID_SLOT; ngoài hôm nay..+7 hoặc đã bắt đầu → 400 OUTSIDE_BOOKING_WINDOW; ghế không tồn tại → 404. |
| US-7.2 | Là ADMIN, tôi muốn **xác nhận** bảo trì, để chặn ghế và hủy các đơn bị ảnh hưởng kèm lý do. | Một transaction: khóa space → seat → user → booking (ID tăng), kiểm lại giờ sau khóa, tính lại affected; lệch `expectedAffectedBookingIds` → 409 IMPACT_CHANGED và rollback. Hủy qua `transitionBooking(CANCEL_BY_MAINTENANCE, {tx})` của TV4 (không UPDATE status trực tiếp). Block trùng → 409 MAINTENANCE_BLOCKED; chồng IN_USE → 409 RESOURCE_IN_USE. Lỗi bất kỳ → không hủy đơn nào, không tạo block. |
| US-7.3 | Là ADMIN, tôi muốn **gỡ** bảo trì. | `active=false`, ghi `releasedAt`; không phục hồi đơn đã hủy; gỡ lần hai → 409 INVALID_STATE; id lạ → 404. |
| US-7.4 | Là ADMIN, tôi muốn **xem danh sách** bảo trì theo ngày/ghế/hiệu lực. | Lọc `from`/`to` (ngày local inclusive), `seatId`, `active`; `from > to` → 400; sắp xếp startAt desc, id desc; phân trang. |
| US-7.5 | Là STUDENT, tôi muốn **báo vi phạm** gắn với đơn của mình. | Tạo OPEN, `reporterId` lấy từ phiên. Đơn không tồn tại hoặc của người khác → 404 (không lộ). Mô tả trống/toàn khoảng trắng → 400. |
| US-7.6 | Là ADMIN, tôi muốn **xem và xử lý** vi phạm. | Lọc status/bookingId, sort createdAt desc, id desc. Chỉ OPEN → RESOLVED kèm ghi chú, ghi `resolvedBy`/`resolvedAt`; lặp → 409 INVALID_STATE. Không tự phạt. |

## API Contract (operationId)
- `listMaintenance`: GET /admin/maintenance — Danh sách bảo trì
- `previewMaintenance`: GET /admin/maintenance/impact — Xem trước ảnh hưởng
- `createMaintenance`: POST /admin/maintenance — Chặn ghế/slot
- `releaseMaintenance`: PATCH /admin/maintenance/{id}/release — Gỡ bảo trì
- `createViolation`: POST /me/violations — Gửi vi phạm
- `listViolations`: GET /admin/violations — Danh sách vi phạm
- `resolveViolation`: PATCH /admin/violations/{id} — Giải quyết vi phạm

## Thiết kế
| Lớp | File | Ghi chú |
|---|---|---|
| Route/handler | `backend/src/modules/operations/routes.js` | `createHandlers(deps)` inject được để test; đọc `req.validated`, actor từ `req.user`. |
| Service bảo trì | `backend/src/modules/operations/service.js` | `createOperationsService(deps)`; export `previewMaintenance/createMaintenance/releaseMaintenance` theo interface booking-service.md. |
| Repository bảo trì | `backend/src/modules/operations/maintenance.repository.js` | SQL tham số hóa; startAt = `(date + slot.start_local) AT TIME ZONE 'Asia/Ho_Chi_Minh'`. Chỉ **đọc** bookings. |
| Service/Repo vi phạm | `violations.service.js`, `violations.repository.js` | Insert có điều kiện chủ đơn trong một câu SQL; resolve bằng `UPDATE … WHERE status='OPEN'` (nguyên tử). |
| UI | `frontend/src/features/operations/` | `/student/violations`, `/admin/violations`, `/admin/maintenance` (preview → xác nhận; IMPACT_CHANGED tự preview lại). |

Không cần `syncDueBookings` trước thao tác bảo trì: khung giờ hợp lệ phải chưa bắt đầu (start > now), nên đơn ảnh hưởng không thể đến hạn.

**Bàn giao / phụ thuộc:**
- TV1 kiểm cookie, role và token_version.
- TV4: `transitionBooking` hỗ trợ `CANCEL_BY_MAINTENANCE` với `options.tx` (không mở tx lồng, không khóa lại theo thứ tự khác).
- TV4: `createBooking` phải từ chối ghế/slot có `maintenance_blocks.active` (409 MAINTENANCE_BLOCKED) sau khi khóa space/seat.
- TV5: UI sinh viên dùng `listMyBookings` để chọn đơn; không có đơn thì không cho gửi.

**Câu hỏi mở cho nhóm:** sinh viên được báo vi phạm cho đơn ở trạng thái nào? Contract chỉ yêu cầu "sở hữu đơn", hiện không giới hạn trạng thái.

## Test case module
Unit/handler test chạy bằng `npm test` với repo/transaction **giả lập trong file test** (không có PostgreSQL thật). Đây chưa phải nghiệm thu trên API + DB thật.

| TC ID | US/FR | Input / steps | Expected | Actual (unit, mock DB) | Status | Evidence SHA |
|---|---|---|---|---|---|---|
| TC-7.01 | US-7.1 | Preview ghế có 1 PENDING, 1 CANCELLED, 1 ghế khác | allowed, affected=[PENDING], không lock/ghi | Đúng như expected | Pass (unit) | cc0059c |
| TC-7.02 | US-7.1 | Preview khi đã có block / có IN_USE | allowed=false, MAINTENANCE_BLOCKED / RESOURCE_IN_USE | Đúng | Pass (unit) | cc0059c |
| TC-7.03 | US-7.1 | Ghế lạ; slot khác space / inactive / không có | 404; 400 INVALID_SLOT | Đúng | Pass (unit) | cc0059c |
| TC-7.04 | US-7.1 | Biên ngày: slot hôm nay đã qua, hôm qua, +8; +7 | 400 OUTSIDE_BOOKING_WINDOW; +7 hợp lệ | Đúng | Pass (unit) | cc0059c |
| TC-7.05 | US-7.2 | Xác nhận với 2 đơn ảnh hưởng | Thứ tự khóa space→seat→user→booking ID tăng, transition cùng tx, block tạo sau, COMMIT | Đúng | Pass (unit) | cc0059c |
| TC-7.06 | US-7.2 | Không có đơn ảnh hưởng | 201, không gọi transition | Đúng | Pass (unit) | cc0059c |
| TC-7.07 | US-7.2 | expected lệch (thiếu / thừa id) | 409 IMPACT_CHANGED, ROLLBACK, không hủy đơn | Đúng | Pass (unit) | cc0059c |
| TC-7.08 | US-7.2 | Đã có block / có IN_USE | 409 MAINTENANCE_BLOCKED / RESOURCE_IN_USE | Đúng | Pass (unit) | cc0059c |
| TC-7.09 | US-7.2 | transitionBooking lỗi giữa chừng; TV4 501 | Rollback toàn bộ, không block; 501 đi ra | Đúng | Pass (unit) | cc0059c |
| TC-7.10 | US-7.2 | Ngày đã qua; ghế lạ; reason toàn khoảng trắng; body thiếu confirm / key lạ | 400 / 404 / 400 / 400 | Đúng | Pass (unit) | cc0059c |
| TC-7.11 | US-7.3 | Gỡ block; gỡ lần 2; id lạ | active=false + releasedAt, đơn vẫn CANCELLED; 409; 404 | Đúng | Pass (unit) | cc0059c |
| TC-7.12 | US-7.4 | List có filter; from > to; query sai | meta đúng, filter chuẩn hóa; 400 | Đúng | Pass (unit) | cc0059c |
| TC-7.13 | US-7.5 | Báo vi phạm đơn của mình | 201 OPEN, reporterId từ phiên, mô tả trim | Đúng | Pass (unit) | cc0059c |
| TC-7.14 | US-7.5 | Đơn người khác / không tồn tại; mô tả trống; body có reporterId/status | 404; 400; 400 | Đúng | Pass (unit) | cc0059c |
| TC-7.15 | US-7.6 | List vi phạm lọc status/bookingId, phân trang | Envelope + meta đúng | Đúng | Pass (unit) | cc0059c |
| TC-7.16 | US-7.6 | Resolve; resolve lần 2; id lạ; ghi chú trống | RESOLVED + resolvedBy; 409; 404; 400 | Đúng | Pass (unit) | cc0059c |
| TC-7.17 | Bảo mật | Write thiếu Origin; có Origin/GET khi chưa có phiên | 403; không vào handler (401) | Đúng | Pass (unit) | cc0059c |
| TC-7.18 | US-7.2 | **Race thật:** 2 request đồng thời — createBooking và createMaintenance cùng ghế/slot | Hoặc block + đơn hủy, hoặc booking bị từ chối; không có đơn active chồng block | Hai request thật, không có bản ghi chồng | Pass | cc0059c |
| TC-7.19 | US-7.2 | **API+DB thật:** preview → có đơn mới → confirm | 409 IMPACT_CHANGED, DB không đổi | Preview rỗng rồi phát sinh đơn, 409 IMPACT_CHANGED | Pass | cc0059c |
| TC-7.20 | US-7.5/7.6 | **API+DB thật:** sai role 403, session bị khóa 401, đơn người khác 404 | Như contract | 403, 401 ACCOUNT_DISABLED, 404 | Pass | cc0059c |

## Lịch sử minh chứng trên nhánh module
- `npm test`: 47/47 pass (trong đó 27 test TV7: `backend/tests/operations-maintenance.test.js`, `backend/tests/operations-violations.test.js`). `npm run build`: thành công.
- SQL repository chỉ được kiểm bằng fake db (câu lệnh + tham số); **chưa chạy trên PostgreSQL thật**.
- PR: (điền link sau khi tạo PR vào develop).
