# Từ điển dữ liệu — TV2 / StudySpace

CSDL hiện có **10 bảng**; TV2 giữ nguyên tên bảng/cột và không tạo schema song song.

| Bảng | Cột | Kiểu | Ý nghĩa / ràng buộc |
|---|---|---|---|
| `users` | `id` | integer PK | Người dùng; TV1 quản lý |
| | `email` | text UNIQUE | Email chuẩn hóa chữ thường |
| | `password_hash` | text | Chỉ lưu hash mật khẩu |
| | `full_name`, `role`, `is_active`, `token_version`, `created_at` | text/boolean/int/timestamptz | Hồ sơ, quyền, trạng thái, phiên |
| `spaces` | `id` | integer PK | Không gian |
| | `name` | text UNIQUE | Tên không gian |
| | `location` | text NOT NULL | Vị trí |
| | `description`, `rules` | text | Mô tả, nội quy |
| | `opens_at`, `closes_at` | time | Giờ mở/đóng; mở trước đóng |
| | `is_active` | boolean | Soft disable |
| `desks` | `id` | integer PK | Bàn |
| | `space_id` | integer FK → spaces | Bàn thuộc không gian |
| | `code` | text | Mã bàn; UNIQUE theo `(space_id,code)` |
| | `is_active` | boolean | Trạng thái |
| `seats` | `id` | integer PK | Ghế |
| | `desk_id` | integer FK → desks | Ghế thuộc bàn |
| | `code` | text | Mã ghế; UNIQUE theo `(desk_id,code)` |
| | `is_active` | boolean | Trạng thái |
| `amenities` | `id` | integer PK | Tiện ích |
| | `name` | text UNIQUE | Tên tiện ích |
| | `is_active` | boolean | Trạng thái |
| `space_amenities` | `space_id`, `amenity_id` | integer PK kép/FK | Quan hệ N-N giữa không gian và tiện ích |
| `time_slots` | `id` | integer PK | Khung giờ |
| | `space_id` | integer FK → spaces | Thuộc không gian |
| | `start_local`, `end_local` | time | Giờ địa phương; giờ tròn, đúng 60 phút |
| | `is_active` | boolean | Soft disable |
| | `(space_id,start_local)` | UNIQUE | Không trùng giờ bắt đầu trong cùng không gian |
| `bookings` | `id` | integer PK | Đặt chỗ |
| | `user_id`, `seat_id`, `slot_id` | integer FK | Chủ đặt, ghế, slot |
| | `start_at`, `end_at` | timestamptz | Thời điểm tuyệt đối; thời lượng 60 phút |
| | `status` | text CHECK | PENDING/CONFIRMED/IN_USE và trạng thái kết thúc |
| | `code`, `reason`, timestamps | text/timestamptz | Mã đặt chỗ, lý do, lịch sử |
| `maintenance_blocks` | `id` | integer PK | Lịch bảo trì |
| | `seat_id`, `created_by` | integer FK | Ghế và Admin tạo |
| | `start_at`, `end_at` | timestamptz | Slot bảo trì đúng 60 phút |
| | `active`, `released_at` | boolean/timestamptz | Trạng thái block |
| `violation_reports` | `id` | integer PK | Báo cáo vi phạm |
| | `booking_id`, `reporter_id`, `resolved_by` | integer FK | Đơn, người báo, Admin xử lý |
| | `description`, `status`, `resolution_note` | text | Nội dung và kết quả |
| | `created_at`, `resolved_at` | timestamptz | Mốc thời gian |

## Quy tắc toàn vẹn TV2
- Không `DELETE` space/desk/seat/amenity/time_slot đã được tham chiếu; chuyển `is_active=false`.
- Thay đổi/vô hiệu không gian, bàn, ghế hoặc slot phải kiểm tra booking `PENDING`, `CONFIRMED`, `IN_USE` và `maintenance_blocks.active` còn hiệu lực.
- Dùng transaction; thứ tự khóa: space ID tăng → seat ID tăng → user ID tăng → booking ID tăng (theo `contracts/booking-service.md`).
- Slot bắt đầu đúng giờ, kết thúc sau 60 phút và nằm trong giờ mở cửa.
- `space_amenities` là bảng nối, cập nhật theo transaction; không xóa bản ghi lịch sử đặt chỗ.
