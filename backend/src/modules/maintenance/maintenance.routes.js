import { Router } from 'express';
import { notImplemented } from '../../middleware/errors.js';
const router = Router();
router.get('/admin/maintenance', notImplemented('maintenance'));
router.get('/admin/maintenance/impact', notImplemented('maintenance'));
router.post('/admin/maintenance', notImplemented('maintenance'));
router.patch('/admin/maintenance/:id/release', notImplemented('maintenance'));
export default router;
