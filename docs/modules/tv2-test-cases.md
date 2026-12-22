# TV2 — Kịch bản kiểm thử bàn giao

> Chỉ đánh dấu Pass sau khi chạy với PostgreSQL và session ADMIN của TV1 đã tích hợp.

| ID | Kiểm thử | Kết quả mong đợi | Actual | Status |
|---|---|---|---|---|
| TV2-01 | GET danh sách không gian với page/limit | 200 + data/meta | Chưa chạy | Not run |
| TV2-02 | Tạo không gian tên hợp lệ | 201, trả Space DTO | Chưa chạy | Not run |
| TV2-03 | Tạo không gian trùng tên | 409 DUPLICATE_SPACE / DUPLICATE_RESOURCE | Chưa chạy | Not run |
| TV2-04 | Giờ mở >= giờ đóng | 400 INVALID_HOURS | Chưa chạy | Not run |
| TV2-05 | Thêm bàn với spaceId không tồn tại | 400 INVALID_REFERENCE | Chưa chạy | Not run |
| TV2-06 | Trùng code bàn trong cùng space | 409 DUPLICATE_RESOURCE | Chưa chạy | Not run |
| TV2-07 | Thêm ghế với deskId hợp lệ | 201, trả Seat DTO | Chưa chạy | Not run |
| TV2-08 | Trùng code ghế trong cùng desk | 409 DUPLICATE_RESOURCE | Chưa chạy | Not run |
| TV2-09 | Tạo tiện ích trùng tên | 409 DUPLICATE_RESOURCE | Chưa chạy | Not run |
| TV2-10 | Tạo slot 08:30–09:30 | 400 INVALID_SLOT | Chưa chạy | Not run |
| TV2-11 | Tạo slot 08:00–09:30 | 400 INVALID_SLOT | Chưa chạy | Not run |
| TV2-12 | Tạo slot ngoài giờ mở cửa | 400 OUTSIDE_OPENING_HOURS | Chưa chạy | Not run |
| TV2-13 | Vô hiệu hóa ghế có booking PENDING/CONFIRMED/IN_USE | 409 RESOURCE_IN_USE | Chưa chạy | Not run |
| TV2-14 | Vô hiệu hóa ghế có maintenance active | 409 RESOURCE_IN_MAINTENANCE | Chưa chạy | Not run |
| TV2-15 | Vô hiệu hóa space chứa ghế có booking tương lai | 409 RESOURCE_IN_USE | Chưa chạy | Not run |
| TV2-16 | Vô hiệu hóa amenity còn gắn vào space active | 409 AMENITY_ASSIGNED | Chưa chạy | Not run |
| TV2-17 | Bỏ slot đang có booking tương lai | 409 SLOT_IN_USE | Chưa chạy | Not run |
| TV2-18 | Vô hiệu hóa tài nguyên không có booking | 200, isActive=false; row vẫn tồn tại | Chưa chạy | Not run |
| TV2-19 | Gọi API khi chưa đăng nhập | 401 sau khi TV1 auth hoàn tất | Chưa chạy | Blocked by TV1 |
| TV2-20 | Gọi API bằng role STUDENT | 403 sau khi TV1 auth hoàn tất | Chưa chạy | Blocked by TV1 |

## SQL kiểm tra dữ liệu không bị xóa
```sql
-- Thay :id bằng ID tài nguyên đã vô hiệu hóa.
SELECT id, is_active FROM spaces WHERE id = :id;
SELECT id, is_active FROM desks WHERE id = :id;
SELECT id, is_active FROM seats WHERE id = :id;
SELECT * FROM bookings WHERE seat_id = :seat_id ORDER BY created_at DESC;
```
Kỳ vọng: tài nguyên vẫn tồn tại với `is_active=false`; booking cũ vẫn tồn tại và giữ nguyên trạng thái.

## Lệnh chạy
```bash
npm ci
npm run db:init
npm run db:seed
npm test
npm run build
```
