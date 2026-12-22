# TV5 — Quản lý đơn
WBS 1.5; PBI-05. Lịch cá nhân, hủy, duyệt và từ chối.

## Phạm vi / FR / User story
Module TV5 phụ trách quản lý vòng đời xem, hủy, duyệt và từ chối đơn đặt chỗ cho Sinh viên và Quản trị viên, tuân thủ [business rules](../srs/business-rules.md) (trọng tâm BR01–03, BR04, BR05–06, BR10).

### 1. Actor & Phạm vi
- **Sinh viên (`STUDENT`):** Xem danh sách đơn của chính mình (có lọc/phân trang), xem chi tiết đơn cá nhân và hủy đơn của mình khi ở trạng thái `PENDING` hoặc `CONFIRMED` trước giờ bắt đầu (`start_at`).
- **Quản trị viên (`ADMIN`):** Xem danh sách toàn bộ đơn kèm thông tin sinh viên (lọc theo trạng thái, ngày, không gian, sinh viên), duyệt (`APPROVE`) hoặc từ chối (`REJECT` kèm lý do bắt buộc) các đơn `PENDING` trước giờ bắt đầu.
- **Phụ thuộc liên module:**
  - Mọi chuyển trạng thái (`CANCEL`, `APPROVE`, `REJECT`) đi qua `transitionBooking` của **TV4**, không `UPDATE` trực tiếp cột `status`.
  - Đồng bộ trạng thái quá hạn (`PENDING` → `EXPIRED` khi tới `start_at`, BR05–06) thực hiện trước thao tác/tra cứu thông qua lõi nghiệp vụ TV4.
  - Xác thực phiên (`req.user`) và phân quyền theo vai trò (`STUDENT`/`ADMIN`, BR10) dùng middleware dùng chung của **TV1**.

### 2. Đặc tả yêu cầu chức năng (SRS / FR)
| Mã FR | Mô tả yêu cầu | Quy tắc áp dụng |
|---|---|---|
| **FR-TV5-01** | Sinh viên xem danh sách đơn đặt chỗ của chính mình, hỗ trợ lọc theo `status`, `date` (múi giờ `Asia/Ho_Chi_Minh`) và phân trang (`page`, `limit`). | BR01, BR10 |
| **FR-TV5-02** | Sinh viên xem chi tiết một đơn theo `id`. Nếu đơn không tồn tại hoặc không thuộc sinh viên đang đăng nhập thì trả về `404 Not Found`. | BR10 |
| **FR-TV5-03** | Sinh viên hủy đơn của chính mình khi trạng thái là `PENDING` hoặc `CONFIRMED` và thời điểm hiện tại `< start_at` (lý do hủy không bắt buộc). Hủy thành công chuyển sang `CANCELLED` qua `transitionBooking` và giải phóng chỗ đã giữ. | BR01–03, BR04, BR05–06 |
| **FR-TV5-04** | Quản trị viên xem danh sách tất cả đơn đặt chỗ kèm thông tin sinh viên (`id`, `fullName`, `email`), hỗ trợ lọc theo `status`, `date`, `spaceId`, `userId` và phân trang. Từ chối truy cập (`403`) nếu không phải `ADMIN`. | BR10 |
| **FR-TV5-05** | Quản trị viên duyệt đơn ở trạng thái `PENDING` trước `start_at`. Duyệt thành công chuyển sang `CONFIRMED` qua `transitionBooking`. | BR04, BR05–06, BR10 |
| **FR-TV5-06** | Quản trị viên từ chối đơn ở trạng thái `PENDING` trước `start_at`, bắt buộc nhập lý do (`reason` không rỗng). Từ chối thành công chuyển sang `REJECTED` qua `transitionBooking` và giải phóng chỗ đã giữ. | BR01–03, BR04, BR05–06, BR10 |
| **FR-TV5-07** | Giao diện Frontend tách luồng theo route `/student/bookings` (Đơn của tôi) và `/admin/bookings` (Quản lý đơn), hiển thị trạng thái hiện hành, ẩn/chặn thao tác không hợp lệ và thông báo kết quả/lỗi rõ ràng theo contract. | BR04 |

