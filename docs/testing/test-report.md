# Nghiệm thu tích hợp ngày 23/12/2026

**READY FOR RELEASE trong phạm vi demo học phần trên máy local.** Phiên bản mã được kiểm tra là `c907ca89d1016580059b167b99f939d6dc388715`, từ develop `a07ce2ec8f57be826593085052171376f83a9908`. Các commit tài liệu sau đó không thay đổi mã chạy. Không có P0/P1 còn mở trong phạm vi đã thử. Chưa phát hành lên GitHub.

## Kết quả chạy

| Hạng mục | Expected | Actual | Kết quả |
|---|---|---|---|
| Cài từ clone local mới | Cài lockfile và build | npm ci thêm 165 package, Vite 6.4.6 build 64 module. npm cảnh báo về allowScripts của esbuild, build thành công | Pass |
| PostgreSQL 19.0 | Schema trống, seed lặp an toàn | 10 PK, 13 FK, 7 UNIQUE, 22 index kể cả PK. 2 phòng, 5 ghế, 24 slot. Seed tài khoản lần đầu 3, lần hai 0. Login cả ba trả 200 | Pass |
| Khởi động | Hai health và trang auth 200 | API 3000, DB health, proxy /api và /auth tại 5173 đều 200 | Pass |
| npm test | Không fail, không skip | 116 Pass, 0 Fail, 0 Skip, 0 cancelled, gồm các test cha và subtest | Pass |
| Contract | 40 nghiệp vụ và 2 health | 42/42 có request 2xx được kiểm schema. Tất cả API nghiệp vụ có ca âm. Kiểm role với mọi operation một vai trò. Registry và Postman khớp method/path | Pass |
| Giao diện | 13 route và hai vai trò | Edge qua Playwright, 1300 và 390 px. 26 lượt đo đúng chiều rộng, không lỗi JS. Kiểm 403, logout, đặt/duyệt/hủy/từ chối, bảo trì, báo cáo, thống kê | Pass |

Môi trường Windows, Node 26.14.0, npm 11.21.3. Dùng PostgreSQL riêng ở loopback, các DB demo và test tách biệt. Bản clone sạch nằm trên cùng máy. Vite gặp lỗi quyền đọc thư mục cha của clone trong sandbox, build lại ngoài sandbox thành công. Cấu hình lại theo [hướng dẫn QA](../deployment-guide.md).

**Minh chứng** gồm [log npm test](evidence/npm-test-c907ca8.txt), [đo 13 route](evidence/edge-c907ca8.txt), [luồng TV5 và TV7](evidence/edge-cc0059c.txt), [ảnh dashboard](evidence/dashboard-c907ca8.png), [ảnh quản lý đơn](evidence/bookings-c907ca8.png), [test HTTP](../../backend/tests/integration.test.js) và [bug log](bug-log.md). Các test đơn vị dùng service giả hoặc stub để thử nhánh lỗi, kể cả 501. Các ca nghiệm thu HTTP dùng makeRouter, JWT, service và DB thật. Postman được kiểm cấu trúc, không chạy collection thủ công.

## Bốn kịch bản liên module

| Ca | Expected | Actual trên HTTP và PostgreSQL | Kết quả |
|---|---|---|---|
| E2E-01 | Đăng ký đến trả chỗ | Hai sinh viên đăng ký. Tìm, đặt, duyệt, check-in tại start, trả sau 30 phút. Đọc lại COMPLETED và hai timestamp đúng | Pass |
| E2E-02 | Xung đột, sai chủ, nhả ghế | Mỗi cặp POST đồng thời trả 201 và 409. Sai chủ 404. Hủy, đặt lại và từ chối thành công | Pass |
| E2E-03 | Đúng start, +15 và end | Tick timer thật trong clock test làm đơn chờ hết hạn trước API đọc. +14:59 nhận được, +15 vắng, tại end tự hoàn tất, sync lặp không đổi dữ liệu | Pass |
| E2E-04 | Bảo trì nguyên tử, vi phạm và KPI | Preview lệch trả 409. Xác nhận đúng hủy đơn. Gỡ không phục hồi. OPEN → RESOLVED. 9 đơn, 2 COMPLETED, 1 NO_SHOW, tỷ lệ 1/3 | Pass |

