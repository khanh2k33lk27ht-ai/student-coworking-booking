import { getPool } from '../config/database.js';
import { AppError } from '../http/respond.js';
import { expired, readSession } from '../modules/accounts/session.js';

export async function requireAuth(req, res, next) {
  res.set('Cache-Control', 'no-store');
  try {
    const session = readSession(req.headers.cookie);
    const { rows: [row] } = await getPool().query(
      'SELECT id, role, is_active, token_version FROM users WHERE id=$1', [session.id]);
    if (!row) throw expired();
    if (!row.is_active) throw new AppError(401, 'ACCOUNT_DISABLED', 'Tài khoản đã bị khóa.');
    if (row.token_version !== session.version) throw expired();
    req.user = { id: row.id, role: row.role, isActive: true, tokenVersion: row.token_version };
    next();
  } catch (error) {
    if (error instanceof AppError && error.status === 401)
      return res.status(401).json({ code: error.code, message: error.message });
    next(error);
  }
}

export const requireRoles = roles => (req, res, next) => {
  if (!req.user?.isActive) return next(new AppError(401, 'UNAUTHENTICATED', 'Cần đăng nhập.'));
  if (!roles.includes(req.user.role)) return next(new AppError(403, 'FORBIDDEN', 'Không có quyền.'));
  next();
};
