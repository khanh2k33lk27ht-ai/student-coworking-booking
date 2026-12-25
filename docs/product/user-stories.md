# User Stories & Tiêu chí chấp nhận — StudySpace

Tài liệu tổng hợp toàn bộ **31 User Story** của hệ thống StudySpace (gồm **28 User Story cốt lõi** trên 8 module `PBI-01` → `PBI-08` và **3 User Story nâng cấp v1.1** của `PBI-09`), kèm tiêu chí chấp nhận (Acceptance Criteria — AC), quy tắc nghiệp vụ và mã kiểm thử tương ứng.

---

## PBI-01 · Tài khoản & Xác thực (TV1 — Đặng Đình Khánh)

Nguồn chi tiết: [docs/modules/tv1.md](../modules/tv1.md) · Quy tắc: `BR10` · Ca cốt lõi: `A1–A7`.

| ID | User Story | Tiêu chí chấp nhận (AC) | API (`operationId`) |
|---|---|---|---|
| **US-01.1** | Là **Sinh viên**, tôi muốn tự đăng ký và đăng nhập tài khoản để sử dụng dịch vụ đặt chỗ học. | Email được trim và chuyển chữ thường, kiểm tra duy nhất (`409 EMAIL_EXISTS`). Tự đăng ký chỉ tạo vai trò `STUDENT` và không tự cấp cookie phiên. Đăng nhập đúng cấp cookie `HttpOnly`, `SameSite=Strict`; sai thông tin hoặc tài khoản khóa trả `401`. | `register`, `login` |
| **US-01.2** | Là **Người dùng đã đăng nhập**, tôi muốn cập nhật họ tên, đổi mật khẩu và đăng xuất để bảo vệ tài khoản cá nhân. | Chỉ cho phép cập nhật `fullName`. Đổi mật khẩu bắt buộc nhập đúng mật khẩu hiện tại (`401` nếu sai). Đổi mật khẩu thành công hoặc đăng xuất tăng `token_version`, xóa cookie và vô hiệu mọi phiên cũ. | `getMe`, `patchMe`, `changePassword`, `logout` |
| **US-01.3** | Là **Quản trị viên**, tôi muốn tìm kiếm, lọc và khóa/mở tài khoản người dùng để kiểm soát quyền truy cập hệ thống. | Hỗ trợ tìm theo email/họ tên, lọc theo vai trò và trạng thái, có phân trang. Khóa tài khoản lập tức thu hồi phiên; mở lại yêu cầu đăng nhập mới. Không cho phép khóa `ADMIN` hoạt động cuối cùng (`409 LAST_ACTIVE_ADMIN`). | `adminListUsers`, `adminSetUserStatus` |
| **US-01.4** | Là **Hệ thống / Các module**, tôi cần xác thực phiên và phân quyền tập trung ở backend để tránh giả mạo danh tính. | Mọi request ghi kiểm tra `Origin == APP_ORIGIN` (`403` nếu sai). `requireAuth` xác minh JWT HS256, `is_active`, `role` và `token_version` từ PostgreSQL; không tin dữ liệu danh tính/vai trò từ client. | `health`, `dbHealth`, middleware toàn cục |

---

## PBI-02 · Quản trị Tài nguyên & CSDL (TV2 — Nguyễn Văn An)

Nguồn chi tiết: [docs/modules/tv2.md](../modules/tv2.md) · Quy tắc: `BR07–BR08`, `BR12` · Ca cốt lõi: `R1–R8`.

