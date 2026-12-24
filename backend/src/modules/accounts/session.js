import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { CONFIG } from '../../../../contracts/domain.js';
import { AppError } from '../../http/respond.js';

const lifetime = CONFIG.SESSION_HOURS * 3600;
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const header = encode({ alg: 'HS256', typ: 'JWT' });
export const expired = () => new AppError(401, 'SESSION_EXPIRED', 'Phiên đã hết hạn. Vui lòng đăng nhập lại.');

function sign(input) {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret.trim()) < 32)
    throw new Error('JWT_SECRET must contain at least 32 random bytes');
  return createHmac('sha256', secret).update(input).digest('base64url');
}

export function issueSession(user, now = Math.floor(Date.now() / 1000)) {
  const payload = encode({
    sub: String(user.id), ver: user.token_version, iat: now, exp: now + lifetime, jti: randomUUID(),
  });
  const input = header + '.' + payload;
  return input + '.' + sign(input);
}

export function readSession(cookie, now = Math.floor(Date.now() / 1000)) {
  const values = (cookie || '').split(';').map(v => v.trim()).filter(v => v.startsWith('session='));
  if (!values.length) throw new AppError(401, 'UNAUTHENTICATED', 'Vui lòng đăng nhập.');
  if (values.length !== 1 || values[0].length > 4096) throw expired();
  const [head, payload, signature, extra] = values[0].slice('session='.length).split('.');
  // Only accept the exact HS256 header emitted here. Never select the algorithm from user input.
  if (head !== header || !payload || extra !== undefined || !/^[A-Za-z0-9_-]{43}$/.test(signature || ''))
    throw expired();
  const expected = sign(head + '.' + payload);
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw expired();
  let claims;
  try { claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); }
  catch { throw expired(); }
  if (!claims || !/^[1-9]\d{0,9}$/.test(claims.sub) || Number(claims.sub) > 2147483647 ||
      !Number.isSafeInteger(claims.ver) || claims.ver < 0 || !Number.isSafeInteger(claims.iat) ||
      claims.iat > now || claims.exp !== claims.iat + lifetime || claims.exp <= now) throw expired();
  return { id: Number(claims.sub), version: claims.ver };
}

export function setSession(req, res, token) {
  const options = {
    httpOnly: true, sameSite: 'strict', path: '/',
    secure: req.secure || process.env.APP_ORIGIN?.startsWith('https://') === true,
  };
  if (token) res.cookie('session', token, { ...options, maxAge: lifetime * 1000 });
  else res.clearCookie('session', options);
}
