# Nhóm 8 thành viên — cùng một contract
| TV | Nhánh | modules/ và features/ | File tài liệu riêng | Phần chung phụ trách |
|---|---|---|---|---|
| TV1 | feature/tv1-auth | accounts | docs/modules/tv1.md | auth, origin, http, app backend |
| TV2 | feature/tv2-resources | resources | docs/modules/tv2.md | database, schema, migration, transaction |
| TV3 | feature/tv3-discovery | discovery | docs/modules/tv3.md | UI layout, router, api client |
| TV4 | feature/tv4-booking | booking | docs/modules/tv4.md | BookingService, lock/state |
| TV5 | feature/tv5-booking-management | booking-management | docs/modules/tv5.md | Product/SRS/RTM |
| TV6 | feature/tv6-check-in-out | check-in-out | docs/modules/tv6.md | jobs, QA/test report |
| TV7 | feature/tv7-maintenance | operations | docs/modules/tv7.md | maintenance + violation |
| TV8 | feature/tv8-dashboard | dashboard | docs/modules/tv8.md | OpenAPI/Postman, build/demo/release |
## Bắt đầu
- Mỗi người clone repo hoặc nếu đã clone thì git status (đảm bảo không mất sửa dở), git fetch origin; git switch nhánh của mình; git pull --ff-only. npm ci. DB local riêng, copy env mẫu, không push .env.
- Đọc AGENTS.md, contracts/README.md, booking-service.md, business-rules.md, docs/modules/tvX.md. Backend và FE gọi operationId canonical. TV3/5/6/7 dùng stub service hoặc mock test cho phần phụ thuộc; không thêm giả success vào API thật.
- Ngày 1: review contract trong 60–90 phút, nêu blocker; nếu thay đổi, TV8 cập nhật spec/registry/Postman qua PR, người liên quan xác nhận rồi mới code. Các module còn lại có thể code đồng thời (UI, docs, mock, unit test).
- TV1 và TV2 ưu tiên auth/schema/nền; TV4 ưu tiên BookingService để TV3/5/6/7 tích hợp. Mỗi ngày PR nhỏ vào develop, reviewer đọc test/contract; không merge thẳng main. Khi develop có commit mới, git fetch origin rồi git merge origin/develop trên feature (có conflict thì trao đổi owner; không force push).
- main = bản ổn định demo; develop = tích hợp; 8 feature branch. Chỉ owner sửa file chung, khác owner phải trao đổi. Mỗi PR gắn WBS/PBI, scope, test actual, lỗi còn mở, reviewer. Kết thúc ngày 4 có luồng tích hợp, ngày 5–7 QA/sửa/docs/demo.
