# Đặc tả yêu cầu phần mềm (SRS) — StudySpace

Thư mục này tập hợp bộ quy tắc nghiệp vụ chính thức và chỉ mục toàn bộ tài liệu đặc tả yêu cầu của hệ thống **StudySpace – Hệ thống đặt chỗ học cho sinh viên HUST**.

## 1. Cấu trúc tài liệu SRS

| Thành phần SRS | Tài liệu chuẩn trong repo | Nội dung chính |
|---|---|---|
| Tầm nhìn & Phạm vi | [docs/product/product-vision.md](../product/product-vision.md) | Bối cảnh, tuyên bố tầm nhìn, tác nhân, phạm vi trong/ngoài dự án |
| Quy tắc nghiệp vụ | [docs/srs/business-rules.md](business-rules.md) | Toàn bộ 13 quy tắc cốt lõi **BR01 → BR13** (thời gian VN, khóa tranh chấp, vòng đời đơn, bảo trì, bảo mật, hạn mức 6 giờ/ngày, metadata & sơ đồ ghế) |
| User Stories & AC | [docs/product/user-stories.md](../product/user-stories.md) | 31 User Story + tiêu chí chấp nhận cho đủ 8 module và bản nâng cấp v1.1 |
| Đặc tả từng module | [docs/modules/tv1.md](../modules/tv1.md) → [tv8.md](../modules/tv8.md) | Yêu cầu chức năng (FR), kịch bản Use Case và bảng test case từng phân hệ |
| Nâng cấp v1.1 | [docs/studyspace-enhancement.md](../studyspace-enhancement.md) | Đặc tả chi tiết BR11–BR13, migration `002`, seed 6 phòng/128 chỗ, `SeatMap` và lịch 8 ngày |
| Giao diện API & Nội bộ | [contracts/openapi.json](../../contracts/openapi.json), [contracts/README.md](../../contracts/README.md), [contracts/booking-service.md](../../contracts/booking-service.md) | Đặc tả 44 operation REST API v1.1, DTO, mã lỗi chuẩn và thứ tự khóa giao dịch |
| Mô hình hóa UML & CSDL | [docs/diagrams/README.md](../diagrams/README.md), [docs/database/README.md](../database/README.md) | Use Case, Activity, Class, Sequence, Component, Deployment, State, ERD & Từ điển dữ liệu |
| Giao diện mẫu | [docs/ui/README.md](../ui/README.md) | 10 nhóm wireframe SVG phủ 13/14 route và 2 prototype HTML tương tác |
| Truy vết yêu cầu (RTM) | [docs/traceability-matrix.md](../traceability-matrix.md) | Liên kết PBI/WBS → Module → Route → API → Ca kiểm thử → E2E → Kết quả nghiệm thu |

## 2. Tóm tắt yêu cầu chức năng (FR)

| Nhóm FR | Module | Phạm vi chức năng chính | Quy tắc áp dụng |
|---|---|---|---|
| **FR-01** | Tài khoản (`accounts`) | Đăng ký sinh viên, đăng nhập cookie phiên, hồ sơ, đổi mật khẩu, đăng xuất, quản trị danh sách & khóa/mở tài khoản (giữ ≥ 1 `ADMIN`) | BR10 |
| **FR-02** | Tài nguyên (`resources`) | Quản trị CRUD mềm không gian (kèm mã, loại, tòa, tầng, kiểu sơ đồ), bàn, ghế, tiện ích và khung giờ 60 phút | BR07–08, BR12 |
| **FR-03** | Tìm chỗ & Lịch (`discovery`, `calendar`) | Tìm kiếm/lọc đa tiêu chí phòng học, sắp xếp, xem chi tiết + sơ đồ ghế `SeatMap` và bảng heatmap lịch chỗ trống 8 ngày | BR01–03, BR07–08, BR12–13 |
| **FR-04** | Đặt chỗ (`booking`) | Xác nhận đặt 1 ghế/60 phút, sinh mã `BK-`, chống trùng ghế/trùng giờ cá nhân, kiểm tra hạn mức 6 giờ/ngày và xem `DailyQuota` | BR01–08, BR11 |
| **FR-05** | Quản lý đơn (`booking-management`) | Sinh viên xem/lọc/hủy đơn cá nhân trước giờ; quản trị viên lọc toàn bộ đơn, duyệt hoặc từ chối kèm lý do qua `BookingService` | BR01–06, BR10 |
| **FR-06** | Nhận/Trả chỗ (`check-in-out`) | Check-in theo mã trong `[start, start+15 phút)`, check-out trước `end` và job đồng bộ tự động mỗi 60 giây (`EXPIRED`, `NO_SHOW`, `COMPLETED`) | BR05–06 |
| **FR-07** | Bảo trì & Vi phạm (`operations`) | Xem trước ảnh hưởng bảo trì, tạo block nguyên tử hủy đơn tương lai (`IMPACT_CHANGED` khi lệch), gỡ block không hồi sinh đơn; gửi & xử lý báo cáo vi phạm | BR07–09 |
| **FR-08** | Thống kê (`dashboard`) | Báo cáo KPI theo khoảng 1–31 ngày và không gian (tổng đơn, phân bổ ngày/phòng/8 trạng thái, `noShowRate`) | BR01, BR05–08, BR10 |

