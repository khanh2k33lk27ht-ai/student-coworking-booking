import assert from 'node:assert/strict';

// Keep the earlier races isolated by creating rooms through the same HTTP API
// and assigning different days or hours to scenarios that hold seats.
export async function runScenarios(t, { admin, a, b, date, student, other, approve, state, credentials, setTime }) {
  const offset = n => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
  const hours = [13, 14, 15, 16].map(hour => ({
    startLocal: hour + ':00', endLocal: (hour + 1) + ':00', isActive: true,
  }));
  async function room(name) {
    const { data: { id } } = await admin('adminCreateSpace', {
      body: { name, location: 'Campus', opensAt: '13:00', closesAt: '17:00' },
    });
    const { data: desk } = await admin('adminCreateDesk', { body: { spaceId: id, code: 'D1' } });
    const { data: seat } = await admin('adminCreateSeat', { body: { deskId: desk.id, code: 'G1' } });
    const { data: { slots } } = await admin('adminPutSlots', { id, body: { slots: hours } });
    return {
      id, seat, slots,
      key: (days, hour = 13) => ({
        date: offset(days), seatId: seat.id,
        slotId: slots.find(s => s.startLocal === hour + ':00').id,
      }),
    };
  }
  const create = async (who, body) => (await who('createBooking', { body })).data;
  const cancel = (who, id) => who('cancelMyBooking', { id, body: {} });
  const maintenance = input => ({ ...input, reason: 'Kiểm tra ghế', confirm: true, expectedAffectedBookingIds: [] });
  const invalid = { status: 400, code: 'INVALID_INPUT' };
  const left = await room('Đông %_');
  const right = await room('Tây');
  const availability = async (who, { id }, { slotId, date }) =>
    (await who('getAvailability', { id, query: { slotId, date } })).data.seats[0];

  await t.test('UC05 registration detects the same email after case and whitespace normalization', async () => {
    const body = { ...credentials(0), fullName: 'Trùng email' };
    body.email = '  ' + body.email.toUpperCase() + '  ';
    await b('register', { body, status: 409, code: 'EMAIL_EXISTS' });
    assert.equal((await a('getMe')).data.id, student);
  });

  await t.test('UC06 invalid profile update leaves the previous name unchanged', async () => {
    const before = (await a('getMe')).data;
    await a('patchMe', { body: { fullName: '   ' }, ...invalid });
    assert.deepEqual((await a('getMe')).data, before);
  });

  await t.test('UC07 search treats percent and underscore literally, including empty pages', async () => {
    for (const q of ['%', '_']) {
      const result = await a('listSpaces', { query: { q } });
      assert.deepEqual(result.data.map(s => s.id), [left.id]);
      const next = await a('listSpaces', { query: { q, limit: 1, page: 2 } });
      assert.equal(next.meta.total, 1);
      assert.deepEqual(next.data, []);
    }
  });

  await t.test('UC08 slot from a different room fails discovery, booking and maintenance', async () => {
    const input = { ...left.key(1), slotId: right.key(1).slotId };
    const error = { status: 400, code: 'INVALID_SLOT' };
    await a('getAvailability', { id: left.id, query: { date: input.date, slotId: input.slotId }, ...error });
    await a('createBooking', { body: input, ...error });
    await admin('previewMaintenance', { query: input, ...error });
    await admin('createMaintenance', { body: maintenance(input), ...error });
    assert.equal((await availability(a, left, left.key(1))).available, true);
  });

  await t.test('UC09 day seven is included and persisted in Vietnam local time', async () => {
    const input = left.key(7);
    const order = await create(a, input);
    assert.equal(order.startAt, new Date(input.date + 'T13:00:00+07:00').toISOString());
    assert.equal(Date.parse(order.endAt) - Date.parse(order.startAt), 3600000);
    await cancel(a, order.id);
  });

  for (const days of [-1, 8]) {
    await t.test('UC10 booking window rejects day ' + days + ' across modules', async () => {
      const input = left.key(days);
      const error = { status: 400, code: 'OUTSIDE_BOOKING_WINDOW' };
      await a('listSpaces', { query: { date: input.date, startLocal: '13:00' }, ...error });
      await a('createBooking', { body: input, ...error });
      await admin('previewMaintenance', { query: input, ...error });
    });
  }

  await t.test('UC11 one student cannot reserve the same hour in two rooms', async () => {
    const order = await create(a, left.key(1));
    const second = right.key(1);
    assert.equal((await availability(a, right, second)).reason, 'STUDENT_SLOT_CONFLICT');
    assert.equal((await availability(b, right, second)).reason, 'AVAILABLE');
    await a('createBooking', { body: second, status: 409, code: 'STUDENT_SLOT_CONFLICT' });
    await cancel(a, order.id);
    assert.equal((await availability(a, right, second)).available, true);
  });

  await t.test('UC12 adjacent bookings, pagination, status filters and ownership', async () => {
    const first = await create(a, left.key(2));
    const second = await create(a, left.key(2, 14));
    await create(b, right.key(2));
    for (const [page, order] of [[1, second], [2, first]]) {
      const result = await a('listMyBookings', { query: { date: offset(2), limit: 1, page } });
      assert.equal(result.meta.total, 2);
      assert.deepEqual(result.data.map(row => row.id), [order.id]);
    }
    await approve(second.id);
    const query = { date: offset(2), status: 'PENDING' };
    assert.deepEqual((await a('listMyBookings', { query })).data.map(row => row.id), [first.id]);
    const result = await admin('adminListBookings', { query: { ...query, userId: other, spaceId: right.id } });
    assert.equal(result.meta.total, 1);
    assert.equal(result.data[0].student.id, other);
  });

  await t.test('UC13 confirmed cancellation releases the seat and preserves both histories', async () => {
    const input = left.key(3);
    const first = await create(a, input);
    await approve(first.id);
    await cancel(a, first.id);
    const second = await create(b, input);
    await a('cancelMyBooking', { id: first.id, body: {}, status: 409, code: 'INVALID_STATE' });
    assert.notEqual(first.code, second.code);
    assert.equal(await state(first.id), 'CANCELLED');
    assert.equal(await state(second.id), 'PENDING');
    const { data } = await admin('getStats', { query: { spaceId: left.id, from: input.date, to: input.date } });
    assert.equal(data.total, 2);
    assert.equal(data.byStatus.CANCELLED, 1);
    assert.equal(data.byStatus.PENDING, 1);
    assert.equal(data.noShowRate, null);
  });

  await t.test('UC14 concurrent approval and rejection have exactly one winner', async () => {
    const { id } = await create(a, right.key(3));
    const status = [200, 409];
    const results = await Promise.all([
      admin('approveBooking', { id, status }),
      admin('rejectBooking', { id, status, body: { reason: 'Đổi lịch' } }),
    ]);
    assert.deepEqual(results.filter(r => r.code).map(r => r.code), ['INVALID_STATE']);
    const winner = results.find(r => r.data).data;
    assert.ok(['CONFIRMED', 'REJECTED'].includes(winner.status));
    assert.deepEqual((await a('getMyBooking', { id })).data, winner);
  });

  await t.test('UC15 maintenance preview cannot cancel a replacement booking', async () => {
    const input = left.key(4);
    const old = await create(a, input);
    const { data: preview } = await admin('previewMaintenance', { query: input });
    assert.deepEqual(preview.affectedBookingIds, [old.id]);
    await cancel(a, old.id);
    const current = await create(b, input);
    const body = { ...maintenance(input), expectedAffectedBookingIds: preview.affectedBookingIds };
    await admin('createMaintenance', { body, status: 409, code: 'IMPACT_CHANGED' });
    assert.equal(await state(current.id), 'PENDING');
    assert.deepEqual((await admin('previewMaintenance', { query: input })).data.affectedBookingIds, [current.id]);
  });

  await t.test('UC16 duplicate maintenance blocks only one hour and can be released', async () => {
    const input = right.key(4);
    const body = maintenance(input);
    const { data: { block } } = await admin('createMaintenance', { body });
    await admin('createMaintenance', { body, status: 409, code: 'MAINTENANCE_BLOCKED' });
    assert.equal((await availability(a, right, input)).reason, 'MAINTENANCE');
    assert.equal((await availability(a, right, right.key(4, 14))).available, true);
    await admin('releaseMaintenance', { id: block.id });
    assert.equal((await availability(a, right, input)).available, true);
  });

  await t.test('UC17 concurrent violation resolutions store one note and leave booking intact', async () => {
    const { id: bookingId } = await create(a, left.key(5));
    await a('createViolation', { body: { bookingId, description: '   ' }, ...invalid });
    const { data: { id } } = await a('createViolation', { body: { bookingId, description: 'Ghế bị hỏng' } });
    const results = await Promise.all(['Đã thay', 'Đã sửa'].map(resolutionNote =>
      admin('resolveViolation', { id, body: { resolutionNote }, status: [200, 409] })));
    assert.deepEqual(results.filter(r => r.code).map(r => r.code), ['INVALID_STATE']);
    const query = { bookingId, status: 'RESOLVED' };
    assert.deepEqual((await admin('listViolations', { query })).data, [results.find(r => r.data).data]);
    assert.equal(await state(bookingId), 'PENDING');
  });

  await t.test('UC18 simultaneous double submission creates exactly one hold', async () => {
    const body = right.key(5, 14);
    const results = await Promise.all([1, 2].map(() => a('createBooking', {
      body, status: [201, 409],
    })));
    assert.deepEqual(results.filter(r => r.code).map(r => r.code), ['SEAT_UNAVAILABLE']);
    const query = { spaceId: right.id, date: body.date, userId: student };
    assert.equal((await admin('adminListBookings', { query })).meta.total, 1);
  });

  await t.test('UC19 failed slot replacement does not drop the original schedule', async () => {
    const id = left.id;
    for (const slots of [[hours[0], hours[0]], [{ ...hours[0], id: right.slots[0].id }]]) {
      await admin('adminPutSlots', { id, body: { slots }, status: 400, code: 'INVALID_SLOT' });
      assert.deepEqual((await admin('adminGetResources', { id })).data.slots, left.slots);
    }
  });

  await t.test('UC20 disabled room disappears from discovery and returns with its seat', async () => {
    const target = await room('Phòng tạm đóng');
    const id = target.id;
    const query = { q: 'tạm đóng' };
    await admin('adminPatchSpace', { id, body: { isActive: false } });
    assert.equal((await a('listSpaces', { query })).meta.total, 0);
    await a('getSpace', { id, status: 404, code: 'NOT_FOUND' });
    await a('createBooking', { body: target.key(6), status: 404, code: 'NOT_FOUND' });
    await admin('adminPatchSpace', { id, body: { isActive: true } });
    assert.equal((await a('listSpaces', { query })).meta.total, 1);
    assert.equal((await availability(a, target, target.key(6))).seatId, target.seat.id);
  });

  await t.test('UC21 full room is hidden only for the booked hour and returns on cancellation', async () => {
    const input = left.key(6);
    const { id } = await create(a, input);
    const query = { q: 'Đông', date: input.date, startLocal: '13:00', onlyAvailable: true };
    const visible = async options => (await b('listSpaces', { query: { ...query, ...options } })).data.map(s => s.id);
    assert.deepEqual(await visible(), []);
    assert.deepEqual(await visible({ startLocal: '14:00' }), [left.id]);
    const seat = await availability(b, left, input);
    assert.equal(seat.reason, 'BOOKED');
    assert.deepEqual(Object.keys(seat).sort(), ['available', 'deskCode', 'deskId', 'reason', 'seatCode', 'seatId']);
    await cancel(a, id);
    assert.deepEqual(await visible(), [left.id]);
  });

  await t.test('UC22 active maintenance protects slot and opening hours until released', async () => {
    const target = await room('Phòng bảo trì');
    const id = target.id;
    const { data: { block } } = await admin('createMaintenance', { body: maintenance(target.key(6)) });
    const error = { status: 409, code: 'RESOURCE_IN_USE' };
    const body = { slots: hours.slice(1) };
    await admin('adminPutSlots', { id, body, ...error });
    await admin('adminPatchSpace', { id, body: { opensAt: '14:00' }, ...error });
    assert.deepEqual((await admin('adminGetResources', { id })).data.slots, target.slots);
    await admin('releaseMaintenance', { id: block.id });
    const { data } = await admin('adminPutSlots', { id, body });
    assert.equal(data.slots.find(s => s.id === target.key(6).slotId).isActive, false);
    await a('createBooking', { body: target.key(6), status: 400, code: 'INVALID_SLOT' });
  });

  await t.test('UC23 at start time cancellation is closed but check-in remains possible', async () => {
    // Student A may already hold 13:00 after the maintenance race.
    const order = await create(b, right.key(0));
    await approve(order.id);
    setTime('13:00:00');
    await b('cancelMyBooking', { id: order.id, body: {}, status: 409, code: 'INVALID_STATE' });
    assert.equal(await state(order.id), 'CONFIRMED');
    const { data } = await admin('checkIn', { body: { code: order.code } });
    assert.equal(data.status, 'IN_USE');
  });

  await t.test('UC24 two check-outs record a single completion at the server time', async () => {
    const order = await create(b, left.key(0, 14));
    await approve(order.id);
    setTime('14:01:00');
    const body = { code: order.code };
    await admin('checkIn', { body });
    setTime('14:59:59');
    const results = await Promise.all([1, 2].map(() => admin('checkOut', { body, status: [200, 409] })));
    assert.deepEqual(results.map(r => r.data?.status ?? r.code).sort(), ['COMPLETED', 'INVALID_STATE']);
    const completed = (await b('getMyBooking', { id: order.id })).data;
    assert.equal(completed.status, 'COMPLETED');
    assert.equal(Date.parse(completed.checkedOutAt), Date.now());
  });
}
