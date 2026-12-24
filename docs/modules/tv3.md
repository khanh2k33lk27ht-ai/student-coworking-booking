# TV3 — Tìm chỗ học & UI chung (`discovery`)
WBS 1.3 (1.3.1, 1.3.2, 1.3.3); PBI-03. Danh sách, chi tiết, trạng thái khả dụng và shell/UI dùng chung.

## Phạm vi / FR / User story
Tuân thủ [business rules](../srs/business-rules.md) BR01–03, BR07–08 và [API Contract v1](../../contracts/README.md).
- **Actor:** `STUDENT` (truy cập 3 API discovery); `ADMIN` bị chặn `403 FORBIDDEN`.
- **FR-03.1 Danh sách & lọc không gian:** Chỉ trả `spaces.is_active = true` và `amenities.is_active = true`. Hỗ trợ `q` (trim, không phân biệt hoa thường trên `name`/`location`, escape `%`/`_`/`\`), `amenityId`, `date` + `startLocal` (bắt buộc truyền cùng nhau, nằm trong cửa sổ `[hôm nay, hôm nay + 7]` theo `Asia/Ho_Chi_Minh` và đúng giờ tròn `HH:00`), `onlyAvailable=true` (yêu cầu đủ `date` + `startLocal`, kiểm ghế qua `BookingService.getAvailability` của TV4). Phân trang ổn định `id ASC`.
- **FR-03.2 Chi tiết không gian:** Chỉ trả space đang hoạt động cùng danh sách `time_slots` đang hoạt động, sắp xếp `start_local ASC, id ASC`. Space không tồn tại hoặc inactive trả `404 NOT_FOUND`.
- **FR-03.3 Trạng thái khả dụng ghế:** Gọi `syncDueBookings` (một lần trước khi đọc) và ủy quyền cho `BookingService.getAvailability` của TV4; lọc chiếu DTO nghiêm ngặt theo schema OpenAPI (`seatId`, `seatCode`, `deskId`, `deskCode`, `available`, `reason`), không tiết lộ danh tính/mã đơn của sinh viên khác.
- **FR-03.4 UI chung & điều phối:** Một React shell (`AppLayout`), `routes.jsx` (13 route / 10 nhóm), `AuthContext` + `RouteGuard` fail-closed (kết nối `GET /me` của TV1, chỉ `dev_preview` khi chạy Vite DEV gặp `501 AUTH_NOT_IMPLEMENTED`), bộ component dùng chung (`UiPrimitives.jsx`), và chuyển tham số `seatId` + `slotId` + `date` (+ `spaceId`) sang TV4 `/student/booking`.

### User Stories & tiêu chí chấp nhận
- **US-03.1:** Là sinh viên, tôi tìm/lọc không gian theo tên, vị trí, tiện ích, ngày/giờ và trạng thái còn chỗ trống để chọn nhanh phòng phù hợp.
- **US-03.2:** Là sinh viên, tôi xem giờ mở cửa, nội quy, tiện ích và sơ đồ ghế theo bàn (phân biệt rõ trống / đang chọn / đã giữ / bảo trì / ngừng hoạt động / đã qua giờ / bạn đã có đơn cùng giờ) mà không lộ thông tin sinh viên khác.
- **US-03.3:** Là sinh viên, tôi chọn ghế trống và chuyển sang trang xác nhận đặt chỗ của TV4; nếu quay lại do xung đột `409`, giao diện báo rõ và cho tải lại sơ đồ ghế.
- **US-03.4:** Là thành viên nhóm, tôi dùng chung layout, menu theo vai trò, route guard, `api.js` và bộ component dùng chung để giữ giao diện nhất quán trên 10 nhóm màn.

### Use Case chính
1. Sinh viên mở `/student/discovery` → FE gọi `listSpaces` → hiển thị thẻ không gian hoặc loading/empty/error.
2. Sinh viên nhập bộ lọc (tùy chọn `onlyAvailable=true` kèm `date` + `startLocal`) → FE gửi `listSpaces` → BE kiểm quy tắc giờ VN, nếu `onlyAvailable=true` thì `syncDueBookings` + gọi TV4 `getAvailability` cho từng không gian có slot trùng giờ.
3. Sinh viên chọn một không gian → FE gọi `getSpace` → chọn ngày/khung giờ → FE gọi `getAvailability` → hiển thị sơ đồ ghế theo bàn.
4. Sinh viên chọn một ghế `available=true` → bấm **Tiếp tục →** → điều hướng `/student/booking?seatId=...&slotId=...&date=...&spaceId=...` kèm `location.state`.

## API Contract (operationId)
- `listSpaces`: `GET /api/v1/spaces` (`STUDENT`) — Tìm / lọc không gian đang hoạt động (`PublicSpace[] + meta`).
- `getSpace`: `GET /api/v1/spaces/{id}` (`STUDENT`) — Chi tiết không gian & các slot đang hoạt động (`SpaceDetail`).
- `getAvailability`: `GET /api/v1/spaces/{id}/availability` (`STUDENT`) — Khả dụng ghế qua `BookingService` của TV4 (`Availability`).

## Thành phần bàn giao (WBS 1.3)
- **Backend:** `backend/src/modules/discovery/{time.js,repository.js,service.js,routes.js}`.
- **Shared UI:** `frontend/src/layouts/AppLayout.jsx`, `frontend/src/app/{App.jsx,routes.jsx}`, `frontend/src/components/{AuthContext.jsx,RouteGuard.jsx,UiPrimitives.jsx}`, `frontend/src/services/api.js`, `frontend/src/styles/global.css`, `frontend/index.html`.
- **Feature UI:** `frontend/src/features/discovery/{index.jsx,SpaceCard.jsx,SpaceDetailPanel.jsx,utils.js,discovery.css}`.
- **UI/UX:** [docs/ui/README.md](../ui/README.md), [10 wireframe SVG](../ui/wireframes/README.md), [Luồng 1 HTML prototype](../ui/prototypes/flow-1-student-booking.html), [Luồng 2 HTML prototype](../ui/prototypes/flow-2-admin-operations.html).

**Trạng thái tích hợp:** Đã đồng bộ nền `develop` (`a07ce2e`, đủ 8/8 module) và kiểm thử trực tiếp trên **PostgreSQL 17.4 + Express + Vite + Chrome thật** cùng auth cookie TV1, seed tài nguyên TV2, `BookingService` TV4 và bảo trì TV7.

## Test case module
| TC ID | US/FR | Input / steps | Expected | Actual | Status | Evidence SHA |
|---|---|---|---|---|---|---|
| TC-TV3-01 | FR-03.1 | Helper thời gian VN: chuyển ngày UTC sang `Asia/Ho_Chi_Minh`, biên `day -1 / 0 / +7 / +8`, `09:00` vs `09:30`, `localToUtcIso`, `escapeLike` | Đúng múi giờ +07:00, cửa sổ hôm nay..+7, giờ tròn HH:00, escape `%/_/\` | Đúng | Pass (unit) | `a07ce2e`+fix |
| TC-TV3-02 | FR-03.1 | Repository `listSpaces`: fake DB kiểm SQL `q='  100%_  '`, `amenityId=1`, `startLocal='09:00'`, phân trang | Chỉ `is_active=true`, slot trong `[opens_at, closes_at]`, tham số hóa `$1..$n`, `ORDER BY s.id ASC`, `opensAt/closesAt` dạng `HH:mm` | Đúng | Pass (unit) | `4bb113a` |
| TC-TV3-03 | FR-03.2 | Repository `getSpaceById`: space không tồn tại/inactive và space active có slots | Trả `null` nếu inactive/missing; slots chỉ `is_active=true` trong `[opens_at, closes_at]`, `ORDER BY start_local ASC, id ASC`, hợp lệ OpenAPI | Đúng | Pass (unit) | `4bb113a` |
| TC-TV3-04 | FR-03.1 | Service `listSpaces`: chỉ truyền `date`, chỉ `startLocal`, `onlyAvailable=true` thiếu ngày/giờ, ngày ngoài biên, `09:30` | `400 INVALID_INPUT` / `OUTSIDE_BOOKING_WINDOW` / `INVALID_SLOT` | Đúng | Pass (unit) | `d252e52` |
| TC-TV3-05 | FR-03.1 | Service `listSpaces` với `onlyAvailable=true`: 4 space (booked/free/maint/free), `page=2&limit=1` | Gọi `syncDueBookings` 1 lần trước `getAvailability`, lọc đúng 2 space còn ghế, `meta.total=2`, trả space id=4 | Đúng | Pass (unit) | `d252e52` |
| TC-TV3-06 | FR-03.3 | Service `getAvailability`: service giả trả kèm `userId`, `studentEmail`, `bookingCode`, `internalNote`; sync ném lỗi tạm | Sync lỗi tạm không chặn; DTO đầu ra loại bỏ toàn bộ trường ngoài schema OpenAPI | Đúng | Pass (unit) | `d252e52` |
| TC-TV3-07 | FR-03.3 | Service gọi khi TV4 `BookingService` ném `501 NOT_IMPLEMENTED` | Truyền thẳng `501 NOT_IMPLEMENTED`, không giả danh sách rỗng hay thành công | Đúng | Pass (unit) | `d252e52` |
| TC-TV3-08 | FR-03.2 | Service `getSpace(123)` khi repo trả `null` | Ném `404 NOT_FOUND` | Đúng | Pass (unit) | `d252e52` |
| TC-TV3-09 | Bảo mật | Gọi `GET /api/v1/spaces` qua `makeRouter('discovery', handlers)` không có cookie; `requireRoles(['STUDENT'])` với actor `ADMIN` qua Express `errorHandler` | Trả `401 UNAUTHENTICATED` (TV1 auth thật); `ADMIN` bị từ chối `403 FORBIDDEN`; handler trả envelope khớp OpenAPI | Đúng | Pass (unit) | `a07ce2e`+fix |
| TC-TV3-10 | FR-03.1 | `validateOperation` cho tham số `listSpaces`/`getSpace`/`getAvailability` (`page=0`, `limit=101`, `startLocal='9:00'`, key lạ, `id=0`, `2030-02-30`, coercion `onlyAvailable='true'`) | Từ chối `400 INVALID_INPUT` các giá trị sai; chuẩn hóa boolean/number hợp lệ | Đúng | Pass (unit) | `d252e52` |
| TC-TV3-11 | FR-03.4 | Helper FE `discovery/utils.js`: `formatDateVi`, `deriveStartLocalOptions`, `groupSeatsByDesk`, `buildBookingHandoffUrl`, `describeDiscoveryError` | Nhóm đúng bàn/ghế sắp xếp chuẩn; URL bàn giao chứa `seatId/slotId/date/spaceId`; thông báo 409/501 đúng | Đúng | Pass (unit) | `d252e52` |
| TC-TV3-12 | Bảo mật | **API+DB thật (PostgreSQL 17.4):** chưa đăng nhập gọi `/spaces`; `ADMIN` gọi `/spaces`, `/spaces/1`, `/spaces/1/availability`; `STUDENT` bị khóa rồi mở lại vẫn dùng cookie cũ | `401 UNAUTHENTICATED`; `403 FORBIDDEN`; `401 ACCOUNT_DISABLED` rồi `401 SESSION_EXPIRED` | Đạt 100% qua `TV3_TEST_DATABASE_URL` (`backend/tests/discovery.test.js` #12) | **Pass** | tích hợp `a07ce2e` |
| TC-TV3-13 | FR-03.1 | **API+DB thật (PostgreSQL 17.4):** tạo thêm space rồi soft-disable; lọc `q='phòng học b'`, `amenityId` (`Điều hòa`), `date`+`startLocal=09:00`+`onlyAvailable=true` khi `Phòng học B` hết ghế | Space inactive bị ẩn (`listSpaces` chỉ trả 2 phòng active, `getSpace` trả `404`); lọc `q`/`amenityId`/`onlyAvailable` trả đúng phòng khớp OpenAPI | Đạt 100% qua `TV3_TEST_DATABASE_URL` (`backend/tests/discovery.test.js` #12) | **Pass** | tích hợp `a07ce2e` |
| TC-TV3-14 | FR-03.3 | **API+DB thật (PostgreSQL 17.4):** `student2` đặt `G01` và admin duyệt (`CONFIRMED`), admin chặn bảo trì `G02`, `G03` trống; sau đó `student1` đặt `Phòng học B` cùng khung `10:00` | `G01=BOOKED`, `G02=MAINTENANCE`, `G03=AVAILABLE` → đổi thành `STUDENT_SLOT_CONFLICT`; payload JSON không chứa email/tên/mã đơn của `student2` | Đạt 100% qua `TV3_TEST_DATABASE_URL` (`backend/tests/discovery.test.js` #12) | **Pass** | tích hợp `a07ce2e` |
| TC-TV3-15 | FR-03.4 | **UI tích hợp thật 2 vai trò (Chrome + PostgreSQL 17.4 + Express + Vite):** chưa đăng nhập `/student/discovery` → redirect `/auth`; đăng nhập `student1` → chọn `G03` (`09:00`) → TV4 đặt `201` (`BK-UTRXJK6TUA`); tranh chấp thật `409` ở `10:00` → quay lại TV3 thấy banner `409` & `G03 Đã giữ`; đăng xuất → đăng nhập `admin` → vào `/student/discovery` bị chặn `403` | Điều hướng đúng 2 vai trò, cookie HttpOnly thật, không lỗi console (`CONSOLE_EXCEPTIONS: 0`), khớp ảnh `07`–`10` | Đạt 100% trên Chrome thật (0 lỗi console) | **Pass** | tích hợp `a07ce2e` |

## Minh chứng / PR
- **PR ban đầu (đã merge `develop`):** https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/3 (`8f5c5fb`, gồm `d252e52`, `4bb113a`).
- **Kiểm thử tự động (`backend/tests/discovery.test.js`):**
  - Chạy không DB (`node --test tests/discovery.test.js`): **11/11 pass**, 1 skipped (`TC-TV3-12..14` cần `TV3_TEST_DATABASE_URL`).
  - Chạy với **PostgreSQL 17.4 thật** (`TV3_TEST_DATABASE_URL=... node --test tests/discovery.test.js`): **12/12 pass, 0 fail, 0 skipped** (`2.91s`), phủ trọn `TC-TV3-01`…`TC-TV3-14` trên `createApp()` thật + TV1/TV2/TV4/TV7 thật.
- **Kiểm thử UI 2 vai trò thật (`TC-TV3-15`):** chạy thật `db:init`, `db:seed`, `backend/src/modules/accounts/seed.js`, Express + Vite + Headless Chrome (`CONSOLE_EXCEPTIONS: 0`), 4 ảnh minh chứng thật tại [docs/ui/screenshots/README.md](../ui/screenshots/README.md) (`07-real-db-student-discovery.png` … `10-real-db-admin-guard-403.png`).
- **Build production (`npm run build`):** thành công trên nền `develop` (`64 modules`).
- **Lưu ý toàn repo (ngoài phạm vi TV3):** khi chạy `npm test` trên `develop` (`a07ce2e`), 3 test ở `backend/tests/dashboard.test.js` (TV8) đang fail do TV1 đổi `requireRoles` sang `next(AppError)` — TV3 giữ nguyên phạm vi, không tự sửa file của TV8 và báo TV8 cập nhật.
