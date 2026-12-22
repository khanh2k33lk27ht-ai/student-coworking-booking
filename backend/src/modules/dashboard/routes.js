import { makeRouter } from '../../http/router.js';
import { ok } from '../../http/respond.js';
import { getStats } from './service.js';

export default makeRouter('dashboard', {
  getStats: async (req, res) => ok(res, await getStats(req.validated.query))
});
