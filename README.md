# StudySpace – Hệ thống đặt chỗ học cho sinh viên HUST

Đồ án Nhập môn Công nghệ phần mềm của Nhóm 1. Sinh viên tìm phòng theo thời gian và tiện ích, chọn ghế trên sơ đồ và gửi đơn đặt chỗ. Quản trị viên duyệt đơn, nhận và trả chỗ theo mã, quản lý tài nguyên, bảo trì, xử lý vi phạm và xem thống kê.

| Thành phần | Chức năng | Công nghệ | Cổng mặc định |
|---|---|---|---|
| [frontend](frontend/) | Giao diện sinh viên và quản trị viên | React 18, React Router 6, Vite 6 | 5173 |
| [backend](backend/) | REST API, xác thực và đồng bộ trạng thái đơn | Node.js, Express 4 | 3000 |
| [database](database/) | Lược đồ 10 bảng, migration có theo dõi và dữ liệu mẫu | PostgreSQL | 5432 |
| [contracts](contracts/) | Đặc tả API và bộ request kiểm thử | [OpenAPI](contracts/openapi.json), [Postman](contracts/postman-collection.json) | — |

## Chạy nhanh

Cần **Node.js 22 trở lên**, npm và PostgreSQL đang chạy. Dùng PowerShell tại thư mục gốc của dự án. Trên macOS hoặc Linux, dùng `npm` thay cho `npm.cmd`.

