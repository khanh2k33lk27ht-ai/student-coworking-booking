# Quy tắc nghiệp vụ đã chốt trong WBS
- BR01–03: Asia/Ho_Chi_Minh; giờ tròn, 60 phút; hôm nay tới +7 ngày, start > now; một sinh viên – ghế – slot. PENDING/CONFIRMED/IN_USE giữ chỗ. Tạo mã unique, transaction + unique seat/start và user/start; 409 nếu trùng hoặc bảo trì.
- BR04: admin duyệt/từ chối PENDING trước start, từ chối có lý do. Student chỉ hủy đơn mình PENDING/CONFIRMED trước start.
- BR05–06: admin check-in CONFIRMED bằng mã trong [start,start+15 phút); tại +15 phút chuyển NO_SHOW. Check-out IN_USE trước end; end tự COMPLETED. PENDING tới start chuyển EXPIRED. Đồng bộ trước thao tác/tra cứu và job 1 phút. Không đặt lại slot đã bắt đầu.
- BR07–08: bảo trì theo ghế/slot; preview; xác nhận block và hủy đơn tương lai bị ảnh hưởng (PENDING/CONFIRMED) nguyên tử, có lý do. Không chồng IN_USE. Gỡ block không hồi sinh đơn. Vô hiệu hóa tài nguyên thay xóa lịch sử; không đổi cấu hình phá booking.
- BR09–10: sinh viên báo vi phạm gắn đơn mình; admin OPEN → RESOLVED kèm ghi chú. STUDENT tự đăng ký, ADMIN seed; hash mật khẩu, kiểm quyền backend; khóa/đăng xuất vô hiệu phiên, không khóa admin cuối.
