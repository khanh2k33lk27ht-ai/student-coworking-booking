# Cài đặt và nghiệm thu StudySpace trên máy local

Theo [README](../README.md) để lấy đúng mã, tạo DB demo trống, khai báo backend/.env, chạy ba lệnh khởi tạo và khởi động hai tiến trình. Dùng `git rev-parse HEAD` để ghi lại phiên bản thực thi. Bản kiểm tra local dùng một tiến trình backend ở 127.0.0.1 và Vite ở localhost:5173.

## Kiểm tra trước demo

1. Mở `/api/v1/health` và `/api/v1/health/db` qua cổng 3000. Kiểm tra DB health thành công và thử login để xác nhận schema, seed lẫn khóa phiên.
2. Tách cookie admin và sinh viên bằng hai hồ sơ trình duyệt. Tìm phòng cho ngày mai, đặt ghế, duyệt và tải lại danh sách. Dùng mã đơn trong mục Check-in/out khi tới giờ.
3. Vào Tài nguyên để tra ID ghế và ID khung giờ cùng phòng. Xem trước ảnh hưởng trước khi bảo trì. Thống kê mặc định gồm hôm nay và 6 ngày trước, cần chọn lại bộ lọc để xem đơn ngày mai.
4. Dừng từng terminal bằng Ctrl+C. Backend ngừng nhận kết nối mới và dừng timer trước khi đóng pool.

## Chạy đủ kiểm thử PostgreSQL

Tạo DB test riêng thuộc quyền tài khoản QA, tên kết thúc bằng `_test`. Ví dụ dùng `createdb -h localhost -U USER coworking_test`. Không dùng URL của DB demo. Các suite tạo schema độc lập trong DB test rồi xóa schema đó hoặc rollback. Không cần chạy db:init cho DB test. Tài khoản test cần quyền CREATE schema. Dùng URL không có query string.

Đặt `QA_DATABASE_URL` bằng biến môi trường riêng của terminal hoặc công cụ quản lý bí mật. Trong PowerShell có thể nhập URL qua hộp nhập ẩn. Không chép giá trị này vào báo cáo.

```powershell
$env:QA_DATABASE_URL = [Net.NetworkCredential]::new('', (Read-Host 'URL DB QA' -AsSecureString)).Password
$env:TV1_TEST_DATABASE_URL = $env:QA_DATABASE_URL
$env:TV4_TEST_DATABASE_URL = $env:QA_DATABASE_URL
$env:DASHBOARD_TEST_DATABASE_URL = $env:QA_DATABASE_URL
$env:E2E_TEST_DATABASE_URL = $env:QA_DATABASE_URL
$env:TV4_TEST_TV7 = '1'
npm.cmd test
npm.cmd run build
```

Có thể trỏ từng biến tới DB test khác nhau. Biến phải được đặt trong shell chạy test. Xem số fail, skipped và tên từng nhóm PostgreSQL, đặc biệt `TV7 maintenance vs simultaneous booking`. Chạy riêng `node --test backend/tests/integration.test.js` cho bốn luồng và kiểm tra 42 operation. Clock chỉ thay đổi trong worker kiểm thử. Không thêm endpoint đổi giờ. Không chạy song song nhiều bản suite dashboard trên cùng DB vì schema tạm dùng tên cố định.

## Phạm vi triển khai

`npm run build` tạo tệp tĩnh, không tự phục vụ API. Để chạy API không có chế độ watch, dùng `npm run start -w backend`. Nếu triển khai sau reverse proxy, phục vụ `frontend/dist` và chuyển `/api` tới backend cùng origin, các route SPA về index.html. Dùng HTTPS và APP_ORIGIN đúng địa chỉ trình duyệt, giữ secret ở backend. Mỗi tiến trình server có một timer. Môi trường nhiều replica, CI và hosting công khai chưa được nghiệm thu.

Không tự chạy lại migration trên dữ liệu cũ. Trước khi thay phiên bản cần kiểm tra schema và sao lưu DB theo quy trình nhóm. Nếu chỉ đổi mã của đợt này, rollback bằng cách chạy lại phiên bản đã duyệt trước với cùng schema. Không reset DB hoặc khôi phục booking đã hủy bằng tay.
