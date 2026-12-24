# TV8 · Thống kê đặt chỗ và tích hợp

## Bản tích hợp ngày 23/12/2026

Ca S1–S3 đã chạy. Bản c907ca8 đã xác minh chiều rộng nội dung 390 px trên viewport 390 px, 1064 px trên viewport 1300 px. Báo cáo API trên dữ liệu E2E có 9 đơn và tỷ lệ 1/3. Dữ liệu riêng trên Edge ngày 24/12 có 8 đơn gồm 5 hủy và 3 từ chối, mẫu số 0 hiển thị N/A. Xem hướng dẫn chạy và test trong [Deployment Guide](../deployment-guide.md).

Mã tích hợp ban đầu `cc0059c`, hồi quy cuối `c907ca8`. Xem [báo cáo 51 ca](../testing/test-report.md) và [log thực thi](../testing/evidence/npm-test-c907ca8.txt). Kết quả có ngày hoặc SHA khác là lịch sử kiểm thử của nhánh module.


**PBI-08 · WBS 1.8 · `feature/tv8-dashboard` · Người review dự kiến TV1**

Quản trị viên xem lượng đặt chỗ theo ngày bắt đầu, không gian và trạng thái để biết thời điểm đông khách và tỷ lệ vắng mặt. TV8 đã triển khai API và màn hình tại `/admin/dashboard`.

| WBS | Phần bàn giao | Tình trạng |
|---|---|---|
| 1.8.1 | Rà KPI, DTO, Postman và quy trình thay đổi contract. Sơ đồ triển khai [PlantUML](../diagrams/deployment.puml) và [PNG](../diagrams/deployment.png) | Hoàn thành |
| 1.8.2 | Handler, truy vấn PostgreSQL, bộ lọc và Dashboard | Đã kiểm tra luồng đăng nhập và thống kê trong bản tích hợp |
| 1.8.3 | Kiểm thử, tài liệu, minh chứng, chuẩn bị tích hợp | Một phần. Chưa review PR toàn nhóm, kiểm thử máy sạch hoặc release |

## Yêu cầu và tiêu chí nghiệm thu

Các mã dưới đây dùng cho truy vết nội bộ PBI-08. TV5 đối chiếu khi tổng hợp SRS và RTM.

- **US-08A** — Là ADMIN, tôi muốn chọn kỳ báo cáo và phòng học để đối chiếu nhu cầu đặt chỗ.
- **US-08B** — Là ADMIN, tôi muốn biết số đơn ở từng trạng thái và tỷ lệ vắng mặt để đánh giá việc sử dụng chỗ học.

| FR | US | Tiêu chí chấp nhận | Kiểm thử |
|---|---|---|---|
| FR-08.1 | A, B | Chỉ ADMIN đang hoạt động được xem. Phiên thiếu hoặc vô hiệu nhận 401, STUDENT nhận 403 | TC01–03, IT01–03 |
| FR-08.2 | A | Mặc định 7 ngày gồm hôm nay. Chọn cả hai ngày, từ 1 đến 31 ngày, có thể giới hạn theo một không gian | TC08–16, UI04 |
| FR-08.3 | A, B | Đồng bộ trước khi đọc. Mỗi booking tính một lần. Tổng theo ngày, phòng và 8 trạng thái đều bằng tổng đơn, kể cả tài nguyên ngừng hoạt động | TC04–05, TC14–21 |
| FR-08.4 | B | Tính đúng tỷ lệ và phân biệt 0% với N/A | TC06–07, UI02, UI04, UI08 |
| FR-08.5 | A, B | Hiện 5 KPI, số liệu theo ngày, phòng, trạng thái. Có thông báo đang tải, rỗng, lỗi và từ chối truy cập. Chỉ dùng kết quả của bộ lọc mới nhất | UI01–08 |

**UC-08** — ADMIN mở Tổng quan. Trang tải danh sách phòng và thống kê mặc định. Người dùng chọn ngày, phòng rồi bấm **Áp dụng**. Báo cáo ghi lại phạm vi đã áp dụng để phân biệt với bộ lọc đang sửa. **Đặt lại** gửi truy vấn mặc định. Khi danh sách phòng lỗi, người dùng vẫn có thể xem báo cáo chung nếu dịch vụ thống kê hoạt động. Nếu thống kê lỗi, giao diện ẩn số liệu cũ và hiển thị lý do.

## API và nghiệp vụ

[OpenAPI v1](../../contracts/openapi.json) quy định `getStats` là `GET /api/v1/admin/stats`, cookie phiên, role ADMIN. Ví dụ sau khi đăng nhập, gọi `GET /api/v1/admin/stats?from=2028-02-28&to=2028-03-01&spaceId=2` với ID có thật. Không truyền body, role, user ID hay tham số khác.

| Trường | Ràng buộc |
|---|---|
| `from`, `to` | Ngày `YYYY-MM-DD` theo `Asia/Ho_Chi_Minh`, tính cả hai đầu. Bỏ cả hai hoặc truyền đủ theo thứ tự |
| `spaceId` | Số nguyên 1–2147483647, tùy chọn. Cho phép phòng ngừng hoạt động. ID không tồn tại trả 404 |
| Thành công | HTTP 200, `{data: Stats}`. Luôn có `from`, `to`, `spaceId` (null khi xem tất cả), `total`, `byStatus`, `noShowRate`, `daily`, `spaces` |
| Lỗi | Envelope `{code,message,details?}`. Sai bộ lọc 400 INVALID_INPUT, thiếu phiên 401, sai quyền 403, thiếu phòng 404 NOT_FOUND, lỗi nội bộ 500, phần chưa triển khai 501 |

