# API Contract 1.1
Nguồn chuẩn duy nhất: [openapi.json](openapi.json). Bản tích hợp dùng cùng hợp đồng v1 cho 50 operation (42 V1 và 8 NV02). Mọi thay đổi phá contract cần TV1/2/3/4 và owner liên quan review. TV8 quản lý OpenAPI, TV3 API client, TV4 booking interface.
- REST prefix /api/v1; JSON UTF-8, camelCase DTO; SQL snake_case; ID integer dương.
- Success: `{"data": ...}`; list phân trang: `{"data":[...],"meta":{"page":1,"limit":20,"total":0}}`; 201 tạo, 200 đọc/sửa/action; không 204 để đơn giản client.
- Error: `{"code":"SEAT_UNAVAILABLE","message":"Ghế đã hết chỗ","details":{}}`; details tùy chọn, issues [{field,message}]. Không dùng 200 cho lỗi. 400 input, 401 login, 403 quyền/origin, 404 không tồn tại/không sở hữu, 409 trùng/state/conflict, 501 chưa làm. Xem Error enum và `x-error-codes` của từng operation trong OpenAPI. 
- Port FE 5173, API 3000; Vite proxy /api cùng origin. Auth cookie session: JWT HttpOnly, SameSite=Strict, Path=/, Secure trên HTTPS; 8 giờ; local HTTP không Secure. Login trả User DTO và Set-Cookie; không để JWT trong localStorage. Server load user active + role + token_version; signup role STUDENT; admin seed, logout/đổi mật khẩu/khóa tăng token_version. Write API kể cả login/register yêu cầu Origin chính xác APP_ORIGIN; Postman cung cấp header. Password hash và auth thật do TV1.
- Time: date YYYY-MM-DD ở Asia/Ho_Chi_Minh; time HH:mm; timestamp UTC ISO 8601 (Z). Chỉ local 60 phút giờ tròn, ngày hôm nay đến +7 inclusive, start > now. Server tạo startAt/endAt, không nhận giá trị tính từ browser. Đồng bộ trạng thái đến hạn trước thao tác hoặc đọc availability/booking/stats cần nhất quán.
- Query list page default 1, limit 20 (max 100), giá trị boolean true/false; sort ổn định id tăng (booking startAt desc/id desc; maintenance startAt desc/id desc; violation createdAt desc/id desc). q trim tìm không phân biệt hoa thường.
- Response DTO yêu cầu đầy đủ key nullable đã định nghĩa; không lộ password/hash, code đơn người khác, thông tin sinh viên ngoài admin. Các ví dụ ngày/email/mật khẩu chỉ minh họa; Postman sửa biến date vào ngày hợp lệ và tự seed tài khoản.
- `routes.js` là generated registry. Sau khi duyệt OpenAPI: npm run contract:generate, cập nhật Postman và test. FE gọi request bằng operationId; BE makeRouter tự mount đúng route; stubs trả 501 tới khi triển khai.

