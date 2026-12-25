# Product Vision — StudySpace (Hệ thống đặt chỗ học cho sinh viên HUST)

## 1. Bối cảnh và vấn đề cần giải quyết

Tại Đại học Bách khoa Hà Nội (HUST), nhu cầu sử dụng không gian tự học, làm việc nhóm và phòng máy tính của sinh viên luôn cao, đặc biệt vào các tuần ôn thi và giai đoạn làm đồ án. Khi quản lý thủ công hoặc không có hệ thống giữ chỗ tập trung, cả sinh viên lẫn quản trị viên đều gặp các bất cập rõ rệt:

- **Đối với sinh viên:** Không biết trước phòng nào còn chỗ trống vào khung giờ dự định học, dễ mất thời gian di chuyển đến nơi nhưng hết ghế, khó chọn đúng loại không gian phù hợp nhu cầu (yên tĩnh, họp nhóm, có máy tính, có bảng trắng hoặc gần cửa sổ), và thiếu công cụ theo dõi lịch học cá nhân.
- **Đối với quản trị viên không gian:** Khó kiểm soát số lượng chỗ thực tế đang được giữ, khó đối chiếu danh tính người đến nhận chỗ, tình trạng đặt chỗ rồi bỏ trống (no-show) gây lãng phí chỗ ngồi, và việc tạm khóa ghế bảo trì hoặc ghi nhận vi phạm dễ gây chồng chéo với các đơn đã đặt trước.

## 2. Tuyên bố tầm nhìn sản phẩm (Vision Statement)

> **Dành cho** sinh viên và đội ngũ quản trị không gian học tập tại HUST,
> **những người cần** tìm kiếm chỗ học minh bạch theo thời gian thực và vận hành phòng học có kiểm soát,
> **StudySpace** là hệ thống web đặt chỗ tự học và coworking nội bộ
> **giúp** sinh viên tra cứu phòng theo tiện ích/vị trí, xem lịch chỗ trống 8 ngày, chọn trực tiếp ghế thật trên sơ đồ phòng và giữ chỗ công bằng trong hạn mức 6 giờ/ngày; đồng thời giúp quản trị viên duyệt đơn, xác nhận nhận/trả chỗ bằng mã, quản lý tài nguyên/bảo trì nguyên tử và theo dõi KPI tỷ lệ vắng mặt.
> **Khác với** việc đến trực tiếp xếp hàng hoặc đăng ký rời rạc qua biểu mẫu thủ công,
> **sản phẩm của chúng tôi** đảm bảo toàn vẹn dữ liệu ở mức giao dịch PostgreSQL (không trùng ghế, không trùng khung giờ cá nhân, tự động giải phóng đơn quá hạn và đồng bộ trạng thái chính xác theo múi giờ Việt Nam).

## 3. Đối tượng người dùng và tác nhân hệ thống

| Tác nhân | Vai trò kỹ thuật | Nhu cầu cốt lõi |
|---|---|---|
| **Sinh viên** | `STUDENT` | Tự đăng ký tài khoản, tìm phòng học theo ngày/giờ/loại/tòa/tầng/tiện ích, xem lịch chỗ trống 8 ngày, xem hạn mức đặt chỗ trong ngày, chọn ghế trên sơ đồ, tạo/theo dõi/hủy đơn và gửi báo cáo vi phạm gắn với đơn của mình. |
| **Quản trị viên** | `ADMIN` | Quản lý tài khoản (tìm kiếm, khóa/mở phiên an toàn), cấu hình phòng/bàn/ghế/tiện ích/khung giờ/kiểu sơ đồ, duyệt hoặc từ chối đơn kèm lý do, check-in/check-out bằng mã `BK-`, xem trước và tạo/gỡ lịch bảo trì nguyên tử, xử lý báo cáo vi phạm và theo dõi Dashboard thống kê. |
| **Hệ thống đồng bộ tự động** | `Scheduler (60s)` | Định kỳ mỗi 60 giây (và trước mỗi thao tác đọc/ghi cần nhất quán) chuyển trạng thái các đơn đến hạn (`PENDING → EXPIRED`, `CONFIRMED → NO_SHOW`, `IN_USE → COMPLETED`) để giải phóng chỗ tự động. |

## 4. Mục tiêu cốt lõi của sản phẩm

1. **Minh bạch khả dụng theo thời gian thực:** Mọi số liệu ghế trống trên thẻ phòng, lịch 8 ngày và sơ đồ ghế đều được tính trực tiếp từ PostgreSQL bằng cùng một logic trạng thái ghế, phản ánh ngay đơn giữ chỗ, lịch bảo trì và khung giờ đã qua.
2. **Đặt chỗ công bằng, không tranh chấp dữ liệu:** Chống đặt trùng ghế và trùng giờ cá nhân bằng khóa giao dịch theo thứ tự cố định (`spaces → seats → users → bookings`) kết hợp partial unique index ở CSDL; áp dụng hạn mức tối đa **6 giờ/ngày** cho mỗi sinh viên trên toàn hệ thống (`BR11`).
3. **Vận hành phòng học khép kín:** Kiểm soát trọn vẹn vòng đời 8 trạng thái của đơn (`PENDING`, `CONFIRMED`, `IN_USE`, `COMPLETED`, `CANCELLED`, `REJECTED`, `EXPIRED`, `NO_SHOW`), hỗ trợ check-in đúng cửa sổ 15 phút đầu và bảo trì nguyên tử không chồng lên lượt đang sử dụng.
4. **An toàn và bảo vệ riêng tư:** Xác thực bằng JWT lưu trong cookie `HttpOnly`, `SameSite=Strict`, băm mật khẩu bằng `scrypt`, kiểm tra `Origin` trên mọi yêu cầu ghi, kiểm soát quyền tại backend và không tiết lộ thông tin cá nhân/mã đơn của sinh viên khác khi tra cứu ghế.

