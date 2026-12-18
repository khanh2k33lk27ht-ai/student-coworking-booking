# TV6 – Job đồng bộ trạng thái
Gọi syncDueBookings() từ modules/booking/service.js mỗi 60 giây sau khi TV4 triển khai. Khi chưa triển khai không chạy scheduler (tránh log 501 liên tục). Job phải không chồng lượt, lặp an toàn; đồng bộ trước các thao tác/tra cứu liên quan. Không ghi status bằng SQL riêng.
