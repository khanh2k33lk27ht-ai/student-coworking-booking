# Phân công và làm việc cùng nhau
Mỗi người clone repository vào máy mình, DB local riêng; không code chung một folder vật lý. Chốt schema/auth/BookingService trong buổi đầu. Ngay sau đó mọi TV làm song song theo contract và mock trong test. Chỉ gắn API thật rồi kiểm thử tích hợp; không đợi hết ngày 6 mới merge.
| TV | Branch | Frontend / backend module | Trách nhiệm chung |
|---|---|---|---|
| TV1 | feature/tv1-auth | auth, users | app backend, middleware, component diagram |
| TV2 | feature/tv2-resources | resources | DB, ERD, class |
| TV3 | feature/tv3-discovery | discovery | layout, routes, API client, prototype |
| TV4 | feature/tv4-booking | booking | state và locking, activity/sequence |
| TV5 | feature/tv5-booking-management | booking-management | SRS, Product, UC, RTM |
| TV6 | feature/tv6-check-in-out | check-in-out | job, test report, activity/sequence |
| TV7 | feature/tv7-maintenance | maintenance, violations | bảo trì, báo cáo |
| TV8 | feature/tv8-dashboard | dashboard | API docs, deployment, demo, release |

## Git
main = bản ổn định, develop = tích hợp, 8 feature branch. Mỗi người tạo nhánh từ develop hoặc switch nhánh remote đã tạo. Trước khi sửa, pull develop; trước PR, merge origin/develop vào nhánh, xử lý conflict có review (không dùng force push).
Ví dụ TV4:
```bash
git fetch origin
git switch -c feature/tv4-booking origin/develop
# nếu nhánh remote có sẵn: git switch --track origin/feature/tv4-booking
git add frontend/src/features/booking backend/src/modules/booking docs/srs/modules/booking.md
git commit -m "feat(booking): create booking"
git push -u origin feature/tv4-booking
```
Tạo PR feature -> develop, ghi WBS/PBI, phạm vi, case đã chạy, lỗi còn mở, reviewer. Nếu package-lock/app/routes/schema là file chung, thống nhất owner trước khi sửa. Người quản lý kiểm tra và merge; cả nhóm cập nhật develop hàng ngày.
Ngày 1: chốt contract, chạy starter. Ngày 2-4: dev và merge PR nhỏ. Ngày 5-7: test, sửa lỗi, cập nhật tài liệu, build/demo và tag.
