# Nâng cấp StudySpace v1.1

Tài liệu bàn giao cho nhóm phát triển và người chấm đồ án. Nhánh `feature/studyspace-enhancement`, tách từ `main` tại `5d5cc5c`.

## 1. Tổng quan phạm vi

| Hạng mục | Kết quả |
|---|---|
| 0 – Hạn mức đặt chỗ | Mỗi sinh viên tối đa 6 giờ (6 khung 60 phút) mỗi ngày trên mọi phòng. Backend kiểm tra trong transaction tạo đơn. Giao diện hiển thị "Đã sử dụng 4/6 giờ – Còn 2 giờ đặt chỗ" kèm thanh tiến độ. |
| 1 – Dữ liệu mẫu | 6 phòng, 128 chỗ ngồi, 7 tiện ích. Migration và seed chạy lại được, không xóa dữ liệu. |
| 2 – Sơ đồ chỗ ngồi | Component dùng chung `SeatMap` với 6 kiểu sơ đồ riêng và một kiểu mặc định. Có chú thích, thu phóng, cuộn và gắn với `seatId` thật. |
| 3 – Thẻ và trang chi tiết phòng | Thẻ có ảnh minh họa, mã, loại, vị trí, mô tả, sức chứa, số ghế trống, tiện ích, giờ mở cửa và thanh trạng thái. Admin sửa được mã, loại, tòa, tầng và kiểu sơ đồ. |
| 4 – Bộ lọc | Lọc kết hợp: từ khóa, loại, tòa, tầng, tiện ích (phải có đủ), sức chứa, ngày, khung giờ, chỉ phòng còn chỗ. Có 4 kiểu sắp xếp, phân trang sau khi lọc và giữ bộ lọc khi quay lại từ trang chi tiết. |
| 5 – Lịch chỗ trống | Heatmap 8 ngày × khung giờ cho một phòng, lấy bằng một request. Bấm ô sẽ mở sơ đồ ghế đúng ngày và giờ. |
| Giao diện | Bảng màu đỏ HUST (`--ss-brand #a6192e`), trắng và xám trung tính. Trang Thống kê (TV8) giữ nguyên. |

Ngoài phạm vi (theo yêu cầu): đặt nhiều khung trong một đơn, gia hạn, đổi lịch, danh sách chờ.

## 2. Quy tắc nghiệp vụ mới

Bản tóm tắt chính thức nằm trong [business-rules.md](srs/business-rules.md), mục BR11–BR13.

- **BR11 – Hạn mức ngày.** Mỗi ngày tính theo lịch Asia/Ho_Chi_Minh (00:00–24:00 giờ Việt Nam), cộng trên mọi phòng.
  - Được tính: `PENDING` (chưa tới giờ bắt đầu), `CONFIRMED`, `IN_USE`, `COMPLETED`, `NO_SHOW`.
  - Không tính: `CANCELLED`, `REJECTED`, `EXPIRED`.
  - `BookingService.createBooking` đếm số đơn sau khi khóa bản ghi user (`FOR UPDATE`, đúng thứ tự khóa spaces → seats → users → bookings). Vì vậy hai yêu cầu đồng thời không thể cùng vượt hạn mức.
  - Vượt hạn mức trả về `409 DAILY_BOOKING_LIMIT_EXCEEDED`, trong đó `details.quota` = `{date, limitSlots, usedSlots, remainingSlots, slotMinutes}`.
  - Hằng số nằm ở `CONFIG.MAX_DAILY_BOOKING_SLOTS = 6` trong `contracts/domain.js`.
- **BR12 – Metadata phòng.**
  - `code` duy nhất, dạng `^[A-Z0-9][A-Z0-9-]{0,19}$`. Server tự chuẩn hóa sang chữ in hoa và bỏ khoảng trắng.
  - `spaceType`, `layoutType`, `building`, `floor` (−5…99).
  - Phòng mới không cần khai báo các trường này: mặc định `GENERAL` và sơ đồ `STANDARD`.
