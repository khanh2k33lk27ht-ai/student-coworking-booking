import { Router } from 'express';
import { notImplemented } from '../../middleware/errors.js';
const router = Router();
router.post('/admin/check-in', notImplemented('check-in-out'));
router.post('/admin/check-out', notImplemented('check-in-out'));
export default router;