### 3. Use Case tóm tắt
- **UC-TV5-01 — Xem lịch & chi tiết đơn cá nhân (Actor: `STUDENT`):**
  - *Luồng chính:* Sinh viên mở `/student/bookings` → hệ thống gọi `listMyBookings` hiển thị danh sách đơn → chọn lọc `status`/`date` hoặc bấm "Chi tiết" → gọi `getMyBooking` hiển thị thông tin ghế, khung giờ, trạng thái, lịch sử check-in/out và lý do (nếu có).
  - *Luồng ngoại lệ:* Truy cập `id` không tồn tại hoặc thuộc sinh viên khác → API trả `404`, UI hiển thị thông báo lỗi.
- **UC-TV5-02 — Hủy đơn đặt chỗ (Actor: `STUDENT`):**
  - *Luồng chính:* Với đơn `PENDING`/`CONFIRMED` trước `start_at`, sinh viên bấm "Hủy đơn" → nhập lý do (tùy chọn) → xác nhận → hệ thống gọi `cancelMyBooking` → TV4 `transitionBooking(CANCEL)` cập nhật `CANCELLED` và nhả chỗ → UI cập nhật bảng và thông báo thành công.
  - *Luồng ngoại lệ:* Đơn thuộc người khác (`404`); đơn không ở trạng thái hợp lệ hoặc đã đến/quá `start_at` (`409` / lỗi chuyển trạng thái từ TV4).
- **UC-TV5-03 — Tra cứu & lọc đơn toàn hệ thống (Actor: `ADMIN`):**
  - *Luồng chính:* Admin mở `/admin/bookings` → hệ thống gọi `adminListBookings` → hiển thị bảng gồm mã đơn, thông tin sinh viên, vị trí, khung giờ, trạng thái → hỗ trợ lọc theo `status`, `date`, `spaceId`, `userId` và phân trang.
  - *Luồng ngoại lệ:* Tài khoản `STUDENT` gọi API admin → trả `403 Forbidden`.
- **UC-TV5-04 — Duyệt / Từ chối đơn đặt chỗ (Actor: `ADMIN`):**
  - *Luồng chính:* Với đơn `PENDING` trước `start_at`:
    - Bấm "Duyệt" → gọi `approveBooking` → TV4 `transitionBooking(APPROVE)` → chuyển `CONFIRMED`.
    - Bấm "Từ chối" → nhập lý do bắt buộc → gọi `rejectBooking` → TV4 `transitionBooking(REJECT)` → chuyển `REJECTED`, lưu `reason` và nhả chỗ.
  - *Luồng ngoại lệ:* Từ chối thiếu `reason` → trả `400 Bad Request`; đơn không còn `PENDING` hoặc đã quá `start_at` → TV4 đồng bộ `EXPIRED`/trả lỗi chuyển trạng thái.

### 4. User Stories & Tiêu chí chấp nhận (US / AC)
- **US-TV5-01:** Là **Sinh viên**, tôi muốn xem danh sách và chi tiết các đơn đặt chỗ của mình (lọc theo trạng thái và ngày) để theo dõi lịch học cá nhân.
  - *AC1:* Chỉ trả về các đơn có `user_id` trùng với sinh viên đang đăng nhập; có phân trang (`meta.page`, `meta.limit`, `meta.total`).
  - *AC2:* Gọi chi tiết đơn không tồn tại hoặc của sinh viên khác trả về `404`.
- **US-TV5-02:** Là **Sinh viên**, tôi muốn hủy đơn `PENDING` hoặc `CONFIRMED` trước giờ bắt đầu để nhường chỗ cho người khác khi thay đổi kế hoạch.
  - *AC1:* Hủy hợp lệ chuyển trạng thái sang `CANCELLED` qua `transitionBooking`, lưu `reason` nếu có, và slot/ghế đó có thể được đặt lại (BR01–03).
  - *AC2:* Không thể hủy đơn của người khác (`404`), đơn ở trạng thái khác (`IN_USE`, `COMPLETED`, `CANCELLED`, `REJECTED`, `EXPIRED`, `NO_SHOW`), hoặc đã đến/quá `start_at`.
