# TV8 · Thống kê đặt chỗ và tích hợp

**PBI-08 · WBS 1.8 · `feature/tv8-dashboard` · Người review dự kiến TV1**

Quản trị viên xem lượng đặt chỗ theo ngày bắt đầu, không gian và trạng thái để biết thời điểm đông khách và tỷ lệ vắng mặt. TV8 đã triển khai API và màn hình tại `/admin/dashboard`. Nhánh này vẫn trả **501** khi truy cập thật vì TV1 chưa xác thực phiên. Số liệu trên ảnh minh họa UI02 và UI03 đến từ fixture trình duyệt.

| WBS | Phần bàn giao | Tình trạng |
|---|---|---|
| 1.8.1 | Rà KPI, DTO, Postman và quy trình thay đổi contract. Sơ đồ triển khai [PlantUML](../diagrams/deployment.puml) và [PNG](../diagrams/deployment.png) | Hoàn thành |
| 1.8.2 | Handler, truy vấn PostgreSQL, bộ lọc và Dashboard | Hoàn thành phần độc lập. Nghiệm thu đăng nhập → thống kê thật còn chờ TV1/2/4 |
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

## Chạy tại máy cá nhân

Dùng Node.js 22+, npm và PostgreSQL riêng. Ở thư mục gốc, chạy `npm ci`. Cấu hình `backend/.env` theo mẫu với `DATABASE_URL` và `APP_ORIGIN`. Chỉ chạy `npm run db:init` một lần trên DB trống của mình rồi `npm run db:seed`. Seed hiện chỉ có tài nguyên. Không lưu thông tin đăng nhập vào Git.

