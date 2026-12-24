# Test Plan — Nhóm 1 (TV6 điều phối)
Căn cứ: WBS chốt 19/12/2026, [business rules](../srs/business-rules.md), [API Contract v1](../../contracts/README.md), [BookingService](../../contracts/booking-service.md). Nguyên tắc: nghiệm thu bằng API và PostgreSQL thật; không ghi Pass khi chưa chạy; không nhầm smoke contract với kiểm thử chức năng.

## 1. Phạm vi
- **Trong phạm vi:** 40 API nghiệp vụ + 2 health, UI hai vai trò (sinh viên, quản trị), 8 BR theo WBS (BR01–10), 4 kịch bản E2E, hồi quy trước khi tag.
- **Ngoài phạm vi:** thanh toán, đặt nhóm, email/SMS, QR/GPS/IoT, realtime, kiểm thử tải, kiểm thử trên nhiều trình duyệt/thiết bị.

## 2. Loại kiểm thử và công cụ
| Loại | Ai làm | Công cụ | Ghi chú |
|---|---|---|---|
| Contract / smoke | có sẵn | `npm test` (backend/tests) | Chỉ kiểm registry, enum, ví dụ OpenAPI, guard mặc định; không tính là Pass chức năng |
| Unit | từng TV | `node --test` (backend/tests/*.test.js) | Service/clock giả chỉ dùng trong test; không tính vào 45–55 ca cốt lõi |
| Functional / API | từng TV | Postman collection hoặc script gọi API thật + DB | Ca cốt lõi, ghi vào `docs/modules/tvX.md` |
| UI | từng TV | Thao tác tay trên bản chạy thật, chụp ảnh | Ca cốt lõi, lưu ảnh vào `evidence/` |
| Integration / E2E | TV6 điều phối, mọi TV đóng góp | Postman/script + UI | 4 kịch bản trong [tests/README.md](../../tests/README.md) |
| Hồi quy | TV6 | [regression-checklist.md](regression-checklist.md) | Chạy trước tag/release và sau mỗi sửa lỗi lớn |

## 3. Quy ước đánh số
- Ca module: `TC-TVx-nn` (ví dụ `TC-TV6-12`), ghi trong bảng của `docs/modules/tvx.md`. Một ca chỉ có một ID; không đếm trùng giữa module.
- E2E: `E2E-01` … `E2E-04`. Lỗi: `BUG-nnn` trong [bug-log.md](bug-log.md). Minh chứng: `evidence/<TC-ID>_<SHA7>.<png|log|txt>`.
- Trạng thái: **Pass**, **Fail**, **Blocked** (kèm lý do và người chặn), **Not run**. Cột Actual ghi kết quả thực; cột Evidence SHA ghi commit đã chạy.
- Mỗi ca có: US/FR, bước, dữ liệu vào, expected, actual, status, SHA. Ca âm và ca dương đều ghi.

## 4. Mục tiêu số ca cốt lõi (45–55) và phủ 40 API
| Module | API | Mục tiêu ca | Trọng tâm |
|---|---|---|---|
| TV1 accounts | 8 | 7 | Email trùng, sai mật khẩu, sai role, khóa/thu hồi phiên, admin cuối, Origin |
| TV2 resources | 12 | 8 | Mã trùng, giờ sai, vô hiệu có đơn, quyền admin, seed/DB sạch |
| TV3 discovery | 3 | 4 | Lọc, ghế trống/đặt/bảo trì, không lộ người đặt |
| TV4 booking | 1 + service | 8 | Tranh ghế/người (409), biên giờ, rollback, mã unique |
| TV5 booking-management | 6 | 6 | Sai owner 404, duyệt/từ chối/hủy đúng giờ và trạng thái |
| TV6 check-in-out | 2 + job | 8 | Biên start/+15/end, sai mã/quyền/trạng thái, sync idempotent, đồng thời |
| TV7 operations | 7 | 7 | Preview/409 lệch, race với booking, rollback, gỡ block, quyền báo cáo |
| TV8 dashboard | 1 | 3 | Count theo fixture, mẫu số 0 → null, quyền admin |
| **Tổng** | **40** | **51** | Mỗi API có ít nhất một ca dương và một ca âm/quyền |

Bảng này là kế hoạch; số ca thực tế ghi trong test-report, không chạy thêm ca chỉ để cho đủ số.

## 5. Dữ liệu và môi trường
- Node.js 22+, PostgreSQL riêng cho test. Các suite tự tạo schema biệt lập, chạy migration và fixture. Không chạy db:init trên DB đang có dữ liệu. Xem [hướng dẫn QA](../deployment-guide.md).
- Tài khoản: 1 ADMIN và 2 STUDENT theo seed của TV1/TV2; không commit mật khẩu thật.
- Test thời gian: dùng clock injection (`options.now`), không `sleep`. Mỗi ca biên giờ tạo đơn có `start_at` cố định rồi gọi service với `now` = start−1 s, start, start+14:59, start+15:00, end−1 s, end.
- Test tranh chấp: hai request đồng thời thật (Promise.all hoặc hai tiến trình) trên DB thật; kiểm cả không có đơn mồ côi.

## 6. Lịch (theo mốc 7 ngày của WBS)
| Ngày | Việc kiểm thử |
|---|---|
| 1–2 | Chốt mẫu ca, dữ liệu, môi trường; mỗi TV viết ca dự kiến vào `tvx.md`; TV6 chạy `npm test` làm baseline |
| 3 | Ca module trên API thật khi auth/DB/service đã nối; test trùng ghế/người |
| 4 | Freeze tính năng; chạy API/UI đầy đủ, ghi bug sớm |
| 5 | Test chéo, E2E-01…04, race/quyền/giờ; bug log đầy đủ, chỉ định owner sửa |
| 6 | Sửa lỗi, retest từng BUG, cập nhật test-report; diễn tập trên máy sạch cùng TV8 |
| 7 | Hồi quy trọng yếu theo checklist, chốt số liệu và SHA cho tag |

## 7. Tiêu chí vào / ra
- **Vào:** nhánh build được, `npm ci`, `npm test`, `npm run build` đạt; API cần test không còn trả 501; DB init và seed chạy được.
- **Ra (để TV8 tag):** 4 E2E đã chạy trên bản tích hợp; không còn lỗi Critical/High mở ở luồng chính (đặt, duyệt, check-in/out, bảo trì); mọi ca còn Not run hoặc Blocked được ghi lý do; số liệu trong test-report khớp bảng ca của các module.

## 8. Phân loại lỗi
| Mức | Ý nghĩa | Ví dụ |
|---|---|---|
| Critical | Sai dữ liệu hoặc quyền, mất dữ liệu, không chạy được luồng chính | Hai người cùng giữ một ghế; sinh viên gọi API admin |
| High | Sai quy tắc nghiệp vụ nhưng có cách tránh | Check-in được tại đúng +15 phút |
| Medium | Sai thông báo/mã lỗi, UI sai nhưng dùng được | Lỗi 409 hiện sai nội dung |
| Low | Chính tả, bố cục | Căn lề, nhãn |
Quy trình: ghi BUG → gán owner module → sửa trong PR → retest bằng chính ca gốc → cập nhật trạng thái và SHA retest.

## Phần mở rộng NV02

Đối chiếu [FR02](../srs/nv02.md) và [AC02](nv02.md). Dùng database thử nghiệm riêng, chạy cả nhánh nâng cấp từ 001 đã có dữ liệu và khởi tạo mới. Kiểm tra khóa ở nhiều kết nối, tranh một ghế từ hai tiến trình, giới hạn giờ giữa hai phòng và rollback khi ghi thông báo lỗi. [E2E-05](../../tests/README.md#e2e-05--nv02) bao phủ các API mới và hành trình trình duyệt.