- **US-TV5-03:** Là **Quản trị viên**, tôi muốn xem và lọc danh sách đơn đặt chỗ của toàn bộ sinh viên để kiểm soát tình hình sử dụng không gian.
  - *AC1:* Yêu cầu vai trò `ADMIN` (vai trò khác trả `403`).
  - *AC2:* Mỗi phần tử gồm thông tin đơn (`booking`) và thông tin sinh viên (`student`), lọc chính xác theo `status`, `date`, `spaceId`, `userId`.
- **US-TV5-04:** Là **Quản trị viên**, tôi muốn duyệt hoặc từ chối (kèm lý do) các đơn `PENDING` trước giờ bắt đầu để quản lý việc cấp chỗ.
  - *AC1:* Duyệt đơn `PENDING` trước `start_at` chuyển sang `CONFIRMED` qua `transitionBooking`.
  - *AC2:* Từ chối đơn `PENDING` trước `start_at` bắt buộc có `reason` hợp lệ (`400` nếu thiếu/rỗng), chuyển sang `REJECTED` qua `transitionBooking` và giải phóng chỗ.
  - *AC3:* Không thể duyệt/từ chối đơn không ở trạng thái `PENDING` hoặc đã đến/quá `start_at`.

### 5. Ma trận truy vết yêu cầu (RTM)
| FR | US | Business Rule | API (`operationId`) | Triển khai (BE / FE) | Test Case |
|---|---|---|---|---|---|
| FR-TV5-01 | US-TV5-01 | BR01, BR10 | `listMyBookings` | `backend/src/modules/booking-management/*`, `frontend/src/features/booking-management/index.jsx` | TC-TV5-01, TC-TV5-12 |
| FR-TV5-02 | US-TV5-01 | BR10 | `getMyBooking` | `backend/src/modules/booking-management/*`, `frontend/src/features/booking-management/index.jsx` | TC-TV5-02, TC-TV5-03 |
| FR-TV5-03 | US-TV5-02 | BR01–03, BR04, BR05–06 | `cancelMyBooking` | `backend/src/modules/booking-management/*`, `frontend/src/features/booking-management/index.jsx` | TC-TV5-04, TC-TV5-05, TC-TV5-06, TC-TV5-11 |
| FR-TV5-04 | US-TV5-03 | BR10 | `adminListBookings` | `backend/src/modules/booking-management/*`, `frontend/src/features/booking-management/index.jsx` | TC-TV5-07, TC-TV5-08 |
| FR-TV5-05 | US-TV5-04 | BR04, BR05–06, BR10 | `approveBooking` | `backend/src/modules/booking-management/*`, `frontend/src/features/booking-management/index.jsx` | TC-TV5-09, TC-TV5-10 |
| FR-TV5-06 | US-TV5-04 | BR01–03, BR04, BR05–06, BR10 | `rejectBooking` | `backend/src/modules/booking-management/*`, `frontend/src/features/booking-management/index.jsx` | TC-TV5-09, TC-TV5-10, TC-TV5-11 |
| FR-TV5-07 | US-TV5-01..04 | BR04 | Tất cả 6 operationId | `frontend/src/features/booking-management/index.jsx` (`/student/bookings`, `/admin/bookings`) | TC-TV5-12 |

