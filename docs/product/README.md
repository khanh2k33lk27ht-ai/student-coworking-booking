# Phạm vi sản phẩm StudySpace

Sinh viên cần biết chỗ nào còn trống vào giờ mình muốn học và có thể giữ chỗ trước khi đến. Quản trị viên cần đối chiếu mã đơn với ghế, xử lý thay đổi lịch sử dụng và theo dõi tỷ lệ vắng mặt.

## Bộ tài liệu sản phẩm

- [Product Vision](product-vision.md) — Tầm nhìn sản phẩm, bối cảnh bài toán, đối tượng người dùng, phạm vi trong/ngoài và tiêu chí thành công.
- [Product Backlog](product-backlog.md) — Danh sách đầy đủ 9 PBI (PBI-01 → PBI-08 và nâng cấp v1.1 PBI-09), độ ưu tiên MoSCoW, phân công 7 thành viên và trạng thái hoàn thành.
- [Sprint Backlogs](sprint-backlogs.md) — Kế hoạch thực thi và tiến độ theo 4 mốc Sprint (Sprint 0 → Sprint 3) ánh xạ từng PR/commit trên `main`.
- [User Stories & Tiêu chí chấp nhận](user-stories.md) — Tổng hợp 31 User Story (28 cốt lõi + 3 nâng cấp v1.1) kèm tiêu chí chấp nhận và ánh xạ API.

## Danh mục chức năng

Mỗi mục dẫn tới yêu cầu, tiêu chí chấp nhận và các ca kiểm thử của module. Cột cuối đối chiếu với [báo cáo kiểm thử tích hợp](../testing/test-report.md) tại `c907ca8` và [tài liệu nâng cấp v1.1](../studyspace-enhancement.md).

| PBI | Chức năng | Kết quả người dùng cần đạt | Ca kiểm thử |
|---|---|---|---|
| 01 | [Tài khoản](../modules/tv1.md) | Sinh viên quản lý hồ sơ. Quản trị viên khóa hoặc mở tài khoản. | A1–7 |
| 02 | [Tài nguyên](../modules/tv2.md) | Quản trị viên cấu hình phòng, bàn, ghế, tiện ích và khung giờ. | R1–8 |
| 03 | [Tìm kiếm](../modules/tv3.md) | Sinh viên lọc phòng và xem ghế trống theo giờ. | D1–4 |
| 04 | [Đặt chỗ](../modules/tv4.md) | Sinh viên giữ một ghế, có mã đơn và được báo nếu chỗ đã bị đặt. | B1–8 |
| 05 | [Quản lý đơn](../modules/tv5.md) | Sinh viên xem hoặc hủy đơn. Quản trị viên duyệt hoặc từ chối. | M1–6 |
| 06 | [Nhận và trả chỗ](../modules/tv6.md) | Quản trị viên đối chiếu mã đơn và ghi nhận thời gian sử dụng. | C1–8 |
| 07 | [Bảo trì và vi phạm](../modules/tv7.md) | Sinh viên gửi báo cáo. Quản trị viên xử lý báo cáo và kiểm tra đơn bị ảnh hưởng trước khi bảo trì. | O1–7 |
| 08 | [Thống kê](../modules/tv8.md) | Quản trị viên xem số đơn và tỷ lệ vắng mặt theo phòng và khoảng ngày. | S1–3 |
| 09 | [Nâng cấp v1.1](../studyspace-enhancement.md) | Hạn mức 6 giờ/ngày, 6 phòng/128 chỗ, sơ đồ ghế 6+1 kiểu, lọc đa tiêu chí và lịch chỗ trống 8 ngày. | Q, S, F, C, A · E2E-1..6 |
