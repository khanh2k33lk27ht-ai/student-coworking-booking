# TV4 — Đặt chỗ và BookingService

## Bản tích hợp ngày 23/12/2026

Ca B1–B8 đã chạy, gồm tranh chấp HTTP và race với bảo trì trên PostgreSQL. Khi tạo đơn thành công, chuyển thẳng tới `/student/bookings`, hiển thị mã đơn và đọc lại danh sách. Đồng bộ trước khi tra ghế được tái dùng trong cùng một lượt tìm.

Mã tích hợp ban đầu `cc0059c`, hồi quy cuối `c907ca8`. Xem [báo cáo 51 ca](../testing/test-report.md) và [log thực thi](../testing/evidence/npm-test-c907ca8.txt). Kết quả có ngày hoặc SHA khác là lịch sử kiểm thử của nhánh module.


**WBS 1.4.1–1.4.3 · PBI-04 · US-04**. Sinh viên muốn giữ một ghế trong một giờ và nhận mã để check-in sau khi quản trị viên duyệt. Nếu người khác vừa giữ ghế, sinh viên cần quay lại đúng phòng và giờ để chọn lại.

## Yêu cầu và nghiệm thu

| ID | Tác nhân và yêu cầu | Điều kiện đạt |
|---|---|---|
| FR-04.1 | Sinh viên xem chỗ đã chọn từ TV3, xác nhận một lần | Hiện phòng, bàn, ghế, ngày và giờ Việt Nam. Thành công chuyển tới danh sách và hiện mã đơn PENDING. Khi gặp 409 cho chọn lại. |
| FR-04.2 | Hệ thống kiểm tra và ghi đơn | Tài nguyên hoạt động, slot đúng phòng, trong giờ mở cửa, 60 phút giờ tròn, hôm nay đến hết ngày +7 theo Asia/Ho_Chi_Minh, bắt đầu sau thời điểm kiểm tra. |
| FR-04.3 | Hệ thống chống trùng và trả khả dụng | Tối đa một đơn giữ chỗ trên mỗi ghế và mỗi sinh viên cùng giờ. TV3 chỉ nhận trạng thái ghế, không có mã đơn hay người đặt. |
| FR-04.4 | Chủ đơn, quản trị viên và hệ thống chuyển trạng thái | Tuân thủ [BR04–08](../srs/business-rules.md). Sai chủ trả 404, sai quyền 403, hành động lặp hoặc quá hạn trả 409. |

## UC-04 và API

1. Sinh viên đã đăng nhập chọn ghế tại TV3. Trang `/student/booking` nhận `seatId`, `slotId`, `date`, cùng `spaceId` và thông tin hiển thị do TV3 chuyển. Khi tải lại với `spaceId`, trang có thể đọc lại qua `getSpace` và `getAvailability`.
2. `request('createBooking')` gửi `POST /api/v1/bookings` với đúng ba trường `seatId`, `slotId`, `date`. Origin, session, role và OpenAPI được kiểm tra tại router. ID người đặt lấy từ `req.user`.
3. Server suy ra phòng và thời gian từ PostgreSQL, kiểm tra dưới khóa, sinh mã `BK-` kèm 10 ký tự A–Z hoặc 0–9. Nếu trùng mã thì thử lại, tối đa 5 lần. Sau commit, trả 201 và `{data: Booking}` theo [OpenAPI](../../contracts/openapi.json).
4. Lỗi 400 khi ngày, giờ hoặc slot không hợp lệ. Khi ghế đã bị giữ, trùng giờ cá nhân hoặc có bảo trì, trả 409 và cho quay lại TV3 với phòng, ngày, slot. Khi mất kết nối, sinh viên có thể kiểm tra đơn tại TV5 trước khi gửi lại.

## Luồng hoạt động

```mermaid
flowchart TD
    A[Chọn ghế ở TV3] --> B[Xem lại phòng, bàn, ghế và giờ]
    B --> C{Xác nhận?}
    C -->|Đổi chỗ| A
    C -->|Có| D[Kiểm tra phiên và dữ liệu]
    D --> E[Khóa và đọc lại tài nguyên]
    E --> F{Khung giờ hợp lệ?}
    F -->|Không| G[Báo lỗi và chọn lại]
    F -->|Có| H{Ghế và sinh viên đều trống?}
    H -->|Không| I[409 và tải lại sơ đồ]
    H -->|Có| J[Ghi đơn với hai chỉ mục duy nhất]
    J -->|Tranh chấp| I
    J -->|Commit| K[Hiển thị mã và PENDING]
    I --> A
    G --> A
```

## Trình tự tạo đơn

```mermaid
sequenceDiagram
    actor SV as Sinh viên
    participant UI as TV4 React
    participant API as Express
    participant BS as BookingService
    participant DB as PostgreSQL
    SV->>UI: Xác nhận ghế và giờ
    UI->>API: POST /api/v1/bookings
    API->>API: Origin, phiên, STUDENT, OpenAPI
    API->>BS: createBooking(body, actor)
    BS->>DB: BEGIN, tìm phòng từ ghế
    BS->>DB: Khóa phòng, ghế, người dùng theo thứ tự
    BS->>DB: Đọc lại tài khoản, slot, bảo trì và đơn giữ chỗ
    alt Chỗ hợp lệ và không trùng
        BS->>DB: INSERT PENDING, lấy DTO, COMMIT
        BS-->>API: Booking
        API-->>UI: 201 và mã đặt chỗ
    else Xung đột ghế, sinh viên hoặc bảo trì
        BS->>DB: ROLLBACK
        BS-->>API: AppError
        API-->>UI: 409 và lý do
    end
```

## Vòng đời đơn

