# Regression checklist (TV6)
Chạy trước khi tag/release và sau mỗi sửa lỗi lớn. Ghi kết quả thật vào test-report (Pass/Fail/Blocked/Not run, SHA). Không tick khi chưa chạy.

| # | Kiểm tra | Cách chạy | Kết quả / SHA |
|---|---|---|---|
| 1 | `npm ci`, `npm test`, `npm run build` đạt trên bản tích hợp | Terminal | |
| 2 | DB sạch: `db:init`, `db:seed`, health DB `ok` | Terminal + `/api/v1/health/db` | |
| 3 | Không còn API nghiệp vụ trả 501 (40/40) | Postman collection | |
| 4 | Đăng ký/đăng nhập/đăng xuất; sinh viên không gọi được API admin | API + UI | |
| 5 | Đặt chỗ: trùng ghế và trùng người cùng giờ cho đúng 1 thành công, 1 lỗi 409 | 2 request đồng thời | |
| 6 | Admin duyệt/từ chối (có lý do); sinh viên hủy đơn của mình; sai owner 404 | API + UI | |
| 7 | Check-in tại `start` thành công; tại `start−1 s` và tại `start+15 phút` bị từ chối | Clock injection | |
| 8 | Check-out trước `end` thành công; tại `end` hệ thống tự COMPLETED | Clock injection | |
| 9 | PENDING tới `start` thành EXPIRED; CONFIRMED tới `start+15 phút` thành NO_SHOW; sync chạy hai lần không đổi dữ liệu | Clock injection | |
| 10 | Bảo trì: preview đúng số đơn; xác nhận lệch danh sách trả 409; gỡ block không phục hồi đơn | API + UI | |
| 11 | Báo vi phạm đúng đơn của mình; admin xử lý OPEN → RESOLVED có ghi chú | API + UI | |
| 12 | Dashboard khớp fixture; mẫu số 0 hiện N/A; student không xem được | API + UI | |
| 13 | 4 kịch bản E2E chạy lại, kết quả khớp lần trước | Theo tests/README.md | |
| 14 | Máy sạch: clone, theo README, chạy được hai vai trò | TV8 phối hợp | |
