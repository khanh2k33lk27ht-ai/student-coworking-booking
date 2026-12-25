# Danh mục sơ đồ UML — StudySpace

Thư mục này tổng hợp đầy đủ **6 loại sơ đồ UML theo checklist** (Use Case, Activity, Class, Sequence, Component, Deployment) cùng **State Diagram** cho vòng đời đơn đặt chỗ. Toàn bộ sơ đồ đều có sẵn mã nguồn PlantUML (`.puml`) và ảnh xuất tĩnh (`.png`).

## Bảng tra cứu sơ đồ

| Loại sơ đồ UML | Tên sơ đồ | Phạm vi mô tả | Nguồn PlantUML | Ảnh PNG | Phụ trách |
|---|---|---|---|---|---|
| **Use Case Diagram** | Sơ đồ Use Case tổng thể | 3 tác nhân (Sinh viên, Quản trị viên, Scheduler 60s) và toàn bộ chức năng v1.0 + v1.1 | [use-case.puml](use-case.puml) | [use-case.png](use-case.png) | TV3 (bổ sung theo checklist) |
| **Activity Diagram** | Luồng đặt chỗ & hạn mức 6h/ngày | Từ tìm phòng/lịch → chọn ghế `SeatMap` → transaction khóa & kiểm BR11 → tạo đơn `PENDING` | [activity-booking.puml](activity-booking.puml) | [activity-booking.png](activity-booking.png) | TV4 + TV3 (xuất từ `tv4.md` & v1.1) |
| **Activity Diagram** | Luồng Check-in / Check-out bằng mã | Kiểm tra guard, `syncDueBookings`, chuyển `CONFIRMED → IN_USE → COMPLETED` | [activity-checkin.puml](activity-checkin.puml) | [activity-checkin.png](activity-checkin.png) | TV6 (Bùi Anh Khoa) |
| **Class Diagram** | Lớp tài nguyên & CSDL (TV2) | Thực thể phòng, bàn, ghế, tiện ích, khung giờ và `ResourceService` | [class-tv2.puml](class-tv2.puml) | [class-tv2.png](class-tv2.png) | TV2 (Nguyễn Văn An) |
| **Class Diagram** | Sơ đồ lớp toàn hệ thống v1.1 | Đủ 10 thực thể miền dữ liệu (kèm metadata v1.1) và 7 lớp dịch vụ backend | [class-system.puml](class-system.puml) | [class-system.png](class-system.png) | TV3 (bổ sung tổng hợp v1.1) |
| **Sequence Diagram** | Trình tự đặt chỗ chống tranh chấp | `UI → Express Guard → BookingService → PostgreSQL` với khóa `FOR UPDATE` và hạn mức BR11 | [sequence-booking.puml](sequence-booking.puml) | [sequence-booking.png](sequence-booking.png) | TV4 + TV3 (xuất từ `tv4.md` & v1.1) |
| **Sequence Diagram** | Trình tự Check-in & Job 60 giây | Tương tác giữa Admin, Router/Guard, `BookingService`, PostgreSQL và vòng lặp job 60s | [sequence-checkin.puml](sequence-checkin.puml) | [sequence-checkin.png](sequence-checkin.png) | TV6 (Bùi Anh Khoa) |
| **Component Diagram** | Kiến trúc thành phần hệ thống v1.1 | React 18 SPA (14 routes, `SeatMap`, `api.js`) → Express 4 (`makeRouter`, 8 modules, `BookingService`, Job 60s) → PostgreSQL & `contracts/` | [component.puml](component.puml) | [component.png](component.png) | TV1 + TV3 (bổ sung tổng hợp v1.1) |
| **Deployment Diagram** | Triển khai cục bộ khi phát triển | Trình duyệt → Vite `:5173` (proxy `/api`) → Node.js/Express `:3000` → PostgreSQL `:5432` | [deployment.puml](deployment.puml) | [deployment.png](deployment.png) | TV8 (Đặng Đình Khánh) |
| **State Diagram** *(bổ sung)* | Vòng đời 8 trạng thái đơn đặt chỗ | Chuyển trạng thái qua `BookingService` kèm quy tắc tính/hoàn hạn mức `BR11` | [state-booking.puml](state-booking.puml) | [state-booking.png](state-booking.png) | TV4 + TV3 (xuất từ `tv4.md` & v1.1) |

## Xem nhanh các sơ đồ chính

- **Cơ sở dữ liệu (ERD & Từ điển dữ liệu):** Xem [docs/database/README.md](../database/README.md).
- **Wireframe & Prototype giao diện:** Xem [docs/ui/README.md](../ui/README.md).
- **Kiến trúc & mẫu thiết kế:** Xem [docs/design-patterns.md](../design-patterns.md).
