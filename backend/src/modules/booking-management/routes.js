import { makeRouter } from '../../http/router.js';
import { ok, list } from '../../http/respond.js';
import { bookingManagementService } from './service.js';

const getActor = (req) => req.user || req.actor;

const handlers = {
  async listMyBookings(req, res) {
    const { items, meta } = await bookingManagementService.listMyBookings(
      req.validated.query,
      getActor(req)
    );
    return list(res, items, meta);
  },

  async getMyBooking(req, res) {
    const booking = await bookingManagementService.getMyBooking(
      req.validated.path.id,
      getActor(req)
    );
    return ok(res, booking);
  },

  async cancelMyBooking(req, res) {
    const booking = await bookingManagementService.cancelMyBooking(
      req.validated.path.id,
      req.validated.body?.reason,
      getActor(req)
    );
    return ok(res, booking);
  },

  async adminListBookings(req, res) {
    const { items, meta } = await bookingManagementService.adminListBookings(
      req.validated.query
    );
    return list(res, items, meta);
  },

  async approveBooking(req, res) {
    const booking = await bookingManagementService.approveBooking(
      req.validated.path.id,
      getActor(req)
    );
    return ok(res, booking);
  },

  async rejectBooking(req, res) {
    const booking = await bookingManagementService.rejectBooking(
      req.validated.path.id,
      req.validated.body.reason,
      getActor(req)
    );
    return ok(res, booking);
  },
};

export default makeRouter('booking-management', handlers);