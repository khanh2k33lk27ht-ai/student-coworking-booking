# Thiết kế Cơ sở dữ liệu — StudySpace (PostgreSQL)

Thư mục này lưu lược đồ quan hệ thực thể (ERD) và từ điển dữ liệu của hệ thống StudySpace.

## 1. Danh sách tài liệu và sơ đồ CSDL

| Tài liệu | Mô tả | Nguồn / Ảnh |
|---|---|---|
| **ERD gốc TV2 (v1.0)** | Sơ đồ 10 bảng nghiệp vụ cốt lõi theo `001_initial.sql` (TV2 Nguyễn Văn An) | [erd-tv2.puml](erd-tv2.puml) · [erd-tv2.png](erd-tv2.png) |
| **ERD tổng hợp v1.1** | Sơ đồ đầy đủ 10 bảng nghiệp vụ (bổ sung 5 cột metadata `spaces` và index `bookings_user_start_idx` từ `002_space_metadata.sql`) + bảng theo dõi `schema_migrations` | [erd-v1.1.puml](erd-v1.1.puml) · [erd-v1.1.png](erd-v1.1.png) |
| **Từ điển dữ liệu (TV2)** | Mô tả chi tiết cột, kiểu dữ liệu, khóa chính/khóa ngoại và quy tắc toàn vẹn cho 10 bảng | [data-dictionary-tv2.md](data-dictionary-tv2.md) |

## 2. Script SQL tương ứng trong repository

- **Migration 001 (khởi tạo 10 bảng):** [database/migrations/001_initial.sql](../../database/migrations/001_initial.sql) — `users`, `spaces`, `desks`, `seats`, `amenities`, `space_amenities`, `time_slots`, `bookings`, `maintenance_blocks`, `violation_reports`.
- **Migration 002 (metadata phòng v1.1 & index hạn mức):** [database/migrations/002_space_metadata.sql](../../database/migrations/002_space_metadata.sql) — bổ sung `spaces.code`, `spaces.space_type`, `spaces.layout_type`, `spaces.building`, `spaces.floor` và `bookings_user_start_idx(user_id, start_at)`.
- **Theo dõi migration:** Bảng `schema_migrations(name, applied_at)` được quản lý tự động bởi `backend/scripts/sql-files.js` khi chạy `npm.cmd run db:migrate`.
- **Dữ liệu mẫu v1.1:** [database/seeds/002_studyspace_rooms.sql](../../database/seeds/002_studyspace_rooms.sql) — 6 phòng học (`A101`, `A102`, `B201`, `B202`, `C301`, `C302`), 128 chỗ ngồi, 7 tiện ích và đầy đủ khung giờ 60 phút.
- **Fixture test cũ:** [database/fixtures/legacy-test-resources.sql](../../database/fixtures/legacy-test-resources.sql) — dùng riêng cho các bộ kiểm thử cũ, không chạy khi `db:seed`.
