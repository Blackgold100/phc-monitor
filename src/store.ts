import { useSyncExternalStore } from 'react';
import { startVisit } from '../shared/core.js';
import { kv, pics, wipe } from './db';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Visit { rev: number; meta: any; data: any }
export interface State {
  phase: 'loading' | 'setup' | 'signin' | 'ready' | 'error'; me: any; SITES: any[]; SECTIONS: [number, string, number][]; settings: any; visits: Record<string, Visit>; users: any[]; log: any[];
  outbox: any[]; photosWaiting: number; online: boolean; syncing: boolean; synced: string; problem: string; rejected: string[];
}
let S: State = { phase: 'loading', me: null, SITES: [], SECTIONS: [], settings: null, visits: {}, users: [], log: [], outbox: [], photosWaiting: 0, online: navigator.onLine, syncing: false, synced: '', problem: '', rejected: [] };
let base: Record<string, Visit> = {}; // visits as the server last sent them
const subs = new Set<() => void>();
const put = (p: Partial<State>) => { S = { ...S, ...p }; subs.forEach((f) => f()); };
export const useStore = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => S);
export const getState = () => S;

export class ApiError extends Error { constructor(public status: number, m: string) { super(m); } }
export async function api(action: string, body: any = {}): Promise<any> {
  let r: Response;
  try { r = await fetch('/api/app', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, action }), signal: AbortSignal.timeout(45000) }); } catch { throw new ApiError(0, 'No connection.'); }
  const d = await r.json().catch(() => null);
  if (!r.ok || !d) throw new ApiError(r.status, d?.error ?? 'The server did not answer properly. Try again.');
  return d;
}

export const latest = (site: string, visits = S.visits) => Object.keys(visits).filter((k) => k.startsWith(`${site}:`)).map((k) => Number(k.split(':R')[1])).sort((a, b) => b - a)[0] ?? 0;

function overlay(from: Record<string, Visit>, ops: any[]) {
  const v = { ...from };
  for (const o of ops) {
    const key = `${o.site}:${o.round}`;
    if (o.op === 'start' && !v[key]) {
      const n = Number(o.round.slice(1)), prev = v[`${o.site}:R${n - 1}`]; if (!prev) continue;
      v[key] = { rev: 0, meta: { status: 'draft', by: S.me?.name, at: new Date(o.t).toISOString(), note: '' }, data: startVisit(prev.data, `R${n - 1}`, o.date) };
    } else if (o.op === 'set' && v[key]) {
      const d = v[key].data, g = o.field[0], k = o.field.slice(2), val = { ...o.val, by: S.me?.name, t: o.t };
      v[key] = { ...v[key], data: o.field === 'h' ? { ...d, h: val } : { ...d, [g]: { ...d[g], [k]: val } } };
    } else if (o.op === 'submit' && v[key]) v[key] = { ...v[key], meta: { ...v[key].meta, status: 'submitted' } };
  }
  return v;
}
const save = () => kv.set('cache', { me: S.me, SITES: S.SITES, SECTIONS: S.SECTIONS, settings: S.settings, base, users: S.users, log: S.log, synced: S.synced });
const saveOut = () => kv.set('outbox', S.outbox).catch(() => put({ problem: 'This phone is out of storage. Your last entry may not be kept if you close the app.' }));

function absorb(d: any) {
  const next: Record<string, Visit> = {};
  for (const [k, v] of Object.entries<any>(d.visits)) next[k] = v.data ? v : { ...v, data: base[k].data };
  base = next;
  put({ me: d.me, settings: d.settings, users: d.users ?? [], log: d.log ?? [], synced: d.now, visits: overlay(base, S.outbox) });
  return save();
}
const have = () => Object.fromEntries(Object.entries(base).map(([k, v]) => [k, v.rev]));
export async function admin(action: string, body: any = {}) { const d = await api(action, { ...body, have: have() }); await absorb(d); }

