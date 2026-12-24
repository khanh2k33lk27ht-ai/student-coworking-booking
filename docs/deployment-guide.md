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

Có thể trỏ từng biến tới DB test khác nhau. Biến phải được đặt trong shell chạy test. Xem số fail, skipped và tên từng nhóm PostgreSQL, đặc biệt `TV7 maintenance vs simultaneous booking`. Chạy riêng `node --test backend/tests/integration.test.js` cho các luồng V1 và NV02 với 50 operation. Chạy `node --test backend/tests/waitlist.test.js` để kiểm riêng tranh chấp, migration và vòng đời NV02. Clock chỉ thay đổi trong worker kiểm thử. Không thêm endpoint đổi giờ. Không chạy song song nhiều bản suite dashboard trên cùng DB vì schema tạm dùng tên cố định.

## Phạm vi triển khai

`npm run build` tạo tệp tĩnh, không tự phục vụ API. Để chạy API không có chế độ watch, dùng `npm run start -w backend`. Nếu triển khai sau reverse proxy, phục vụ `frontend/dist` và chuyển `/api` tới backend cùng origin, các route SPA về index.html. Dùng HTTPS và APP_ORIGIN đúng địa chỉ trình duyệt, giữ secret ở backend. Mỗi tiến trình server có một timer. Môi trường nhiều replica, CI và hosting công khai chưa được nghiệm thu.

## Nâng cấp NV02

1. Dừng mọi tiến trình ghi V1. Kiểm tra đúng database, schema và bản sao lưu có thể phục hồi. Trên V1 chuẩn, `SELECT current_database(), current_schema(), to_regclass('bookings'), to_regclass('booking_slots');` phải thấy bookings và chưa thấy booking_slots. Nếu đã có migration khác cho đơn nhiều giờ, đối chiếu schema trước khi triển khai.
2. Sao lưu riêng, chẳng hạn dùng chức năng Backup của pgAdmin và thử Restore vào DB trống. Ghi số lượng đơn theo trạng thái và mã đơn trước nâng cấp. Giữ bản sao ngoài repository.
3. Với DB đã có 001, chạy `npm.cmd run db:migrate` từ gốc. Với DB rỗng, dùng `npm.cmd run db:init` rồi seed theo README. Không chạy cả hai trên cùng DB. Script bọc SQL trong transaction và rollback nếu lỗi. Migration 002 mở rộng thời lượng đơn và sao chép từng lượt V1 sang booking_slots.
4. Trước khi mở lại ghi, kiểm tra số đơn, mã và trạng thái. Truy vấn dưới đây phải trả 0 dòng ngay sau backfill. Khởi động đồng bộ backend và frontend theo README.

```sql
SELECT b.id FROM bookings b LEFT JOIN booking_slots h ON h.booking_id=b.id
GROUP BY b.id HAVING count(h.id)<>1 OR NOT bool_and(
  (b.user_id,b.seat_id,b.slot_id,b.start_at,b.end_at,b.status)=
  (h.user_id,h.seat_id,h.slot_id,h.start_at,h.end_at,h.status));
```

Nếu giao dịch thất bại, kiểm tra rollback trước khi chạy lại bản V1. Nếu đã commit, tránh trỏ V1 vào schema mới vì V1 không ghi booking_slots. Giữ nguyên DB hiện tại, phục hồi bản sao sang DB khác và kiểm tra trước khi chuyển kết nối. Nếu đã phát sinh dữ liệu V2, đối soát và bảo toàn mọi giao dịch mới trước khi chuyển. Chưa có migration đảo ngược tự động.
