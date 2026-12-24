# StudySpace – Hệ thống đặt chỗ học cho sinh viên HUST

Đồ án Nhập môn Công nghệ phần mềm của Nhóm 1. Sinh viên tìm phòng theo thời gian và tiện ích, chọn ghế trên sơ đồ và gửi đơn đặt chỗ. Quản trị viên duyệt đơn, nhận và trả chỗ theo mã, quản lý tài nguyên, bảo trì, xử lý vi phạm và xem thống kê.

| Thành phần | Chức năng | Công nghệ | Cổng mặc định |
|---|---|---|---|
| [frontend](frontend/) | Giao diện sinh viên và quản trị viên | React 18, React Router 6, Vite 6 | 5173 |
| [backend](backend/) | REST API, xác thực và đồng bộ trạng thái đơn | Node.js, Express 4 | 3000 |
| [database](database/) | Lược đồ PostgreSQL và dữ liệu mẫu | PostgreSQL | 5432 |
| [contracts](contracts/) | Đặc tả API và bộ request kiểm thử | [OpenAPI](contracts/openapi.json), [Postman](contracts/postman-collection.json) | — |

## Chạy nhanh

Cần **Node.js 22 trở lên**, npm và PostgreSQL đang chạy. Dùng PowerShell tại thư mục gốc của dự án. Trên macOS hoặc Linux, dùng `npm` thay cho `npm.cmd`.

**DB V1 đã có dữ liệu** cần sao lưu và chạy `npm run db:nv01` một lần trước khi khởi động. Xem [NV01 · nâng cấp, rollback, API và nghiệm thu](docs/NV01.md).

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

Kiểm tra tên database trong `DATABASE_URL` trước khi chạy. **Chỉ chạy `db:init` một lần trên database rỗng.**

```powershell
npm.cmd run db:init
npm.cmd run db:seed
npm.cmd run db:accounts
```

Dữ liệu mẫu gồm 2 phòng, 2 bàn, 5 ghế, 4 tiện ích và 24 khung giờ. Lệnh `db:accounts` tạo tài khoản theo email và giữ nguyên mật khẩu của tài khoản đã tồn tại.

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

1. **Sinh viên** đăng nhập ở cửa sổ thường. Mở [Tìm chỗ học](http://localhost:5173/student/discovery), chọn ngày mai, phòng, khung giờ và ghế trống. Xác nhận đặt chỗ và lưu mã đơn.
2. **Quản trị viên** đăng nhập ở cửa sổ riêng tư. Vào [Quản lý đơn](http://localhost:5173/admin/bookings), tìm mã vừa tạo và duyệt.
3. **Sinh viên** tải lại [Đơn của tôi](http://localhost:5173/student/bookings). Đơn đã duyệt có trạng thái `CONFIRMED`. Để thử hủy, hủy trước giờ bắt đầu và kiểm tra lại ghế trống.
4. Nếu giữ đơn, **quản trị viên** dùng mã tại [Nhận và trả chỗ](http://localhost:5173/admin/check-in-out) khi đến giờ. Để xem đơn ngày mai trên [Tổng quan](http://localhost:5173/admin/dashboard), chọn khoảng ngày bao gồm ngày mai.

## Vòng đời đơn đặt chỗ

Mỗi đơn giữ một ghế trong 1–4 giờ liên tiếp, tối đa 6 giờ/người/ngày, bắt đầu vào giờ tròn theo giờ Việt Nam. Có thể đổi lịch trước giờ bắt đầu hoặc gia hạn khi đang sử dụng. Sinh viên có thể đặt từ hôm nay đến 7 ngày tới, trước giờ bắt đầu. Mỗi sinh viên chỉ được giữ một chỗ trong cùng khung giờ.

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
| `relation already exists` | Dừng `db:init` và kiểm tra database đích. Nếu đã có đúng lược đồ, bỏ qua bước này. |
| Kiểm tra PostgreSQL trả 503 | Kiểm tra dịch vụ PostgreSQL, cổng, tên database và tài khoản trong `DATABASE_URL`. |
| `403 ORIGIN_FORBIDDEN` | Mở đúng địa chỉ trong `APP_ORIGIN`. Khởi động lại backend sau khi sửa cấu hình. |
| Frontend không kết nối được API | Kiểm tra backend ở cổng 3000. Nếu đổi cổng, đặt `VITE_API_ORIGIN` theo [mẫu frontend](frontend/.env.example) rồi khởi động lại Vite. |

## Hồ sơ đồ án

- [Phạm vi sản phẩm](docs/product/README.md) · [Quy tắc nghiệp vụ](docs/srs/business-rules.md) · [Truy vết yêu cầu](docs/traceability-matrix.md)
- [Giao diện](docs/ui/README.md) · [Sơ đồ UML](docs/diagrams/) · [ERD](docs/database/erd-tv2.puml) · [Từ điển dữ liệu](docs/database/data-dictionary-tv2.md)
- [Kiến trúc](docs/design-patterns.md) · [BookingService](contracts/booking-service.md) · [Kịch bản E2E](tests/README.md) · [Báo cáo kiểm thử](docs/testing/test-report.md)
