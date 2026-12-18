# TV6 – Job đồng bộ trạng thái

Chưa có scheduler. Khi triển khai, gọi BookingService.syncDueBookings trong job 1 phút và trước thao tác cần dữ liệu mới. Không tự sửa trạng thái bằng SQL trong job. Job phải chạy lặp an toàn. Test bằng clock cố định.
