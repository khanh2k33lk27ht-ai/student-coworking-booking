import { Router } from 'express';
import { notImplemented } from '../../middleware/errors.js';
const router = Router();
router.post('/me/violations', notImplemented('violations'));
router.get('/admin/violations', notImplemented('violations'));
router.patch('/admin/violations/:id', notImplemented('violations'));
export default router;
