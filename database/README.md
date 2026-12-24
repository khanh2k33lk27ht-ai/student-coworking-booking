# Database — TV2

10 bảng theo WBS: users, spaces, desks, seats, amenities, space_amenities, time_slots, bookings, maintenance_blocks, violation_reports.

Schema đang ở giai đoạn đề xuất để chốt contract. File nguồn duy nhất: migrations/001_initial.sql. TV2 review với TV1/4/7 trước khi merge và quản lý migration tiếp theo; không tạo schema.sql trùng lặp.

- Tạo database rỗng `coworking` trong PostgreSQL bằng pgAdmin (khuyến nghị PostgreSQL 16 hoặc phiên bản nhóm đang có).
- Copy backend/.env.example thành backend/.env, sửa DATABASE_URL.
- Từ thư mục gốc: npm run db:init (chạy **một lần**, chỉ DB rỗng), npm run db:seed (dữ liệu tài nguyên, chạy lặp không nhân đôi).
- Mỗi thành viên dùng DB local riêng. Không reset DB của người khác.
- Seed tài khoản, password hash và demo fixture trạng thái do TV1/TV2 hoàn thiện sau khi chốt auth. Không có tài khoản đăng nhập dùng được trong starter.
