# Interface BookingService và state transition — v1
TV4 sở hữu backend/src/modules/booking/service.js; TV3/5/6/7 gọi chung. Tất cả method async. Service dùng PostgreSQL và transaction thật. Actor nội bộ lấy từ req.user ({id,role,isActive:true}), không lấy từ body. Clock now chỉ injection nội bộ để test; production lấy clock server sau khi khóa dữ liệu. tx tùy chọn chỉ từ service đã mở transaction, không từ client.

| Hàm | Input | Output |
|---|---|---|
| createBooking(input, actor, options?) | {seatId,slotId,date,slotCount?}, STUDENT | Booking PENDING |
| getAvailability(input, actor, options?) | {spaceId,date,slotId,slotCount?}, STUDENT | Availability, lý do không trống |
| transitionBooking(command, actor, options?) | {bookingId hoặc code,action,reason?}; actor hoặc null với system-only action | Booking sau chuyển trạng thái |
| syncDueBookings({now?}={}) | clock test tùy chọn | {expired:number,noShow:number,completed:number} |
| previewMaintenance(input,actor) | {seatId,slotId,date}, ADMIN | MaintenanceImpact |
| createMaintenance(input,actor) | MaintenanceInput với confirm và expectedAffectedBookingIds | MaintenanceResult |
| releaseMaintenance(id,actor) | block id, ADMIN | MaintenanceBlock |

Ba hàm maintenance thuộc TV7 ở operations/service.js. createMaintenance phải gọi transitionBooking cùng tx cho mọi đơn ảnh hưởng; không tự sửa booking status. TV3 sử dụng getAvailability thay vì truy vấn trạng thái riêng. TV8 dùng syncDue trước khi tính KPI.

## State machine và điều kiện
| From | Action | To | Actor / guard |
|---|---|---|---|
| — | createBooking | PENDING | STUDENT, giờ tương lai trong +7 ngày, ghế/slot active cùng space, không có block/trùng |
| PENDING | APPROVE | CONFIRMED | ADMIN; now < start |
| PENDING | REJECT | REJECTED | ADMIN; now < start; reason bắt buộc |
| PENDING, CONFIRMED | CANCEL | CANCELLED | STUDENT chủ đơn; now < start |
| PENDING, CONFIRMED | CANCEL_BY_MAINTENANCE | CANCELLED | ADMIN qua TV7, tương lai, reason bắt buộc, cùng transaction |
| CONFIRMED | CHECK_IN | IN_USE | ADMIN với mã; start <= now < start+15m; ghi checkedInAt |
| IN_USE | CHECK_OUT | COMPLETED | ADMIN với mã; now < end; ghi checkedOutAt |
| PENDING | EXPIRE | EXPIRED | System nội bộ; now >= start |
| CONFIRMED | NO_SHOW | NO_SHOW | System nội bộ; now >= start+15m |
| IN_USE | COMPLETE | COMPLETED | System nội bộ; now >= end; checkedOutAt=end khi tự kết thúc |

Các trạng thái cuối không chuyển tiếp. Nếu gửi lại action sai trạng thái: 409 INVALID_STATE. Dùng expires/no-show/completion để đồng bộ trước thao tác; tại đúng start pending đã hết hạn, tại đúng +15 phút không check-in, tại end không checkout thủ công. PENDING/CONFIRMED/IN_USE và HELD giữ ghế theo giờ trong booking_slots; release không cho rebook slot đã bắt đầu.

