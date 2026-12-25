# Sprint Backlogs — Kế hoạch và Tiến độ Triển khai StudySpace

Ban đầu Nhóm 1 lập kế hoạch theo mô hình **WBS 7 ngày phát triển song song 8 module** (chốt ngày 19/12/2026) để tối ưu khả năng ghép nối khi có nhiều thành viên cùng lập trình trên một monorepo. Tài liệu này ánh xạ trung thực toàn bộ lịch sử thực thi thực tế của nhóm sang cấu trúc **Sprint Backlogs** gồm 1 bước chuẩn bị (Sprint 0) và 3 Sprint hoàn chỉnh, khớp từng Pull Request và commit SHA trên nhánh `main`.

## 1. Tổng quan các Sprint

| Sprint | Thời gian thực hiện | Mục tiêu Sprint (Sprint Goal) | PBI chính | Mốc Git / PR | Trạng thái |
|---|---|---|---|---|---|
| **Sprint 0** | 19/12/2026 | Khởi tạo monorepo, khóa API Contract v1, schema 10 bảng và khung starter cho 8 module chạy song song | Khung nền tảng | `8b91ea2` → `a7dd233` | Done |
| **Sprint 1** | 19/12 – 22/12/2026 | Phát triển song song và hợp nhất đầy đủ 8 module nghiệp vụ vào nhánh `develop` đúng hợp đồng OpenAPI v1 | PBI-01 → PBI-08 | PR #1, #2, #3, #5, #7, #8, #11, #12 (`a07ce2e`) | Done |
| **Sprint 2** | 23/12 – 24/12/2026 | Tích hợp 8 module, xử lý dứt điểm 14 lỗi tích hợp (BUG-001..014), chạy 51 ca cốt lõi + 4 E2E + 21 ca hồi quy PostgreSQL và phát hành v1.0 lên `main` | Ổn định hóa v1.0 | PR #14 (`5d5cc5c`) | Done |
| **Sprint 3** | 24/12 – 25/12/2026 | Nâng cấp StudySpace v1.1 (BR11–BR13: hạn mức 6 giờ/ngày, 6 phòng/128 chỗ, `SeatMap`, bộ lọc mở rộng, lịch 8 ngày) và hoàn thiện đầy đủ hồ sơ Product/SRS/UML/ERD bàn giao | PBI-09 & Hồ sơ bàn giao | PR #21, PR #22 (`36ad892`) + Docs | Done |

---

## 2. Chi tiết Sprint 0 — Khởi tạo kiến trúc & Khóa hợp đồng (19/12/2026)

- **Mục tiêu:** Mọi thành viên có sẵn bộ khung backend/frontend, schema CSDL thống nhất và API Contract v1 để code song song không phụ thuộc chéo.

| Task ID | Hạng mục công việc | Phụ trách | Sản phẩm bàn giao | Trạng thái |
|---|---|---|---|---|
| S0-01 | Khởi tạo cấu trúc monorepo (`frontend/`, `backend/`, `database/`, `contracts/`, `docs/`, `tests/`) | Đặng Đình Khánh (TV8) | Commit `8b91ea2` | Done |
| S0-02 | Thiết lập đặc tả OpenAPI v1 (42 operation), bộ sinh `contracts/routes.js`, `contracts/domain.js` và Postman collection | Đặng Đình Khánh (TV8) | `contracts/openapi.json`, `contracts/README.md` | Done |
| S0-03 | Khóa hợp đồng nội bộ `BookingService`, bộ quy tắc `BR01–BR10` và lược đồ 10 bảng `001_initial.sql` | Đặng Đình Khánh (TV8), Nguyễn Văn An (TV2), Lê Hoàng Quân (TV4) | `contracts/booking-service.md`, `database/migrations/001_initial.sql`, `70598dd`, `a7dd233` | Done |

---

## 3. Chi tiết Sprint 1 — Phát triển song song 8 Module (19/12 – 22/12/2026)

- **Mục tiêu:** Hoàn thành toàn bộ 40 API nghiệp vụ + 2 health, 13 route giao diện, tài liệu module và bộ kiểm thử mức module của đủ 8 phân hệ trên nhánh `develop`.

