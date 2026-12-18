import { Router } from 'express';
import { notImplemented } from '../../middleware/errors.js';
const router = Router();
router.post('/auth/register', notImplemented('auth'));
router.post('/auth/login', notImplemented('auth'));
router.post('/auth/logout', notImplemented('auth'));
export default router;