| ID | User Story | Tiêu chí chấp nhận (AC) | API (`operationId`) |
|---|---|---|---|
| **US-02.1** | Là **Quản trị viên**, tôi muốn xem, tạo và cập nhật không gian học tập (tên, mã, vị trí, giờ mở/đóng, tiện ích, metadata sơ đồ) để quản lý danh mục phòng học. | Tên phòng và mã phòng là duy nhất (`409 DUPLICATE_RESOURCE`). Giờ mở cửa phải nhỏ hơn giờ đóng cửa (`400`). Không xóa vật lý; tắt phòng đang có đơn `PENDING`/`CONFIRMED`/`IN_USE` hoặc bảo trì đang bật trả `409 RESOURCE_IN_USE`. | `adminListSpaces`, `adminCreateSpace`, `adminPatchSpace`, `adminGetResources` |
| **US-02.2** | Là **Quản trị viên**, tôi muốn tạo và cập nhật bàn (`desk`) và ghế (`seat`) trong từng không gian để phản ánh đúng bố trí vật lý của phòng. | Mã bàn duy nhất trong phòng; mã ghế duy nhất trong bàn. Không cho thêm ghế dưới bàn đã ngừng hoạt động (`400`). Vô hiệu hóa bàn/ghế có đơn đang giữ chỗ hoặc bảo trì hoạt động trả `409 RESOURCE_IN_USE`. | `adminCreateDesk`, `adminPatchDesk`, `adminCreateSeat`, `adminPatchSeat` |
| **US-02.3** | Là **Quản trị viên**, tôi muốn tạo và quản lý danh mục tiện ích (`amenity`) để gắn cho các phòng học. | Tên tiện ích duy nhất (`409`), có lọc và phân trang. Không cho vô hiệu hóa tiện ích đang gắn với không gian còn hoạt động (`409`). | `adminListAmenities`, `adminCreateAmenity`, `adminPatchAmenity` |
| **US-02.4** | Là **Quản trị viên**, tôi muốn cấu hình danh sách khung giờ 60 phút cho từng phòng để sinh viên đặt chỗ đúng giờ mở cửa. | Khung giờ phải bắt đầu tròn giờ (`HH:00`), dài đúng 60 phút, nằm trong `[opensAt, closesAt]` và không trùng giờ bắt đầu. Thay đổi cấu hình slot bảo toàn ID lịch sử (chuyển slot bỏ đi sang `is_active=false`, kích hoạt lại cùng ID nếu bật lại) và chặn nếu ảnh hưởng đơn/bảo trì còn hiệu lực (`409`). | `adminPutSlots` |

---

## PBI-03 · Tìm chỗ học & Khung giao diện dùng chung (TV3 — Trần Hoàng Tiến)

Nguồn chi tiết: [docs/modules/tv3.md](../modules/tv3.md) · Quy tắc: `BR01–BR03`, `BR07–BR08`, `BR13` · Ca cốt lõi: `D1–D4`.

| ID | User Story | Tiêu chí chấp nhận (AC) | API (`operationId`) |
|---|---|---|---|
| **US-03.1** | Là **Sinh viên**, tôi muốn tìm kiếm và lọc phòng học theo từ khóa, tiện ích, ngày/giờ và trạng thái còn chỗ trống để chọn nhanh không gian phù hợp. | Chỉ trả không gian và tiện ích đang hoạt động. Tham số `date` và `startLocal` phải đi cặp, thuộc `[hôm nay, +7 ngày]` theo `Asia/Ho_Chi_Minh` và đúng giờ tròn (`400` nếu sai). `onlyAvailable=true` đồng bộ trạng thái rồi lọc đúng phòng còn ghế đặt được. | `listSpaces` |
| **US-03.2** | Là **Sinh viên**, tôi muốn xem thông tin chi tiết phòng (giờ mở cửa, nội quy, tiện ích) và sơ đồ trạng thái từng ghế theo khung giờ mà không bị lộ thông tin người khác. | Không gian không tồn tại hoặc đã tắt trả `404`. Sơ đồ ghế hiển thị rõ trạng thái từng ghế (`AVAILABLE`, `BOOKED`, `MAINTENANCE`, `INACTIVE`, `PAST`, `STUDENT_SLOT_CONFLICT`), không trả tên/email/mã đơn của sinh viên khác. | `getSpace`, `getAvailability` |
| **US-03.3** | Là **Sinh viên**, tôi muốn chọn một ghế trống và chuyển sang màn hình xác nhận đặt chỗ, đồng thời được tải lại sơ đồ nhanh khi gặp xung đột `409`. | Chuyển đầy đủ `seatId`, `slotId`, `date`, `spaceId` sang `/student/booking`. Khi bị xung đột `409` quay lại, giữ đúng phòng/ngày/khung giờ để chọn ghế khác. | Giao diện `/student/discovery` → `/student/booking` |
| **US-03.4** | Là **Thành viên phát triển**, tôi muốn dùng chung bố cục, điều hướng theo vai trò, `RouteGuard`, `AuthContext`, `api.js` và bộ component dùng chung để giao diện toàn hệ thống nhất quán. | Một React shell phục vụ đủ 14 route cho 2 vai trò; `RouteGuard` chặn fail-closed theo `GET /me`; hiển thị tốt trên cả desktop (`1300 px`) và di động (`390 px`). | Shared UI (`AppLayout`, `RouteGuard`, `api.js`) |

