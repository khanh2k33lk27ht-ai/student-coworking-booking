# TV2 — Tài nguyên / CSDL

## Bản tích hợp ngày 23/12/2026

Ca R1–R8 đã kiểm trên PostgreSQL. Slot giữ nguyên liên kết lịch sử theo phòng và giờ bắt đầu. Khi đổi giờ, slot cũ được tắt và giờ mới được tạo hoặc kích hoạt lại. Tra ID ghế và ID khung giờ trên trang Tài nguyên để dùng cho bảo trì.

Mã tích hợp ban đầu `cc0059c`, hồi quy cuối `c907ca8`. Xem [báo cáo 51 ca](../testing/test-report.md) và [log thực thi](../testing/evidence/npm-test-c907ca8.txt). Kết quả có ngày hoặc SHA khác là lịch sử kiểm thử của nhánh module.

WBS 1.2; PBI-02. Quản lý không gian, bàn ghế, tiện ích, slot.

## Phạm vi
- Admin quản lý không gian, bàn, ghế, tiện ích và khung giờ.
- API giữ nguyên `operationId`, URL, DTO và quyền ADMIN trong `contracts/openapi.json`.
- Frontend TV2 nằm tại `frontend/src/features/resources/`.
- Backend TV2 nằm tại `backend/src/modules/resources/`.
- CSDL dùng nguyên 10 bảng hiện có trong `database/migrations/001_initial.sql`; không tạo schema thứ hai.

## API đã cài handler
- `adminListSpaces`: GET `/admin/spaces`
- `adminCreateSpace`: POST `/admin/spaces`
- `adminPatchSpace`: PATCH `/admin/spaces/{id}`
- `adminGetResources`: GET `/admin/spaces/{id}/resources`
- `adminCreateDesk`: POST `/admin/desks`
- `adminPatchDesk`: PATCH `/admin/desks/{id}`
- `adminCreateSeat`: POST `/admin/seats`
- `adminPatchSeat`: PATCH `/admin/seats/{id}`
- `adminListAmenities`: GET `/admin/amenities`
- `adminCreateAmenity`: POST `/admin/amenities`
- `adminPatchAmenity`: PATCH `/admin/amenities/{id}`
- `adminPutSlots`: PUT `/admin/spaces/{id}/slots`

Các handler đi qua `makeRouter`, OpenAPI validation, Origin guard và role guard hiện có. Không bypass authentication. requireAuth kiểm JWT, tài khoản active và token_version.

## Ràng buộc nghiệp vụ được thực thi trong handler
- Space: tên duy nhất; giờ mở phải trước giờ đóng.
- Desk: FK space hợp lệ, code duy nhất trong một space.
- Seat: FK desk hợp lệ, code duy nhất trong một desk.
- Amenity: tên duy nhất; không vô hiệu hóa khi vẫn đang gắn vào space active.
- Slot: giờ bắt đầu tròn, thời lượng đúng 60 phút, nằm trong giờ mở cửa; không có giờ bắt đầu trùng.
- Thay đổi giờ mở/đóng, vô hiệu hóa space/desk/seat hoặc thay đổi slot sẽ khóa space rồi seat theo thứ tự ID tăng và từ chối nếu có booking PENDING/CONFIRMED/IN_USE còn hiệu lực hoặc maintenance block active.
- Không xóa vật lý tài nguyên; slot bị bỏ khỏi cấu hình được chuyển `is_active=false`. Booking và maintenance history được giữ nguyên.
- Các thao tác nhiều bước dùng `withTransaction`; unique/FK/check constraint PostgreSQL là lớp bảo vệ cuối.

## Database / demo data
- Migration: `database/migrations/001_initial.sql` (10 bảng hiện có).
- Seed: `database/seeds/001_resources.sql` (hai không gian demo, bàn, ghế, tiện ích, slot 60 phút).
- TV1 + TV2 phối hợp seed tài khoản Admin/Student với password hash hợp lệ; không commit mật khẩu hoặc hash giả.
- ERD: `docs/database/erd-tv2.puml`
- Class Diagram: `docs/diagrams/class-tv2.puml`
- Từ điển dữ liệu: `docs/database/data-dictionary-tv2.md`

## Chạy local
1. Cài PostgreSQL, tạo database và cấu hình `backend/.env` từ `.env.example`.
2. `npm ci`
3. `npm run db:init`
4. `npm run db:seed`
5. `npm run db:accounts` với ba biến mật khẩu.
6. Chạy backend và frontend theo [README](../../README.md), đăng nhập ADMIN và mở /admin/resources.

## Kiểm thử bắt buộc trước khi ghi Pass
- Tạo/sửa space, desk, seat, amenity và slot; kiểm tra duplicate unique constraint.
- Slot sai định dạng, không tròn giờ, không đủ 60 phút, ngoài giờ mở cửa phải bị từ chối.
- Vô hiệu hóa space/desk/seat có booking PENDING/CONFIRMED/IN_USE hoặc maintenance block active phải trả 409.
- Sửa/xóa logic slot có booking/maintenance phải trả 409; dữ liệu cũ vẫn truy vấn được.
- Không có DELETE vật lý đối với tài nguyên.
- Request không đăng nhập phải 401; role STUDENT phải 403; role ADMIN thành công khi phiên còn hiệu lực.
- Chạy `npm test`, `npm run build`, migration/seed trên database rỗng; lưu kết quả và evidence SHA thật.

## Trạng thái bàn giao

12 operation có phản hồi thành công đúng schema. Xem ca R1–R8 và nhóm TV2 trong integration.test.js.
