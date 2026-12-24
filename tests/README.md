# Kiểm thử liên module / E2E
Chạy `npm test` hoặc `node --test backend/tests/integration.test.js` với [biến QA](../docs/deployment-guide.md). Xem [kết quả](../docs/testing/test-report.md). Các bước đi qua Express, cookie thật và PostgreSQL.

Suite tự migrate và seed tài nguyên trong schema tạm. Tạo admin với scrypt, đăng ký hai sinh viên qua HTTP. Clock Date và setInterval chỉ được điều khiển trong tiến trình test.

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

## 21 ca hồi quy bổ sung

[Bộ kiểm thử tích hợp](../backend/tests/integration.test.js) gọi [các tình huống bổ sung](../backend/tests/helpers/booking-scenarios.js) qua HTTP với hai phiên sinh viên và một phiên quản trị. UC10 chạy hai lần cho hai ngày ngoài khoảng cho phép. Cần đặt `E2E_TEST_DATABASE_URL` trỏ tới cơ sở dữ liệu riêng có hậu tố `_test`.

| Ca | Tình huống và kết quả mong đợi |
|---|---|
| UC05–06 | Từ chối email trùng sau khi chuẩn hóa. Tên chỉ gồm khoảng trắng không thay đổi hồ sơ. |
| UC07–08 | Tìm đúng ký tự `%` và `_`. Từ chối ghép ghế với khung giờ của phòng khác khi tra cứu, đặt và bảo trì. |
| UC09–10 | Cho đặt vào ngày thứ 7 theo giờ Việt Nam. Từ chối ngày hôm qua và ngày thứ 8. |
| UC11–12 | Chặn đặt cùng giờ ở hai phòng. Cho đặt hai giờ liền kề, trả đúng trang và lọc đúng chủ đơn. |
| UC13–14 | Hủy đơn được duyệt giải phóng ghế và giữ lịch sử. Khi duyệt và từ chối đồng thời, chỉ một thao tác thành công. |
| UC15–16 | Bản xem trước cũ không thể hủy đơn mới. Bảo trì chỉ chặn đúng giờ và không thể tạo trùng. |
| UC17–18 | Hai lần xử lý cùng báo cáo chỉ lưu một ghi chú. Hai lần gửi cùng yêu cầu đặt chỉ tạo một đơn. |
| UC19–20 | Lịch gốc còn nguyên sau khi cập nhật sai. Mở lại phòng khôi phục đúng ghế cũ. |
| UC21–22 | Phòng kín chỗ hiện lại khi hủy. Lịch bảo trì chặn thao tác xóa khung giờ hoặc đổi giờ mở cửa. |
| UC23–24 | Đúng giờ bắt đầu, sinh viên không hủy được nhưng có thể nhận chỗ. Trả chỗ đồng thời chỉ ghi nhận một lần. |

## E2E-05 · NV02

Chạy `node --test backend/tests/integration.test.js backend/tests/waitlist.test.js` với E2E_TEST_DATABASE_URL trỏ vào DB riêng có đuôi _test. Test HTTP dùng middleware Origin, JWT, phân quyền, kiểm tra chủ, AJV và PostgreSQL. Test nghiệp vụ dùng thêm hai tiến trình Node riêng cho AC02.6, tiêm giờ cho biên thời gian và lỗi constraint để kiểm tra rollback.

1. Lấp đầy phòng bằng bảo trì. Đăng ký A và B, thử gửi trùng, dùng sai actor và hủy của người khác.
2. Gỡ một block. A nhận ghế, B chờ. B không được đặt trực tiếp vào giờ thứ hai của A. A đọc thông báo rồi từ chối.
3. B gửi hai accept đồng thời, nhận 200 và 409, sau đó mở một đơn duy nhất và admin duyệt.
4. Kiểm tra bảo trì giờ thứ hai hủy nguyên đơn. Gỡ block khác, khóa tài khoản đang có đề nghị và kiểm tra thu hồi, thống kê, quyền đăng nhập.

### Kiểm thử trình duyệt tùy chọn

Dùng DB demo kiểm thử riêng, 001 + 002, seed chuẩn, tài khoản mặc định và **chỉ G01 hoạt động ở phòng 1**. Trong mục Tài nguyên, vô hiệu G02 và G03 trước khi chạy. Đảm bảo chưa có đơn ngày thử cho các tài khoản này. Khởi động cả hai tiến trình như README. Máy kiểm thử cần Edge và Playwright. Script không thêm dependency vào sản phẩm. Cung cấp ba biến DEMO_ADMIN_PASSWORD, DEMO_STUDENT1_PASSWORD, DEMO_STUDENT2_PASSWORD trong shell kiểm thử, đúng với mật khẩu đã seed.

```powershell
$env:NV02_TEST_ORIGIN = 'http://localhost:5173'
$env:NV02_TEST_FIXTURE = 'one-seat'
$env:NV02_DAY = '1'
node tests/nv02-browser.mjs
```

Nếu Playwright nằm ngoài thư mục module mặc định, đặt PLAYWRIGHT_PATH tới thư mục gói playwright. NV02_DAY nhận 1 đến 7, chọn ngày còn trống khi chạy lại. Kịch bản thực sự tạo đơn và thông báo, hủy đơn của sinh viên 1 rồi duyệt đơn của sinh viên 2. Ảnh nv02-*.png ghi vào thư mục tạm. Xem [kết quả](../docs/testing/nv02.md).