---

## PBI-04 · Đặt chỗ & Lõi BookingService (TV4 — Lê Hoàng Quân)

Nguồn chi tiết: [docs/modules/tv4.md](../modules/tv4.md) · Quy tắc: `BR01–BR08`, `BR11` · Ca cốt lõi: `B1–B8`.

| ID | User Story | Tiêu chí chấp nhận (AC) | API (`operationId`) |
|---|---|---|---|
| **US-04.1** (`US-04`) | Là **Sinh viên**, tôi muốn xác nhận giữ một ghế trong khung 60 phút, nhận mã đặt chỗ `BK-` và được thông báo rõ nếu ghế vừa có người đặt hoặc bảo trì. | Hiển thị lại phòng, bàn, ghế, ngày và giờ Việt Nam trước khi gửi. Server tự suy ra `startAt`/`endAt`, khóa theo thứ tự `space → seat → user → booking` trong transaction, kiểm tra ghế trống/không trùng giờ cá nhân/không bảo trì/chưa vượt hạn mức 6 giờ/ngày, ghi đơn `PENDING` kèm mã `BK-` duy nhất (`201`) hoặc trả `409` rõ lý do khi xung đột. | `createBooking` |

---

## PBI-05 · Quản lý đơn đặt chỗ (TV5 — Phạm Sơn Tùng)

Nguồn chi tiết: [docs/modules/tv5.md](../modules/tv5.md) · Quy tắc: `BR01–BR06`, `BR10` · Ca cốt lõi: `M1–M6`.

| ID | User Story | Tiêu chí chấp nhận (AC) | API (`operationId`) |
|---|---|---|---|
| **US-TV5-01** | Là **Sinh viên**, tôi muốn xem danh sách và chi tiết các đơn đặt chỗ của mình (lọc theo trạng thái và ngày) để theo dõi lịch học cá nhân. | Chỉ trả đơn thuộc `req.user.id`, có phân trang. Xem chi tiết đơn không tồn tại hoặc thuộc sinh viên khác trả `404` không lộ dữ liệu. | `listMyBookings`, `getMyBooking` |
| **US-TV5-02** | Là **Sinh viên**, tôi muốn hủy đơn `PENDING` hoặc `CONFIRMED` trước giờ bắt đầu để nhường chỗ cho người khác khi đổi kế hoạch. | Ủy quyền `BookingService.transitionBooking(CANCEL)` chuyển sang `CANCELLED` và nhả ghế cho sinh viên khác đặt lại. Hủy đơn người khác trả `404`; hủy đơn sai trạng thái hoặc đã đến giờ bắt đầu trả `409`. | `cancelMyBooking` |
| **US-TV5-03** | Là **Quản trị viên**, tôi muốn xem và lọc toàn bộ đơn đặt chỗ kèm thông tin sinh viên để kiểm soát tình hình sử dụng không gian. | Yêu cầu quyền `ADMIN` (`403` với `STUDENT`). Trả đủ thông tin đơn và sinh viên, lọc chính xác theo `status`, `date`, `spaceId`, `userId` kèm phân trang. | `adminListBookings` |
| **US-TV5-04** | Là **Quản trị viên**, tôi muốn duyệt hoặc từ chối (kèm lý do) các đơn `PENDING` trước giờ bắt đầu để quản lý việc cấp chỗ. | Duyệt chuyển sang `CONFIRMED`; từ chối bắt buộc có `reason` không rỗng (`400` nếu thiếu), chuyển `REJECTED` và giải phóng chỗ qua `transitionBooking`. Thao tác lặp hoặc sau `startAt` trả `409`. | `approveBooking`, `rejectBooking` |

---

## PBI-06 · Nhận/Trả chỗ & Đồng bộ tự động (TV6 — Bùi Anh Khoa)

Nguồn chi tiết: [docs/modules/tv6.md](../modules/tv6.md) · Quy tắc: `BR05–BR06` · Ca cốt lõi: `C1–C8`.

