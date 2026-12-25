import { makeRouter } from '../../http/router.js';
import { created, ok } from '../../http/respond.js';
import { createBooking, getDailyQuota } from './service.js';

export async function createBookingHandler(req, res) {
  return created(res, await createBooking(req.validated.body, req.user));
}

export async function getMyBookingQuotaHandler(req, res) {
  return ok(res, await getDailyQuota({ date: req.validated.query.date }, req.user));
}

export default makeRouter('booking', { createBooking: createBookingHandler, getMyBookingQuota: getMyBookingQuotaHandler });
