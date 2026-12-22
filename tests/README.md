# Kiểm thử liên module / E2E
TV6 điều phối, mọi TV đóng góp. Test smoke backend ở `backend/tests/`. Bốn kịch bản dưới đây chạy trên **bản tích hợp** với PostgreSQL thật (xem [test-plan](../docs/testing/test-plan.md)). Chỉ ghi kết quả thật vào `docs/testing/test-report.md`; script E2E tự động được đưa vào thư mục này khi API đã triển khai. Trạng thái hiện tại: **Not run** (TV1/TV2/TV4 chưa bàn giao nền).

Dữ liệu chung: DB vừa `db:init` + `db:seed`; 1 ADMIN, 2 STUDENT (SV-A, SV-B); thời gian kiểm soát bằng clock injection khi cần mốc `start`, `start+15 phút`, `end`.

## E2E-01 — Luồng chính: đăng ký → tìm → đặt → duyệt → check-in/out
| Bước | Thao tác (operationId) | Kết quả mong đợi |
|---|---|---|
| 1 | SV-A `register`, `login` | Tạo STUDENT, có phiên cookie |
| 2 | `listSpaces`, `getSpace`, `getAvailability` | Thấy ghế trống theo ngày/slot |
| 3 | `createBooking` (ghế trống, slot tương lai) | 201, PENDING, mã `BK-` + 10 ký tự |
| 4 | ADMIN `login`, `adminListBookings`, `approveBooking` | Đơn CONFIRMED |
| 5 | ADMIN `checkIn` (mã đơn) tại `start ≤ now < start+15 phút` | 200, IN_USE, có `checkedInAt` |
| 6 | ADMIN `checkOut` trước `end` | 200, COMPLETED, có `checkedOutAt` |
| 7 | SV-A `getMyBooking` | Trạng thái COMPLETED, thời điểm check-in/out đúng |

## E2E-02 — Tranh chấp, nhả chỗ, sai owner
| Bước | Thao tác | Kết quả mong đợi |
|---|---|---|
| 1 | SV-A và SV-B `createBooking` cùng ghế/slot đồng thời | Đúng 1 thành công, 1 lỗi 409, không đơn mồ côi |
| 2 | SV-A `createBooking` hai ghế cùng giờ | 1 thành công, 1 lỗi 409 |
| 3 | SV-A `cancelMyBooking` (trước `start`) | CANCELLED, ghế nhả chỗ, SV-B đặt được |
| 4 | ADMIN `rejectBooking` có lý do một đơn PENDING | REJECTED, nhả chỗ; thiếu lý do → 400 |
| 5 | SV-B `getMyBooking` / `cancelMyBooking` đơn của SV-A | 404 (sai owner) |

## E2E-03 — Hết hạn, biên +15 phút, tự hoàn tất
| Bước | Thao tác | Kết quả mong đợi |
|---|---|---|
| 1 | Đơn PENDING, `now = start`, `syncDueBookings` | EXPIRED |
| 2 | Đơn CONFIRMED, `now = start+14:59`, `checkIn` | 200, IN_USE |
| 3 | Đơn CONFIRMED khác, `now = start+15 phút`, `checkIn` rồi `syncDueBookings` | check-in 409; sync đưa về NO_SHOW |
| 4 | Đơn IN_USE, `now = end`, `checkOut` rồi `syncDueBookings` | check-out 409; sync COMPLETED với `checkedOutAt = end` |
| 5 | `syncDueBookings` lần hai cùng `now` | `{expired:0, noShow:0, completed:0}`, dữ liệu không đổi |
| 6 | SV đặt lại đúng slot đã bắt đầu | Bị từ chối (không đặt lại slot đã bắt đầu) |

## E2E-04 — Bảo trì, vi phạm, thống kê
| Bước | Thao tác | Kết quả mong đợi |
|---|---|---|
| 1 | ADMIN `previewMaintenance` ghế có đơn PENDING/CONFIRMED tương lai | Danh sách đơn bị ảnh hưởng đúng |
| 2 | `createMaintenance` với `expectedAffectedBookingIds` lệch | 409 `IMPACT_CHANGED`, không hủy đơn nào |
| 3 | `createMaintenance` với danh sách đúng và lý do | Block tạo, các đơn bị ảnh hưởng CANCELLED cùng transaction |
| 4 | `releaseMaintenance` | Block gỡ, các đơn đã hủy không được phục hồi |
| 5 | SV `createViolation` cho đơn của mình; cho đơn người khác | 201; lỗi quyền/không tìm thấy |
| 6 | ADMIN `listViolations`, `resolveViolation` có ghi chú | OPEN → RESOLVED |
| 7 | ADMIN `getStats` (cùng khoảng ngày) | Tổng đơn, theo trạng thái, `noShowRate` khớp dữ liệu; mẫu số 0 → `null`; STUDENT bị 403 |
