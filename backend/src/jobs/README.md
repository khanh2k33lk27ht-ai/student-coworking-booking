# TV6 – Job đồng bộ trạng thái
`sync-due-bookings.js` gọi `syncDueBookings()` của BookingService (TV4) mỗi 60 giây (`CONFIG.SYNC_INTERVAL_MS`).
- Không chồng lượt (lượt đang chạy thì bỏ qua), lặp an toàn, lỗi một lượt không làm dừng job.
- Khi service còn `NOT_IMPLEMENTED`, job ghi log một lần rồi tự dừng (không log 501 mỗi phút).
- Không ghi status bằng SQL riêng; production không truyền `now`, test truyền `now` qua `runOnce({now})`.
- Gắn vào server (file chung, cần nhóm đồng ý trong PR): `import {startSyncJob} from './jobs/sync-due-bookings.js'`, gọi `const syncJob=startSyncJob()` sau `listen`, và `syncJob.stop()` trong `stop()`.
- Đồng bộ trước thao tác liên quan vẫn do từng handler gọi (check-in/out đã gọi).
