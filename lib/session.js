import { getJson, redis } from './redis.js';
import { sha } from './security.js';
export class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }
export const COOKIE = '__Host-phc';
export const cookieOf = (req) => (req.headers.cookie ?? '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
export async function whoami(req) {
  const t = cookieOf(req), s = t ? await getJson(`session:${sha(t)}`) : null;
  if (!s) return null;
  const raw = await redis('HGET', 'users', s.id), u = raw ? JSON.parse(raw) : null;
  return u && u.active && u.epoch === s.epoch ? u : null;
}
export function sameOrigin(req) {
  const o = req.headers.origin;
  if (o && new URL(o).host !== req.headers.host) throw new Fail(403, 'Request came from another site.');
}
