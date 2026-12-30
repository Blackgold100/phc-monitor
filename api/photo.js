import { get, put } from '@vercel/blob';
import { Readable } from 'node:stream';
import { NotConfigured } from '../lib/redis.js';
import { Fail, sameOrigin, whoami } from '../lib/session.js';

const ID = /^[A-Z]{2}-R\d{1,2}-[A-Z0-9.-]{3,40}$/, MAX = 4 * 1024 * 1024;
async function body(req) {
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > MAX) throw new Fail(413, 'That photo is too large.'); parts.push(c); }
  if (n) return Buffer.concat(parts);
  return Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
}
export default async function handler(req, res) {
  try {
    const u = await whoami(req); if (!u) throw new Fail(401, 'Sign in again to continue.');
    const id = String(new URL(req.url, 'http://x').searchParams.get('id') ?? '');
    if (!ID.test(id) || id.includes('..')) throw new Fail(400, 'Unknown photo.');
    const path = `photos/${id}.jpg`;
    if (req.method === 'POST') {
      sameOrigin(req);
      const b = await body(req);
      if (b.length > MAX) throw new Fail(413, 'That photo is too large.');
      if (b[0] !== 0xff || b[1] !== 0xd8) throw new Fail(400, 'That is not a photo.');
      try { await put(path, b, { access: 'private', contentType: 'image/jpeg', addRandomSuffix: false }); }
      catch (e) { if (!/already exists/i.test(e.message)) throw e; } // a retry after a lost reply; evidence photos are never overwritten
      return res.status(200).json({ ok: true });
    }
    if (req.method !== 'GET') throw new Fail(405, 'Not allowed.');
    const r = await get(path, { access: 'private' });
    if (!r || r.statusCode !== 200) throw new Fail(404, 'That photo has not been uploaded yet.');
    res.setHeader('Content-Type', 'image/jpeg'); res.setHeader('Cache-Control', 'private, max-age=86400'); res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200); Readable.fromWeb(r.stream).on('error', () => res.destroy()).pipe(res);
  } catch (e) {
    if (e instanceof Fail) return res.status(e.status).json({ error: e.message });
    if (e instanceof NotConfigured || /token|store ?id|credential|No blob/i.test(e.message ?? '')) return res.status(503).json({ error: 'Photo storage is not connected. In Vercel, open Storage, create a private Blob store for this project, then redeploy.' });
    console.error(e); return res.status(500).json({ error: 'The photo could not be saved. It stays on this phone and will be tried again.' });
  }
}
