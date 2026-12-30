// Minimal client for the Upstash Redis REST API.
export class NotConfigured extends Error {}
export async function redis(...cmd) {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new NotConfigured();
  const r = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(cmd), signal: AbortSignal.timeout(8000) });
  const d = await r.json();
  if (!r.ok || d.error) throw new Error(`Redis: ${d.error ?? r.status}`);
  return d.result;
}
export const getJson = async (k) => { const v = await redis('GET', k); return v ? JSON.parse(v) : null; };
export const setJson = (k, v, ...opts) => redis('SET', k, JSON.stringify(v), ...opts);
