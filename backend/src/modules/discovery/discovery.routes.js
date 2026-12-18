import { Router } from 'express';
import { notImplemented } from '../../middleware/errors.js';
const router = Router();
router.get('/spaces', notImplemented('discovery'));
router.get('/spaces/:id', notImplemented('discovery'));
router.get('/spaces/:id/availability', notImplemented('discovery'));
export default router;
