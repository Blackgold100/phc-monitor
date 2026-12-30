import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const derive = promisify(scrypt), OPTS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const sha = (s) => createHash('sha256').update(String(s)).digest('hex');
export const same = (a, b) => timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));
export const token = () => randomBytes(32).toString('base64url');
export async function hashPassword(pw) { const salt = randomBytes(16); return `${salt.toString('hex')}:${(await derive(pw, salt, 32, OPTS)).toString('hex')}`; }
const DUMMY = `${'0'.repeat(32)}:${'0'.repeat(64)}`;
export async function checkPassword(pw, stored) {
  const [salt, hash] = (stored ?? DUMMY).split(':');
  return timingSafeEqual(await derive(String(pw ?? '').slice(0, 200), Buffer.from(salt, 'hex'), 32, OPTS), Buffer.from(hash, 'hex'));
}
