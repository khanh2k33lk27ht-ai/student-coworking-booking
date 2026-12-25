# Product Backlog — StudySpace (Nhóm 1 · SE_01)

Tài liệu tổng hợp toàn bộ các hạng mục sản phẩm (Product Backlog Items — PBI) của hệ thống **StudySpace**, đối chiếu với phân rã công việc WBS (`1.1–1.8`), bộ quy tắc nghiệp vụ (`BR01–BR13`), hợp đồng API (`contracts/openapi.json` v1.1) và phân công của 7 thành viên (đảm nhận đầy đủ 8 vai trò WBS).

## 1. Phân công nhóm phát triển (7 thành viên / 8 vai trò WBS)

| Vai trò WBS | Thành viên | GitHub | Phạm vi phụ trách chính |
|---|---|---|---|
| **TV1 & TV8** | Đặng Đình Khánh | `khanh2k33lk27ht-ai` | Tài khoản & xác thực (`PBI-01`), Dashboard thống kê & tích hợp toàn hệ thống (`PBI-08`, `PR #14`, `PR #22`) |
| **TV2** | Nguyễn Văn An | `Vanan06` | Quản trị tài nguyên, lược đồ CSDL 10 bảng, ERD, Class Diagram & Từ điển dữ liệu (`PBI-02`) |
| **TV3** | Trần Hoàng Tiến | `Chickyy2k` | Tìm chỗ học, khung giao diện dùng chung, RouteGuard, API client, 10 wireframe & 2 prototype (`PBI-03`) |
| **TV4** | Lê Hoàng Quân | `quanle26-wq` | Đặt chỗ & lõi `BookingService` chống tranh chấp giao dịch (`PBI-04`) |
| **TV5** | Phạm Sơn Tùng | `mn7297205-cpu` | Quản lý đơn đặt chỗ Sinh viên/Quản trị viên, SRS/US & ma trận truy vết (`PBI-05`) |
| **TV6** | Bùi Anh Khoa | `goldfishydog` | Check-in/check-out theo mã, job đồng bộ 60 giây, UML Check-in & điều phối kiểm thử (`PBI-06`) |
| **TV7** | Nguyễn Hồ Việt Tuấn | `iTuanTuanTuan` | Bảo trì nguyên tử, báo cáo/xử lý vi phạm (`PBI-07`) và gói nâng cấp StudySpace v1.1 (`PBI-09`, `PR #21`) |

## 2. Danh sách Product Backlog (PBI-01 → PBI-09)

Quy ước độ ưu tiên theo MoSCoW: **Must Have** (bắt buộc để hoàn chỉnh luồng lõi) và **Should Have** (nâng cao trải nghiệm, tối ưu vận hành).

