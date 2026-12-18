# Student Coworking Booking — Nhóm 1 (HUST)
Project học phần Nhập môn CNPM. Bộ khung v1 thống nhất **8 module / 8 thành viên**, API Contract và BookingService để code song song. Đây là starter, chưa có chức năng nghiệp vụ thật; BE trả 501 cho endpoint chưa triển khai, FE hiển thị placeholder (không phải xác thực thật).
## Cài đặt
Node.js 22+, npm, Git; PostgreSQL local để làm database. Mỗi TV clone/switch nhánh riêng theo docs/team-workflow.md.
```bash
npm ci
# terminal 1
npm run dev:backend
# terminal 2
npm run dev:frontend
```
Mở http://localhost:5173 và http://localhost:3000/api/v1/health. Không cần DB cho starter UI/health.
DB: tạo PostgreSQL database rỗng coworking, copy backend/.env.example → backend/.env, sửa DATABASE_URL + APP_ORIGIN. `npm run db:init` một lần, `npm run db:seed` dữ liệu ghế/slot mẫu; xem database/README.md. TV1+TV2 thêm seed admin/student có hash thật; chưa có tài khoản login được.
```bash
npm test
npm run build
```
Smoke/contract test không phải functional test của sản phẩm.
## Cấu trúc gọn
```
contracts/      OpenAPI, Postman, registry, domain & BookingService
frontend/src/   app, layouts, components, services, features (8 module)
backend/src/    http, middleware, config, modules (8 module), jobs
database/       migrations, seeds
docs/           product, srs, diagrams, database, ui, modules/ (8 file riêng), testing
tests/          E2E/integration về sau
AGENTS.md       hướng dẫn Codex theo owner/contract
```
## Đọc trước khi code
1. [Phân công và Git workflow](docs/team-workflow.md) + [AGENTS.md](AGENTS.md).
2. [API Contract v1](contracts/README.md) và [OpenAPI](contracts/openapi.json). Import [Postman](contracts/postman-collection.json), đặt date/code/id và tài khoản demo phù hợp.
3. [BookingService, state và transaction](contracts/booking-service.md), [quy tắc nghiệp vụ](docs/srs/business-rules.md).
4. Tìm file docs/modules/tvX.md của bạn, triển khai module theo operationId; không đổi API/schema/state trái contract. TV8 điều phối thay đổi đã thống nhất. 
## Nguyên tắc
Nhánh main ổn định, develop tích hợp, 8 feature branches; PR review trước merge. Schema + contract chốt trước code, UI/test có thể làm song song với stub/mock; nghiệm thu trên backend/database thật. Code, docs và case phải khớp contract; không đánh dấu Pass khi chưa chạy.
