# Hợp đồng BookingService — TV4 chủ trì
Bản nháp cần TV2/3/5/6/7 review ngày đầu, sau đó khóa tên hàm/tham số. Các hàm hiện là stub 501.

| Hàm async | Input đề xuất | Kết quả kỳ vọng |
|---|---|---|
| createBooking | {seatId, slotId, date}, actor | Booking PENDING và code |
| transitionBooking | id, action, actor, {now, reason?} | Booking mới; lỗi nếu guard không hợp lệ |
| getAvailability | {spaceId,date,slotId} | Danh sách ghế khả dụng |
| syncDueBookings | now (Date) | Số đơn đã chuyển trạng thái |
| blockSeats | {seatId,startAt,endAt,reason}, actor | Block và các đơn bị hủy |

actor là {id, role}; không nhận actor từ input không tin cậy của client. 
Actions dự kiến: APPROVE, REJECT, CANCEL, CHECK_IN, CHECK_OUT, EXPIRE, NO_SHOW, COMPLETE, CANCEL_BY_MAINTENANCE.
Quan trọng: TV4 giữ state transition và transaction/locking nhất quán. TV5, TV6 và TV7 gọi service, không update status trực tiếp. TV4 và TV7 phải dùng cùng khóa (seat row lock trong transaction) và kiểm tra block/booking theo cùng thứ tự. Unique index xử lý tranh chấp ghế và người; DB không tự kiểm tra toàn bộ quy tắc. 
Mỗi TV có thể mock hợp đồng trong unit test, nhưng kết nối thật trước nghiệm thu.
