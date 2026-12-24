# Bug Log
Quy ước: ID `BUG-nnn` tăng dần; cột TC là ca phát hiện lỗi; Mức độ theo [test-plan](test-plan.md) mục 8; Owner là TV phụ trách module có lỗi; Retest / trạng thái ghi Open → Fixed → Verified kèm SHA retest. Không xóa dòng, lỗi đã đóng giữ lại làm lịch sử.

| BUG ID | TC | Bước tái hiện | Expected | Actual | Mức độ | Owner | PR | Retest / trạng thái |
|---|---|---|---|---|---|---|---|---|
| BUG-001 | M1–M6 | Duyệt hoặc hủy ở TV5 mặc định | Ghi DB | React cập nhật mảng mẫu, dễ báo thành công giả | P1 | TV5 | Local | Xóa mock, dùng DTO và tải lại, Verified cc0059c |
| BUG-002 | C8 | Chạy server không gọi API đọc | Sync mỗi phút | server.js không tạo timer | P1 | TV6 | Local | Khởi động sau listen, chờ job khi dừng, Verified cc0059c |
| BUG-003 | R7 | Đổi giờ slot có lịch sử | Giữ ID và giờ cũ | UPDATE giờ ngay trên hàng cũ làm sai liên kết lịch sử | P1 | TV2 | Local | Upsert theo phòng/giờ, tắt mềm, Verified cc0059c |
| BUG-004 | R2–R8 | Dữ liệu sai, trùng, tài nguyên có đơn | Error thuộc operation | TV2 tự đặt mã ngoài enum, ghi lại desk/seat từ dữ liệu trước khóa | P1 | TV2 | Local | Chuẩn hóa mã, đọc lại hoặc cập nhật trường cần đổi sau khóa, Verified cc0059c |
| BUG-005 | B3 S2 | Chạy fixture sau seed | Không va chạm | Test giả định chỉ có phòng A, trùng B02 và slot 20 | P1 | TV4/8 | Local | Tìm giờ cùng phòng khác, tách fixture TV8, Verified cc0059c |
| BUG-006 | A3 D2 S1 | Chạy test guard | 401/403 và admin hợp lệ | 3 test TV8 đọc trực tiếp return của middleware, TV3 còn đợi 501 | P1 | TV3/8 | Local | Kiểm next(error), assert chặt 401 và 403, Verified cc0059c |
| BUG-007 | B1 A1 | Chạy npm test | Quét test TV1 và TV4 | Glob chỉ gồm backend/tests | P1 | TV8 | Local | Thêm glob module và suite tích hợp, Verified cc0059c |
| BUG-008 | M1 D4 | Chuyển bộ lọc, đổi vai trò | Kết quả mới nhất và guard nghiêm | Response cũ có thể ghi đè, DEV từng cho xem route khi 501 | P2 | TV2/3/5/7 | Local | Hủy request cũ, bỏ preview, Verified build và smoke cc0059c |
| BUG-009 | M2 R5 | Mở mobile, thêm ghế | Trang vừa màn hình, một form | Hai bảng TV5 rộng 790 px tại 390 px, TV2 render hai form ghế | P2 | TV2/5 | Local | Bố cục dọc, một form, Verified Edge cc0059c |
| BUG-010 | D1 M1 | Lọc phòng trống hoặc danh sách theo ngày | Sync một lần, lọc đúng ngày | TV3 và TV4 sync lặp, TV5 ép kiểu từng start_at | P2 | TV3/4/5 | Local | Tái dùng lần sync, truy vấn khoảng ngày, Verified cc0059c |
| BUG-011 | O3 | Tạo block cùng thao tác khác trên users | Khóa users theo ID trước bookings | FK created_by có thể khóa admin sau booking | P1 | TV7 | Local | Khóa admin cùng chủ đơn, kiểm lại clock, Verified cc0059c |
| BUG-012 | R1 | Làm theo README cũ | Chạy được bản ghép | Nội dung starter thiếu seed đăng nhập, hướng dẫn test | P3 | TV8 | Local | Hướng dẫn mới, clone local và smoke cc0059c |

Đầu đợt chạy thủ công cả hai glob tại a07ce2e, Node ghi 90 Pass, 6 Fail. BUG-005 và BUG-006 giải thích sáu lỗi này. Các test con trước đó bị dừng ở fixture cũng được chạy lại. Trong lúc tối ưu đã phát hiện lỗi bind tham số lọc phòng và ngày qua HTTP 500. Đã sửa cả hai trước commit 9d48b1d và xác nhận với R4, M1. Không có P0 được xác nhận.

## Kiểm tra bổ sung trên bản build

| ID | Mức | Nguyên nhân | Sửa và kiểm lại |
|---|---|---|---|
| BUG-013 | P2 | TV6 dùng chung thông báo sai mã cho mọi lỗi 400, kể cả INVALID_TIME | 3f31bf2 tách thông báo đến sớm. Edge gửi mã hợp lệ trước start nhận đúng hướng dẫn. |
| BUG-014 | P2 | Dashboard đặt container-type inline-size và margin auto trong flex, co hẹp dù document không tràn | c907ca8 đặt width 100% kèm max-width. Kiểm cả chiều rộng main và ảnh Edge tại 390/1300 px. |
