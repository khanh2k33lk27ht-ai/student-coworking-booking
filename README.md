# StudySpace · Đặt chỗ học cho sinh viên HUST

Sinh viên tìm phòng, chọn ghế và gửi đơn. Quản trị viên duyệt đơn, nhận/trả chỗ theo mã, quản lý tài nguyên, bảo trì, vi phạm và thống kê. Bản tích hợp gồm 8 module, 13 route giao diện, 40 API nghiệp vụ, 2 API health và 10 bảng PostgreSQL.

## 1. Lấy mã và cài đặt

Cần Git, Node.js 22 trở lên, npm và PostgreSQL đang chạy. Đã kiểm tra với Node 26.14.0, npm 11.21.3 và PostgreSQL 19.0 trên Windows. Dùng thư mục gốc của monorepo để chạy các lệnh. Nếu PowerShell chặn npm.ps1, thay npm bằng npm.cmd.

```sh
git clone https://github.com/khanh2k33lk27ht-ai/student-coworking-booking.git
cd student-coworking-booking
git switch develop
npm ci
```

**Lưu ý phiên bản.** Trước khi nhánh tích hợp được chia sẻ hoặc merge, clone GitHub chỉ lấy được mã đã push. Trên máy có nhánh local, chạy `git switch fix/integration-stabilization` trước `npm ci`. Cũng có thể clone từ đường dẫn repo local với `git clone -b fix/integration-stabilization <duong-dan-repo> <thu-muc-moi>`. Sau khi merge, dùng develop hoặc commit đã được nhóm duyệt.

## 2. Tạo DB và cấu hình backend

Tạo database **mới và rỗng** tên `coworking` bằng pgAdmin hoặc lệnh dưới đây. Thay USER bằng tài khoản PostgreSQL local có quyền tạo DB. Nếu tên đã tồn tại, dùng tên khác và sửa URL cho khớp.

```sh
createdb -h localhost -p 5432 -U USER coworking
```

Sao chép `backend/.env.example` thành `backend/.env` nếu chưa có. Trong PowerShell có thể dùng `if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }`. Sửa file trên máy của bạn và giữ ngoài Git.

| Biến | Cấu hình local |
|---|---|
| DATABASE_URL | `postgresql://USER:PASSWORD@localhost:5432/coworking`. Thay thông tin đăng nhập, mã hóa ký tự đặc biệt trong URL. |
| APP_ORIGIN | `http://localhost:5173`, không có dấu / cuối. |
| PORT / TZ | `3000` / `Asia/Ho_Chi_Minh` |
| JWT_SECRET | Tạo ngẫu nhiên bằng lệnh bên dưới, dán kết quả vào file riêng. Không chia sẻ log hoặc ảnh có khóa. |
| DEMO_ADMIN_PASSWORD, DEMO_STUDENT1_PASSWORD, DEMO_STUDENT2_PASSWORD | Tự đặt ba mật khẩu riêng từ 8 đến 72 ký tự cho bước tạo tài khoản demo. |

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Các biến đã đặt trong shell có thể ưu tiên hơn file. Kiểm tra đúng DB đích trước khi chạy migration. Frontend dùng proxy Vite cùng origin, không cần đưa thông tin database hoặc JWT vào frontend.

## 3. Khởi tạo dữ liệu demo

```sh
npm run db:init
npm run db:seed
npm run db:accounts
```

Chạy `db:init` **một lần trên DB rỗng**. Khi đã có schema cùng phiên bản, bỏ qua bước này. Seed tài nguyên tạo 2 phòng, 2 bàn, 5 ghế, 4 tiện ích và 24 slot. Seed tài khoản dùng scrypt, tạo mới theo email, không đổi mật khẩu hoặc nâng quyền tài khoản cũ.

| Đăng nhập | Email mặc định | Mật khẩu đã cấu hình |
|---|---|---|
| ADMIN | admin@example.invalid | DEMO_ADMIN_PASSWORD |
| STUDENT | student1@example.invalid | DEMO_STUDENT1_PASSWORD |
| STUDENT | student2@example.invalid | DEMO_STUDENT2_PASSWORD |

Có thể đặt `DEMO_ADMIN_EMAIL`, `DEMO_STUDENT1_EMAIL`, `DEMO_STUDENT2_EMAIL` trước khi seed. Xóa các biến mật khẩu demo khỏi file sau khi seed nếu không cần dùng lại. Không dùng tài khoản demo ở môi trường công khai.

## 4. Chạy ứng dụng

Trong hai terminal tại thư mục gốc, chạy lần lượt `npm run dev:backend` và `npm run dev:frontend`. Mở [đăng nhập](http://localhost:5173/auth), [API health](http://localhost:3000/api/v1/health) và [DB health](http://localhost:3000/api/v1/health/db). Cả hai API phải trả HTTP 200. Trường `scope: "starter"` của health là hằng số trong OpenAPI v1.

Dùng hai hồ sơ trình duyệt riêng cho hai vai trò. Sinh viên chọn một slot tương lai, chọn ghế và xác nhận. Ở trang quản lý đơn, admin duyệt theo mã. Sinh viên tải lại danh sách để xem CONFIRMED. Admin chỉ nhận chỗ trong 15 phút đầu từ giờ bắt đầu. Dùng E2E để thử các biên thời gian mà không cần chỉnh đồng hồ máy.

## 5. Kiểm tra và xử lý lỗi

```sh
npm test
npm run build
```

Không có URL test thì các nhóm cần PostgreSQL sẽ báo Skip. [Hướng dẫn kiểm thử](docs/deployment-guide.md) mô tả cách chạy đủ bốn E2E và test tranh chấp trên DB riêng. Build frontend nằm ở `frontend/dist`.

| Triệu chứng | Cách kiểm tra |
|---|---|
| DB health 503 | Kiểm tra dịch vụ PostgreSQL, host/port, quyền và DATABASE_URL của backend. |
| relation already exists | Dừng init, xác minh DB và schema. Dùng DB rỗng mới nếu cần thử từ đầu. |
| Không seed được tài khoản hoặc login lỗi 500 | Kiểm tra ba biến mật khẩu, email không trùng và JWT_SECRET đủ dài. Khởi động lại backend sau khi sửa env. |
| 403 ORIGIN_FORBIDDEN | Mở đúng localhost:5173. Với Postman, đặt Origin trùng APP_ORIGIN và bật cookie jar. |
| 401 sau khóa, logout hoặc đổi mật khẩu | Đăng nhập lại sau khi tài khoản được mở. Phiên cũ đã bị thu hồi. |
| 409 khi đặt/duyệt hoặc bảo trì | Tải lại danh sách, chọn ghế còn trống hoặc xem trước ảnh hưởng lần nữa. |
| Cổng đang dùng, proxy lỗi | Kiểm tra 3000 và 5173. Nếu đổi cổng API, sửa PORT và VITE_API_ORIGIN theo frontend/.env.example. |

## Tài liệu nhóm

- [OpenAPI](contracts/openapi.json), [Postman](contracts/postman-collection.json), [BookingService](contracts/booking-service.md) và [quy tắc nghiệp vụ](docs/srs/business-rules.md)
- [Phân công](docs/team-workflow.md), [truy vết](docs/traceability-matrix.md) và [thiết kế](docs/design-patterns.md)
- [Báo cáo kiểm thử](docs/testing/test-report.md), [bug log](docs/testing/bug-log.md) và [checklist](docs/testing/regression-checklist.md)