## Khóa / transaction
1. Server lấy seat_id/slot_id, suy ra space và khung giờ từ DB; startAt/endAt UTC tính từ date local+slot. Kiểm thời gian, ngày hợp lệ, tài nguyên active, slot thuộc đúng space và giờ mở.
2. Dùng `withTransaction` của config/database.js (TV2). Thứ tự khóa thống nhất: **space(s) ID tăng → seat(s) ID tăng → user(s) ID tăng → booking(s) ID tăng**. Helper locks.js đã có. Đọc sơ bộ ID chưa khóa, khóa space/seat/user, đọc lại và khóa booking; không khóa booking trước seat. Khóa space trước giúp tuần tự hóa thay đổi cấu hình và đặt chỗ trong cùng không gian (đơn giản, chấp nhận được cho project học phần). Không lồng transaction; khi có options.tx phải dùng chính tx đó, caller commit/rollback. 
3. Kiểm tra lại guard thời gian (clock server sau khi khóa), role, tài nguyên, active maintenance và trạng thái. Tạo đơn giữ chỗ bằng transaction + hai partial unique index (seat_id,start_at và user_id,start_at). Map PostgreSQL 23505 theo tên index, thành SEAT_UNAVAILABLE hoặc STUDENT_SLOT_CONFLICT, trả 409. Không chỉ dùng check trước insert. Xung đột mã booking: retry có giới hạn với mã BK- + 10 ký tự A-Z/0-9 do server sinh.
4. TV7 preview không giữ lock. Khi người dùng xác nhận, service tạo block khóa space và ghế, xác nhận slot/time, tính lại affected ids; khác expectedAffectedBookingIds → IMPACT_CHANGED 409, rollback và preview lại. Nếu active block hoặc IN_USE bị chồng → 409. Khóa users/booking affected theo thứ tự, gọi transitionBooking cùng tx, tạo block; toàn bộ cùng commit hoặc rollback. Release chỉ đổi active=false/released_at; không khôi phục đơn. 
5. TV2: thay cấu hình space/desk/seat/slot có thể ảnh hưởng đơn, khóa space trước khi thêm/đổi tài nguyên, rồi khóa các ghế liên quan theo thứ tự và kiểm active future bookings/block; từ chối RESOURCE_IN_USE. Khi thêm/xóa logic cây tài nguyên, không đổi quan hệ khóa ngoại lịch sử; soft disable. Không thay giờ slot có lịch sử; nếu giờ mới chưa có thì tạo slot mới, nếu giờ đó đã có thì dùng/reactivate slot cùng giờ, giữ slot cũ inactive; unique(spaceId,startLocal) không cho tạo trùng. TV1 khóa ADMIN cuối cần transaction riêng + khóa tất cả admin active theo ID tăng. 
6. syncDueBookings không chạy job đè nhau; xử lý từng booking theo transaction/khóa trên, đọc lại trạng thái sau lock, idempotent. Chạy trước availability/list/stats/action liên quan (không chạy toàn bộ job bên trong tx đang giữ lock; thời gian đến hạn của bản ghi liên quan kiểm lại trong tx). TV6 scheduler 60s; test trực tiếp bằng clock injection, không sleep.
7. Bảo vệ tài nguyên và booking bằng guard server; không cho sửa trực tiếp status bằng PATCH/SQL ở controller. Không thêm cột/enum mới khi chưa thống nhất contract.

## Các ca bắt buộc test thật
- Hai request cùng ghế/slot, khác student: 1 thành công, 1 HTTP 409, không orphan.
- Một student hai ghế/space cùng giờ: 1 thành công, 1 HTTP 409.
- Đặt và bảo trì cùng ghế/slot: hoặc block thành công và đơn ảnh hưởng hủy nguyên tử, hoặc create bị từ chối; không giữ active booking chồng block.
- Vượt biên start/+15/end; hủy/duyệt sai thời điểm; không rebook ngày/slot đã bắt đầu.
- Wrong owner 404, wrong role 403, disabled / revoked session 401.
- Gỡ block không phục hồi; thao tác lặp trạng thái không hợp lệ trả 409.

## Mở rộng NV02

- `bookings` là đơn tổng với mã V1 và slot_id đầu. `booking/inventory.js` dựng khoảng giờ, kiểm tra lịch và hạn mức, ghi giữ chỗ và tạo đơn. `booking_slots` chứa từng giờ. Hai index slots_active_seat và slots_active_user bảo vệ cả HELD, kể cả giờ thứ hai trở đi. Dashboard đếm theo bookings.
- Thứ tự khóa khi có các bản ghi tương ứng là **spaces → seats → users → bookings → waitlists → waitlist_offers → booking_slots**, ID tăng trong từng bảng. Khóa phòng trước khi xác định tập ghế và chủ yêu cầu. Khi có hàng chờ, khóa các ghế trong phòng và người tham gia, kể cả người đặt trực tiếp. Đọc lại hàng chờ theo created_at và id sau khóa. Chỉ tạo dòng mới sau kiểm tra. Giao dịch thay đổi trạng thái đơn khóa đơn tổng trước khi cập nhật các giờ.
- `allocateLocked` chạy trong transaction đặt thường hoặc đăng ký trước khi kiểm tra ghế. Nếu lần đặt thường đụng HELD vừa cấp, commit phân bổ trước khi trả 409. `respond` kiểm tra chủ và giờ sau khóa, xác nhận đổi chính các dòng HELD sang PENDING. Từ chối, hủy hoặc hết hạn đổi thành RELEASED. Thu hồi do bảo trì nằm trong transaction tạo block. Không tự cấp ghế thay thế.
- `afterRelease` chạy sau commit. Bên sở hữu transaction tự chịu trách nhiệm phát sự kiện sau commit nếu truyền tx. Job 60 giây gọi syncDueBookings, xử lý đơn tổng rồi xét lại hàng chờ, khôi phục sự kiện bỏ lỡ. Mỗi phòng một transaction, không lồng giao dịch. Unique trên waitlist_id và cặp waitlist_id/type ngăn tạo lặp. Không đổi ngược yêu cầu đã kết thúc.
- Với một mã, check-in tính từ đầu buổi và kết thúc tự động theo giờ cuối. Trả sớm đánh dấu CANCELLED cho giờ chưa bắt đầu, COMPLETED cho phần đã bắt đầu. Nếu chưa đến nhận chỗ thì NO_SHOW sau 15 phút cho cả đơn. Không đặt lại giờ đã bắt đầu.
