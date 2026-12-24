# TV2 — Tài nguyên / CSDL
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

Các handler đi qua `makeRouter`, OpenAPI validation, Origin guard và role guard hiện có. Không bypass authentication. TV1 cần hoàn tất `requireAuth` (JWT HttpOnly + kiểm tra token_version/user active) để gọi API ADMIN thật; trong source ZIP hiện tại middleware TV1 vẫn trả `AUTH_NOT_IMPLEMENTED` (501), do đó chưa thể nghiệm thu end-to-end cho tới khi ghép nhánh TV1.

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
5. `npm run dev:backend` và `npm run dev:frontend`
6. Mở `/admin/resources`; đăng nhập bằng tài khoản demo do TV1 cung cấp sau khi TV1 đã tích hợp.

## Kiểm thử bắt buộc trước khi ghi Pass
- Tạo/sửa space, desk, seat, amenity và slot; kiểm tra duplicate unique constraint.
- Slot sai định dạng, không tròn giờ, không đủ 60 phút, ngoài giờ mở cửa phải bị từ chối.
- Vô hiệu hóa space/desk/seat có booking PENDING/CONFIRMED/IN_USE hoặc maintenance block active phải trả 409.
- Sửa/xóa logic slot có booking/maintenance phải trả 409; dữ liệu cũ vẫn truy vấn được.
- Không có DELETE vật lý đối với tài nguyên.
- Request không đăng nhập phải 401; role STUDENT phải 403; role ADMIN thành công sau khi TV1 auth hoàn tất.
- Chạy `npm test`, `npm run build`, migration/seed trên database rỗng; lưu kết quả và evidence SHA thật.

## Trạng thái bàn giao
Implementation được thêm vào source TV2. Chưa ghi kết quả Pass/Actual hoặc evidence SHA vì chưa chạy với PostgreSQL + auth TV1 tích hợp. Cần review cùng TV4/TV7 về lock/booking/maintenance và TV1 về session auth trước merge.
