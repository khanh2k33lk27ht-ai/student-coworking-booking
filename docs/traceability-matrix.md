# Truy vết yêu cầu và nghiệm thu

Mỗi dòng liên kết tài liệu US/FR và nhóm ca trong [báo cáo thực thi](testing/test-report.md). SHA mã cuối đã kiểm là `c907ca8`. Xem operationId cụ thể tại [contract v1](../contracts/README.md). Các số lượng dưới đây không tính hai health.

| PBI / WBS | US, FR và module | Route | API | Ca cốt lõi | E2E | Kết quả |
|---|---|---|---:|---|---|---|
| 01 / 1.1 | [TV1 Tài khoản](modules/tv1.md) | /auth, /student/profile, /admin/users | 8 | A1–7 | 01 và kiểm thu hồi token | Pass |
| 02 / 1.2 | [TV2 Tài nguyên](modules/tv2.md) | /admin/resources | 12 | R1–8 | 01, 04 và kiểm tài nguyên | Pass |
| 03 / 1.3 | [TV3 Tìm kiếm](modules/tv3.md) | /student/discovery | 3 | D1–4 | 01 | Pass |
| 04 / 1.4 | [TV4 Đặt chỗ](modules/tv4.md) | /student/booking | 1 | B1–8 | 01–04 | Pass |
| 05 / 1.5 | [TV5 Quản lý đơn](modules/tv5.md) | /student/bookings, /admin/bookings | 6 | M1–6 | 01–02 | Pass |
| 06 / 1.6 | [TV6 Nhận trả chỗ](modules/tv6.md) | /admin/check-in-out | 2 | C1–8 | 01, 03 | Pass |
| 07 / 1.7 | [TV7 Bảo trì và vi phạm](modules/tv7.md) | /student/violations, /admin/maintenance, /admin/violations | 7 | O1–7 | 04 | Pass |
| 08 / 1.8 | [TV8 Thống kê](modules/tv8.md) | /admin/dashboard | 1 | S1–3 | 04 | Pass |

Tổng cộng 13 route, 40 API nghiệp vụ, 51 ca cốt lõi. Phần mở rộng của từng module được ghi riêng trong tài liệu của module, không cộng trùng vào tổng.

## Nâng cấp StudySpace (v1.1)

Chi tiết thiết kế và kết quả trong [studyspace-enhancement.md](studyspace-enhancement.md). Ca kiểm thử nằm trong `backend/tests/studyspace-enhancement.test.js` (Q = hạn mức, S = seed, F = lọc, C = lịch, A = admin), `backend/tests/discovery.test.js`, `backend/tests/frontend-utils.test.js` và kịch bản trình duyệt E2E-1…6.

| Yêu cầu | Quy tắc | Route | API mới/đổi | Ca kiểm thử | E2E trình duyệt | Kết quả |
|---|---|---|---|---|---|---|
| 0 – Hạn mức 6 giờ/ngày | BR11 | /student/discovery, /student/booking | `createBooking` (409 mới), `getMyBookingQuota` | Q: 6 đơn OK/đơn 7 bị chặn, nhiều phòng, trùng giờ, hủy rồi đặt lại, COMPLETED/NO_SHOW tính, REJECTED/EXPIRED không tính, đồng thời, ranh giới ngày | E2E-3, E2E-4 | Pass |
| 1 – 6 phòng, 128 chỗ | BR12 | — | migration 002, seed 002 | S: seed mới, chạy lại idempotent, nâng cấp DB cũ giữ dữ liệu | E2E-2 | Pass |
| 2 – Sơ đồ ghế | BR12 | /student/discovery | `getAvailability` (không đổi) | layouts.js: nhóm bàn, nhãn, trạng thái, cột khoang | E2E-2, E2E-3 | Pass |
| 3 – Thẻ phòng, chi tiết, admin metadata | BR12–13 | /student/discovery, /admin/resources | `listSpaces`, `getSpace`, `adminCreateSpace`, `adminPatchSpace` | A: mặc định, chuẩn hóa mã, trùng mã 409, chọn layout | E2E-6 | Pass |
| 4 – Lọc kết hợp, sắp xếp, phân trang | BR13 | /student/discovery | `listSpaces` (amenityIds, spaceType, building, floor, min/maxCapacity, sort) | F: lọc kết hợp, bảo trì, sắp xếp, phân trang sau lọc | E2E-1 | Pass |
| 5 – Lịch chỗ trống | BR13 | /student/calendar | `getSpaceCalendar` | C: một request, khớp sơ đồ ghế, hạn mức theo ngày, phân quyền | E2E-5 | Pass |

Sau nâng cấp: 14 route, 42 API nghiệp vụ (44 operation tính cả hai health).
