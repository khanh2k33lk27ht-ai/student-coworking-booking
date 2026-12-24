# TV1 — Tài khoản và xác thực

## Bản tích hợp ngày 23/12/2026

Đăng nhập dùng cookie HttpOnly. Trang hồ sơ đọc AuthContext, cập nhật tên trên thanh điều hướng. Nhập sai mật khẩu hiện tại không xóa phiên trên giao diện. Dùng `npm run db:accounts` từ root. Các ca A1–A7 đã kiểm trên HTTP và PostgreSQL.

Mã tích hợp ban đầu `cc0059c`, hồi quy cuối `c907ca8`. Xem [báo cáo 51 ca](../testing/test-report.md) và [log thực thi](../testing/evidence/npm-test-c907ca8.txt). Kết quả có ngày hoặc SHA khác là lịch sử kiểm thử của nhánh module.


**WBS 1.1.1–1.1.3 · PBI-01 · BR10**. TV1 cung cấp trang đăng nhập, hồ sơ, quản trị tài khoản và xác thực dùng chung cho các module. Mã triển khai và kiểm thử tại `9c4614b`, nền `develop` tại `cd9d10a`.

## Người dùng và tiêu chí nghiệm thu

| US / FR | Nhu cầu | Tiêu chí chấp nhận |
|---|---|---|
| US-01.1 / FR-01.1 | Sinh viên tự đăng ký và đăng nhập | Email duy nhất sau khi cắt khoảng trắng và chuyển chữ thường. Chỉ tạo STUDENT, đăng ký xong phải đăng nhập. |
| US-01.2 / FR-01.2 | Người dùng cập nhật hồ sơ, đổi mật khẩu và đăng xuất | Chỉ sửa họ tên. Đổi mật khẩu cần mật khẩu hiện tại. Đổi thành công hoặc đăng xuất làm mất hiệu lực mọi phiên cũ. |
| US-01.3 / FR-01.3 | Quản trị viên quản lý tài khoản | Tìm theo email hoặc họ tên, lọc quyền và trạng thái, phân trang. Khóa thu hồi phiên. Mở lại yêu cầu đăng nhập mới. Luôn còn ít nhất một ADMIN hoạt động. |
| US-01.4 / FR-01.4 | Các module dùng cùng danh tính | Kiểm tra Origin khi ghi, phiên và quyền ở backend. Không lấy danh tính hoặc vai trò từ dữ liệu client gửi. |

## Luồng sử dụng

1. Tại `/auth`, sinh viên chọn **Đăng ký**, nhập họ tên, email, mật khẩu 8–72 ký tự. Đăng ký thành công đưa người dùng về biểu mẫu đăng nhập. Email trùng trả 409.
2. Đăng nhập hợp lệ tạo cookie và chuyển đến trang đã yêu cầu nếu đúng vai trò, hoặc trang tìm chỗ học của sinh viên, trang tài khoản của quản trị viên. Sai thông tin hoặc tài khoản đang khóa trả 401 INVALID_CREDENTIALS.
3. Tại `/student/profile`, người dùng xem thông tin, sửa họ tên, đổi mật khẩu hoặc đăng xuất. Khi đổi mật khẩu, API kiểm tra mật khẩu cũ, lưu giá trị băm mới, tăng phiên bản phiên và xóa cookie.
4. Tại `/admin/users`, quản trị viên lọc và xác nhận khóa hoặc mở từng tài khoản. Trong một giao dịch, server khóa các ADMIN hoạt động và tài khoản đích theo ID tăng, kiểm tra lại người thao tác và số ADMIN. Khóa ADMIN cuối trả 409 LAST_ACTIVE_ADMIN.

## Sơ đồ thành phần

```mermaid
flowchart LR
  subgraph Browser["React và trình duyệt"]
    UI["Đăng nhập, hồ sơ, quản lý tài khoản"]
    Client["API client TV3"]
    Cookie["Cookie session HttpOnly"]
    UI --> Client
  end
  subgraph API["Express"]
    Router["makeRouter và kiểm tra Origin"]
    Guard["requireAuth và requireRoles"]
    Validation["Kiểm tra OpenAPI"]
    Service["AccountsService"]
    Session["Phiên JWT HS256"]
    Password["Băm mật khẩu scrypt"]
    Other["Module nghiệp vụ"]
    Router -->|Đăng ký, đăng nhập| Validation
    Router -->|Yêu cầu cần phiên| Guard
    Guard --> Session
    Guard --> Validation
    Validation --> Service
    Validation --> Other
    Service --> Password
    Service --> Session
  end
  Client --> Router
  Cookie --> Router
  Session -->|Set-Cookie| Cookie
  Guard --> Users[("PostgreSQL users")]
  Service --> Users
```

## Giao diện tích hợp

Các đường dẫn dưới đây có tiền tố `/api/v1`. [OpenAPI](../../contracts/openapi.json) quy định DTO và mã lỗi.

| Operation | HTTP | Quyền | Kết quả |
|---|---|---|---|
| register | POST /auth/register | Công khai | 201 User |
| login | POST /auth/login | Công khai | 200 User và cookie session |
| logout | POST /auth/logout | Đã đăng nhập | 200 Ack, xóa cookie |
| getMe | GET /me | Đã đăng nhập | 200 User |
| patchMe | PATCH /me | Đã đăng nhập | 200 User |
| changePassword | PATCH /me/password | Đã đăng nhập | 200 Ack, xóa cookie |
| adminListUsers | GET /admin/users | ADMIN | 200 User[] và meta |
| adminSetUserStatus | PATCH /admin/users/{id}/status | ADMIN | 200 User |
| health, dbHealth | GET /health, GET /health/db | Công khai | 200 khi hoạt động, DB lỗi trả 503 |