## 5. Phạm vi sản phẩm

### 5.1. Trong phạm vi (In-Scope)

- **Bản lõi v1.0 (8 module WBS 1.1–1.8):**
  - Tài khoản, đăng ký/đăng nhập cookie phiên, hồ sơ, đổi mật khẩu, khóa/mở tài khoản (`TV1`).
  - Quản trị tài nguyên phòng, bàn, ghế, tiện ích, khung giờ 60 phút và vô hiệu hóa mềm bảo toàn lịch sử (`TV2`).
  - Tìm kiếm/lọc phòng, xem chi tiết khả dụng ghế và khung giao diện dùng chung 2 vai trò (`TV3`).
  - Tạo đơn đặt chỗ và dịch vụ lõi `BookingService` quản lý vòng đời trạng thái + chống tranh chấp (`TV4`).
  - Xem lịch sử đơn cá nhân, hủy đơn trước giờ, quản trị lọc/duyệt/từ chối đơn (`TV5`).
  - Check-in/check-out theo mã `BK-` và job đồng bộ tự động mỗi 60 giây (`TV6`).
  - Xem trước ảnh hưởng/khóa/gỡ bảo trì nguyên tử và gửi/xử lý báo cáo vi phạm (`TV7`).
  - Dashboard thống kê tổng đơn, phân bổ theo ngày/phòng/trạng thái và tỷ lệ `noShowRate` (`TV8`).
- **Bản nâng cấp v1.1 (`feature/studyspace-enhancement`, PR #21–#22):**
  - Hạn mức đặt chỗ 6 giờ/ngày trên mọi phòng (`BR11`, `GET /me/booking-quota`, thanh tiến độ `QuotaMeter`).
  - Dữ liệu mẫu mở rộng gồm 6 phòng, 128 chỗ ngồi, 7 tiện ích và metadata phòng (`code`, `spaceType`, `layoutType`, `building`, `floor` — `BR12`).
  - Component sơ đồ ghế `SeatMap` hỗ trợ 6 kiểu sơ đồ chuyên biệt + 1 kiểu mặc định (`STANDARD`), có thu phóng và phân biệt trạng thái bằng màu kèm ký hiệu.
  - Bộ lọc đa tiêu chí kết hợp (loại, tòa, tầng, đủ tiện ích, sức chứa, chỉ phòng còn chỗ), 4 kiểu sắp xếp và lưu trạng thái lọc trên URL (`BR13`).
  - Trang Lịch chỗ trống 8 ngày × khung giờ (`/student/calendar`, `GET /spaces/{id}/calendar`) bấm trực tiếp vào sơ đồ ghế.

### 5.2. Ngoài phạm vi (Out-of-Scope)

- Đặt nhiều khung giờ trong cùng một đơn, gia hạn tự động, đổi lịch trực tiếp hoặc danh sách chờ (waitlist).
- Thanh toán trực tuyến, tính phí dịch vụ, kiểm soát cửa ra vào phần cứng (QR/RFID/IoT) hoặc gửi email/SMS thật ra ngoài.
- Tải ảnh thật cho phòng (hiện dùng tranh minh họa SVG trong `frontend/src/assets/spaces/`).
- Triển khai production đa replica lên hạ tầng cloud công khai (mục tiêu học phần là chạy và nghiệm thu đầy đủ trên môi trường local).

## 6. Tiêu chí đánh giá thành công

| Tiêu chí | Chỉ số nghiệm thu thực tế trên nhánh `main` |
|---|---|
| Độ phủ chức năng theo hợp đồng | 44/44 operation OpenAPI v1.1 (42 API nghiệp vụ + 2 health), 14/14 route React trên 1 shell thống nhất, không còn stub `501`. |
| Độ tin cậy toàn vẹn dữ liệu | 0 lỗi trùng ghế/trùng khung giờ/vượt hạn mức trong các ca kiểm thử tranh chấp đồng thời trên PostgreSQL thật; 0 dữ liệu lịch sử bị xóa vật lý. |
| Chất lượng kiểm thử | 158/158 test tự động pass (0 fail, 0 skip trên PostgreSQL thử nghiệm), 51/51 ca cốt lõi pass, 4/4 E2E liên module pass, 6/6 kịch bản E2E trình duyệt v1.1 pass, build frontend thành công. |
| Trải nghiệm đa màn hình | Hiển thị đầy đủ, không vỡ bố cục và không tràn ngang ở cả desktop (`1300 px`) và di động (`390 px`). |

## 7. Tài liệu liên quan

- [Phạm vi sản phẩm](README.md) · [Product Backlog](product-backlog.md) · [Sprint Backlogs](sprint-backlogs.md) · [User Stories](user-stories.md)
- [Tổng quan SRS](../srs/README.md) · [Quy tắc nghiệp vụ BR01–BR13](../srs/business-rules.md)
- [Tài liệu nâng cấp StudySpace v1.1](../studyspace-enhancement.md) · [Ma trận truy vết yêu cầu](../traceability-matrix.md)