Các luồng chạy trong cùng schema tạm theo thứ tự, tổng E2E-04 tính cả dữ liệu ba luồng trước. Đối chiếu riêng DB trình duyệt cho ngày 24/12/2026 cho thấy 8 đơn, 5 CANCELLED, 3 REJECTED, tỷ lệ N/A. Không cộng lượt UI hay số kịch bản E2E vào số test do Node báo.

## 51 ca cốt lõi theo kế hoạch

Các ca tự động đã chạy lại tại `c907ca8`. Kiểm UI/DB ban đầu tại `cc0059c`, bổ sung biên check-in tại `3f31bf2`, kiểm lại bố cục tại `c907ca8`. Đây là cách nhóm các kiểm tra theo yêu cầu. Các ca có thể dùng chung một lượt HTTP hoặc nhiều assertion. A dùng accounts.test.js và HTTP, R dùng khởi tạo và nhóm TV2, D dùng discovery.test.js, E2E-01 và Edge, B dùng booking.test.js và tranh chấp HTTP. M dùng E2E-01/02 và Edge, C dùng check-in-out.test.js và E2E-01/03, O dùng E2E-04 và test transaction TV4/TV7, S dùng dashboard.test.js, E2E-04 và Edge.

| ID | Owner | Tình huống | Expected | Actual | Kết quả |
|---|---|---|---|---|---|
| A1 | TV1 | Đăng ký STUDENT và email trùng | 201 và 409 EMAIL_EXISTS | Tạo được sinh viên, từ chối email trùng | Pass |
| A2 | TV1 | JWT, cookie, hồ sơ | HttpOnly, SameSite Strict, sửa tên | Cookie đúng và GET /me đọc tên mới | Pass |
| A3 | TV1 | Origin, role, khóa cuối | 403, 403, 409 | Chặn Origin sai, sai vai trò và LAST_ACTIVE_ADMIN | Pass |
| A4 | TV1 | Mật khẩu | Xác thực mật khẩu cũ, thu hồi token | Sai mật khẩu bị từ chối, đổi đúng trả 200 rồi cookie cũ 401 | Pass |
| A5 | TV1 | Khóa và mở | Token bị thu hồi vĩnh viễn | 401 ACCOUNT_DISABLED rồi 401 SESSION_EXPIRED | Pass |
| A6 | TV1 | Hai admin tự khóa đồng thời | Giữ ít nhất một admin | Một admin vẫn hoạt động | Pass |
| A7 | TV1 | Logout | Các phiên cũ hết hiệu lực | Đăng xuất 200, truy cập lại bị 401 | Pass |
| R1 | TV2 | DB rỗng và seed | 10 bảng, hai vai trò | 10 bảng, 2 phòng, 5 ghế, 24 slot, 3 tài khoản | Pass |
| R2 | TV2 | Phòng trùng tên | 409 DUPLICATE_RESOURCE | 409, đúng mã | Pass |
| R3 | TV2 | Tiện ích sai khi tạo phòng | 400 và rollback | 400, tạo lại cùng tên được | Pass |
| R4 | TV2 | Sửa/lọc phòng | Tên tìm kiếm được trim | Tìm “ qa ” thấy vị trí C1 | Pass |
| R5 | TV2 | Bàn, ghế | Tạo, sửa, chặn thêm dưới bàn tắt | 201, 200 và 400 | Pass |
| R6 | TV2 | Tiện ích | Thêm, đổi tên và phân trang | 201, 200, total 5 khi limit 1 | Pass |
| R7 | TV2 | Thời lượng và lịch sử slot | Từ chối 120 phút, bảo toàn ID giờ cũ | 400, slot cũ inactive, bật lại trùng ID | Pass |
| R8 | TV2 | Vô hiệu tài nguyên có đơn | 409 RESOURCE_IN_USE | Chặn phòng, bàn, ghế và danh sách slot trống | Pass |
| D1 | TV3 | Chỉ còn chỗ | lọc trước phân trang | 2 phòng với limit 1, sau đặt cùng giờ còn 0 cho sinh viên đó | Pass |
| D2 | TV3 | Chi tiết và ghế | Slot đúng phòng, không lộ dữ liệu người đặt | Schema PublicSpace và Availability hợp lệ | Pass |
| D3 | TV3 | Thiếu ngày/giờ hoặc giờ lẻ | 400 | Validator và service từ chối (unit) | Pass |
| D4 | TV3 | Chuyển sang đặt | Đủ 4 tham số | Edge chuyển đúng seatId, slotId, date và spaceId | Pass |
| B1 | TV4 | Tạo đơn | 201 PENDING và mã BK hợp lệ | DTO qua schema, mã dùng được khi check-in | Pass |
| B2 | TV4 | Hai người cùng ghế | Một 201, một 409 | SEAT_UNAVAILABLE, đúng số bản ghi | Pass |
| B3 | TV4 | Một người hai ghế | Một 201, một 409 | STUDENT_SLOT_CONFLICT cả khi khác phòng | Pass |
| B4 | TV4 | Ngày +7 và +8 | Cho phép +7, từ chối +8 | UTC và cửa sổ ngày đúng | Pass |
| B5 | TV4 | Đặt lại tại start | 400 INVALID_TIME | 400, đơn cũ EXPIRED | Pass |
| B6 | TV4 | Ghế tắt hoặc sai phòng | 404 hoặc INVALID_SLOT | 404 và INVALID_SLOT | Pass |
| B7 | TV4 | Rollback transaction của caller | Không lưu khi rollback | Không còn đơn sau rollback | Pass |
| B8 | TV4 | Giữ chỗ và bảo trì đồng thời | Không đồng thời có block và đơn active | Truy vấn kiểm tra 0 bản ghi chồng | Pass |
| M1 | TV5 | Lọc danh sách admin | Trả booking và student đúng | Tìm theo người, phòng, ngày và PENDING đúng | Pass |
| M2 | TV5 | Duyệt | Sinh viên thấy CONFIRMED | Danh sách API và hai trình duyệt đồng nhất | Pass |
| M3 | TV5 | Sai chủ | 404 xem/hủy | Cả hai trả 404 | Pass |
| M4 | TV5 | Hủy | CANCELLED và nhả ghế | Sinh viên khác đặt lại được | Pass |
| M5 | TV5 | Từ chối | Bắt buộc lý do | Thiếu trả 400, đủ trả REJECTED | Pass |
| M6 | TV5 | Thao tác lặp/sau hạn | 409 | Duyệt đơn bị từ chối hoặc EXPIRED trả 409 | Pass |
| C1 | TV6 | Mã không tồn tại | 404 | 404 NOT_FOUND | Pass |
| C2 | TV6 | Trước start 1 giây | 400 INVALID_TIME | 400, đơn còn CONFIRMED | Pass |
| C3 | TV6 | Hai check-in tại start | Một 200 và một 409 | IN_USE và INVALID_STATE | Pass |
| C4 | TV6 | Check-in +14:59 | 200 IN_USE | 200 IN_USE | Pass |
| C5 | TV6 | Đúng +15 phút | 409 và NO_SHOW | 409, DB là NO_SHOW | Pass |
| C6 | TV6 | Trả trước end | 200 COMPLETED | checkedOutAt khớp clock | Pass |
| C7 | TV6 | Trả tại end | 409, tự hoàn tất | COMPLETED và checkedOutAt bằng endAt | Pass |
| C8 | TV6 | Scheduler và đồng bộ lặp | 60 giây, không overlap, dừng an toàn | Job chuyển EXPIRED trước truy vấn HTTP, sync lặp 0/0/0, test lifecycle đạt | Pass |
| O1 | TV7 | Preview | Danh sách khớp đơn đã duyệt | Đúng ID đơn | Pass |
| O2 | TV7 | Impact thay đổi | 409, không tạo block | IMPACT_CHANGED, vẫn CONFIRMED, 0 block | Pass |
| O3 | TV7 | Xác nhận | Block và hủy cùng transaction | CANCELLED, chặn đặt và tắt ghế | Pass |
| O4 | TV7 | Gỡ | Không khôi phục, gỡ lại lỗi | Vẫn CANCELLED, ghế trống, gỡ lại 409 | Pass |
| O5 | TV7 | Rollback | Cả hai thay đổi được hoàn tác | DB giữ PENDING, không có block | Pass |
| O6 | TV7 | Chủ đơn báo vi phạm | 201 cho chủ, 404 cho người khác | reporterId đúng phiên và 404 | Pass |
| O7 | TV7 | Xử lý | OPEN sang RESOLVED một lần | Ghi chú được gửi, xử lý lần hai 409 | Pass |
| S1 | TV8 | Khoảng ngày và quyền | Chỉ admin, giới hạn 31 ngày | STUDENT 403, test 31/32 ngày đúng | Pass |
| S2 | TV8 | Tổng và tỷ lệ | 9 đơn, 1 vắng trên 3 | 9, noShowRate = 1/3, đủ 8 trạng thái | Pass |
| S3 | TV8 | Mẫu số 0 | API null, UI N/A | Phòng chưa có đơn trả null, Edge hiện N/A | Pass |