## API theo owner
| TV1 | `health` | `GET /health` | PUBLIC | 200 | — → Health |
| TV1 | `dbHealth` | `GET /health/db` | PUBLIC | 200 | — → DbHealth |
| TV1 | `register` | `POST /auth/register` | PUBLIC | 201 | RegisterInput → User |
| TV1 | `login` | `POST /auth/login` | PUBLIC | 200 | LoginInput → User |
| TV1 | `logout` | `POST /auth/logout` | STUDENT/ADMIN | 200 | — → Ack |
| TV1 | `getMe` | `GET /me` | STUDENT/ADMIN | 200 | — → User |
| TV1 | `patchMe` | `PATCH /me` | STUDENT/ADMIN | 200 | ProfileInput → User |
| TV1 | `changePassword` | `PATCH /me/password` | STUDENT/ADMIN | 200 | PasswordInput → Ack |
| TV1 | `adminListUsers` | `GET /admin/users` | ADMIN | 200 | — → User[] + meta |
| TV1 | `adminSetUserStatus` | `PATCH /admin/users/{id}/status` | ADMIN | 200 | UserStatusInput → User |
| TV2 | `adminListSpaces` | `GET /admin/spaces` | ADMIN | 200 | — → Space[] + meta |
| TV2 | `adminCreateSpace` | `POST /admin/spaces` | ADMIN | 201 | SpaceCreate → Space |
| TV2 | `adminPatchSpace` | `PATCH /admin/spaces/{id}` | ADMIN | 200 | SpacePatch → Space |
| TV2 | `adminGetResources` | `GET /admin/spaces/{id}/resources` | ADMIN | 200 | — → ResourceDetail |
| TV2 | `adminCreateDesk` | `POST /admin/desks` | ADMIN | 201 | DeskCreate → Desk |
| TV2 | `adminPatchDesk` | `PATCH /admin/desks/{id}` | ADMIN | 200 | DeskPatch → Desk |
| TV2 | `adminCreateSeat` | `POST /admin/seats` | ADMIN | 201 | SeatCreate → Seat |
| TV2 | `adminPatchSeat` | `PATCH /admin/seats/{id}` | ADMIN | 200 | SeatPatch → Seat |
| TV2 | `adminListAmenities` | `GET /admin/amenities` | ADMIN | 200 | — → Amenity[] + meta |
| TV2 | `adminCreateAmenity` | `POST /admin/amenities` | ADMIN | 201 | AmenityCreate → Amenity |
| TV2 | `adminPatchAmenity` | `PATCH /admin/amenities/{id}` | ADMIN | 200 | AmenityPatch → Amenity |
| TV2 | `adminPutSlots` | `PUT /admin/spaces/{id}/slots` | ADMIN | 200 | SlotsInput → ResourceDetail |
| TV3 | `listSpaces` | `GET /spaces` | STUDENT | 200 | — → PublicSpace[] + meta |
| TV3 | `getSpace` | `GET /spaces/{id}` | STUDENT | 200 | — → SpaceDetail |
| TV3 | `getAvailability` | `GET /spaces/{id}/availability` | STUDENT | 200 | — → Availability |
| TV4 | `createBooking` | `POST /bookings` | STUDENT | 201 | BookingInput → Booking |
| TV5 | `listMyBookings` | `GET /me/bookings` | STUDENT | 200 | — → Booking[] + meta |
| TV5 | `getMyBooking` | `GET /me/bookings/{id}` | STUDENT | 200 | — → Booking |
| TV5 | `cancelMyBooking` | `POST /me/bookings/{id}/cancel` | STUDENT | 200 | CancelInput → Booking |
| TV5 | `adminListBookings` | `GET /admin/bookings` | ADMIN | 200 | — → AdminBooking[] + meta |
| TV5 | `approveBooking` | `POST /admin/bookings/{id}/approve` | ADMIN | 200 | — → Booking |
| TV5 | `rejectBooking` | `POST /admin/bookings/{id}/reject` | ADMIN | 200 | RejectInput → Booking |
| TV6 | `checkIn` | `POST /admin/check-in` | ADMIN | 200 | CheckCodeInput → Booking |
| TV6 | `checkOut` | `POST /admin/check-out` | ADMIN | 200 | CheckCodeInput → Booking |
| TV7 | `listMaintenance` | `GET /admin/maintenance` | ADMIN | 200 | — → MaintenanceBlock[] + meta |
| TV7 | `previewMaintenance` | `GET /admin/maintenance/impact` | ADMIN | 200 | — → MaintenanceImpact |
| TV7 | `createMaintenance` | `POST /admin/maintenance` | ADMIN | 201 | MaintenanceInput → MaintenanceResult |
| TV7 | `releaseMaintenance` | `PATCH /admin/maintenance/{id}/release` | ADMIN | 200 | — → MaintenanceBlock |
| TV7 | `createViolation` | `POST /me/violations` | STUDENT | 201 | ViolationInput → Violation |
| TV7 | `listViolations` | `GET /admin/violations` | ADMIN | 200 | — → Violation[] + meta |
| TV7 | `resolveViolation` | `PATCH /admin/violations/{id}` | ADMIN | 200 | ViolationResolveInput → Violation |
| TV8 | `getStats` | `GET /admin/stats` | ADMIN | 200 | — → Stats |
## Cách gọi từ Frontend
```js
import { request } from '../../services/api.js';
const { data } = await request('getAvailability', {path:{id:1}, query:{date:'2030-01-02',slotId:1}});
const { data: booking } = await request('createBooking', {body:{seatId:1,slotId:1,date:'2030-01-02'}});
const { data: items, meta } = await request('listMyBookings',{query:{page:1,limit:20}});
```
Thay date bằng ngày đặt hợp lệ. Tránh hardcode URL riêng; sử dụng operationId. Nếu API chưa hoàn thành, dùng mock cục bộ trong test, không để mock success trên API thật.

## Backend: triển khai theo operationId
Trong modules/<module>/routes.js, import handler từ service/controller riêng, gắn vào object handlers. makeRouter tự lấy method/path/role từ contract, thêm origin và auth guard. requireAuth đọc phiên, kiểm tài khoản và token_version. Sử dụng ok/created/list/AppError ở http/respond.js. makeRouter kiểm schema request theo OpenAPI và chuẩn hóa `req.validated = {path,query,body}`; dùng req.validated thay dữ liệu thô. Handler vẫn phải kiểm guard nghiệp vụ/ownership và gọi service; repository chỉ làm data access.
```js
const handlers = {
  // listMyBookings: async (req, res) => { ... }
};
export default makeRouter('booking-management', handlers);
```
Mỗi thành viên chỉ sửa module của mình; không tự sửa registry hoặc enum. Contract changes phải được review trước.

## NV02

| Method | Đường dẫn sau /api/v1 | operationId | Quyền |
|---|---|---|---|
| POST | /waitlists | joinWaitlist | STUDENT |
| GET | /waitlists/me | myWaitlists | STUDENT |
| POST | /waitlists/{id}/cancel | cancelWaitlist | Chủ yêu cầu |
| POST | /waitlist-offers/{id}/accept | acceptOffer | Chủ đề nghị |
| POST | /waitlist-offers/{id}/decline | declineOffer | Chủ đề nghị |
| GET | /admin/waitlists | adminWaitlists | ADMIN, chỉ xem |
| GET | /notifications | notifications | STUDENT |
| PATCH | /notifications/{id}/read | readNotification | Chủ thông báo |

Đăng ký nhận `{spaceId,date,slotId,slotCount?}`. Hai API getAvailability và createBooking nhận thêm slotCount tùy chọn từ 1 đến 4, mặc định 1. slotId là giờ đầu theo phòng, các giờ sau phải liên tiếp. Dùng id của đề nghị khi xác nhận hoặc từ chối, id yêu cầu khi hủy và id thông báo khi đánh dấu đã đọc. Các action không nhận body. Phân trang trả meta.serverNow, riêng admin có counts, expiredOffers, averageWaitSeconds, acceptanceRate. Truy vấn admin nhận q, date, spaceId, status. Các danh sách chờ ưu tiên hiển thị OFFERED rồi ID giảm dần. Thứ tự xét FIFO độc lập với thứ tự hiển thị.