- **BR13 – Số ghế trống.**
  - Tổng ghế = ghế đang hoạt động. Ghế trống = ghế còn đặt được ở khung đó (không bảo trì, không bị đơn giữ, chưa qua giờ).
  - Đơn của chính sinh viên được đánh dấu riêng (`hasOwnBooking`, `myBooking`).
  - Bộ lọc "Chỉ phòng còn chỗ" chỉ giữ phòng mà sinh viên thực sự đặt được ở khung đó.

## 3. Thay đổi cơ sở dữ liệu

`database/migrations/002_space_metadata.sql` chỉ bổ sung, không xóa hay đổi kiểu dữ liệu hiện có:

| Thay đổi | Chi tiết |
|---|---|
| `spaces.code` | `VARCHAR(20)` NULL, unique index `spaces_code_key`, CHECK định dạng |
| `spaces.space_type` | `VARCHAR(20) NOT NULL DEFAULT 'GENERAL'`, CHECK trong 7 giá trị |
| `spaces.layout_type` | `VARCHAR(20) NOT NULL DEFAULT 'STANDARD'`, CHECK trong 7 giá trị |
| `spaces.building`, `spaces.floor` | NULL được; `floor` CHECK −5…99 |
| `bookings_user_start_idx` | Index `(user_id, start_at)` để đếm hạn mức nhanh |

Mọi câu lệnh đều dùng `IF NOT EXISTS`, hoặc nằm trong khối `DO` có kiểm tra trước. Hàng có sẵn nhận giá trị mặc định nên không vi phạm ràng buộc.

Bảng `schema_migrations(name, applied_at)` ghi lại migration đã chạy (`backend/scripts/sql-files.js`):

- Nếu database đã có bảng `users` nhưng chưa ghi `001_initial.sql`, migration 001 được ghi là **baseline** và không chạy lại.
- Mỗi migration chạy trong transaction riêng. Bảng được khóa để hai tiến trình không chạy cùng lúc.

Dữ liệu mẫu cũ (2 phòng, 5 ghế) được chuyển thành `database/fixtures/legacy-test-resources.sql` và chỉ các bộ test cũ dùng. `db:seed` không chạy file này nữa.

## 4. Thay đổi API Contract

`contracts/openapi.json` lên v1.1.0. Các thay đổi chỉ bổ sung, client v1 vẫn chạy bình thường. Registry `contracts/routes.js` đã được sinh lại bằng `npm run contract:generate`. Postman collection có thêm 2 request.

| Operation | Thay đổi |
|---|---|
| `GET /me/booking-quota` (`getMyBookingQuota`, mới, STUDENT) | `?date=YYYY-MM-DD` (mặc định hôm nay) → `DailyQuota` |
| `GET /spaces/{id}/calendar` (`getSpaceCalendar`, mới, STUDENT) | → `SpaceCalendar {spaceId, from, to, today, slotMinutes, slots[], days[{date, isToday, quota, cells[{slotId, startAt, endAt, state OPEN\|PAST, availableSeats, totalSeats, myBooking}]}]}`. Trả 404 nếu phòng ngừng hoạt động. |
| `POST /bookings` | Thêm 409 `DAILY_BOOKING_LIMIT_EXCEEDED` |
| `GET /spaces` | Thêm tham số `amenityIds` (CSV, phải có đủ), `spaceType`, `building`, `floor`, `minCapacity`, `maxCapacity` (min > max → 400), `sort` = `availableDesc \| capacityAsc \| capacityDesc \| name`. `amenityId` cũ vẫn dùng được. |
| `PublicSpace`, `SpaceDetail.space` | Thêm `code, spaceType, layoutType, building, floor, capacity, availableSeats, hasOwnBooking, matchingSlotId`. Ba trường cuối là `null` khi không có ngày và giờ. |
| `Space`, `SpaceCreate`, `SpacePatch` (admin) | Thêm `code, spaceType, layoutType, building, floor`. Trùng mã → 409 `DUPLICATE_RESOURCE`. |

Số ghế trên thẻ phòng, trong lịch và trên sơ đồ ghế đều lấy từ cùng một biểu thức SQL `seatStateSql` trong `backend/src/modules/booking/repository.js`. Không có số liệu nào được hardcode.

## 5. Nâng cấp database đang có dữ liệu

