import { Router } from 'express';
import { notImplemented } from '../../middleware/errors.js';
const router = Router();
router.post('/bookings', notImplemented('booking'));
export default router;