- `requireAuth` kiểm tra chữ ký và thời hạn, sau đó đọc `users` theo ID để xác minh `is_active`, `role`, `token_version`. Các module nhận `req.user = {id, role, isActive, tokenVersion}`. DTO gửi trình duyệt chỉ gồm `id, email, fullName, role, isActive, createdAt`.
- Cookie `session` có thời hạn 8 giờ, HttpOnly, SameSite=Strict, Path=/ và Secure khi chạy HTTPS. Không đưa JWT vào JSON hoặc localStorage. Tất cả yêu cầu ghi phải có Origin khớp `APP_ORIGIN`, kể cả đăng ký và đăng nhập.
- Dùng `node:crypto` có sẵn. [Tham số scrypt theo OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt) gồm N = 131072, r = 8, p = 1 với salt riêng 16 byte. Phiên chỉ chấp nhận [HS256](https://www.rfc-editor.org/rfc/rfc7518.html#section-3.2) với header cố định do server phát hành.

## Chạy trên máy phát triển

1. Từ thư mục gốc chạy `npm ci`. Sao chép `backend/.env.example` thành `backend/.env` nếu chưa có. Đặt `DATABASE_URL` của PostgreSQL riêng và `APP_ORIGIN=http://localhost:5173` khi dùng Vite mặc định.
2. Sinh khóa riêng bằng `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Đặt kết quả vào `JWT_SECRET` trong `backend/.env`. Không commit file này. Nếu thiếu khóa hoặc dưới 32 byte, server từ chối phát hành phiên.
3. Chỉ chạy `npm run db:init` trên DB trống, sau đó `npm run db:seed` để tạo tài nguyên. Có thể đăng ký sinh viên tại UI. Để tạo tài khoản mẫu, đặt ba biến mật khẩu riêng trong môi trường local rồi chạy `npm run db:accounts` từ thư mục gốc. Có thể bỏ các biến mật khẩu mẫu sau khi chạy.
4. Từ thư mục gốc chạy `npm run dev:backend` và `npm run dev:frontend` ở hai terminal, mở `http://localhost:5173/auth`.

| Email mặc định | Biến thay email tùy chọn | Biến mật khẩu bắt buộc khi seed |
|---|---|---|
| admin@example.invalid | DEMO_ADMIN_EMAIL | DEMO_ADMIN_PASSWORD |
| student1@example.invalid | DEMO_STUDENT1_EMAIL | DEMO_STUDENT1_PASSWORD |
| student2@example.invalid | DEMO_STUDENT2_EMAIL | DEMO_STUDENT2_PASSWORD |

Seed dùng cùng hàm băm với đăng ký. Email đã có đúng vai trò được giữ nguyên, kể cả mật khẩu. Nếu trùng email sai vai trò, toàn bộ giao dịch bị hủy.

## Kiểm thử ngày 22/12/2026

Node 24.22.3, PostgreSQL 17.12. Từ thư mục gốc chạy `npm test` và `npm run build`. Bộ TV1 dùng biến môi trường `TV1_TEST_DATABASE_URL` trỏ đến PostgreSQL kiểm thử có quyền tạo schema, sau đó chạy `node --test backend/src/modules/accounts/accounts.test.js`. Bộ test tạo và xóa schema ngẫu nhiên. Thiếu biến này, Node bỏ qua nhóm PostgreSQL.

| TC | FR | Kết quả tại 9c4614b |
|---|---|---|
| 01-01 | 01.4 | Đạt. Health và DB 200, Origin sai 403, không có phiên 401, cookie hết hạn bị từ chối. |
| 01-02 | 01.1 | Đạt. Cấm truyền role, email sai 400, chuẩn hóa và phát hiện email trùng 409. Đăng ký không tự cấp cookie. |
| 01-03 | 01.1–2 | Đạt. Mật khẩu sai 401, đăng nhập nhận cookie, sửa tên thành công. Đăng xuất vô hiệu cả hai phiên đã tạo. |
| 01-04 | 01.2 | Đạt. Đổi sai mật khẩu cũ trả 401. Đổi đúng xóa cookie, mật khẩu cũ và phiên cũ không dùng được. |
| 01-05 | 01.3 | Đạt. Chạy seed hai lần không đặt lại mật khẩu. Phân trang, lọc, khóa và mở đúng tài khoản. Sinh viên thao tác quản trị nhận 403. |
| 01-06 | 01.3 | Đạt. Hai ADMIN cùng tự khóa nhận 200 và 409, DB còn một ADMIN hoạt động. |
| 01-07 | 01.1–4 | Đạt trên Chrome. Đăng ký, đăng nhập, cập nhật tên, đổi mật khẩu, đăng nhập lại, chọn ghế, tạo đơn 201 và xem đúng mã đơn qua API 200. Đăng xuất, đăng nhập quản trị, tìm, khóa và mở ở 375 px. |

**Kết quả** — 20/20 kiểm thử chung, 8/8 kiểm thử TV1 và build thành công. Ca Chrome chạy trên bản ghép cục bộ với TV3 `4bb113a`, TV4 `68bc802` và TV5 `584324f` bằng PostgreSQL và cookie thật. Bỏ chọn **Dùng dữ liệu mẫu (Mock)** tại TV5 để xem đơn vừa tạo. PR này chỉ chứa thay đổi TV1.
