import test from 'node:test';
import assert from 'node:assert/strict';
import { createBookingManagementService } from '../src/modules/booking-management/service.js';

const sampleRow = {
  id: 10,
  code: 'BK-AB12CD34EF',
  user_id: 1,
  seat_id: 2,
  slot_id: 3,
  start_at: '2030-01-02T01:00:00.000Z',
  end_at: '2030-01-02T02:00:00.000Z',
  status: 'PENDING',
  reason: null,
  checked_in_at: null,
  checked_out_at: null,
  created_at: '2030-01-01T03:00:00.000Z',
  updated_at: '2030-01-01T03:00:00.000Z',
  seat_code: 'G01',
  desk_id: 4,
  desk_code: 'B01',
  space_id: 5,
  space_name: 'Khu A',
  student_id: 1,
  student_full_name: 'Nguyen Van A',
  student_email: 'a@example.invalid',
};

const studentActor = { id: 1, role: 'STUDENT', isActive: true };
const adminActor = { id: 99, role: 'ADMIN', isActive: true };

test('TV5: listMyBookings trả đúng danh sách đơn của sinh viên và phân trang', async () => {
  const calls = [];
  const service = createBookingManagementService({
    syncDueBookings: async () => {},
    query: async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes('COUNT(*)')) return { rows: [{ total: 1 }] };
      return { rows: [sampleRow] };
    },
  });

  const result = await service.listMyBookings(
    { page: 1, limit: 20, status: 'PENDING', date: '2030-01-02' },
    studentActor
  );

  assert.equal(result.meta.total, 1);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].id, 10);
  assert.equal(result.items[0].spaceName, 'Khu A');
  assert.equal(calls[0].params[0], 1); // lọc đúng userId từ session
});

test('TV5: getMyBooking trả 404 nếu đơn không tồn tại hoặc không thuộc sinh viên', async () => {
  const service = createBookingManagementService({
    syncDueBookings: async () => {},
    query: async () => ({ rows: [] }),
  });

  await assert.rejects(
    () => service.getMyBooking(999, studentActor),
    (err) => err.status === 404 && err.code === 'NOT_FOUND'
  );
});

test('TV5: cancelMyBooking gọi transitionBooking với action CANCEL', async () => {
  let received = null;
  const service = createBookingManagementService({
    transitionBooking: async (cmd, actor) => {
      received = { cmd, actor };
      return { id: cmd.bookingId, status: 'CANCELLED', reason: cmd.reason ?? null };
    },
  });

  const result = await service.cancelMyBooking(10, 'Bận đột xuất', studentActor);

  assert.equal(result.status, 'CANCELLED');
  assert.deepEqual(received.cmd, { bookingId: 10, action: 'CANCEL', reason: 'Bận đột xuất' });
  assert.deepEqual(received.actor, studentActor);
});

test('TV5: adminListBookings trả kèm thông tin sinh viên và hỗ trợ lọc', async () => {
  const service = createBookingManagementService({
    syncDueBookings: async () => {},
    query: async (sql) => {
      if (sql.includes('COUNT(*)')) return { rows: [{ total: 1 }] };
      return { rows: [sampleRow] };
    },
  });

  const result = await service.adminListBookings({
    page: 1,
    limit: 20,
    status: 'PENDING',
    spaceId: 5,
    userId: 1,
  });

  assert.equal(result.meta.total, 1);
  assert.equal(result.items[0].booking.code, 'BK-AB12CD34EF');
  assert.equal(result.items[0].student.email, 'a@example.invalid');
});

test('TV5: approveBooking và rejectBooking gọi transitionBooking đúng action', async () => {
  const calls = [];
  const service = createBookingManagementService({
    transitionBooking: async (cmd, actor) => {
      calls.push({ cmd, actor });
      return { id: cmd.bookingId, status: cmd.action === 'APPROVE' ? 'CONFIRMED' : 'REJECTED' };
    },
  });

  const approved = await service.approveBooking(10, adminActor);
  const rejected = await service.rejectBooking(10, 'Phòng bảo trì', adminActor);

  assert.equal(approved.status, 'CONFIRMED');
  assert.equal(rejected.status, 'REJECTED');
  assert.deepEqual(calls[0].cmd, { bookingId: 10, action: 'APPROVE' });
  assert.deepEqual(calls[1].cmd, { bookingId: 10, action: 'REJECT', reason: 'Phòng bảo trì' });
});