## 3. Yêu cầu phi chức năng (NFR)

1. **Bảo mật & Phân quyền (`NFR-SEC`):**
   - Mật khẩu băm bằng `scrypt` (salt 16 byte riêng mỗi tài khoản, không lưu plaintext hoặc trả hash trong DTO).
   - Phiên đăng nhập sử dụng JWT HS256 lưu trong cookie `HttpOnly`, `SameSite=Strict`, thời hạn 8 giờ; không lưu JWT trong `localStorage`.
   - Mọi request thay đổi trạng thái (kể cả đăng ký/đăng nhập) bắt buộc khớp `Origin == APP_ORIGIN`.
   - Thu hồi phiên tức thì thông qua `token_version` khi đăng xuất, đổi mật khẩu hoặc bị khóa tài khoản.
   - Không tiết lộ danh tính, email hay mã đơn của sinh viên khác trên API công khai/khả dụng ghế.
2. **Toàn vẹn dữ liệu & Xử lý đồng thời (`NFR-CONC`):**
   - Khóa bản ghi theo thứ tự nghiêm ngặt `spaces → seats → users → bookings` (ID tăng dần) trong PostgreSQL transaction để tránh deadlock.
   - Hai partial unique index (`bookings_active_seat_slot`, `bookings_active_user_slot`) và chỉ mục `bookings_user_start_idx` làm lớp bảo vệ cuối ở CSDL.
   - Tài nguyên chỉ vô hiệu hóa mềm (`is_active=false`), không xóa vật lý lịch sử đặt chỗ và bảo trì.
3. **Nhất quán thời gian (`NFR-TIME`):**
   - Toàn bộ nghiệp vụ ngày, khung giờ tròn 60 phút, cửa sổ `[hôm nay, +7 ngày]` và hạn mức ngày tính theo múi giờ chuẩn `Asia/Ho_Chi_Minh`; mốc thời gian tuyệt đối lưu `timestamptz` (UTC ISO 8601).
   - Server tự tính `startAt`/`endAt` từ CSDL, không dùng mốc giờ tính từ trình duyệt.
4. **Tính khả dụng & Tương thích giao diện (`NFR-UX`):**
   - Một ứng dụng React SPA phục vụ đầy đủ 14 route cho 2 vai trò, phản hồi rõ trạng thái loading/empty/error theo mã lỗi tiếng Việt.
   - Đảm bảo khả năng tiếp cận (mỗi trạng thái ghế trên `SeatMap` kết hợp cả màu sắc lẫn ký hiệu và `aria-label`) và không vỡ/tràn ngang trên màn hình di động `390 px` lẫn desktop `1300 px`.
5. **Khả năng bảo trì & Kiểm thử (`NFR-TEST`):**
   - Hợp đồng API là nguồn chuẩn duy nhất (`contracts/openapi.json` → sinh `contracts/routes.js`, kiểm tra request tự động bằng Ajv trong `makeRouter`).
   - Toàn bộ 12 bộ test tự động hỗ trợ chạy lặp an toàn trên schema/DB thử nghiệm cô lập.
