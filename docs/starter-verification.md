# Kết quả kiểm tra starter
Phạm vi: mã khung khi bàn giao; không phải báo cáo kiểm thử toàn hệ thống.

- npm install: thành công, có package-lock.json.
- npm test: 3/3 smoke test đạt (health 200, booking stub 501, unknown route 404). TV4 cập nhật test 501 sau khi triển khai endpoint đặt chỗ thực.
- npm run build: React/Vite build thành công.
- SQL DDL/seed: kiểm tra trên PGlite (PostgreSQL nhúng), tạo 10 bảng, chạy seed hai lần vẫn có 3 ghế và 10 slot, unique ghế/người active chặn bản ghi trùng, hủy nhả ràng buộc. Chưa xác minh kết nối PostgreSQL server thực, tranh chấp đồng thời thực, quyền, auth, logic thời gian, bảo trì, hay toàn bộ workflow.
- Các API nghiệp vụ và màn hình vẫn chưa triển khai. Các thành viên hoàn thiện theo WBS, không coi kết quả smoke là nghiệm thu sản phẩm.
