# Test Plan — TV6
1. Mỗi TV điền case functional/API/UI và case âm/dương vào docs/modules/tvX.md, nghiệm thu bằng API & DB thật; mục tiêu 45–55 case dự kiến, không chạy số lượng vì hình thức.
2. TV4/7: kiểm tranh chấp hai request thật, unique ghế/người và cùng transaction bảo trì; theo contracts/booking-service.md. TV1 kiểm auth/role/owner/Origin/disabled. TV6 test giờ chính xác bằng clock injection.
3. E2E: đăng ký → tìm → đặt → duyệt → check-in/out; cạnh tranh ghế/người → hủy nhả; hết hạn/no-show/complete; bảo trì/vi phạm/dashboard.
4. Ghi actual, expected, status, SHA, evidence, bug log, retest; không nhầm smoke contract với functional Pass. 
5. npm test kiểm starter contract, routes và smoke; bổ sung test nghiệp vụ thật khi triển khai handler; test 501 dùng router mock riêng nên không ảnh hưởng handler thật. npm run build. Release chỉ khi luồng chính đạt và máy sạch chạy theo README.