```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> CONFIRMED: APPROVE trước giờ
    PENDING --> REJECTED: REJECT kèm lý do
    PENDING --> EXPIRED: tới giờ
    PENDING --> CANCELLED: chủ đơn hoặc bảo trì
    CONFIRMED --> CANCELLED: chủ đơn hoặc bảo trì trước giờ
    CONFIRMED --> NO_SHOW: đủ 15 phút
    CONFIRMED --> IN_USE: CHECK_IN từ phút 0 đến trước phút 15
    IN_USE --> COMPLETED: CHECK_OUT trước giờ kết thúc
    IN_USE --> COMPLETED: tự hoàn tất khi hết giờ
    CANCELLED --> [*]
    REJECTED --> [*]
    EXPIRED --> [*]
    NO_SHOW --> [*]
    COMPLETED --> [*]
```

## Tích hợp

- TV3 gọi `getAvailability({spaceId, slotId, date}, actor)`. TV5 dùng `transitionBooking({bookingId, action, reason}, actor)`. TV6 dùng `code` thay ID cho check-in/out và gọi `syncDueBookings()` mỗi phút. TV8 đồng bộ trước khi đọc KPI.
- Thứ tự khóa là phòng → ghế → người dùng → đơn, mỗi nhóm theo ID tăng. Hai chỉ mục `bookings_active_seat_slot` và `bookings_active_user_slot` chặn trùng ở DB. Chỉ PENDING, CONFIRMED và IN_USE giữ chỗ.
- TV7 truyền `{tx}` cho CANCEL_BY_MAINTENANCE. TV7 quyết định commit hoặc rollback cả hủy đơn và tạo block. Không chạy đồng bộ toàn hệ thống trong giao dịch đang khóa. Gỡ block không khôi phục đơn.
- Khi có thao tác trễ, service tự đóng đơn đến hạn trước khi báo 409 trong giao dịch do service mở. Mốc 15 phút tính từ giờ bắt đầu. Tự hoàn tất ghi `checkedOutAt=endAt`. Chỉ test nội bộ mới truyền `now`.

## Kiểm thử ngày 21/12/2026

Mã kiểm thử và triển khai tại `3e7af7c`, nền develop `cd9d10a`. Node 24.22.3, PostgreSQL 17.12. `npm ci`, `npm test` đạt 20/20 và `npm run build` thành công. Bộ TV4 chạy riêng đạt 11/11. Bản tích hợp tạm với TV7 `9538752` chạy cùng bộ và thêm ca tranh chấp bảo trì, đạt 12/12.

| TC | FR | Thao tác và kết quả mong đợi | Kết quả thực tế |
|---|---|---|---|
| 04-01 | 04.2–3 | Hai sinh viên đặt cùng ghế, chỉ một đơn | Đạt. 201 + 409 SEAT_UNAVAILABLE, một dòng |
| 04-02 | 04.2–3 | Một người đặt hai phòng cùng giờ, chỉ một đơn | Đạt. 201 + 409 STUDENT_SLOT_CONFLICT, một dòng |
| 04-03 | 04.2 | Kiểm tra nửa đêm Việt Nam, +7, +8, sai slot và đúng giờ bắt đầu | Đạt. +7 tạo được, +8 bị chặn, INVALID_SLOT và INVALID_TIME đúng ca |
| 04-04 | 04.3 | Kiểm tra dữ liệu trả cho TV3 và ghế bị khóa | Đạt. DTO đúng schema, phân biệt BOOKED, INACTIVE, MAINTENANCE, PAST và trùng giờ cá nhân |
| 04-05 | 04.4 | Sai chủ, sai vai trò, tài khoản bị khóa, phiên cũ | Đạt tại service và bộ kiểm thử HTTP. Lần lượt 404, 403, 401, 401 |
| 04-06 | 04.4 | Chạm mốc bắt đầu, phút 15, hết giờ và đồng bộ lần hai | Đạt. EXPIRED, NO_SHOW, COMPLETED đúng mốc. Lần hai không cập nhật lại |
| 04-07 | 04.3–4 | Ép rollback, chạy đua TV7, hủy đơn đã duyệt rồi gỡ block | Đạt. Rollback giữ nguyên đơn, không có chỗ vừa bị chặn vừa có đơn hoạt động. Gỡ block không phục hồi đơn |
| 04-08 | 04.1 | Chrome với API đọc TV3 `d252e52`, handler TV4 và PostgreSQL | Đạt trong môi trường test. Nhận 201 và mã, 409 khi ghế bị đặt trước, quay lại đúng slot trên màn hình 375 px |
| 04-09 | 04.1–4 | Đăng nhập thật và đặt qua router sản phẩm | 201 PENDING trong E2E-01, không phiên 401, sai vai trò 403 tại cc0059c |

Hai ca HTTP đồng thời và kiểm thử Chrome dùng danh tính cố định **chỉ trong môi trường test**. Truy vấn, ghi đơn và giao dịch dùng PostgreSQL thật. Cần chạy lại luồng đăng nhập, chọn ghế, đặt và xem đơn sau khi TV1, TV3 và TV5 được tích hợp.

### Chạy lại từ thư mục gốc

```sh
npm ci
npm test
npm run build
node --test backend/src/modules/booking/booking.test.js
```

Đặt biến môi trường `TV4_TEST_DATABASE_URL` tới PostgreSQL kiểm thử có quyền tạo schema trước lệnh cuối. Bộ test tạo schema ngẫu nhiên, chạy migration và seed, sau đó xóa riêng schema đó. Khi thiếu biến, Node bỏ qua phần DB. Đặt thêm `TV4_TEST_TV7=1` khi đã có service TV7 để bật ca chạy đồng thời với bảo trì.