1. **Sao lưu trước:** `pg_dump -Fc -d coworking -f coworking-before-v1.1.dump`.
2. `npm.cmd run db:migrate`: ghi 001 là baseline, chạy 002.
3. `npm.cmd run db:seed`. Seed sẽ:
   - đổi tên tiện ích "Ổ điện" thành "Ổ cắm điện" (giữ nguyên id, nên liên kết cũ không mất);
   - nhận lại phòng cũ trùng tên nhưng chưa có mã;
   - thêm 6 phòng còn thiếu cùng bàn, ghế và khung giờ.

   Seed không xóa phòng, đơn hay tài khoản. Phòng cũ khác tên được giữ, với loại `GENERAL` và sơ đồ `STANDARD`.
4. Kiểm tra: `GET /api/v1/health/db`, rồi mở `/student/discovery`.

Đã kiểm thử tự động (ca *legacy upgrade*): database v1 có 2 phòng, 5 ghế và một đơn sẵn. Sau nâng cấp còn 8 phòng, 133 ghế, đơn cũ còn nguyên và tiện ích được đổi tên tại chỗ.

**Hoàn tác** nếu cần: khôi phục bản sao lưu bằng `pg_restore`. Migration không có bản down tự động, vì việc xóa cột là thao tác phá dữ liệu.

## 6. Dữ liệu mẫu 6 phòng

File `database/seeds/002_studyspace_rooms.sql`. Tên ghế có dạng `<bàn>-NN`; riêng khoang tập trung dùng luôn mã bàn (`K01`…`K12`).

| Mã | Tên | Loại / sơ đồ | Vị trí | Giờ | Bàn × ghế | Tiện ích |
|---|---|---|---|---|---|---|
| A101 | Silent Study | SILENT / INDIVIDUAL_ROWS | Tòa A · Tầng 1 | 07–22 | H1–H4 × 6 = 24 | Wi-Fi, Ổ cắm điện, Điều hòa, Không gian yên tĩnh |
| A102 | Team Study | GROUP / TEAM_CLUSTERS | Tòa A · Tầng 1 | 07–21 | T1–T4 × 6 = 24 | Wi-Fi, Ổ cắm điện, Điều hòa, Bảng trắng |
| B201 | Open Workspace | OPEN / LONG_TABLES | Tòa B · Tầng 2 | 06–22 | L1–L4 × 8 = 32 | Wi-Fi, Ổ cắm điện, Bảng trắng, Ánh sáng tự nhiên |
| B202 | Computer Lab | COMPUTER / COMPUTER_LAB | Tòa B · Tầng 2 | 08–20 | M1–M4 × 5 = 20 | Wi-Fi, Ổ cắm điện, Điều hòa, Máy tính |
| C301 | Window Lounge | WINDOW / WINDOW_LOUNGE | Tòa C · Tầng 3 | 07–19 | W1–W2 × 8 = 16 | Wi-Fi, Ổ cắm điện, Ánh sáng tự nhiên |
| C302 | Focus Zone | FOCUS / FOCUS_PODS | Tòa C · Tầng 3 | 07–22 | K01–K12 × 1 = 12 | Wi-Fi, Ổ cắm điện, Điều hòa, Không gian yên tĩnh |

Tổng cộng 128 chỗ. Khung giờ là các giờ tròn từ giờ mở cửa đến giờ đóng cửa trừ 1 giờ. Ảnh phòng là **tranh minh họa SVG tự vẽ** trong `frontend/src/assets/spaces/`, có nhãn "Ảnh minh họa", và không phải ảnh thật của HUST.

## 7. Kiến trúc component sơ đồ phòng

```
components/seat-map/
├── layouts.js     hàm thuần: LAYOUTS, layoutOf, groupDesks, splitSides, aisleAfter,
│                  podColumns, windowRows, seatLabel, seatTone, countTones
├── SeatMap.jsx    <SeatMap layoutType seats selectedSeatId onSelect roomName/>
│                  thanh công cụ (tên sơ đồ, thu phóng 70–160 %), vùng cuộn, renderer theo layout,
│                  <SeatLegend counts/>
└── seat-map.css   kích thước theo em nên thu phóng co giãn toàn bộ sơ đồ
```