| ID | User Story | Tiêu chí chấp nhận (AC) | API (`operationId`) |
|---|---|---|---|
| **US-06.1** | Là **Quản trị viên**, tôi muốn nhập mã đặt chỗ `BK-` để xác nhận sinh viên nhận chỗ (`check-in`) đúng khung thời gian quy định. | Chỉ chấp nhận quyền `ADMIN`. Đồng bộ đơn đến hạn trước thao tác. Đơn `CONFIRMED` trong `[start, start + 15 phút)` chuyển `IN_USE` và ghi `checkedInAt`. Sai mã `404`, sớm hơn `start` `400 INVALID_TIME`, từ phút thứ 15 trở đi hoặc sai trạng thái `409 INVALID_STATE`. | `checkIn` |
| **US-06.2** | Là **Quản trị viên**, tôi muốn nhập mã đặt chỗ để xác nhận trả chỗ sớm (`check-out`) nhằm ghi nhận đúng thời gian sử dụng. | Đơn `IN_USE` khi `now < end` chuyển `COMPLETED` và ghi `checkedOutAt = now`. Thao tác lặp hoặc khi đã hết giờ trả `409`. | `checkOut` |
| **US-06.3** | Là **Hệ thống**, tôi cần tự động đồng bộ các đơn quá hạn mỗi 60 giây để không có đơn giữ chỗ vô thời hạn. | Chuyển `PENDING → EXPIRED` tại `start`, `CONFIRMED → NO_SHOW` tại `start + 15 phút`, `IN_USE → COMPLETED` tại `end` (`checkedOutAt = end`). Job chống chồng lượt, idempotent và dừng an toàn khi tắt server. | `syncDueBookings` (`sync-due-bookings.js`) |

---

## PBI-07 · Bảo trì ghế & Xử lý vi phạm (TV7 — Nguyễn Hồ Việt Tuấn)

Nguồn chi tiết: [docs/modules/tv7.md](../modules/tv7.md) · Quy tắc: `BR07–BR09` · Ca cốt lõi: `O1–O7`.

| ID | User Story | Tiêu chí chấp nhận (AC) | API (`operationId`) |
|---|---|---|---|
| **US-7.1** | Là **Quản trị viên**, tôi muốn xem trước ảnh hưởng khi bảo trì một ghế/khung giờ/ngày để biết trước những đơn nào sẽ bị hủy. | Không khóa và không ghi DB. Trả danh sách `affectedBookingIds` (`PENDING`/`CONFIRMED`), hoặc `allowed=false` nếu đã có block (`MAINTENANCE_BLOCKED`) hay đơn đang ngồi (`RESOURCE_IN_USE`). | `previewMaintenance` |
| **US-7.2** | Là **Quản trị viên**, tôi muốn xác nhận tạo lịch bảo trì để chặn ghế và hủy nguyên tử các đơn tương lai bị ảnh hưởng kèm lý do. | Chạy trong một transaction với thứ tự khóa chuẩn; nếu danh sách đơn ảnh hưởng lệch `expectedAffectedBookingIds` trả `409 IMPACT_CHANGED` và rollback. Hủy qua `BookingService(CANCEL_BY_MAINTENANCE, {tx})`; lỗi bất kỳ thì không hủy đơn nào và không tạo block. | `createMaintenance` |
| **US-7.3** | Là **Quản trị viên**, tôi muốn gỡ lịch bảo trì khi ghế đã sẵn sàng hoạt động lại. | Đặt `active=false`, ghi `releasedAt`, **không** tự phục hồi các đơn đã bị hủy. Gỡ lại lần hai trả `409 INVALID_STATE`, ID không tồn tại trả `404`. | `releaseMaintenance` |
| **US-7.4** | Là **Quản trị viên**, tôi muốn xem và lọc danh sách lịch bảo trì theo khoảng ngày, ghế và trạng thái hiệu lực. | Hỗ trợ lọc `from`, `to`, `seatId`, `active`; `from > to` trả `400`; sắp xếp `startAt DESC, id DESC` có phân trang. | `listMaintenance` |
| **US-7.5** | Là **Sinh viên**, tôi muốn gửi báo cáo vi phạm gắn với đơn đặt chỗ của chính mình khi gặp sự cố tại phòng học. | Tạo báo cáo trạng thái `OPEN` với `reporterId` lấy từ phiên. Đơn không tồn tại hoặc thuộc người khác trả `404`; mô tả trống trả `400`. | `createViolation` |
| **US-7.6** | Là **Quản trị viên**, tôi muốn xem danh sách và đánh dấu xử lý các báo cáo vi phạm kèm ghi chú kết quả. | Lọc theo `status`, `bookingId`, phân trang. Chuyển nguyên tử `OPEN → RESOLVED` kèm `resolutionNote`, `resolvedBy`, `resolvedAt`; xử lý lặp trả `409 INVALID_STATE`. | `listViolations`, `resolveViolation` |

