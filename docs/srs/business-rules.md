# Quy tắc nghiệp vụ đã chốt trong WBS
- BR01–03: Asia/Ho_Chi_Minh; giờ tròn, 60 phút; hôm nay tới +7 ngày, start > now; một sinh viên – ghế – slot. PENDING/CONFIRMED/IN_USE và HELD giữ chỗ. Tạo mã unique, transaction + unique seat/start và user/start; 409 nếu trùng hoặc bảo trì.
- BR04: admin duyệt/từ chối PENDING trước start, từ chối có lý do. Student chỉ hủy đơn mình PENDING/CONFIRMED trước start.
- BR05–06: admin check-in CONFIRMED bằng mã trong [start,start+15 phút); tại +15 phút chuyển NO_SHOW. Check-out IN_USE trước end; end tự COMPLETED. PENDING tới start chuyển EXPIRED. Đồng bộ trước thao tác/tra cứu và job 1 phút. Không đặt lại slot đã bắt đầu.
- BR07–08: bảo trì theo ghế/slot; preview; xác nhận block và hủy đơn tương lai bị ảnh hưởng (PENDING/CONFIRMED) nguyên tử, có lý do. Không chồng IN_USE. Gỡ block không hồi sinh đơn. Vô hiệu hóa tài nguyên thay xóa lịch sử; không đổi cấu hình phá booking.
- BR09–10: sinh viên báo vi phạm gắn đơn mình; admin OPEN → RESOLVED kèm ghi chú. STUDENT tự đăng ký, ADMIN seed; hash mật khẩu, kiểm quyền backend; khóa/đăng xuất vô hiệu phiên, không khóa admin cuối.

## NV02

- BR02.1. Đơn cá nhân và yêu cầu chờ gồm 1–4 giờ tròn liền nhau trong cùng phòng, cùng ngày, bắt đầu trong tương lai. Trần 6 giờ/người/ngày tính trên HELD, PENDING, CONFIRMED, IN_USE và COMPLETED theo từng giờ. Không đếm WAITING, giờ đã giải phóng hoặc bị hủy. Đồng hồ máy chủ quyết định.
- BR02.2. Chỉ đăng ký khi không còn ghế đáp ứng toàn khoảng. Mỗi người chỉ có một WAITING hoặc OFFERED cho cùng phòng và khoảng. Kiểm tra lại lịch và hạn mức khi đăng ký, cấp và xác nhận.
- BR02.3. Ưu tiên theo created_at rồi id tăng trong phòng. Bỏ qua tạm thời khi không khả thi, không cấp một phần. Xét cả trước đặt thường, sau khi giải phóng chỗ và mỗi 60 giây.
- BR02.4. Giữ đến min(thời điểm cấp + 5 phút, giờ bắt đầu), chỉ nhận khi now nhỏ hơn hạn. Xác nhận tạo đúng một PENDING. Mọi kết quả khác kết thúc giữ tạm, bảo toàn lịch sử. Đơn chờ duyệt vẫn cần admin duyệt.
- BR02.5. Chỉ chủ yêu cầu thao tác và đọc thông báo. Admin xem chỉ số, bộ lọc và lịch sử. Bảo trì thu hồi HELD toàn khoảng và ghi lý do trong giao dịch tạo block. Chặn thay đổi tài nguyên làm hỏng giờ giữ, chặn bảo trì khi IN_USE.
- BR02.6. [Vòng đời đơn](../../contracts/booking-service.md) áp dụng chung cho cả buổi. Xem [use case](nv02.md).
