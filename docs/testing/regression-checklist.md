# Regression checklist (TV6)
Chạy trước khi tag/release và sau mỗi sửa lỗi lớn. Ghi kết quả thật vào test-report (Pass/Fail/Blocked/Not run, SHA). Không tick khi chưa chạy.

| # | Kiểm tra | Cách chạy | Kết quả / SHA |
|---|---|---|---|
| 1 | `npm ci`, `npm test`, `npm run build` đạt trên bản tích hợp | Terminal | Pass · c907ca8 |
| 2 | DB sạch, db:init, db:seed và health DB | Terminal + `/api/v1/health/db` | Pass · cc0059c |
| 3 | Không còn API nghiệp vụ trả 501 (40/40) | HTTP + đối chiếu Postman | Pass · c907ca8 |
| 4 | Đăng ký/đăng nhập/đăng xuất; sinh viên không gọi được API admin | API + Edge | Pass · c907ca8 |
| 5 | Đặt chỗ: trùng ghế và trùng người cùng giờ cho đúng 1 thành công, 1 lỗi 409 | 2 request đồng thời | Pass · c907ca8 |
| 6 | Admin duyệt/từ chối (có lý do); sinh viên hủy đơn của mình; sai owner 404 | API + UI | Pass · c907ca8 |
| 7 | Check-in tại `start` thành công; tại `start−1 s` và tại `start+15 phút` bị từ chối | Clock injection | Pass · c907ca8 |
| 8 | Check-out trước `end` thành công; tại `end` hệ thống tự COMPLETED | Clock injection | Pass · c907ca8 |
| 9 | PENDING tới `start` thành EXPIRED; CONFIRMED tới `start+15 phút` thành NO_SHOW; sync chạy hai lần không đổi dữ liệu | Clock injection | Pass · c907ca8 |
| 10 | Bảo trì: preview đúng số đơn; xác nhận lệch danh sách trả 409; gỡ block không phục hồi đơn | API + UI | Pass · c907ca8 |
| 11 | Báo vi phạm đúng đơn của mình; admin xử lý OPEN → RESOLVED có ghi chú | API + UI | Pass · c907ca8 |
| 12 | Dashboard khớp fixture; mẫu số 0 hiện N/A; student không xem được | API + UI | Pass · c907ca8 |
| 13 | 4 kịch bản E2E chạy lại, kết quả khớp lần trước | Theo tests/README.md | Pass · c907ca8 |
| 14 | Clone mới, theo README, chạy được hai vai trò | Local Windows | Pass trên clone cc0059c cùng máy. Máy thứ hai Not run |

Chi tiết trong [báo cáo](test-report.md). c907ca8 là mốc hồi quy tự động, build và kiểm bố cục. Seed trên DB rỗng và các luồng Edge được kiểm từ cc0059c, bổ sung check-in ở 3f31bf2. Không cộng riêng các lần chạy lại.
