# Test Execution & Summary — TV6
Phiên bản chạy: chưa có bản tích hợp. Các chức năng nghiệp vụ trên DB thật: Not run.
Tổng số thực hiện / Pass / Fail / Blocked / Not run (ca cốt lõi trên DB thật, toàn nhóm): 0 / 0 / 0 / 0 / chưa tổng hợp (kế hoạch 51 ca, xem [test-plan](test-plan.md)).
Kịch bản E2E-01…04: Not run ([mô tả](../../tests/README.md)). Hồi quy: chưa chạy ([checklist](regression-checklist.md)).

## Baseline Contract v1 — kiểm tra đã chạy
- OpenAPI 3.1 validation: đạt, 40 nghiệp vụ + 2 health, 38 paths.
- npm test: 8/8 test contract/smoke đạt, gồm registry, enums, path/query/body/response examples, guard mặc định, mount 40 route stub. Đây không phải functional test sản phẩm.
- npm run contract:generate và npm run build: đạt.
- Logic auth, trạng thái, transaction/concurrency và DB server thực chưa triển khai/kiểm thử.

## TV6 — kết quả chạy local (nhánh feature/tv6-check-in-out, chưa commit)
- `npm test`: 20/20 đạt (8 contract/smoke có sẵn + 12 test mới của TV6 trong `backend/tests/check-in-out.test.js`: handler, validation, guard, job).
- `npm run build`: đạt.
- Các test mới dùng service giả, chỉ kiểm logic handler và job; TC-TV6-12…27 (DB thật, biên giờ start/+15/end, UI) chưa chạy vì chờ TV1/TV2/TV4. Cập nhật SHA và bằng chứng khi có.
