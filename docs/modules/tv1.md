# TV1 — Tài khoản / xác thực
WBS 1.1; PBI-01. Đăng ký, đăng nhập, hồ sơ, khóa/mở tài khoản.
## Phạm vi / FR / User story
Bổ sung SRS phần module, Actor, tiêu chí chấp nhận và Use Case. Tuân thủ [business rules](../srs/business-rules.md).
## API Contract (operationId)
- `register`: POST /auth/register — Đăng ký sinh viên
- `login`: POST /auth/login — Đăng nhập
- `logout`: POST /auth/logout — Đăng xuất
- `getMe`: GET /me — Xem hồ sơ
- `patchMe`: PATCH /me — Cập nhật họ tên
- `changePassword`: PATCH /me/password — Đổi mật khẩu
- `adminListUsers`: GET /admin/users — Danh sách tài khoản
- `adminSetUserStatus`: PATCH /admin/users/{id}/status — Khóa / mở tài khoản
## Việc làm và tiêu chí nghiệm thu
- Chốt auth contract: JWT cookie session, HttpOnly, token_version; password hash; Origin guard đã có, bổ sung validation credentials/DB user active.
- Signup chỉ STUDENT; email chuẩn hóa và unique. Login sai 401, không trả token/password hash; logout/đổi mật khẩu/khóa thu hồi phiên.
- Admin list, khóa/mở; không khóa admin active cuối dù có request đồng thời. Test đúng/sai role, token hết hạn, origin sai.

**Bàn giao / phụ thuộc:** TV2: users và index; cung cấp requireAuth/req.user trước ngày 2 cho tất cả TV.

## Test case module
| TC ID | US/FR | Input / steps | Expected | Actual | Status | Evidence SHA |
|---|---|---|---|---|---|---|
| TC-TBD | | | | | Not run | |
## Minh chứng / PR
Điền link PR và test thực, không tự ghi Pass. Đây là file riêng mỗi thành viên, tránh xung đột trên file docs tổng hợp.
