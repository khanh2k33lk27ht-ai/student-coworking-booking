# Student Coworking Booking — Nhóm 1 (HUST)

Starter repository cho **8 thành viên**, theo WBS tinh gọn. Đây là **bộ khung phát triển**, chưa phải sản phẩm hoàn chỉnh. FE hiển thị navigation/placeholder; BE chạy health, các endpoint nghiệp vụ trả 501; chưa có đăng nhập thật. Schema PostgreSQL, endpoint inventory và BookingService interface là đề xuất để các TV review/chốt D1.

## 1. Bắt đầu trong 5 bước
Yêu cầu: Node.js 22+, npm, Git; PostgreSQL để làm nghiệp vụ dữ liệu. Cài dependencies ở thư mục gốc:
```bash
npm install
```
Terminal 1:
```bash
npm run dev:backend
```
Terminal 2:
```bash
npm run dev:frontend
```
Mở http://localhost:5173 (UI), http://localhost:3000/api/v1/health (health). Không cần DB để xem starter UI/health. Nếu backend cổng khác, copy frontend/.env.example thành frontend/.env và sửa VITE_API_ORIGIN.

Kiểm tra:
```bash
npm test
npm run build
```
Smoke test chỉ kiểm health, 501 và 404. TV bổ sung test nghiệp vụ của module.

## 2. Database
Tạo PostgreSQL DB rỗng `coworking` trên máy của bạn. Copy backend/.env.example thành backend/.env và sửa DATABASE_URL. Từ root:
```bash
npm run db:init
npm run db:seed
```
db:init chỉ chạy một lần với DB rỗng; seed tài nguyên có thể chạy lại. Không seed tài khoản với mật khẩu plaintext; TV1/TV2 sẽ hoàn thiện sau khi chốt xác thực. Kiểm http://localhost:3000/api/v1/health/db; trả 503 nếu DB chưa kết nối. TV2 review DDL và quản lý migration. Mỗi người có DB local riêng.

## 3. Cấu trúc
```text
frontend/src/{app,components,layouts,services,features,styles}
backend/src/{config,middleware,modules,jobs}
database/{migrations,seeds}
docs/{product,srs,diagrams,database,ui,api,testing}
tests/
AGENTS.md
```
Xem [phân công và Git workflow](docs/team-workflow.md), [quy tắc nghiệp vụ](docs/srs/business-rules.md), [API contract](docs/api/README.md), [BookingService](docs/api/booking-contract.md) và [AGENTS.md](AGENTS.md). TV1–8 mỗi người sở hữu module tương ứng; TV1/2/3/4 chốt shared files và interface. 
## 4. Việc cần chốt trước khi code
- Chốt schema, ID/timezone, API request/response, auth/RBAC và state/transaction contract cùng nhóm.
- Tạo develop + feature branches; mời 7 cộng tác viên có quyền Write. 
- Chỉ merge PR vào develop sau review/test. Không merge thẳng vào main. Bản cuối chỉ sau kiểm thử thực.
- Tài liệu, sơ đồ, test case và báo cáo đang là khung; các TV điền theo code thật. Không coi các placeholder hoặc 501 là hoàn thành chức năng.