- **Đầu vào** là mảng ghế của `getAvailability` (`seatId, seatCode, deskId, deskCode, available, reason`). Sơ đồ được dựng từ bàn và ghế thật, nên admin thêm hay ngừng một ghế là sơ đồ đổi theo.
- **Kiểu sơ đồ:**

  | Layout | Cách vẽ |
  |---|---|
  | STANDARD | Mỗi bàn một hàng (mặc định cho phòng mới hoặc giá trị lạ) |
  | INDIVIDUAL_ROWS | Bàn cá nhân có vách, lối đi giữa hàng |
  | TEAM_CLUSTERS | Bàn nhóm, ghế ở hai phía |
  | LONG_TABLES | Bàn dài, ghế hai bên |
  | COMPUTER_LAB | Dãy máy có màn hình, phía trước là bàn hướng dẫn |
  | WINDOW_LOUNGE | Hai dãy dọc cửa sổ, lối đi giữa |
  | FOCUS_PODS | Lưới khoang; số cột chọn theo ước số, ví dụ 12 → 4 × 3 |

- **Trạng thái ghế** (`seatTone`, từ `reason` của backend):

  | Trạng thái | Màu | Ký hiệu |
  |---|---|---|
  | Trống | Xanh lá | — |
  | Đang chọn | Xanh dương | ✓ |
  | Đã đặt | Đỏ | ✕ |
  | Bạn đã có đơn giờ này | Cam | ! |
  | Bảo trì | Xám | ⚒ |
  | Ngừng / qua giờ | Xám nhạt | – |

  Ký hiệu đi kèm màu nên người mù màu vẫn phân biệt được. Mỗi ghế là một `<button>` có `aria-label` đầy đủ và `data-seat-id`. Ghế không đặt được bị `disabled`.
- Phần tử gốc `.sm` có `data-layout`, dùng cho kiểm thử trình duyệt.

## 8. Cách dùng bộ lọc và lịch chỗ trống

**Tìm chỗ học (`/student/discovery`)**

- Chọn ngày và khung giờ để thấy số ghế trống thực tế. Mặc định là giờ tròn kế tiếp hôm nay, hoặc 08:00 ngày mai nếu đã muộn.
- Các bộ lọc kết hợp với nhau theo AND. Với tiện ích, phòng phải có **đủ** mọi tiện ích đã chọn.
- Sắp xếp: mặc định (theo id), nhiều ghế trống nhất, sức chứa tăng hoặc giảm, tên.
- Mọi bộ lọc nằm trên URL, nên tải lại trang, quay lại từ trang chi tiết hay chia sẻ link đều giữ nguyên. Đổi ngày trong trang chi tiết không làm đổi bộ lọc của danh sách.
- "Xóa bộ lọc" đưa danh sách về trạng thái ban đầu. Các trạng thái đang tải, không có kết quả và lỗi đều được hiển thị.
- Trang chi tiết gồm: thông tin phòng, chọn ngày và khung giờ, thanh hạn mức, sơ đồ ghế, ô "Ghế đang chọn" và nút "Tiếp tục đặt chỗ". Nút này bị khóa khi đã dùng hết 6 giờ.

**Lịch chỗ trống (`/student/calendar`)**

- Chọn phòng để xem bảng 8 ngày (hôm nay + 7) × các khung giờ của phòng. Mỗi ô ghi `trống/tổng`.
- Màu ô:
  - xanh: còn từ 40 % ghế trở lên;
  - vàng: còn dưới 40 %;
  - đỏ: hết chỗ;
  - xám: đã qua giờ.
- Ô có viền ★ là khung bạn đã có đơn. Cột hôm nay được đánh dấu, đầu mỗi cột ghi số giờ đã dùng trong ngày.
- Bấm một ô sẽ mở sơ đồ ghế của phòng đúng ngày và giờ đó.

## 9. File thêm mới và chỉnh sửa

**Thêm mới**

- Database:
  - `database/migrations/002_space_metadata.sql`
  - `database/seeds/002_studyspace_rooms.sql`
  - `database/fixtures/legacy-test-resources.sql` (đổi tên từ `seeds/001_resources.sql`)
- Backend:
  - `backend/scripts/sql-files.js`
  - `backend/tests/helpers/sql.js`
  - `backend/tests/studyspace-enhancement.test.js`
  - `backend/tests/frontend-utils.test.js`
