# TV6 — Check-in / out

## Bản tích hợp ngày 23/12/2026

Ca C1–C8 dùng clock test. `start-server.js` gọi `startSyncJob` sau khi lắng nghe. Tắt bằng SIGINT/SIGTERM dừng interval rồi chờ HTTP và job trước khi đóng pool. Trước giờ nhận 400 INVALID_TIME, từ +15 phút nhận 409 INVALID_STATE.

Mã tích hợp ban đầu `cc0059c`, hồi quy cuối `c907ca8`. Xem [báo cáo 51 ca](../testing/test-report.md) và [log thực thi](../testing/evidence/npm-test-c907ca8.txt). Kết quả có ngày hoặc SHA khác là lịch sử kiểm thử của nhánh module.

WBS 1.6; PBI-06. Mã đặt chỗ, thời gian, no-show, kiểm thử.
## Phạm vi / FR / User story
Tuân thủ [business rules](../srs/business-rules.md) BR05–06 và [BookingService](../../contracts/booking-service.md).
- **FR-06.1 Check-in:** admin nhập mã, đơn CONFIRMED được chuyển IN_USE khi `start <= now < start+15 phút`, ghi `checkedInAt`.
- **FR-06.2 Check-out:** admin nhập mã, đơn IN_USE được chuyển COMPLETED khi `now < end`, ghi `checkedOutAt`.
- **FR-06.3 Đồng bộ tự động:** job mỗi 60 giây (và trước mỗi thao tác check-in/out) chuyển PENDING→EXPIRED tại `start`, CONFIRMED→NO_SHOW tại `start+15 phút`, IN_USE→COMPLETED tại `end` (`checkedOutAt = end`).
- **US-06.1:** Là quản trị viên, tôi nhập mã đặt chỗ để xác nhận sinh viên đã đến chỗ, để chỗ không bị bỏ trống mà vẫn được tính là đã dùng.
- **US-06.2:** Là quản trị viên, tôi nhập mã để kết thúc sớm một lượt dùng chỗ, để hệ thống ghi đúng thời gian sử dụng.
- **US-06.3:** Là hệ thống, tôi tự giải phóng các đơn quá hạn (hết hạn, vắng mặt, hết giờ) để không có đơn giữ chỗ vô hạn.
- **Actor:** ADMIN (check-in/out); System (job). Sinh viên không gọi API của module này (403).
- **Use case chính:** admin nhập mã → hệ thống đồng bộ trạng thái đến hạn → BookingService kiểm trạng thái và khung giờ trong transaction → trả đơn sau chuyển trạng thái. Sai mã → 404 `NOT_FOUND`; sớm hơn start → 400 INVALID_TIME, sai trạng thái → 409 `INVALID_STATE`.
- **Tiêu chí chấp nhận:** đúng các mốc `start`, `start+15 phút`, `end` (kiểm bằng clock injection, không sleep); thao tác lặp trả 409 chứ không đổi trạng thái; không ghi `bookings.status` ngoài BookingService; job không chồng lượt và không log 501 liên tục khi service chưa có.

## API Contract (operationId)
- `checkIn`: POST /admin/check-in — Check-in bằng mã
- `checkOut`: POST /admin/check-out — Check-out bằng mã
## Việc làm và tiêu chí nghiệm thu
- Admin check-in/out bằng mã, trước +15m và end; sai mã/sai trạng thái có lỗi rõ.
- Scheduler mỗi 60s gọi syncDueBookings, không overlap hoặc update status riêng; test clock injection đúng start/+15/end.
- Test Plan, actual/pass/fail/bug/evidence, tổng hợp 4 E2E trên bản tích hợp.

Đã nối BookingService và lifecycle HTTP.

