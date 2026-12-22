# Đồng bộ đơn đến hạn

Sau khi HTTP lắng nghe, start-server.js gọi startSyncJob một lần. Mỗi 60 giây scheduler gọi BookingService.syncDueBookings. Nếu lượt cũ chưa kết thúc thì bỏ qua nhịp kế tiếp. Lỗi tạm thời được ghi theo mã, lượt sau vẫn chạy. Không có SQL chuyển trạng thái riêng trong scheduler.

SIGINT và SIGTERM gọi stop dùng chung, hủy interval rồi chờ HTTP và lượt đang chạy trước khi đóng pool. Kiểm tra lifecycle trong backend/tests/check-in-out.test.js và thay đổi PostgreSQL sau một nhịp trong E2E-03. Timer thuộc từng tiến trình Node.
