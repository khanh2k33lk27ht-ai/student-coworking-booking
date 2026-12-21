import { makeRouter } from '../../http/router.js';
import { created } from '../../http/respond.js';
import { createBooking } from './service.js';

export async function createBookingHandler(req, res) {
  return created(res, await createBooking(req.validated.body, req.user));
}

export default makeRouter('booking', { createBooking: createBookingHandler });