## Test case module
| TC ID | US/FR | Input / steps | Expected | Actual | Status | Evidence SHA |
|---|---|---|---|---|---|---|
| TC-TV6-01 | FR-06.1 | Handler checkIn với service giả: gọi sync, rồi transition `{code,action:CHECK_IN}` với actor từ req.user | Trả 200 `{data: booking}`; sync gọi trước transition; actor không lấy từ body | Test `check-in-out.test.js` chạy local: đạt | Pass (unit, mock) | cc0059c |
| TC-TV6-02 | FR-06.2 | Handler checkOut với service giả | Transition `CHECK_OUT` theo mã, trả booking | Đạt (local) | Pass (unit, mock) | cc0059c |
| TC-TV6-03 | FR-06.1/06.2 | Service giả ném 404 `NOT_FOUND` / 409 `INVALID_STATE` | Handler không nuốt lỗi; giữ nguyên status/code | Đạt (local) | Pass (unit, mock) | cc0059c |
| TC-TV6-04 | FR-06.3 | Sync lỗi tạm thời (không phải 501) trước check-in | Vẫn gọi transition (transition tự kiểm giờ) | Đạt (local) | Pass (unit, mock) | cc0059c |
| TC-TV6-05 | FR-06.3 | Sync ném `NOT_IMPLEMENTED` | Handler ném 501, không gọi transition | Đạt (local) | Pass (unit, mock) | cc0059c |
| TC-TV6-06 | FR-06.1/06.2 | Body sai: thiếu code, chữ thường, thiếu ký tự, có khoảng trắng, thêm `userId`/`status`, code là số | 400 `INVALID_INPUT` (OpenAPI validation) | Đạt (local) | Pass (unit) | cc0059c |
| TC-TV6-07 | Bảo mật | POST check-in/out không có Origin; có Origin nhưng chưa có phiên | 403; 401, handler không bị gọi | Đạt (local) | Pass (unit) | cc0059c |
| TC-TV6-08 | FR-06.3 | Job: lượt đang chạy thì gọi tiếp | Lượt sau bị bỏ qua, xong lượt trước chạy lại bình thường | Đạt (local) | Pass (unit) | cc0059c |
| TC-TV6-09 | FR-06.3 | Job: một lượt lỗi | Log mã lỗi, job không dừng, lượt sau chạy | Đạt (local) | Pass (unit) | cc0059c |
| TC-TV6-10 | FR-06.3 | Job: service còn `NOT_IMPLEMENTED` | Log 1 lần rồi tự dừng, không log mỗi phút | Đạt (local) | Pass (unit) | cc0059c |
| TC-TV6-11 | FR-06.3 | Job: mock timer 59,999 ms rồi 1 ms, tiếp 60 s; start hai lần; stop | Chạy đúng mỗi 60 s, chỉ một timer, stop dừng hẳn | Đạt (local) | Pass (unit) | cc0059c |
| TC-TV6-12 | FR-06.1 | DB thật: đơn CONFIRMED, `now = start`, admin check-in | 200, IN_USE, `checkedInAt` = now | 200 IN_USE | Pass | cc0059c |
| TC-TV6-13 | FR-06.1 | CONFIRMED, `now = start − 1 s` | 400 `INVALID_TIME`, đơn không đổi | 400 INVALID_TIME | Pass | cc0059c |
| TC-TV6-14 | FR-06.1 | CONFIRMED, `now = start + 14 phút 59 s` | 200, IN_USE | 200 IN_USE | Pass | cc0059c |
| TC-TV6-15 | FR-06.1/06.3 | CONFIRMED, `now = start + 15 phút`: check-in và sync | Check-in 409; sync chuyển NO_SHOW | 409, DB NO_SHOW | Pass | cc0059c |
| TC-TV6-16 | FR-06.1 | Check-in đơn PENDING / CANCELLED / COMPLETED | 409 `INVALID_STATE` | 409 cho PENDING, CANCELLED, COMPLETED | Pass | 3f31bf2 |
| TC-TV6-17 | FR-06.1 | Check-in lần hai cùng mã | 409; `checkedInAt` giữ nguyên | Check-in cạnh tranh trả 409, thời điểm không đổi | Pass | cc0059c |
| TC-TV6-18 | FR-06.1 | Mã đúng định dạng nhưng không tồn tại | 404 `NOT_FOUND` | 404 NOT_FOUND | Pass | cc0059c |
| TC-TV6-19 | Bảo mật | STUDENT gọi check-in; chưa đăng nhập; tài khoản bị khóa | 403; 401; 401 | 403/401/401 | Pass | cc0059c |
| TC-TV6-20 | FR-06.2 | IN_USE, `now < end`, admin check-out | 200, COMPLETED, `checkedOutAt` = now | 200 COMPLETED | Pass | cc0059c |
| TC-TV6-21 | FR-06.2/06.3 | IN_USE, `now = end`: check-out và sync | Check-out 409; sync COMPLETED, `checkedOutAt = end` | 409 và checkedOutAt bằng endAt | Pass | cc0059c |
| TC-TV6-22 | FR-06.2 | Check-out đơn CONFIRMED (chưa check-in) | 409 `INVALID_STATE` | 409 INVALID_STATE | Pass | cc0059c |
| TC-TV6-23 | FR-06.3 | PENDING, `now = start`: sync | EXPIRED | EXPIRED sau tick timer | Pass | cc0059c |
| TC-TV6-24 | FR-06.3 | Chạy sync hai lần liên tiếp cùng `now` | Lần hai trả 0/0/0, không đổi dữ liệu (idempotent) | 0/0/0 | Pass | cc0059c |
| TC-TV6-25 | FR-06.1 | Hai admin check-in đồng thời cùng mã | Một 200, một 409; chỉ một `checkedInAt` | Hai ADMIN riêng cùng gửi mã, một 409 và một 200 | Pass | 3f31bf2 |
| TC-TV6-26 | FR-06.1 | UI: nhập mã sai định dạng; thử các nút | Nút bị khóa, báo định dạng; mã chữ thường tự in hoa | Khóa hai nút, báo định dạng. Nhận mã chữ thường thành công | Pass | 3f31bf2 |
| TC-TV6-27 | FR-06.1/06.2 | UI: thành công, 404, 409, 401, 403 | Hiển thị kết quả, lỗi theo mã hoặc về đăng nhập khi mất phiên | Edge nhận/trả thành công, cảnh báo 400/404/409/403, chuyển về /auth khi 401 | Pass | c907ca8 |

Ca 01–11 kiểm handler và timer. Ca 12–25 đối chiếu theo luồng HTTP và PostgreSQL.

## Minh chứng / PR
Sơ đồ: [Activity](../diagrams/activity-checkin.png) ([nguồn](../diagrams/activity-checkin.puml)), [Sequence](../diagrams/sequence-checkin.png) ([nguồn](../diagrams/sequence-checkin.puml)). Test Plan, checklist hồi quy, E2E: [test-plan](../testing/test-plan.md), [regression-checklist](../testing/regression-checklist.md), [E2E](../../tests/README.md).

Điền link PR và test thực, không tự ghi Pass. Đây là file riêng mỗi thành viên, tránh xung đột trên file docs tổng hợp.
