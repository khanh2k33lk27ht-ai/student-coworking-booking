import { Router } from 'express';
import { notImplemented } from '../../middleware/errors.js';
const router = Router();
router.get('/admin/stats', notImplemented('dashboard'));
export default router;
