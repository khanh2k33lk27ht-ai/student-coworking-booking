# Giao diện StudySpace

Ứng dụng có 10 nhóm màn hình và 13 [đường dẫn](../../frontend/src/app/routes.jsx). Các bản phác thảo và nguyên mẫu dùng dữ liệu minh họa.

- Nguyên mẫu tương tác cho [sinh viên đặt chỗ](prototypes/flow-1-student-booking.html) và [quản trị viên vận hành](prototypes/flow-2-admin-operations.html). Mở tệp HTML bằng trình duyệt để thử từng luồng.
- Ảnh chụp từ bản tích hợp gồm [quản lý đơn](../testing/evidence/bookings-c907ca8.png) và [thống kê](../testing/evidence/dashboard-c907ca8.png).

## Bản phác thảo theo màn hình

| # | Tệp wireframe | Route | Module / Owner |
|---|---|---|---|
| 01 | [01-auth.svg](wireframes/01-auth.svg) | `/auth` | accounts (TV1) |
| 02 | [02-profile.svg](wireframes/02-profile.svg) | `/student/profile` | accounts (TV1) |
| 03 | [03-discovery-list.svg](wireframes/03-discovery-list.svg) | `/student/discovery` | discovery (TV3) |
| 04 | [04-space-detail-booking.svg](wireframes/04-space-detail-booking.svg) | `/student/discovery` + `/student/booking` | discovery (TV3) → booking (TV4) |
| 05 | [05-student-bookings-violations.svg](wireframes/05-student-bookings-violations.svg) | `/student/bookings`, `/student/violations` | booking-management (TV5) + operations (TV7) |
| 06 | [06-admin-users.svg](wireframes/06-admin-users.svg) | `/admin/users` | accounts (TV1) |
| 07 | [07-admin-resources.svg](wireframes/07-admin-resources.svg) | `/admin/resources` | resources (TV2) |
| 08 | [08-admin-bookings-checkin.svg](wireframes/08-admin-bookings-checkin.svg) | `/admin/bookings`, `/admin/check-in-out` | booking-management (TV5) + check-in-out (TV6) |
| 09 | [09-admin-maintenance-violations.svg](wireframes/09-admin-maintenance-violations.svg) | `/admin/maintenance`, `/admin/violations` | operations (TV7) |
| 10 | [10-admin-dashboard.svg](wireframes/10-admin-dashboard.svg) | `/admin/dashboard` | dashboard (TV8) |
