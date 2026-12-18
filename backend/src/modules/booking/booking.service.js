/** TV4 sở hữu duy nhất hàm chuyển trạng thái; bản khung chưa thực hiện nghiệp vụ.
 * Các TV3/5/6/7 cần thống nhất hợp đồng ở docs/api/booking-contract.md.
 */
function pending() { const error = new Error('BookingService chưa triển khai'); error.status = 501; throw error; }
export const createBooking = async (_input, _actor) => pending();
export const transitionBooking = async (_id, _action, _actor, _options = {}) => pending();
export const getAvailability = async (_input) => pending();
export const syncDueBookings = async (_now) => pending();
export const blockSeats = async (_input, _actor) => pending();