## Kiểm tra bổ sung

- Clone local tại [cc0059c](evidence/npm-test-cc0059c.txt) đạt 115/115. Sau sửa thông báo đến sớm, [3f31bf2](evidence/npm-test-3f31bf2.txt) đạt 116/116 cả trên clone và workspace. Cập nhật clone đến c907ca8, chạy lại 116/116. Không thay lockfile hay migration giữa các lần chạy.
- Trên frontend đã build và PostgreSQL thật, chỉ clock máy chủ trong tiến trình QA được điều khiển. Edge hiện hướng dẫn đến sớm (400), check-in tại start (200), chặn lặp (409), check-out trước end (200). Hai tài khoản admin khác nhau cùng check-in một mã nhận 409/200. UI khóa cả hai nút với mã sai và chuẩn hóa chữ thường.
- Hai hồ sơ sinh viên cùng đặt ghế G01 trên Edge nhận 409/201. Bên thua trở lại đúng phòng, ngày và slot. Preview rỗng rồi tạo đơn mới trước khi xác nhận bảo trì trả 409 IMPACT_CHANGED. Khi khóa tài khoản, truy cập tìm phòng, báo vi phạm và check-in với cookie cũ đều trả 401 ACCOUNT_DISABLED. Đã mở lại tài khoản QA.
- Tại c907ca8, đổi vai trò thành sinh viên trong tab thứ hai rồi gửi check-in từ tab admin cũ nhận 403 và thông báo thiếu quyền. Đăng xuất tab thứ hai rồi thử lại nhận 401, trình duyệt chuyển về /auth. Ghế IN_USE ở đúng giờ bắt đầu trả available=false, reason=PAST, không lộ mã đơn hoặc người đặt.
- Lượt thử song song logout dùng chung tài khoản có một phiên bị thu hồi, HTTP 401. Khi tách các lượt thử, đăng xuất hai vai trò thành công. Các lỗi HTTP 400/404/409 ở ca âm là kết quả dự kiến.

## Phần chưa kiểm chứng

- **Not run** trên máy vật lý khác, Node 22, trình duyệt khác hoặc thiết bị di động thật. Đã dùng clone mới cùng máy và thay đổi viewport.
- **Not run** cho tải lớn, nhiều replica, hosting công khai và mọi nhánh lỗi trên từng màn hình.
- **Không có ca Blocked** trong bốn E2E. Các kết quả starter và ảnh fixture trong tài liệu module thuộc các mốc cũ.

## Bổ sung NV02 ngày 25/12/2026

Xem [báo cáo riêng](nv02.md) cho AC02.1–10, build, trình duyệt và regression trên workspace phát triển từ main 5d5cc5c. Số liệu V1 ở trên thuộc các lần nghiệm thu trước.