- Theo [BR01, BR05–08, BR10](../srs/business-rules.md) và [BookingService](../../contracts/booking-service.md), gọi `syncDueBookings()` trước SELECT. TV4 xử lý thay đổi trạng thái và khóa. Nếu đồng bộ lỗi, yêu cầu kết thúc ngay. Dashboard không cập nhật booking.
- Lọc `start_at` từ 00:00 ngày đầu tới **trước** 00:00 ngày sau ngày cuối theo `CONFIG.TIME_ZONE`. Giới hạn đặt trước 7 ngày của sinh viên không giới hạn tra cứu lịch sử.
- SQL truyền tham số qua pool TV2. Mỗi booking tham chiếu đúng một `time_slots.id`, từ đó lấy `space_id`. Nhóm theo ngày địa phương, phòng và trạng thái trong một truy vấn. Không nối với tiện ích hoặc lọc cờ active. LEFT JOIN từ spaces giúp phân biệt phòng rỗng và ID không tồn tại.
- `byStatus` có tất cả khóa của `BOOKING_STATUS`, mặc định 0. `noShowRate = NO_SHOW / (NO_SHOW + IN_USE + COMPLETED)` nằm trong [0, 1]. Nếu mẫu bằng 0 thì API trả null. UI hiển thị N/A hoặc phần trăm tối đa một chữ số thập phân.
- Quy ước TV8 cho các mảng mà contract không yêu cầu cách lấp khoảng trống — `daily` gồm `{date,total}` tăng theo ngày, có cả ngày 0 đơn. `spaces` gồm `{spaceId,spaceName,total}` tăng theo ID của phòng có đơn. Nếu không có đơn, trả `total=0`, `spaces=[]` và các số đếm bằng 0.

## Thiết kế và điểm nối

| Tệp | Trách nhiệm |
|---|---|
| [routes.js](../../backend/src/modules/dashboard/routes.js) | `makeRouter` áp dụng auth, role và OpenAPI. Handler chuyển `req.validated.query` cho service, trả `ok` |
| [service.js](../../backend/src/modules/dashboard/service.js) | Kiểm tra khoảng, đồng bộ, dựng Stats. Đồng hồ và hàm đọc/đồng bộ chỉ được thay trong test |
| [repository.js](../../backend/src/modules/dashboard/repository.js) | Truy vấn nhóm trên PostgreSQL qua `getPool()` |
| [index.jsx](../../frontend/src/features/dashboard/index.jsx) | DashboardPage dùng layout TV3, gọi `request('getStats', {query, signal})` và `adminListSpaces`. Đọc `data: Space[]` cùng `meta.page/limit/total` đến trang cuối, không lọc isActive. Hủy yêu cầu cũ qua AbortController |
| [Report.jsx](../../frontend/src/features/dashboard/Report.jsx) | Report, Metric, DailyChart, SpaceList và bảng trạng thái bằng tiếng Việt |
| [dashboard.css](../../frontend/src/features/dashboard/dashboard.css) | Bố cục theo chiều rộng vùng hiển thị. Biểu đồ dài cuộn trong thẻ |
| [dashboard.test.js](../../backend/tests/dashboard.test.js) | node:test, validator OpenAPI, guard, HTTP và PostgreSQL riêng |

**Rà soát hợp đồng.** Đã so khớp tên, method và đường dẫn 42/42 mục [Postman](../../contracts/postman-collection.json) với OpenAPI, gồm 2 health. Test chung kiểm tra registry và enum. Postman gọi getStats không query nên kiểm tra mặc định. Thêm bộ lọc trong Params khi chạy thủ công. Chưa chạy collection với phiên thật. Không cần sửa contract. Nếu cần thay đổi, TV8 tập hợp đề xuất, TV1/2/3/4 và owner liên quan review, sau đó cập nhật OpenAPI, chạy `npm run contract:generate`, đồng bộ Postman và test qua PR.

## Kiểm thử dashboard

Dùng [cấu hình PostgreSQL thử nghiệm](../deployment-guide.md), đặt biến `DASHBOARD_TEST_DATABASE_URL` và chạy `node --test backend/tests/dashboard.test.js` từ thư mục gốc. Ca TC14–20 nạp dữ liệu mẫu trước khi tạo phòng, dùng ID trả về từ PostgreSQL và hoàn tác giao dịch sau khi kiểm tra.

| Nhóm | Nội dung kiểm tra |
|---|---|
| TC01–03 | Quyền ADMIN, tài khoản bị khóa, phiên thiếu và tài khoản sinh viên |
| TC04–09 | Tổng theo trạng thái, tỷ lệ vắng, ngày nhuận, ngày mặc định và giới hạn 31 ngày |
| TC10–13 | Khoảng ngày đảo ngược, quá dài, thiếu mốc, ngày sai hoặc tham số ngoài hợp đồng |
| TC14–20 | ID sai, phòng không tồn tại, phòng không có đơn, phòng ngừng hoạt động, biên ngày theo giờ Việt Nam và đếm đúng mỗi đơn một lần |
| TC21 | Chờ đồng bộ trạng thái trước khi thống kê và trả lỗi nếu đồng bộ thất bại |

Xem [ảnh thống kê](../testing/evidence/dashboard-c907ca8.png) và [báo cáo tích hợp](../testing/test-report.md) cho kết quả S1–S3.