- Frontend:
  - `frontend/src/components/seat-map/{SeatMap.jsx, layouts.js, seat-map.css}`
  - `frontend/src/components/{QuotaMeter.jsx, quota-meter.css}`
  - `frontend/src/features/calendar/{index.jsx, calendar.css}`
  - `frontend/src/features/discovery/spaceImages.js`
  - `frontend/src/assets/spaces/*.svg` (7 ảnh minh họa)
- Tài liệu: `docs/studyspace-enhancement.md`

**Chỉnh sửa**

- Contract: `contracts/{domain.js, openapi.json, routes.js, postman-collection.json, README.md}`
- Backend:
  - `backend/src/modules/booking/{repository.js, rules.js, service.js, routes.js}`
  - `backend/src/modules/discovery/{repository.js, service.js, routes.js}`
  - `backend/src/modules/resources/routes.js`
  - `backend/scripts/apply-sql.js`
  - `backend/package.json`, `package.json` (script `db:migrate`)
- Test cũ chuyển sang helper SQL:
  - `backend/src/modules/{accounts,booking}/*.test.js`
  - `backend/tests/{dashboard,discovery,integration}.test.js`
- Frontend:
  - `frontend/src/features/discovery/{index.jsx, SpaceCard.jsx, SpaceDetailPanel.jsx, utils.js, discovery.css}`
  - `frontend/src/features/booking/{index.jsx, booking.css}`
  - `frontend/src/features/resources/{index.jsx, resources.css}`
  - `frontend/src/app/routes.jsx`
  - `frontend/src/layouts/AppLayout.jsx`
  - `frontend/src/styles/global.css`
  - CSS của accounts, operations, check-in-out
  - `frontend/index.html`
- Tài liệu: `README.md`, `docs/srs/business-rules.md`, `docs/traceability-matrix.md`

## 10. Hướng dẫn migration và seed

| Lệnh | Tác dụng | Chạy lại |
|---|---|---|
| `npm.cmd run db:migrate` (`db:init` là tên cũ) | Chạy migration chưa ghi trong `schema_migrations` | An toàn, báo "nothing pending" |
| `npm.cmd run db:seed` | Chạy mọi file `database/seeds/*.sql`, mỗi file một transaction | An toàn: không xóa, không tạo trùng, chỉ đặt lại loại/sơ đồ/tòa/tầng của phòng mẫu |
| `npm.cmd run db:accounts` | Tạo 3 tài khoản demo theo `DEMO_*` | An toàn, giữ mật khẩu đã có |

Database mới: chạy lần lượt ba lệnh trên. Database cũ: xem mục 5.

## 11. Kết quả kiểm thử thực tế

Chạy ngày 25/12/2026 trên Windows 11, Node 24, PostgreSQL 17.12 cục bộ (database riêng `coworking_test` và `coworking_demo2`).

| Bộ kiểm thử | Lệnh | Kết quả |
|---|---|---|
| Backend + contract + PostgreSQL | `npm.cmd test` với đủ 5 biến `*_TEST_DATABASE_URL` / `TV4_TEST_TV7=1` | **158/158 pass, 0 skip** (trước nâng cấp: 137/137) |
| Build frontend | `npm.cmd run build` | Thành công (315 kB JS, 47 kB CSS) |
| Trình duyệt (Playwright + Edge headless, backend và Vite thật, database seed mới) | script E2E ngoài repo | **6/6 pass**, không có lỗi console |

Kịch bản trình duyệt:

1. **E2E-1:** lọc theo loại; lọc tiện ích Bảng trắng + Ánh sáng tự nhiên → chỉ còn B201; xóa bộ lọc; sắp xếp sức chứa giảm dần; lọc Tòa C → C301, C302; mở chi tiết, đổi ngày rồi quay lại → bộ lọc và ngày được giữ nguyên.
2. **E2E-2:** 6 phòng hiển thị đúng 6 kiểu sơ đồ khác nhau, số ghế đúng sức chứa. Ở bề ngang mobile 390 px, trang không bị tràn ngang.
3. **E2E-3:** chọn ghế trống trên sơ đồ → trang xác nhận → gửi đơn → thanh hạn mức hiện "1/6 giờ – Còn 5 giờ".
4. **E2E-4:**
   - Đặt đủ 6 đơn ở 6 phòng → nút "Tiếp tục" bị khóa.
   - Gửi đơn thứ 7 từ trang xác nhận → hiện thông báo hạn mức; API trả 409 `DAILY_BOOKING_LIMIT_EXCEEDED`.
   - Hủy một đơn → đặt lại được.
