import { ROLE } from '../../../../contracts/domain.js';
import { getPool, withTransaction } from '../../config/database.js';
import { AppError } from '../../http/respond.js';
import { hashPassword, matchesPassword } from './password.js';
import { expired, issueSession } from './session.js';

// Only these fields can appear in the User DTO.
const fields = 'id, email, full_name AS "fullName", role, is_active AS "isActive", created_at AS "createdAt"';
const invalidCredentials = () => new AppError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.');
const sessionArgs = actor => [actor.id, actor.tokenVersion];

function cleanName(name) {
  const value = name.trim();
  if (!value || value.includes('\0')) throw new AppError(400, 'INVALID_INPUT', 'Vui lòng nhập họ và tên hợp lệ.');
  return value;
}

async function currentUser(sql, actor, args = []) {
  const { rows: [row] } = await getPool().query(sql, [...sessionArgs(actor), ...args]);
  if (!row) throw expired();
  return row;
}

export async function register({ email, password, fullName }) {
  const name = cleanName(fullName);
  const hash = await hashPassword(password);
  const { rows: [user] } = await getPool().query(`
    INSERT INTO users(email, password_hash, full_name, role) VALUES ($1,$2,$3,$4)
    ON CONFLICT (email) DO NOTHING RETURNING ${fields}`, [email, hash, name, ROLE.STUDENT]);
  if (!user) throw new AppError(409, 'EMAIL_EXISTS', 'Email đã được đăng ký.');
  return user;
}

export async function login({ email, password }) {
  const { rows: [account] } = await getPool().query(
    'SELECT id, password_hash, token_version FROM users WHERE email=$1 AND is_active', [email]);
  if (!await matchesPassword(password, account?.password_hash)) throw invalidCredentials();
  // Recheck revocation after asynchronous password verification.
  const { rows: [user] } = await getPool().query(
    `SELECT ${fields} FROM users WHERE id=$1 AND token_version=$2 AND is_active`,
    [account.id, account.token_version]);
  if (!user) throw invalidCredentials();
  return { user, token: issueSession(account) };
}

const sessionWhere = 'WHERE id=$1 AND token_version=$2 AND is_active';
export function getMe(actor) {
  return currentUser(`SELECT ${fields} FROM users ${sessionWhere}`, actor);
}

export function patchMe(actor, { fullName }) {
  return currentUser(`UPDATE users SET full_name=$3 ${sessionWhere} RETURNING ${fields}`, actor, [cleanName(fullName)]);
}

export async function logout(actor) {
  await currentUser(`UPDATE users SET token_version=token_version+1 ${sessionWhere} RETURNING id`, actor);
}

export async function changePassword(actor, { currentPassword, newPassword }) {
  const account = await currentUser(`SELECT password_hash FROM users ${sessionWhere}`, actor);
  if (!await matchesPassword(currentPassword, account.password_hash))
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Mật khẩu hiện tại không đúng.');
  const hash = await hashPassword(newPassword);
  await currentUser(`UPDATE users SET password_hash=$3, token_version=token_version+1
    ${sessionWhere} RETURNING id`, actor, [hash]);
}

export async function adminListUsers({ page, limit, q = '', role, isActive }) {
  if (q.includes('\0')) throw new AppError(400, 'INVALID_INPUT', 'Từ khóa không hợp lệ.');
  // Count and page share a snapshot, even for an empty page. Treat % and _ as literal text.
  const { rows: [result] } = await getPool().query(`
    WITH matched AS (
      SELECT ${fields} FROM users
      WHERE ($1::text IS NULL OR role=$1) AND ($2::boolean IS NULL OR is_active=$2)
        AND (strpos(lower(email), lower($3))>0 OR strpos(lower(full_name), lower($3))>0)
    ), items AS (SELECT * FROM matched ORDER BY id LIMIT $4 OFFSET $5)
    SELECT (SELECT count(*)::int FROM matched) AS total,
           COALESCE(json_agg(items ORDER BY id), '[]'::json) AS users FROM items`,
  [role, isActive, q.trim(), limit, (page - 1) * limit]);
  const users = result.users.map(user => ({ ...user, createdAt: new Date(user.createdAt).toISOString() }));
  return { users, meta: { page, limit, total: result.total } };
}

export function adminSetUserStatus(actor, id, { isActive }) {
  return withTransaction(async tx => {
    // Lock target and all active admins in a single deterministic order, including self-locks.
    const { rows } = await tx.query(`
      SELECT id, role, is_active, token_version FROM users
      WHERE id=$1 OR (role=$2 AND is_active) ORDER BY id FOR UPDATE`, [id, ROLE.ADMIN]);
    const admins = rows.filter(row => row.role === ROLE.ADMIN && row.is_active);
    if (!admins.some(row => row.id === actor.id && row.token_version === actor.tokenVersion)) throw expired();
    const target = rows.find(row => row.id === id);
    if (!target) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tài khoản.');
    if (!isActive && target.is_active && target.role === ROLE.ADMIN && admins.length === 1)
      throw new AppError(409, 'LAST_ACTIVE_ADMIN', 'Cần giữ ít nhất một quản trị viên đang hoạt động.');
    const { rows: [user] } = await tx.query(`
      UPDATE users SET is_active=$2,
        token_version=token_version + CASE WHEN is_active AND NOT $2 THEN 1 ELSE 0 END
      WHERE id=$1 RETURNING ${fields}`, [id, isActive]);
    return user;
  });
}
