# Database — TV2

10 bảng theo WBS: users, spaces, desks, seats, amenities, space_amenities, time_slots, bookings, maintenance_blocks, violation_reports.

Migration duy nhất hiện tại là migrations/001_initial.sql. Không sửa lịch sử đã áp dụng.

- Tạo database rỗng `coworking` trong PostgreSQL bằng pgAdmin (khuyến nghị PostgreSQL 16 hoặc phiên bản nhóm đang có).
- Copy backend/.env.example thành backend/.env, sửa DATABASE_URL.
- Từ thư mục gốc: npm run db:init (chạy **một lần**, chỉ DB rỗng), npm run db:seed (dữ liệu tài nguyên, chạy lặp không nhân đôi).
- Mỗi thành viên dùng DB local riêng. Không reset DB của người khác.
- Dùng npm run db:accounts sau khi đặt ba mật khẩu demo trong backend/.env. Xem [README](../README.md).
