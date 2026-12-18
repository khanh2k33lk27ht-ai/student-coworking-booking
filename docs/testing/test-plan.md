# Test Plan — TV6
Mục tiêu: kiểm tra chức năng, quyền, luồng booking và an toàn dữ liệu; môi trường local riêng.
Mỗi TV lập test case theo WBS, chạy thực và thêm ảnh/log nếu cần. Không dùng kết quả mock để đánh dấu hệ thống đạt.
E2E-01: signup → tìm → đặt → duyệt → check-in/out.
E2E-02: hai sinh viên tranh ghế / một sinh viên tranh slot; hủy nhả chỗ; quyền owner.
E2E-03: pending hết hạn, check-in tại biên +15 phút, no-show, auto-completed.
E2E-04: bảo trì ảnh hưởng đơn, gỡ block, vi phạm và thống kê.
Điều kiện release: không còn lỗi chặn luồng chính, repo chạy máy khác, report ghi kết quả thật theo SHA.
