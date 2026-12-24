import { afterRelease } from '../waitlist/service.js';
import { makeRouter } from '../../http/router.js';
import { created, list, ok } from '../../http/respond.js';
import * as accounts from './service.js';
import { setSession } from './session.js';

export default makeRouter('accounts', {
  async register(req, res) {
    return created(res, await accounts.register(req.validated.body));
  },
  async login(req, res) {
    const { user, token } = await accounts.login(req.validated.body);
    res.set('Cache-Control', 'no-store');
    setSession(req, res, token);
    return ok(res, user);
  },
  async logout(req, res) {
    await accounts.logout(req.user);
    setSession(req, res, null);
    return ok(res, { ok: true });
  },
  async getMe(req, res) {
    return ok(res, await accounts.getMe(req.user));
  },
  async patchMe(req, res) {
    return ok(res, await accounts.patchMe(req.user, req.validated.body));
  },
  async changePassword(req, res) {
    await accounts.changePassword(req.user, req.validated.body);
    setSession(req, res, null);
    return ok(res, { ok: true });
  },
  async adminListUsers(req, res) {
    const { users, meta } = await accounts.adminListUsers(req.validated.query);
    return list(res, users, meta);
  },
  async adminSetUserStatus(req, res) {
    const user = await accounts.adminSetUserStatus(req.user, req.validated.path.id, req.validated.body);
    await afterRelease();
    if (user.id === req.user.id && !user.isActive) setSession(req, res, null);
    return ok(res, user);
  },
});