## API Contract (operationId)
- `listMyBookings`: `GET /me/bookings` — Đơn cá nhân (role `STUDENT`, query: `status`, `date`, `page`, `limit`)
- `getMyBooking`: `GET /me/bookings/{id}` — Chi tiết đơn cá nhân (role `STUDENT`, kiểm tra owner)
- `cancelMyBooking`: `POST /me/bookings/{id}/cancel` — Hủy đơn cá nhân (role `STUDENT`, body: `{ reason? }`)
- `adminListBookings`: `GET /admin/bookings` — Danh sách quản lý đơn (role `ADMIN`, query: `status`, `date`, `spaceId`, `userId`, `page`, `limit`)
- `approveBooking`: `POST /admin/bookings/{id}/approve` — Duyệt đơn (role `ADMIN`, không body)
- `rejectBooking`: `POST /admin/bookings/{id}/reject` — Từ chối đơn (role `ADMIN`, body bắt buộc: `{ reason }`)

## Việc làm và tiêu chí nghiệm thu
- Sinh viên list/detail/cancel chỉ đơn của mình; trả `404` sai owner; admin list có quyền, approve/reject trước giờ, reason reject.
- Dùng TV4 `transitionBooking` cho approve/reject/cancel; không update `status` trực tiếp. UI hiển thị kết quả và trạng thái hiện hành.
- Viết SRS, US/AC và RTM gọn; test từng state, role, hủy nhả chỗ.

**Bàn giao / phụ thuộc:** Mock DTO và `transitionBooking` trong unit/dev (UI có công tắc Mock để kiểm thử độc lập); nối API thật khi TV1 (auth/session) và TV4 (`transitionBooking`) hoàn thành.

## Test case module
> Lưu ý: Chỉ ghi `Pass` kèm `Evidence SHA` sau khi chạy thực tế trên commit đã push. Các test integration phụ thuộc DB thật, auth TV1 và `transitionBooking` TV4 giữ `Not run` cho tới khi ghép tích hợp.