---

## PBI-08 · Dashboard Thống kê (TV8 — Đặng Đình Khánh)

Nguồn chi tiết: [docs/modules/tv8.md](../modules/tv8.md) · Quy tắc: `BR01`, `BR05–BR08`, `BR10` · Ca cốt lõi: `S1–S3`.

| ID | User Story | Tiêu chí chấp nhận (AC) | API (`operationId`) |
|---|---|---|---|
| **US-08A** | Là **Quản trị viên**, tôi muốn chọn khoảng ngày (tối đa 31 ngày) và phòng học để đối chiếu nhu cầu đặt chỗ. | Chỉ `ADMIN` truy cập được (`403` với `STUDENT`). Mặc định 7 ngày gồm hôm nay; kiểm tra khoảng ngày hợp lệ `1..31` ngày; phòng không tồn tại trả `404`, phòng ngừng hoạt động vẫn tra cứu được lịch sử. | `getStats` |
| **US-08B** | Là **Quản trị viên**, tôi muốn xem tổng đơn, phân bổ theo ngày/phòng/8 trạng thái và tỷ lệ vắng mặt (`noShowRate`) để đánh giá hiệu quả khai thác phòng học. | Đồng bộ `syncDueBookings` trước khi đọc. Mỗi đơn tính đúng một lần. `noShowRate = NO_SHOW / (NO_SHOW + IN_USE + COMPLETED)`; mẫu bằng 0 trả `null` và hiển thị `N/A` trên UI. | `getStats` |

---

## PBI-09 · Nâng cấp StudySpace v1.1 (Nguyễn Hồ Việt Tuấn)

Nguồn chi tiết: [docs/studyspace-enhancement.md](../studyspace-enhancement.md) · Quy tắc: `BR11–BR13` · Ca kiểm thử: `studyspace-enhancement.test.js`, `frontend-utils.test.js`, E2E-1..6.

| ID | User Story | Tiêu chí chấp nhận (AC) | API (`operationId`) |
|---|---|---|---|
| **US-E1** | Là **Sinh viên**, tôi muốn thấy số giờ đã đặt và còn lại trong ngày (tối đa 6 giờ/ngày trên mọi phòng) để chủ động phân bổ lịch học công bằng. | `GET /me/booking-quota` trả `usedSlots`, `remainingSlots`, `limitSlots=6` theo ngày Việt Nam (tính `PENDING` chưa qua giờ, `CONFIRMED`, `IN_USE`, `COMPLETED`, `NO_SHOW`; không tính `CANCELLED`, `REJECTED`, `EXPIRED`). Đơn thứ 7 (kể cả gửi đồng thời) bị chặn `409 DAILY_BOOKING_LIMIT_EXCEEDED`; hủy đơn sẽ hoàn lại hạn mức. | `getMyBookingQuota`, `createBooking` |
| **US-E2** | Là **Sinh viên và Quản trị viên**, tôi muốn lọc phòng đa tiêu chí, sắp xếp linh hoạt và xem/cấu hình sơ đồ chỗ ngồi trực quan theo từng kiểu phòng. | Admin cấu hình `code`, `spaceType`, `layoutType`, `building`, `floor` (mặc định `GENERAL` / `STANDARD`). Sinh viên lọc kết hợp theo `q`, `spaceType`, `building`, `floor`, `amenityIds` (đủ mọi tiện ích), `min/maxCapacity`, `onlyAvailable`, 4 kiểu `sort`, lưu bộ lọc trên URL; `SeatMap` vẽ đúng 6+1 layout từ ghế thật, hỗ trợ thu phóng và ký hiệu màu. | `listSpaces`, `getSpace`, `adminCreateSpace`, `adminPatchSpace` |
| **US-E3** | Là **Sinh viên**, tôi muốn xem bảng lịch chỗ trống 8 ngày × khung giờ của một phòng và bấm vào ô bất kỳ để mở ngay sơ đồ ghế đúng ngày giờ đó. | `GET /spaces/{id}/calendar` trả đầy đủ heatmap 8 ngày trong một request kèm `quota` từng ngày và đánh dấu `myBooking` (`★`). Số ghế trống khớp tuyệt đối với sơ đồ ghế (`seatStateSql`); bấm ô điều hướng mở đúng ngày và khung giờ tương ứng. | `getSpaceCalendar` |