**Nếu máy đã có dữ liệu và cấu hình**, chuyển thẳng đến [Khởi động ứng dụng](#khởi-động-ứng-dụng).

### 1. Cài đặt lần đầu

Tải mã nguồn hoặc clone [repository](https://github.com/khanh2k33lk27ht-ai/student-coworking-booking). Mở thư mục chứa `package-lock.json` và chạy các lệnh sau để cài cả frontend lẫn backend.

```powershell
npm.cmd ci
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
```

Trong pgAdmin, chọn **Databases → Create → Database** và tạo cơ sở dữ liệu rỗng tên `coworking`. Nếu tên này đã được dùng, chọn tên khác và cập nhật đường dẫn kết nối cho khớp.

Mở `backend/.env` và điền các giá trị theo [file mẫu](backend/.env.example).

| Biến | Giá trị trên máy cá nhân |
|---|---|
| `DATABASE_URL` | `postgresql://USER:PASSWORD@localhost:5432/coworking`. Thay thông tin đăng nhập PostgreSQL và mã hóa các ký tự đặc biệt trong URL. |
| `JWT_SECRET` | Khóa riêng cho phiên đăng nhập. Tạo bằng lệnh bên dưới và dán kết quả vào biến này. |
| `APP_ORIGIN` | `http://localhost:5173`, không thêm dấu `/` ở cuối |
| `PORT` và `TZ` | `3000` và `Asia/Ho_Chi_Minh` |
| Ba biến `DEMO_*_PASSWORD` | Đặt ba mật khẩu riêng, mỗi mật khẩu dài 8–72 ký tự. Xem bảng tài khoản bên dưới. |

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Giữ `backend/.env` trên máy cá nhân. Khi chia sẻ cấu hình, chỉ gửi `.env.example`.

### 2. Tạo dữ liệu mẫu

Kiểm tra tên database trong `DATABASE_URL` trước khi chạy.

```powershell
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run db:accounts
```

`db:migrate` (`db:init` là tên cũ, vẫn dùng được) chỉ chạy các migration trong `database/migrations` chưa được ghi trong bảng `schema_migrations`, nên chạy lại nhiều lần đều an toàn. `db:seed` tạo 6 phòng học với 128 chỗ ngồi, 7 tiện ích và khung giờ theo giờ mở cửa của từng phòng. Chạy lại seed không xóa dữ liệu và không tạo trùng. Lệnh `db:accounts` tạo tài khoản theo email và giữ nguyên mật khẩu của tài khoản đã tồn tại.

**Database đã có dữ liệu từ phiên bản trước:** sao lưu trước, sau đó chạy `db:migrate` rồi `db:seed`. Migration 001 được ghi nhận là đã áp dụng (baseline) mà không chạy lại. Các phòng, đơn và tài khoản cũ được giữ nguyên. Chi tiết xem [nâng cấp StudySpace](docs/studyspace-enhancement.md#5-nâng-cấp-database-đang-có-dữ-liệu).

| Mã | Phòng | Kiểu sơ đồ | Số chỗ |
|---|---|---|---|
| A101 | Silent Study | Hàng cá nhân | 24 |
| A102 | Team Study | Cụm bàn nhóm (4 bàn × 6) | 24 |
| B201 | Open Workspace | Bàn dài (4 bàn × 8) | 32 |
| B202 | Computer Lab | Phòng máy (4 dãy × 5) | 20 |
| C301 | Window Lounge | Dọc cửa sổ (2 dãy × 8) | 16 |
| C302 | Focus Zone | Khoang tập trung | 12 |

| Vai trò | Email mặc định | Mật khẩu lấy từ |
|---|---|---|
| Quản trị viên | `admin@example.invalid` | `DEMO_ADMIN_PASSWORD` |
| Sinh viên 1 | `student1@example.invalid` | `DEMO_STUDENT1_PASSWORD` |
| Sinh viên 2 | `student2@example.invalid` | `DEMO_STUDENT2_PASSWORD` |

### Khởi động ứng dụng

Mở hai terminal tại thư mục gốc. Giữ cả hai tiến trình chạy trong lúc sử dụng.

| Terminal | Lệnh | Địa chỉ |
|---|---|---|
| 1 · Backend | `npm.cmd run dev:backend` | [Kiểm tra API](http://localhost:3000/api/v1/health) · [Kiểm tra PostgreSQL](http://localhost:3000/api/v1/health/db) |
| 2 · Frontend | `npm.cmd run dev:frontend` | [Đăng nhập hoặc đăng ký](http://localhost:5173/auth) |

Dùng `Ctrl+C` ở từng terminal để dừng. Dữ liệu vẫn được lưu trong PostgreSQL.

## Thử đặt và duyệt một chỗ

1. **Sinh viên** đăng nhập ở cửa sổ thường. Mở [Tìm chỗ học](http://localhost:5173/student/discovery), lọc phòng, chọn ngày mai, khung giờ và ghế trống trên sơ đồ. Xác nhận đặt chỗ và lưu mã đơn. [Lịch chỗ trống](http://localhost:5173/student/calendar) cho xem nhanh số ghế trống 8 ngày của một phòng.
2. **Quản trị viên** đăng nhập ở cửa sổ riêng tư. Vào [Quản lý đơn](http://localhost:5173/admin/bookings), tìm mã vừa tạo và duyệt.
3. **Sinh viên** tải lại [Đơn của tôi](http://localhost:5173/student/bookings). Đơn đã duyệt có trạng thái `CONFIRMED`. Để thử hủy, hủy trước giờ bắt đầu và kiểm tra lại ghế trống.
4. Nếu giữ đơn, **quản trị viên** dùng mã tại [Nhận và trả chỗ](http://localhost:5173/admin/check-in-out) khi đến giờ. Để xem đơn ngày mai trên [Tổng quan](http://localhost:5173/admin/dashboard), chọn khoảng ngày bao gồm ngày mai.

## Gia hạn tại chỗ

Sau khi cập nhật mã nguồn, chạy `npm.cmd run db:migrate` để áp dụng migration 003 rồi khởi động lại backend và frontend.

1. Mở **Đơn của tôi** khi đơn đã được check-in. Trong 15 phút cuối, chọn **Gia hạn +60 phút**.
2. Kiểm tra ghế, khung giờ tiếp theo và hạn mức còn lại rồi chọn **Xác nhận gia hạn**. Hệ thống kiểm tra lại khi lưu. Xem trước không giữ ghế.
3. Sinh viên tiếp tục ngồi tại ghế cũ. Admin dùng mã gốc để trả chỗ, kể cả sau khi chuyển giờ. Trả sớm sẽ hủy giờ gia hạn chưa bắt đầu và hoàn lại hạn mức của giờ đó.

Mỗi phiên được nối tối đa 2 lần, trong giới hạn 6 giờ/ngày. Phòng phải còn mở và ghế phải hoạt động, trống, không bảo trì. Sinh viên không được trùng lịch. Mỗi giờ là một đơn riêng để giữ nguyên cách tính hạn mức và thống kê theo khung giờ. Chi tiết đơn hiển thị mã gốc và khoảng thời gian của phiên.

Backend cung cấp `GET /api/v1/bookings/{id}/extension-eligibility` và `POST /api/v1/bookings/{id}/extend` cho chủ đơn. Dùng ID của giờ đang sử dụng. Đơn nối tiếp được xác nhận ngay, tự chuyển sang đang sử dụng khi đồng bộ và không yêu cầu check-in lại.

## Vòng đời đơn đặt chỗ

Mỗi đơn giữ một ghế trong 60 phút, bắt đầu vào giờ tròn theo giờ Việt Nam. Sinh viên có thể đặt từ hôm nay đến 7 ngày tới, trước giờ bắt đầu. Mỗi sinh viên chỉ được giữ một chỗ trong cùng khung giờ và tối đa **6 giờ (6 khung) mỗi ngày** trên tất cả phòng. Đơn `PENDING`, `CONFIRMED`, `IN_USE`, `COMPLETED`, `NO_SHOW` được tính; đơn `CANCELLED`, `REJECTED`, `EXPIRED` không tính.

| Trạng thái | Khi nào xảy ra |
|---|---|
| `PENDING` | Sinh viên gửi đơn, ghế được giữ trong lúc chờ duyệt. |
| `CONFIRMED` | Quản trị viên duyệt trước giờ bắt đầu. |
| `IN_USE` | Quản trị viên xác nhận nhận chỗ từ giờ bắt đầu đến trước phút thứ 15. |
| `COMPLETED` | Quản trị viên xác nhận trả chỗ hoặc hệ thống tự kết thúc đơn đang sử dụng khi hết giờ. |
| `REJECTED` | Quản trị viên từ chối đơn chờ duyệt và ghi lý do. |
| `CANCELLED` | Sinh viên hủy đơn hợp lệ trước giờ bắt đầu hoặc đơn bị ảnh hưởng khi xác nhận bảo trì. |
| `EXPIRED` | Đến giờ bắt đầu mà đơn vẫn chờ duyệt. |
| `NO_SHOW` | Đã qua 15 phút kể từ giờ bắt đầu mà đơn đã duyệt chưa được nhận chỗ. |

## Kiểm thử và build

```powershell
npm.cmd test
npm.cmd run build
```

Các ca cần PostgreSQL sẽ báo `SKIP` nếu thiếu biến kết nối. Để chạy đủ, dùng database thử nghiệm riêng có tên kết thúc bằng `_test` theo [hướng dẫn kiểm thử](docs/deployment-guide.md). Bản build frontend nằm trong `frontend/dist`.

## Lỗi thường gặp

| Dấu hiệu | Cách xử lý |
|---|---|
| `INVALID_INPUT` khi chạy `db:accounts` | Kiểm tra cả ba mật khẩu đủ 8–72 ký tự, lưu `backend/.env` và chạy lại `db:accounts`. |
| `relation already exists` khi chạy migration | Database có bảng nhưng thiếu bảng `users` nên không nhận diện được bản cũ. Kiểm tra lại `DATABASE_URL`. |
| `409 DAILY_BOOKING_LIMIT_EXCEEDED` | Sinh viên đã đặt đủ 6 giờ trong ngày. Hủy một đơn chưa bắt đầu hoặc chọn ngày khác. |
| Kiểm tra PostgreSQL trả 503 | Kiểm tra dịch vụ PostgreSQL, cổng, tên database và tài khoản trong `DATABASE_URL`. |
| `403 ORIGIN_FORBIDDEN` | Mở đúng địa chỉ trong `APP_ORIGIN`. Khởi động lại backend sau khi sửa cấu hình. |
| Frontend không kết nối được API | Kiểm tra backend ở cổng 3000. Nếu đổi cổng, đặt `VITE_API_ORIGIN` theo [mẫu frontend](frontend/.env.example) rồi khởi động lại Vite. |

## Hồ sơ đồ án

- [Phạm vi sản phẩm](docs/product/README.md) · [Quy tắc nghiệp vụ](docs/srs/business-rules.md) · [Truy vết yêu cầu](docs/traceability-matrix.md)
- [Giao diện](docs/ui/README.md) · [Sơ đồ UML](docs/diagrams/) · [ERD](docs/database/erd-tv2.puml) · [Từ điển dữ liệu](docs/database/data-dictionary-tv2.md)
- [Nâng cấp StudySpace: hạn mức, phòng mẫu, sơ đồ ghế, lọc, lịch](docs/studyspace-enhancement.md)
- [Kiến trúc](docs/design-patterns.md) · [BookingService](contracts/booking-service.md) · [Kịch bản E2E](tests/README.md) · [Báo cáo kiểm thử](docs/testing/test-report.md)
