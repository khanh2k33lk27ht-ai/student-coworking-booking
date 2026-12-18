import { Router } from 'express';
import { notImplemented } from '../../middleware/errors.js';
const router = Router();
router.get('/me', notImplemented('users'));
router.patch('/me', notImplemented('users'));
router.patch('/me/password', notImplemented('users'));
router.get('/admin/users', notImplemented('users'));
router.patch('/admin/users/:id/status', notImplemented('users'));
export default router;
