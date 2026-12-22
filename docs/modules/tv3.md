# TV3 — Tìm chỗ học & UI chung (`discovery`)

## Bản tích hợp ngày 23/12/2026

Ca D1–D4 đã chạy. Bộ lọc chỉ còn chỗ dùng chung kết quả đồng bộ trước khi lấy availability của từng phòng. Giao diện không có đường vào xem trước khi thiếu xác thực. Edge chuyển đủ seatId, slotId, date, spaceId.

Mã tích hợp ban đầu `cc0059c`, hồi quy cuối `c907ca8`. Xem [báo cáo 51 ca](../testing/test-report.md) và [log thực thi](../testing/evidence/npm-test-c907ca8.txt). Kết quả có ngày hoặc SHA khác là lịch sử kiểm thử của nhánh module.

WBS 1.3 (1.3.1, 1.3.2, 1.3.3); PBI-03. Danh sách, chi tiết, trạng thái khả dụng và shell/UI dùng chung.

## Phạm vi / FR / User story
Tuân thủ [business rules](../srs/business-rules.md) BR01–03, BR07–08 và [API Contract v1](../../contracts/README.md).
- **Actor:** `STUDENT` (truy cập 3 API discovery); `ADMIN` bị chặn `403 FORBIDDEN`.
- **FR-03.1 Danh sách & lọc không gian:** Chỉ trả `spaces.is_active = true` và `amenities.is_active = true`. Hỗ trợ `q` (trim, không phân biệt hoa thường trên `name`/`location`, escape `%`/`_`/`\`), `amenityId`, `date` + `startLocal` (bắt buộc truyền cùng nhau, nằm trong cửa sổ `[hôm nay, hôm nay + 7]` theo `Asia/Ho_Chi_Minh` và đúng giờ tròn `HH:00`), `onlyAvailable=true` (yêu cầu đủ `date` + `startLocal`, kiểm ghế qua `BookingService.getAvailability` của TV4). Phân trang ổn định `id ASC`.
- **FR-03.2 Chi tiết không gian:** Chỉ trả space đang hoạt động cùng danh sách `time_slots` đang hoạt động, sắp xếp `start_local ASC, id ASC`. Space không tồn tại hoặc inactive trả `404 NOT_FOUND`.
- **FR-03.3 Trạng thái khả dụng ghế:** Gọi `syncDueBookings` (một lần trước khi đọc) và ủy quyền cho `BookingService.getAvailability` của TV4; lọc chiếu DTO nghiêm ngặt theo schema OpenAPI (`seatId`, `seatCode`, `deskId`, `deskCode`, `available`, `reason`), không tiết lộ danh tính/mã đơn của sinh viên khác.
- **FR-03.4 UI chung & điều phối:** Một React shell (`AppLayout`), `routes.jsx` (13 route / 10 nhóm), `AuthContext` + `RouteGuard` fail-closed (kết nối `GET /me` của TV1), bộ component dùng chung (`UiPrimitives.jsx`), và chuyển tham số `seatId` + `slotId` + `date` (+ `spaceId`) sang TV4 `/student/booking`.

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

Phiên và quyền được xác minh ở middleware TV1. Khả dụng dùng BookingService của TV4.

## Test case module
| TC ID | US/FR | Input / steps | Expected | Actual | Status | Evidence SHA |
|---|---|---|---|---|---|---|
| TC-TV3-01 | FR-03.1 | Helper thời gian VN: chuyển ngày UTC sang `Asia/Ho_Chi_Minh`, biên `day -1 / 0 / +7 / +8`, `09:00` vs `09:30`, `localToUtcIso`, `escapeLike` | Đúng múi giờ +07:00, cửa sổ hôm nay..+7, giờ tròn HH:00, escape `%/_/\` | Đúng | Pass (unit) | `d252e52` |
| TC-TV3-02 | FR-03.1 | Repository `listSpaces`: fake DB kiểm SQL `q='  100%_  '`, `amenityId=1`, `startLocal='09:00'`, phân trang | Chỉ `is_active=true`, slot trong `[opens_at, closes_at]`, tham số hóa `$1..$n`, `ORDER BY s.id ASC`, `opensAt/closesAt` dạng `HH:mm` | Đúng | Pass (unit) | `d252e52` + fix slot |
| TC-TV3-03 | FR-03.2 | Repository `getSpaceById`: space không tồn tại/inactive và space active có slots | Trả `null` nếu inactive/missing; slots chỉ `is_active=true` trong `[opens_at, closes_at]`, `ORDER BY start_local ASC, id ASC`, hợp lệ OpenAPI | Đúng | Pass (unit) | `d252e52` + fix slot |
| TC-TV3-04 | FR-03.1 | Service `listSpaces`: chỉ truyền `date`, chỉ `startLocal`, `onlyAvailable=true` thiếu ngày/giờ, ngày ngoài biên, `09:30` | `400 INVALID_INPUT` / `OUTSIDE_BOOKING_WINDOW` / `INVALID_SLOT` | Đúng | Pass (unit) | `d252e52` |
| TC-TV3-05 | FR-03.1 | Service `listSpaces` với `onlyAvailable=true`: 4 space (booked/free/maint/free), `page=2&limit=1` | Gọi `syncDueBookings` 1 lần trước `getAvailability`, lọc đúng 2 space còn ghế, `meta.total=2`, trả space id=4 | Đúng | Pass (unit) | `d252e52` |
| TC-TV3-06 | FR-03.3 | Service `getAvailability`: service giả trả kèm `userId`, `studentEmail`, `bookingCode`, `internalNote`; sync ném lỗi tạm | Sync lỗi tạm không chặn; DTO đầu ra loại bỏ toàn bộ trường ngoài schema OpenAPI | Đúng | Pass (unit) | `d252e52` |
| TC-TV3-07 | FR-03.3 | Service gọi khi TV4 `BookingService` ném `501 NOT_IMPLEMENTED` | Truyền thẳng `501 NOT_IMPLEMENTED`, không giả danh sách rỗng hay thành công | Đúng | Pass (unit) | `d252e52` |
| TC-TV3-08 | FR-03.2 | Service `getSpace(123)` khi repo trả `null` | Ném `404 NOT_FOUND` | Đúng | Pass (unit) | `d252e52` |
| TC-TV3-09 | Bảo mật | Truy cập /spaces không cookie và bằng ADMIN | 401 và 403 | Đúng cả hai | Pass | cc0059c |
| TC-TV3-10 | FR-03.1 | `validateOperation` cho tham số `listSpaces`/`getSpace`/`getAvailability` (`page=0`, `limit=101`, `startLocal='9:00'`, key lạ, `id=0`, `2030-02-30`, coercion `onlyAvailable='true'`) | Từ chối `400 INVALID_INPUT` các giá trị sai; chuẩn hóa boolean/number hợp lệ | Đúng | Pass (unit) | `d252e52` |
| TC-TV3-11 | FR-03.4 | Helper FE `discovery/utils.js`: `formatDateVi`, `deriveStartLocalOptions`, `groupSeatsByDesk`, `buildBookingHandoffUrl`, `describeDiscoveryError` | Nhóm đúng bàn/ghế sắp xếp chuẩn; URL bàn giao chứa `seatId/slotId/date/spaceId`; thông báo 409/501 đúng | Đúng | Pass (unit) | `d252e52` |
| TC-TV3-12 | Bảo mật | **API+DB thật:** `ADMIN` gọi `/spaces`, chưa đăng nhập gọi `/spaces`, user bị khóa | `403 FORBIDDEN`, `401 UNAUTHENTICATED`, `401 ACCOUNT_DISABLED` | 401 khi chưa đăng nhập hoặc đã khóa, 403 với ADMIN | Pass | cc0059c |
| TC-TV3-13 | FR-03.1 | **API+DB thật:** lọc `q`, `amenityId`, `date`+`startLocal`, `onlyAvailable=true` trên seed PostgreSQL | Kết quả khớp DB; space/amenity/slot inactive không xuất hiện | Đúng 1 kết quả với đủ bộ lọc, 0 khi tắt slot, phòng hoặc tiện ích | Pass | 3f31bf2 |
| TC-TV3-14 | FR-03.3 | **API+DB thật:** ghế trống, đã đặt (PENDING/CONFIRMED/IN_USE), bảo trì, SV đã đặt cùng giờ | Trả đúng `reason` enum; không lộ tên/email/mã đơn người đặt khác | AVAILABLE, BOOKED, MAINTENANCE, STUDENT_SLOT_CONFLICT đúng. Với IN_USE tại start, available=false và PAST, không có userId/code | Pass | c907ca8 |
| TC-TV3-15 | FR-03.4 | **UI tích hợp 2 vai trò:** đăng nhập SV → tìm/chọn ghế → TV4 đặt → quay lại 409; đăng nhập QT bị chặn khỏi `/student/discovery` | Điều hướng đúng, guard chặn sai vai trò, hiển thị loading/empty/error/409 đúng | Hai hồ sơ Edge nhận 201/409, quay lại đúng slot. Admin bị chặn | Pass | 3f31bf2 |

## Lịch sử minh chứng trên nhánh module
- **PR:** https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/3 (vào `develop`, reviewer chính: TV5).
- `npm test`: **31/31 pass** (trong đó **11 test mới của TV3** tại `backend/tests/discovery.test.js`, gồm cả contract/validation/utils).
- `npm run build`: Vite production build thành công.
- Kiểm tra trình duyệt (Headless Chrome CDP, `CONSOLE_EXCEPTIONS: 0`): đã lưu 6 ảnh minh chứng tại [docs/ui/screenshots/README.md](../ui/screenshots/README.md) (ghi rõ ảnh live dev 501 vs kiểm tra bố cục CDP vs prototype tĩnh). Đã xác nhận TV3 → TV4 bàn giao URL `/student/booking?seatId=3&slotId=2&date=2026-12-22&spaceId=1` và bổ sung đối chiếu trực tiếp với PR #5 của TV4 (lọc slot trong `[opens_at, closes_at]` và giữ `spaceId` khi quay lại từ TV4).
- SQL repository mới được kiểm bằng fake db (kiểm câu lệnh + tham số hóa); **chưa chạy trên PostgreSQL thật** trên máy TV3 (ghi nhận thêm TV4 đã chạy thử API đọc `d252e52` trên PostgreSQL 17.12 trong PR #5).
