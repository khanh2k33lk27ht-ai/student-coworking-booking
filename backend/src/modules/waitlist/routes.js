import { makeRouter } from '../../http/router.js';
import { created, ok } from '../../http/respond.js';
import * as service from './service.js';

const respond = action => async (req, res) =>
  ok(res, await service.respond(action, req.validated.path.id, req.user));

const paged = load => async (req, res) => {
  const { page, limit } = req.validated.query;
  const { items, ...meta } = await load(req.user, req.validated.query);
  return res.json({ data:items, meta:{ page, limit, ...meta } });
};

export default makeRouter('waitlist', {
  joinWaitlist: async (req, res) => created(res, await service.join(req.validated.body, req.user)),
  myWaitlists: paged(service.list),
  adminWaitlists: paged((actor, query) => service.list(actor, query, true)),
  cancelWaitlist: respond('CANCELLED'),
  acceptOffer: respond('ACCEPTED'),
  declineOffer: respond('DECLINED'),
  notifications: paged(service.notifications),
  readNotification: async (req, res) => ok(res, await service.read(req.user, req.validated.path.id)),
});
