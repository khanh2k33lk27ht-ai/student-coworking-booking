import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const params = { N: 2 ** 17, r: 8, p: 1, maxmem: 160 * 1024 * 1024 };
const prefix = 'scrypt$131072$8$1$';
const dummySalt = randomBytes(16);

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, 32, params);
  return prefix + salt.toString('hex') + '$' + key.toString('hex');
}

export async function matchesPassword(password, stored) {
  // Missing accounts and unsupported hashes take the same expensive path.
  const parts = stored?.startsWith(prefix) && stored.slice(prefix.length).match(/^([a-f0-9]{32})\$([a-f0-9]{64})$/);
  const salt = parts ? Buffer.from(parts[1], 'hex') : dummySalt;
  const key = await derive(password, salt, 32, params);
  return Boolean(parts) && timingSafeEqual(key, Buffer.from(parts[2], 'hex'));
}