| TC ID | US/FR | Input / steps | Expected | Actual | Status | Evidence SHA |
|---|---|---|---|---|---|---|
| TC-TV5-01 | US-TV5-01 / FR-TV5-01 | `STUDENT` gọi `listMyBookings` với `page=1, limit=20`, lọc `status`, `date`. | Trả `200`, chỉ gồm đơn của user đó và đúng `meta` phân trang. | Unit test `listMyBookings` chạy local pass (`backend/tests/booking-management.test.js`); chờ commit SHA & integration. | Not run | |
| TC-TV5-02 | US-TV5-01 / FR-TV5-02 | `STUDENT` gọi `getMyBooking` với `id` đơn thuộc chính mình. | Trả `200` kèm đầy đủ thông tin đơn theo schema OpenAPI. | Chờ chạy integration với DB thật. | Not run | |
| TC-TV5-03 | US-TV5-01 / FR-TV5-02 | `STUDENT` gọi `getMyBooking` với `id` không tồn tại hoặc thuộc sinh viên khác. | Trả `404 Not Found`, không lộ dữ liệu đơn của người khác. | Unit test `getMyBooking` trả 404 chạy local pass; chờ commit SHA & integration. | Not run | |
| TC-TV5-04 | US-TV5-02 / FR-TV5-03 | `STUDENT` gọi `cancelMyBooking` trên đơn của mình ở trạng thái `PENDING` và `CONFIRMED` trước `start_at` (có/không có `reason`). | Gọi TV4 `transitionBooking(CANCEL)`, trả `200`, trạng thái thành `CANCELLED`. | Unit test `cancelMyBooking` gọi `transitionBooking(CANCEL)` chạy local pass; chờ commit SHA & integration TV4. | Not run | |
| TC-TV5-05 | US-TV5-02 / FR-TV5-03 | `STUDENT` gọi `cancelMyBooking` với đơn của người khác (`404`), hoặc đơn `IN_USE`/`COMPLETED`/`EXPIRED`/`REJECTED`/`CANCELLED`, hoặc đã quá `start_at`. | Sai owner trả `404`; sai state/quá giờ bị từ chối theo quy tắc TV4 (`409`), không đổi trạng thái trái phép. | Chờ chạy integration với TV4 `transitionBooking`. | Not run | |
| TC-TV5-06 | US-TV5-02 / FR-TV5-03 | Sau khi hủy đơn `PENDING`/`CONFIRMED` (hoặc admin từ chối `PENDING`), kiểm tra đặt lại đúng ghế + khung giờ đó (BR01–03). | Chỗ được nhả; đơn mới đặt thành công, không bị `409 Conflict`. | Chờ chạy integration với TV4 (create + transitionBooking) và PostgreSQL. | Not run | |
| TC-TV5-07 | US-TV5-03 / FR-TV5-04 | `ADMIN` gọi `adminListBookings` kèm bộ lọc `status`, `date`, `spaceId`, `userId`, `page`, `limit`. | Trả `200`, mỗi item có `booking` + `student`, đúng bộ lọc và `meta`. | Unit test `adminListBookings` chạy local pass; chờ commit SHA & integration. | Not run | |
| TC-TV5-08 | US-TV5-03 / FR-TV5-04,05,06 | `STUDENT` hoặc chưa đăng nhập gọi `adminListBookings` / `approveBooking` / `rejectBooking`. | Chưa đăng nhập trả `401`; sai vai trò `STUDENT` trả `403`. | Chờ chạy integration với auth middleware TV1. | Not run | |
| TC-TV5-09 | US-TV5-04 / FR-TV5-05,06 | `ADMIN` gọi `approveBooking` (không body) và `rejectBooking` (`{ reason: "..." }`) trên đơn `PENDING` trước `start_at`. | Gọi TV4 `transitionBooking(APPROVE/REJECT)`, trả `200`, chuyển `CONFIRMED` / `REJECTED` và lưu `reason`. | Unit test `approveBooking`/`rejectBooking` chạy local pass; chờ commit SHA & integration TV4. | Not run | |
| TC-TV5-10 | US-TV5-04 / FR-TV5-05,06 | `ADMIN` gọi `rejectBooking` thiếu `reason` hoặc `reason` rỗng; gọi `approve`/`reject` trên đơn không phải `PENDING` hoặc đã quá `start_at`. | Thiếu/rỗng `reason` trả `400`; sai state hoặc quá `start_at` bị từ chối (đồng bộ `EXPIRED` nếu quá giờ). | Chờ chạy integration với validator + TV4 `transitionBooking`. | Not run | |
| TC-TV5-11 | US-TV5-02,04 / FR-TV5-03,06 | Kiểm tra mã nguồn `booking-management/service.js` đảm bảo không có câu lệnh SQL `UPDATE bookings SET status = ...` trực tiếp. | Toàn bộ thay đổi trạng thái ủy quyền qua `transitionBooking` của TV4. | Đã kiểm tra trong `service.js`; chờ commit SHA để ghi nhận. | Not run | |
| TC-TV5-12 | US-TV5-01..04 / FR-TV5-07 | Mở `/student/bookings` và `/admin/bookings` trên trình duyệt, chuyển qua lại giữa 2 route, lọc danh sách, xem chi tiết, hủy/duyệt/từ chối (chế độ Mock và sau đó API thật). | Hiển thị đúng vai trò theo route, không trắng trang, cập nhật trạng thái và thông báo kết quả/lỗi rõ ràng. | Đã kiểm tra UI chế độ Mock trên Vite dev server; chờ nối API thật. | Not run | |

## Minh chứng / PR
- **Pull Request:** https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/6
- **Commit SHA:** `3d9b7f4` (commit chính chứa API, UI, unit test và tài liệu TV5)
- **Kết quả kiểm thử tự động (local):**
  - `npm test -w backend`: 13/13 pass (`fail 0`, `1706.5696ms`)
  - `npm run build -w frontend`: build thành công (`44 modules transformed`, `717ms`)
- **Ghi chú bàn giao:** Mặc định giao diện đang bật công tắc `Dùng dữ liệu mẫu (Mock)` để test độc lập khi chưa có auth TV1 và `transitionBooking` TV4; sau khi nhóm ghép xong sẽ tắt mặc định (`useState(false)`) và cập nhật kết quả integration vào bảng Test case ở trên.