let again = false;
export async function sync(): Promise<void> {
  if (S.phase !== 'ready') return;
  if (S.syncing) { again = true; return; }
  put({ syncing: true });
  try {
    if (!S.SITES.length) { const d = await api('sites'); put({ SITES: d.SITES, SECTIONS: d.SECTIONS }); }
    const batch = S.outbox.slice(0, 200), d = await api('sync', { ops: batch, have: have() });
    const done = new Set(d.results.map((r: any) => r.id)), bad = d.results.filter((r: any) => !r.ok).map((r: any) => r.error);
    put({ outbox: S.outbox.filter((o) => !done.has(o.id)), online: true, problem: '', ...(bad.length ? { rejected: [...S.rejected, ...bad].slice(-20) } : {}) });
    await saveOut(); await absorb(d);
    if (S.outbox.length) again = true;
    await sendPhotos();
  } catch (e) {
    const x = e as ApiError;
    if (x.status === 401) put({ phase: 'signin' });
    else put({ online: x.status !== 0, problem: x.status === 0 || !x.status ? '' : x.message });
  }
  put({ syncing: false });
  if (again && S.phase === 'ready' && S.online) { again = false; void sync(); }
}
async function sendPhotos() {
  for (const p of (await pics.all()).filter((x) => !x.sent)) {
    const r = await fetch(`/api/photo?id=${encodeURIComponent(p.id)}`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: p.blob, signal: AbortSignal.timeout(90000) }).catch(() => null);
    if (!r) { put({ online: false }); break; }
    if (!r.ok) { const d = await r.json().catch(() => null); put({ problem: d?.error ?? 'A photo could not be sent yet.' }); if (r.status === 401) put({ phase: 'signin' }); break; }
    await pics.put({ ...p, sent: true }); await countPhotos();
  }
  await countPhotos();
}
export const countPhotos = async () => put({ photosWaiting: (await pics.all()).filter((x) => !x.sent).length });

let timer = 0;
export function queue(o: any) {
  const op = { ...o, id: crypto.randomUUID(), t: Date.now() };
  // Keep only the newest edit of a field, so a day of offline work stays small. Edits already being sent are left alone.
  const keep = o.op === 'set' && !S.syncing ? S.outbox.filter((x) => !(x.op === 'set' && x.site === o.site && x.round === o.round && x.field === o.field)) : S.outbox;
  const outbox = [...keep, op];
  put({ outbox, visits: overlay(S.visits, [op]) }); void saveOut();
  clearTimeout(timer); timer = window.setTimeout(sync, o.op === 'set' ? 1500 : 0);
}
export const clearRejected = () => put({ rejected: [] });

export async function boot() {
  try {
    const [c, out] = await Promise.all([kv.get<any>('cache'), kv.get<any[]>('outbox')]);
    if (c?.me && c.SITES?.length) { base = c.base; S = { ...S, me: c.me }; put({ phase: 'ready', SITES: c.SITES, SECTIONS: c.SECTIONS, settings: c.settings, users: c.users, log: c.log, synced: c.synced, outbox: out ?? [], visits: overlay(base, out ?? []) }); await countPhotos(); void sync(); return; }
  } catch { /* private browsing: carry on online */ }
  try { const s = await api('status'); if (s.signedIn) await enter(); else put({ phase: s.ready ? 'signin' : 'setup' }); }
  catch (e) { put({ phase: 'error', problem: (e as ApiError).status === 0 ? 'This phone needs a connection the first time you open the app.' : (e as Error).message }); }
}
export async function enter() {
  const prev = S.me, d = await api('sync', { ops: [], have: {} });
  if (prev && prev.id !== d.me.id && (S.outbox.length || S.photosWaiting)) { await api('logout'); throw new Error(`This phone still holds unsent work by ${prev.name}. ${prev.name} should sign in first so it can be sent.`); }
  const s = await api('sites'); base = {}; put({ SITES: s.SITES, SECTIONS: s.SECTIONS, me: d.me }); await absorb(d); put({ phase: 'ready', problem: '' }); void navigator.storage?.persist?.(); void sync();
}
export async function signOut() {
  await api('logout'); await wipe(); base = {};
  put({ phase: 'signin', me: null, visits: {}, SITES: [], users: [], log: [], outbox: [], photosWaiting: 0, rejected: [], problem: '' });
}
addEventListener('online', () => { put({ online: true }); void sync(); });
addEventListener('offline', () => put({ online: false }));
document.addEventListener('visibilitychange', () => { if (!document.hidden) void sync(); });
setInterval(() => { if (!document.hidden && navigator.onLine) void sync(); }, 45000);
