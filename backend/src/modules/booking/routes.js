import { makeRouter } from '../../http/router.js';
import { created, ok } from '../../http/respond.js';
import { createBooking, extendReservation, rescheduleReservation } from './service.js';

export async function createBookingHandler(req, res) {
  return created(res, await createBooking(req.validated.body, req.user));
}

const modify = operation => async (req, res) =>
  ok(res, await operation(req.validated.path.id, req.validated.body, req.user));

export default makeRouter('booking', {
  createBooking: createBookingHandler,
  extendReservation: modify(extendReservation),
  rescheduleReservation: modify(rescheduleReservation),
});
