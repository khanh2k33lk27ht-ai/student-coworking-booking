# Kiến trúc và mẫu thiết kế

| Cơ chế | Nơi áp dụng | Giới hạn |
|---|---|---|
| Phân lớp | React gọi request bằng operationId. makeRouter nối guard, validation và handler. Các service xử lý nghiệp vụ. | TV2 còn đặt SQL trong routes.js. Không tách MVC cứng cho mọi module. |
| Repository | booking/repository.js, discovery/repository.js, operations/*repository.js và dashboard/repository.js chuyển SQL sang DTO. | Truy vấn thống kê dùng một snapshot tổng hợp cho các KPI. |
| State machine | booking/rules.js kiểm action và trạng thái nguồn. booking/service.js kiểm lại thời gian sau khóa, lưu qua repository. | Chỉ BookingService chuyển trạng thái. TV7 truyền transaction hiện có khi hủy vì bảo trì. |
| Pool dùng chung | config/database.js khởi tạo pool khi cần, withTransaction cấp một client cho BEGIN, COMMIT hoặc ROLLBACK. | Một pool mỗi tiến trình. start-server.js đợi HTTP và job xong trước khi đóng pool. |
| Tiêm phụ thuộc | createSyncJob, createOperationsService và createDiscoveryService nhận hàm hoặc repository trong test. | API thật không nhận clock, actor hoặc transaction từ client. |
| Context và sự kiện | AuthContext cung cấp phiên cho AppLayout và RouteGuard, client thông báo khi phiên hết hạn. | Quyền và ownership vẫn được xác minh ở backend. Không có event bus hoặc lớp Strategy riêng. |

Thứ tự khóa và sơ đồ trạng thái nằm trong [BookingService](../contracts/booking-service.md). Tra cứu chỉ còn chỗ trống dùng một lần đồng bộ chung trước khi gọi TV4 cho từng không gian ứng viên. Chi phí kiểm tra ghế còn phụ thuộc số phòng, chưa benchmark ở quy mô lớn.

## NV02

[WaitlistService](../backend/src/modules/waitlist/service.js) dùng cùng [quản lý ghế theo giờ](../backend/src/modules/booking/inventory.js) với BookingService. Một đơn tổng điều khiển cả phiên qua state machine V1. Hai lớp bảo vệ đồng thời là thứ tự khóa và unique index trong [002](../database/migrations/002_waitlist.sql). FIFO xét dưới khóa phòng. Sau commit, sự kiện giải phóng kích hoạt xét lại. Job 60 giây bù cho sự kiện bị lỡ. Xem [trình tự](diagrams/sequence-nv02.puml) và [thứ tự khóa](../contracts/booking-service.md).