1. Chạy `npm run dev:backend` và `npm run dev:frontend` ở hai terminal.
2. Kiểm tra [health DB](http://localhost:3000/api/v1/health/db), mở [Dashboard](http://localhost:5173/admin/dashboard). Vite chuyển tiếp /api đến Express. Hiện thấy thông báo xác thực chưa sẵn sàng. Khi TV1 và TV2 có tài khoản demo, đăng nhập ADMIN tại /auth rồi mở lại Dashboard.
3. Chạy `node --test backend/tests/dashboard.test.js` cho riêng TV8 hoặc `npm test` cho toàn bộ backend. Chạy `npm run build` để build frontend.
4. Để chạy cả ca SQL, đặt biến môi trường **DASHBOARD_TEST_DATABASE_URL** trước bước 3 tới **DB test riêng** có tên kết thúc bằng `_test`, URL không có query, tài khoản có quyền tạo schema. Test tạo schema `tv8_fixture` trong transaction, áp dụng migration và seed rồi rollback. Không dùng chung DB làm việc. Nếu thiếu biến, node:test đánh dấu bỏ qua ca PostgreSQL.

## Kết quả ngày 22/12/2026

Mã kiểm tra **`c2127c671e73de1c101afd085dafbfdfff922c8e`**, gồm API `62b3c8c` và UI `bcb5969`. Windows, Node 26.14.0, PostgreSQL 16.8 riêng, Vite 6.4.6. Trước thay đổi tại `a7dd233`, npm ci thành công, 8/8 test đạt, build đạt. Sau thay đổi [log test và build](../testing/evidence/tv8-c2127c6/tests-build.txt) ghi **30 Pass, 0 Fail, 0 bỏ qua**, gồm 8 test chung và 22 test Dashboard. Các TC dưới đây là yêu cầu kiểm thử có thể được gộp hoặc tách trong node:test.

| TC | Đầu vào và kỳ vọng | Thực tế | Kết quả |
|---|---|---|---|
| 01–03 | Guard cho ADMIN qua, thiếu user hoặc user khóa nhận 401, STUDENT nhận 403 | requireRoles cho ADMIN qua, service trả Stats hợp schema, 401 UNAUTHENTICATED và 403 FORBIDDEN đúng từng trường hợp | Pass độc lập |
| 04–06 | Fixture 7 đơn, 8 trạng thái, 1 vắng trên 4 đơn tính tỷ lệ | 7, đủ 8 khóa, 0,25 | Pass |
| 07 | Chỉ PENDING → null, chỉ COMPLETED → 0 | null và 0 | Pass |
| 08 | 17:00 UTC 31/12/2026 đã sang năm mới tại Việt Nam, cần 7 ngày | 26/12/2026–01/01/2027 | Pass |
| 09–12 | 31 ngày hợp lệ. 32 ngày, đảo ngày hoặc thiếu một đầu trả 400 | 31 phần tử, các ca sai trả 400 trước sync | Pass |
| 13 | Ngày không có thật, sai định dạng, năm 0000 và query lạ bị từ chối | 400 INVALID_INPUT | Pass |
| 14–16 | Phòng 2 có 2 đơn, ID sai trả 400, ID 3 thiếu trả 404, phòng 1 ngày đầu rỗng trả 0 | 2 đơn với tỷ lệ 0,5. Lỗi 400/404, phòng rỗng 0 | Pass |
| 17–20 | PostgreSQL phiên America/New_York, 5 đơn thử từ trước đến sau khoảng 28/02–01/03/2028. Chỉ tính 3 đơn, gồm đầu kỳ và phòng inactive. Phòng có 2 tiện ích vẫn tính một lần | Theo ngày [1,1,1], theo phòng [1,2], tỷ lệ 1/3. Riêng phòng 2 được [1,0,1] | Pass |
| 21 | Chờ sync xong mới đọc. Nếu lỗi thì dừng | Hàm thử ghi nhận sync → read, khi lỗi không gọi read | Pass độc lập |

**Trình duyệt.** Chạy riêng 8 nhóm Playwright trên Edge với Vite, 8 Pass và 0 Fail. UI01 dùng HTTP thật. UI02–08 dùng fixture chặn request ở trình duyệt, không có mock trong ứng dụng. Các ảnh chỉ minh chứng phạm vi tương ứng.

| Ca | Thao tác và kỳ vọng | Thực tế |
|---|---|---|
| [UI01](../testing/evidence/tv8-c2127c6/UI01-real-501.png) | Mở trang với auth chưa triển khai, không hiển thị KPI giả | 501 AUTH_NOT_IMPLEMENTED, có thông báo và nút thử lại |
| [UI02](../testing/evidence/tv8-c2127c6/UI02-fixture-desktop.png) | Chờ dữ liệu, đọc 101 phòng qua 2 trang, kiểm tra thẻ và biểu đồ | 120 tổng, 12 chờ, 3 đang dùng, 85 xong, 5/93 hiện 5,4%, đủ 8 trạng thái, 7 ngày và 3 phòng |
| [UI03](../testing/evidence/tv8-c2127c6/UI03-fixture-mobile.png) | Kiểm tra 1440, 1024, 768, 390, 320 px | Bố cục không tràn trang, 7 ngày vừa chiều ngang sau khi chỉnh khoảng cách cột |
| UI04 | Chặn khoảng quá dài, chọn phòng 101 rồi đặt lại | Không gọi API khi sai, gửi đúng from/to/spaceId, hiển thị 0 và N/A, reset gửi query rỗng |
| UI05 | Làm chậm phản hồi phòng 101 rồi đặt lại | Kết quả mặc định vẫn giữ sau khi phản hồi cũ đến |
| UI06 | Mô phỏng 401, 403, 500, mất mạng, thử lại | Báo lỗi tương ứng, ẩn KPI, phục hồi khi có dữ liệu |
| UI07 | Danh sách phòng lỗi 501 | Báo lỗi riêng, vẫn có KPI và tải lại được phòng |
| UI08 | Khoảng 31 ngày, 1 COMPLETED | Cuộn tới cột 31, hiển thị 0% |

### Nghiệm thu còn mở

| ID | Kỳ vọng sau tích hợp | Thực tế và phụ thuộc | Trạng thái |
|---|---|---|---|
| IT01 | Phiên ADMIN nhận 200 và Stats thật | TV1 chưa có phiên, TV1/2 thiếu seed tài khoản, TV4 chưa đồng bộ | Blocked |
| IT02 | Không có cookie trả 401 | HTTP thật trả 501 AUTH_NOT_IMPLEMENTED của TV1 | Blocked |
| IT03 | Cookie STUDENT trả 403 | Chưa đăng nhập được với TV1 | Blocked |
| IT04 | Chọn phòng thật từ API phân trang | adminListSpaces TV2 trả 501 NOT_IMPLEMENTED | Blocked |
| IT05 | Đơn đến hạn đổi trạng thái trước thống kê và theo job 60 giây | Gọi trực tiếp syncDueBookings TV4 trả 501, TV6 mới có README job | Blocked |
| E2E-04 | Bảo trì, hủy, gỡ, báo vi phạm rồi đối chiếu Dashboard | Chờ bản tích hợp TV4/6/7 và dữ liệu chung | Not run |

## Chuẩn bị tích hợp

- TV3 giữ layout, thông báo starter và API client. Kiểm tra menu sau khi có guard UI. TV5 nhận US/FR/AC và liên kết minh chứng cho RTM. TV6 chạy lại các ca mở với phiên thật và ghi SHA mới.
- Khi tổng hợp [Design Patterns](../design-patterns.md), TV8 có Repository và phân lớp kiểu MVC một phần. Pool dùng chung của TV2 được tạo khi cần. Chưa xác định Strategy hay Observer nghiệp vụ trong Dashboard.
- Bổ sung README và [Deployment Guide](../deployment-guide.md) khi có bản tích hợp. Kiểm tra clone máy sạch, env, DB trống, seed hai vai trò, URL, smoke, build và các lỗi còn mở. Rà PR, test report, demo/video, tag và SHA cùng nhóm. Chưa tạo PR, merge hoặc phát hành trong giai đoạn này.