5. **E2E-5:** heatmap của C302 có ô 11/12 ★ khớp với API. Bấm ô → mở sơ đồ ghế đúng phòng.
6. **E2E-6:** admin tạo phòng mã `d403` → lưu thành `D403`, đúng loại, sơ đồ và tầng. Sinh viên tìm thấy phòng này qua `q`.

## 12. Hạn chế còn tồn tại

- Lịch chỉ có hàng cho các khung giờ phòng đang mở. Giờ ngoài khung không được vẽ thành ô "ngoài giờ".
- Mỗi lần chạy, `db:seed` đặt lại loại, sơ đồ, tòa và tầng của 6 phòng mẫu về giá trị mẫu. Seed chỉ bổ sung tiện ích, bàn, ghế và khung giờ còn thiếu, không gỡ cái nào. Tên, vị trí, giờ mở cửa, trạng thái hoạt động, mô tả và nội quy admin đã sửa được giữ nguyên. Vì vậy nếu admin đổi loại hoặc sơ đồ của phòng mẫu, chạy lại seed sẽ đưa hai trường này về giá trị mẫu.
- Seed dừng với lỗi unique nếu một phòng **khác** (đã có mã khác) đang dùng tên của phòng mẫu. Khi đó cần đổi tên phòng đó trước.
- Phân trang `GET /spaces` thực hiện trong bộ nhớ sau khi lọc theo ghế trống. Cách này phù hợp quy mô vài chục phòng, nhưng cần chuyển sang SQL nếu có hàng nghìn phòng.
- Ảnh phòng là tranh minh họa và chưa có chức năng tải ảnh thật lên.
- Kịch bản trình duyệt E2E chưa được đưa vào CI của repo (cần Playwright và trình duyệt).

## 13. Chạy và demo đầy đủ

```powershell
npm.cmd ci
# điền backend/.env theo README (DATABASE_URL, JWT_SECRET, APP_ORIGIN, PORT, TZ, DEMO_*_PASSWORD)
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run db:accounts
npm.cmd run dev:backend     # terminal 1
npm.cmd run dev:frontend    # terminal 2
```

Kịch bản demo (khoảng 5 phút):

1. Đăng nhập `student1@example.invalid` → **Tìm chỗ học**: 6 thẻ phòng với số ghế trống thật. Lọc "Phòng máy", rồi tiện ích "Bảng trắng" + "Ánh sáng tự nhiên", sắp xếp, xóa bộ lọc.
2. Mở **Team Study (A102)** → chọn khung giờ ngày mai → bấm một ghế xanh → xem ô "Ghế đang chọn" → **Tiếp tục đặt chỗ** → **Xác nhận**. Thanh hạn mức chuyển sang 1/6 giờ.
3. Lần lượt mở 6 phòng để xem 6 kiểu sơ đồ. Thử thu phóng và kéo trên điện thoại (DevTools ở bề ngang 390 px).
4. Đặt thêm đơn ở các phòng khác cho đủ 6 giờ cùng ngày. Đơn thứ 7 bị từ chối với thông báo "Bạn đã đặt đủ 6 giờ trong ngày này…". Hủy một đơn ở **Đơn của tôi** rồi đặt lại được.
5. Vào **Lịch chỗ trống**, chọn phòng: các ô có ★ là đơn của bạn. Bấm một ô để mở sơ đồ ghế đúng giờ.
6. Đăng nhập `admin@example.invalid` → **Tài nguyên** → **Thêm không gian**: nhập mã, loại, sơ đồ, tòa, tầng. Thêm bàn và ghế, bật khung giờ. Sinh viên sẽ thấy phòng mới với sơ đồ đã chọn.

Chạy kiểm thử đầy đủ: xem [deployment-guide.md](deployment-guide.md). Bộ `studyspace-enhancement.test.js` dùng biến `E2E_TEST_DATABASE_URL`.
