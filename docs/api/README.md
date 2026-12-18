# API contract — TV8 tổng hợp, TV1/TV4/TV2 review
- Prefix /api/v1, JSON, success {data, meta?}, error {code,message,details?}.
- 400 sai input, 401 chưa xác thực, 403 không có quyền, 404 không tồn tại, 409 xung đột lịch/trạng thái; 501 chức năng chưa làm.
- ISO date/time; UTC trong DB, hiển thị Asia/Ho_Chi_Minh. ID integer.
- Auth: đề xuất JWT cookie HttpOnly; check role và ownership ở backend; revoke token_version; TV1 chốt cookie policy/origin validation.
- openapi.yaml (JSON tương thích YAML) là danh mục route nháp, response 501 thật tại starter; các TV bổ sung request/response schema, bảo mật, ví dụ thành công và lỗi trước khi triển khai. Không tuyên bố contract đã hoàn tất.
- Hợp đồng BookingService chuyên biệt: booking-contract.md. Postman collection là starter kiểm health/501, không phải bộ test nghiệp vụ đã đạt.