| PBI | WBS | Tên hạng mục | Độ ưu tiên | Quy tắc nghiệp vụ | Phụ trách | Phạm vi bàn giao (API / UI / DB) | Minh chứng PR | Ca kiểm thử | Trạng thái |
|---|---|---|---|---|---|---|---|---|---|
| **PBI-01** | 1.1 | [Tài khoản & Xác thực](../modules/tv1.md) | Must Have | BR10 | Đặng Đình Khánh (TV1) | 8 API nghiệp vụ + 2 health (`/health`, `/health/db`); 3 route (`/auth`, `/student/profile`, `/admin/users`); JWT cookie `HttpOnly`, `scrypt`, `token_version` | [PR #7](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/7) | A1–A7, `accounts.test.js` | Done |
| **PBI-02** | 1.2 | [Quản trị Tài nguyên & CSDL](../modules/tv2.md) | Must Have | BR07–08 | Nguyễn Văn An (TV2) | 12 API `/admin/spaces`, `desks`, `seats`, `amenities`, `slots`; route `/admin/resources`; migration 10 bảng PostgreSQL; soft disable bảo toàn lịch sử | [PR #11](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/11) | R1–R8, `integration.test.js` | Done |
| **PBI-03** | 1.3 | [Tìm chỗ học & Khung UI dùng chung](../modules/tv3.md) | Must Have | BR01–03, BR07–08 | Trần Hoàng Tiến (TV3) | 3 API discovery (`/spaces`, `/spaces/{id}`, `/availability`); route `/student/discovery`; `AppLayout`, `AuthContext`, `RouteGuard`, `UiPrimitives`, `api.js`; 10 wireframe SVG + 2 prototype HTML | [PR #3](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/3) | D1–D4, `discovery.test.js` | Done |
| **PBI-04** | 1.4 | [Đặt chỗ & Lõi BookingService](../modules/tv4.md) | Must Have | BR01–08 | Lê Hoàng Quân (TV4) | API `POST /bookings`; route `/student/booking`; lõi `BookingService` (`createBooking`, `getAvailability`, `transitionBooking`, `syncDueBookings`) khóa giao dịch + 2 partial unique index | [PR #5](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/5) | B1–B8, `booking.test.js` | Done |
| **PBI-05** | 1.5 | [Quản lý đơn đặt chỗ](../modules/tv5.md) | Must Have | BR01–06, BR10 | Phạm Sơn Tùng (TV5) | 6 API (`listMyBookings`, `getMyBooking`, `cancelMyBooking`, `adminListBookings`, `approveBooking`, `rejectBooking`); 2 route (`/student/bookings`, `/admin/bookings`) | [PR #12](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/12) | M1–M6, `booking-management.test.js` | Done |
| **PBI-06** | 1.6 | [Nhận/Trả chỗ & Đồng bộ 60 giây](../modules/tv6.md) | Must Have | BR05–06 | Bùi Anh Khoa (TV6) | 2 API (`/admin/check-in`, `/admin/check-out`); route `/admin/check-in-out`; job `sync-due-bookings.js` mỗi 60 giây; Test Plan, Regression Checklist, Activity/Sequence UML | [PR #1](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/1) | C1–C8, `check-in-out.test.js` | Done |
| **PBI-07** | 1.7 | [Bảo trì ghế & Xử lý vi phạm](../modules/tv7.md) | Must Have | BR07–09 | Nguyễn Hồ Việt Tuấn (TV7) | 7 API (4 bảo trì: list/impact/create/release + 3 vi phạm: create/list/resolve); 3 route (`/student/violations`, `/admin/maintenance`, `/admin/violations`); hủy đơn ảnh hưởng nguyên tử | [PR #2](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/2) | O1–O7, `operations-*.test.js` | Done |
| **PBI-08** | 1.8 | [Dashboard Thống kê & Tích hợp hệ thống](../modules/tv8.md) | Should Have | BR01, BR05–08, BR10 | Đặng Đình Khánh (TV8) | API `GET /admin/stats`; route `/admin/dashboard` (5 KPI, biểu đồ ngày/phòng/trạng thái, `noShowRate`); Deployment UML, OpenAPI/Postman, tích hợp & sửa 14 bug lên `main` | [PR #8](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/8), [PR #14](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/14) | S1–S3, `dashboard.test.js`, 4 E2E | Done |
| **PBI-09** | Nâng cấp v1.1 | [Nâng cấp StudySpace v1.1](../studyspace-enhancement.md) | Should Have | BR11–BR13 | Nguyễn Hồ Việt Tuấn (triển khai), Đặng Đình Khánh (review & merge) | 2 API mới (`GET /me/booking-quota`, `GET /spaces/{id}/calendar`); route mới `/student/calendar`; migration `002_space_metadata.sql` + `schema_migrations`; seed 6 phòng/128 chỗ/7 tiện ích; `SeatMap` (6+1 layout), `QuotaMeter`, bộ lọc & sắp xếp mở rộng | [PR #21](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/21), [PR #22](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/22) | Q/S/F/C/A trong `studyspace-enhancement.test.js`, `frontend-utils.test.js`, E2E-1..6 | Done |

## 3. Hạng mục mở rộng đã khảo sát nhưng để ngoài bản phát hành (Deferred / Out of Scope)

Nhóm đã đánh giá một số tính năng bổ sung trong giai đoạn nâng cấp, nhưng chủ động giữ ngoài phạm vi bản phát hành `main` để đảm bảo độ ổn định của hợp đồng và kiểm thử:

- **Chuyển ghế tự động khi bảo trì (`NV07`, PR #15 đã revert tại PR #19):** Tạm dừng trên nhánh thử nghiệm để tránh phát sinh xung đột trạng thái đặt chỗ với lịch sử kiểm thử cốt lõi.
- **Danh sách chờ tự động phân bổ (`NV02`, PR #18 đã đóng):** Xếp ngoài phạm vi v1.1 như đã ghi nhận tại [studyspace-enhancement.md](../studyspace-enhancement.md).
- **Đặt nhiều khung giờ liên tiếp, gia hạn/đổi lịch trực tiếp và tải ảnh phòng thật:** Đưa vào backlog định hướng cho các phiên bản tiếp theo.

## 4. Tổng hợp tiến độ Product Backlog

- **Tổng số PBI trong phạm vi phát hành:** 9/9 PBI hoàn thành (**100%**).
- **Tổng hợp sản phẩm kỹ thuật trên `main`:** 44 operation OpenAPI v1.1 (42 nghiệp vụ + 2 health), 14 route giao diện React, 10 bảng nghiệp vụ + 1 bảng `schema_migrations`, 12 bộ kiểm thử tự động (158/158 test pass).
- **Chi tiết phân bổ theo giai đoạn thực hiện:** Xem [Sprint Backlogs](sprint-backlogs.md) và [User Stories](user-stories.md).
