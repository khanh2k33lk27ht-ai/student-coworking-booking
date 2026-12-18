# Quy tắc cho ChatGPT / Codex — mọi thành viên

Đây là project học phần Nhập môn CNPM, HUST, nhóm 8 người, còn khoảng 1 tuần. Cần làm đúng phạm vi BR trong docs/srs/business-rules.md. Không thêm thanh toán, microservice, realtime, app mobile hoặc tính năng chưa duyệt.

## Stack và phạm vi sửa
React/Vite (JSX); Express (ESM); PostgreSQL. Một monorepo, REST /api/v1, module theo nghiệp vụ. Xem docs/team-workflow.md và docs/api/booking-contract.md. Hỏi người dùng trước khi đổi schema/contract, package/framework hoặc sửa file chung ngoài trách nhiệm của TV.
- TV1: auth, users, middleware + app backend; TV2: resources, database; TV3: discovery, shared layout, routes và API client.
- TV4: booking, BookingService và lock/state; TV5: booking-management, Product/SRS/RTM; TV6: check-in-out, jobs, kiểm thử chung; TV7: maintenance/violations; TV8: dashboard và tài liệu API/release.
- Chỉ TV4 (phối hợp TV7/2/5/6) sửa BookingService. Các module gọi service, không cập nhật status trực tiếp.
- Kiểm quyền backend và owner, validate input, transaction/unique, không commit .env hoặc khóa/mật khẩu. Không thay stub bằng fake success.
- Trước PR: npm test, npm run build, test module thực, cập nhật SRS/API/testcase của module; ghi kết quả thật. Không đổi tên route/hàm/enum đã chốt nếu chưa review. Không force push/main; không tự ghi Pass.