| Task ID | PBI | Công việc | Phụ trách | Nhánh / PR | Merge SHA | Trạng thái |
|---|---|---|---|---|---|---|
| S1-01 | PBI-06 | Check-in/check-out theo mã, job đồng bộ 60 giây, Activity/Sequence UML, Test Plan & Regression Checklist | Bùi Anh Khoa (TV6) | `feature/tv6-check-in-out` · [PR #1](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/1) | `cd9d10a` | Done |
| S1-02 | PBI-03 | 3 API discovery, giao diện Tìm chỗ học, khung `AppLayout`/`AuthContext`/`RouteGuard`/`UiPrimitives`, 10 wireframe SVG & 2 prototype HTML | Trần Hoàng Tiến (TV3) | `feature/tv3-discovery` · [PR #3](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/3) | `8f5c5fb` | Done |
| S1-03 | PBI-01 | 8 API tài khoản + 2 health, xác thực cookie JWT `HttpOnly`, băm `scrypt`, quản lý người dùng & Component Mermaid | Đặng Đình Khánh (TV1), Lê Hoàng Quân (hỗ trợ commit) | `feature/tv1-auth` · [PR #7](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/7) | `5a0d9f7` | Done |
| S1-04 | PBI-04 | API `POST /bookings`, trang `/student/booking`, lõi `BookingService` khóa giao dịch chống trùng, Activity/Sequence/State | Lê Hoàng Quân (TV4) | `feature/tv4-booking` · [PR #5](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/5) | `136250b` | Done |
| S1-05 | PBI-07 | 4 API bảo trì nguyên tử + 3 API vi phạm, 3 route UI (`/student/violations`, `/admin/maintenance`, `/admin/violations`), 2 bộ test | Nguyễn Hồ Việt Tuấn (TV7) | `feature/tv7-maintenance` · [PR #2](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/2) | `57f67c3` | Done |
| S1-06 | PBI-08 | API `GET /admin/stats`, trang `/admin/dashboard`, Deployment Diagram (`deployment.puml/.png`) và kiểm thử dashboard | Đặng Đình Khánh (TV8) | `feature/tv8-dashboard` · [PR #8](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/8) | `5deda90` | Done |
| S1-07 | PBI-02 | 12 API quản trị tài nguyên (phòng/bàn/ghế/tiện ích/slot), `/admin/resources`, seed tài nguyên, ERD, Class Diagram & Từ điển dữ liệu | Nguyễn Văn An (TV2) | `feature/tv2-resources` · [PR #11](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/11) | `373d597` | Done |
| S1-08 | PBI-05 | 6 API quản lý đơn SV/Admin ủy quyền `BookingService`, 2 route UI (`/student/bookings`, `/admin/bookings`), SRS/RTM module | Phạm Sơn Tùng (TV5) | `feature/tv5-booking-management` · [PR #12](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/12) | `a07ce2e` | Done |

---

## 4. Chi tiết Sprint 2 — Tích hợp, Ổn định hóa & Nghiệm thu v1.0 (23/12 – 24/12/2026)

- **Mục tiêu:** Đảm bảo 8 module vận hành trơn tru trên cùng PostgreSQL thật và cookie phiên thật, đóng toàn bộ lỗi P0/P1 và hợp nhất bản v1.0 vào `main`.

| Task ID | Công việc | Phụ trách | Kết quả & Minh chứng | Trạng thái |
|---|---|---|---|---|
| S2-01 | Tích hợp 8 module từ `develop`, sửa 14 lỗi phát hiện khi ghép nối (`BUG-001` → `BUG-014`) | Đặng Đình Khánh (TV8) & toàn nhóm | [bug-log.md](../testing/bug-log.md) — 14/14 lỗi đã Verified | Done |
| S2-02 | Chạy kiểm thử tích hợp trên PostgreSQL thật: 51 ca cốt lõi (`A1–7, R1–8, D1–4, B1–8, M1–6, C1–8, O1–7, S1–3`), 4 E2E và bổ sung 21 ca hồi quy (`UC05–UC24`) | Đặng Đình Khánh (TV8), Bùi Anh Khoa (TV6) | [test-report.md](../testing/test-report.md), `backend/tests/integration.test.js`, commit `159483f` | Done |
| S2-03 | Kiểm thử giao diện trên Edge (Playwright) cho 13 route × 2 kích thước màn hình (`1300 px` & `390 px`), 0 lỗi JS | Đặng Đình Khánh (TV8) | [edge-c907ca8.txt](../testing/evidence/edge-c907ca8.txt), [dashboard-c907ca8.png](../testing/evidence/dashboard-c907ca8.png) | Done |
| S2-04 | Hoàn thiện `README.md`, `docs/deployment-guide.md`, `docs/traceability-matrix.md` và merge vào `main` | Đặng Đình Khánh (TV8) | [PR #14](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/14) → `main` @ `5d5cc5c` | Done |

---

## 5. Chi tiết Sprint 3 — Nâng cấp StudySpace v1.1 & Hoàn thiện Hồ sơ Bàn giao (24/12 – 25/12/2026)

- **Mục tiêu:** Nâng chất lượng trải nghiệm người dùng theo bộ quy tắc `BR11–BR13` mà vẫn tương thích ngược 100% với contract v1, đồng thời bổ sung đầy đủ các tài liệu Product/SRS và sơ đồ UML/ERD trực quan cho checklist nghiệm thu.

| Task ID | PBI | Công việc | Phụ trách | Sản phẩm / Minh chứng | Trạng thái |
|---|---|---|---|---|---|
| S3-01 | PBI-09 | Triển khai hạn mức đặt chỗ 6 giờ/ngày (`BR11`), `GET /me/booking-quota`, `QuotaMeter` và chặn `409 DAILY_BOOKING_LIMIT_EXCEEDED` trong transaction | Nguyễn Hồ Việt Tuấn (TV7) | `7baf25e`, [PR #21](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/21) | Done |
| S3-02 | PBI-09 | Bổ sung migration `002_space_metadata.sql` + `schema_migrations`, seed 6 phòng / 128 chỗ / 7 tiện ích, `SeatMap` (6+1 layout), bộ lọc & sắp xếp đa tiêu chí (`BR12–BR13`) | Nguyễn Hồ Việt Tuấn (TV7) | `7baf25e`, [studyspace-enhancement.md](../studyspace-enhancement.md) | Done |
| S3-03 | PBI-09 | Xây dựng trang Lịch chỗ trống 8 ngày (`/student/calendar`, `GET /spaces/{id}/calendar`), bảng màu đỏ HUST và kiểm thử 158/158 test + 6 E2E trình duyệt | Nguyễn Hồ Việt Tuấn (TV7), Đặng Đình Khánh (review & merge) | [PR #21](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/21), [PR #22](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking/pull/22) → `main` @ `36ad892` | Done |
| S3-04 | Hồ sơ | Rà soát checklist, bổ sung Product Vision, Product Backlog, Sprint Backlogs, User Stories tổng hợp, SRS index và đầy đủ sơ đồ UML/ERD `.puml` + `.png` | Trần Hoàng Tiến (TV3) | `docs/product/*`, `docs/srs/README.md`, `docs/diagrams/*`, `docs/database/*` | Done |

---

## 6. Tiêu chí hoàn thành (Definition of Done — DoD)

Một hạng mục trong Sprint chỉ được đánh dấu **Done** khi đáp ứng đầy đủ các tiêu chí sau:

1. Mã nguồn tuân thủ hợp đồng API trong `contracts/openapi.json` (không phá tương thích ngược, không hardcode bí mật, không bypass xác thực/phân quyền).
2. Toàn bộ thay đổi trạng thái đơn đi qua `BookingService`; không xóa vật lý dữ liệu tài nguyên có lịch sử đặt chỗ.
3. `npm.cmd test` vượt qua toàn bộ ca tự động liên quan (đạt **158/158 pass, 0 skip** khi kết nối PostgreSQL thử nghiệm) và `npm.cmd run build` thành công.
4. Tài liệu module, quy tắc nghiệp vụ, ma trận truy vết và sơ đồ kiến trúc/CSDL được cập nhật đồng bộ trên GitHub.
