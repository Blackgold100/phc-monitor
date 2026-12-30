import { randomUUID } from 'node:crypto';
import { NotConfigured, redis, setJson } from '../lib/redis.js';
import { checkPassword, hashPassword, same, sha, token } from '../lib/security.js';
import { COOKIE, Fail, cookieOf, sameOrigin, whoami } from '../lib/session.js';
import { DEFAULT_PLAN, LADDER, kindOf, problems, startVisit } from '../shared/core.js';
import { SECTIONS, SITES } from '../data/sites.js';
import R1 from '../data/r1.js';

const DAYS = 30, site = (id) => { const s = SITES.find((x) => x.id === id); if (!s) throw new Fail(400, 'Unknown site.'); return s; };
const roundNo = (r) => { const m = /^R([1-9]\d?)$/.exec(String(r)); if (!m) throw new Fail(400, 'Unknown round.'); return Number(m[1]); };
const text = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const name = (v, what) => { const s = text(v, 80); if (!s) throw new Fail(400, `Enter ${what}.`); return s; };
const username = (v) => { const s = text(v, 40).toLowerCase(); if (!/^[a-z0-9._-]{3,40}$/.test(s)) throw new Fail(400, 'Use 3 to 40 letters, numbers, dots or dashes for the username.'); return s; };
const password = (v) => { const s = String(v ?? ''); if (s.length < 8 || s.length > 200) throw new Fail(400, 'Use a password of at least 8 characters.'); return s; };
const pick = (v, list) => (list.includes(v) ? v : '');
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
const date = (v) => (isDate(String(v)) ? String(v) : '');
const count = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e6 ? v : null);
const log = async (u, what, where = '') => { await redis('LPUSH', 'log', JSON.stringify({ at: new Date().toISOString(), by: u.name, what, where })); await redis('LTRIM', 'log', 0, 1999); };
const users = async () => { const a = await redis('HVALS', 'users'); return a.map((x) => JSON.parse(x)); };
const settings = async () => { const s = await redis('GET', 'settings'); return s ? JSON.parse(s) : { plan: DEFAULT_PLAN, map: {} }; };
const metaOf = async (key) => { const m = await redis('HGET', 'visits', key); return m ? JSON.parse(m) : null; };
const setMeta = (key, m) => redis('HSET', 'visits', key, JSON.stringify(m));
const bump = (key) => redis('HINCRBY', 'revs', key, 1);

const toFields = (d) => Object.entries(d).flatMap(([g, m]) => (g === 'h' ? [['h', m]] : Object.entries(m).map(([k, v]) => [`${g}:${k}`, v])));
async function read(key) {
  const a = await redis('HGETALL', `visit:${key}`), d = { h: {}, l: {}, p: {}, s: {}, x: {} };
  const pairs = Array.isArray(a) ? a.flatMap((f, i) => (i % 2 ? [] : [[f, a[i + 1]]])) : Object.entries(a ?? {});
  for (const [f, v] of pairs) { const val = typeof v === 'string' ? JSON.parse(v) : v; if (f === 'h') d.h = val; else d[f[0]][f.slice(2)] = val; }
  return d;
}
const write = (key, fields) => redis('HSET', `visit:${key}`, ...fields.flatMap(([f, v]) => [f, JSON.stringify(v)]));

const photo = (p) => ({ id: text(p?.id, 60), at: text(p?.at, 30), lat: Number.isFinite(p?.lat) ? p.lat : null, lng: Number.isFinite(p?.lng) ? p.lng : null, acc: count(p?.acc), src: pick(p?.src, ['phone', 'photo', '']) });
const photos = (a) => (Array.isArray(a) ? a.slice(0, 40).map(photo).filter((p) => /^[A-Z]{2}-R\d+-[A-Z0-9.-]{3,40}$/.test(p.id)) : []);
function clean(s, field, v) {
  if (v === null || typeof v !== 'object') throw new Fail(400, 'Unreadable entry.');
  const [g, k] = field === 'h' ? ['h'] : [field[0], field.slice(2)];
  if (g === 'h') return { date: date(v.date), inspectors: text(v.inspectors, 300), contractor: text(v.contractor, 300), lead: text(v.lead, 300), state: text(v.state, 300), access: text(v.access, 500), handover: pick(v.handover, ['Y', 'N']) };
  if (field[1] !== ':') throw new Fail(400, 'Unknown field.');
  if (g === 'l') {
    const line = s.lines.find((x) => x.ref === k); if (!line) throw new Fail(400, 'Unknown line.');
    const ok = line.bin ? [0, 100] : LADDER;
    return { found: count(v.found), status: ok.includes(v.status) ? v.status : null, grade: pick(v.grade, ['A', 'B', 'C']), conf: pick(v.conf, ['C', 'V', 'X']), cleared: pick(v.cleared, ['Y', 'N']), photoIds: text(v.photoIds, 500), remark: text(v.remark, 1500), photos: photos(v.photos) };
  }
  if (g === 'p') { if (!s.holds.some(([n]) => n === k)) throw new Fail(400, 'Unknown hold point.'); return { notice: pick(v.notice, ['Y', 'N']), noticeDate: date(v.noticeDate), inspected: pick(v.inspected, ['Y', 'N']), inspector: text(v.inspector), date: date(v.date), sample: pick(v.sample, ['Y', 'N']), result: text(v.result, 1000) }; }
  if (!/^[a-z0-9-]{3,40}$/.test(k)) throw new Fail(400, 'Unknown entry.');
  const base = { no: count(v.no) ?? 0, photoIds: text(v.photoIds, 500), photos: photos(v.photos), ...(v.deleted ? { deleted: true } : {}) };
  if (g === 's') return { ...base, sec: text(v.sec, 3), ref: text(v.ref, 6), loc: text(v.loc, 300), defect: text(v.defect, 1000), grade: pick(v.grade, ['B', 'C']), raised: date(v.raised), due: date(v.due), owner: text(v.owner, 120), cleared: v.cleared === 'Y' ? 'Y' : 'N', clearedDate: date(v.clearedDate), verifiedBy: text(v.verifiedBy, 120) };
  if (g === 'x') return { ...base, desc: text(v.desc, 1000), loc: text(v.loc, 300), size: text(v.size, 200), remark: text(v.remark, 1000) };
  throw new Fail(400, 'Unknown field.');
}

const latestRound = async (id) => { const all = await redis('HKEYS', 'visits'); return Math.max(0, ...all.filter((k) => k.startsWith(`${id}:`)).map((k) => roundNo(k.split(':')[1]))); };
const adminOnly = (u) => { if (u.role !== 'admin') throw new Fail(403, 'Only an admin can do that.'); };

const ops = {
  async start(u, o) {
    const s = site(o.site), n = roundNo(o.round), key = `${s.id}:R${n}`;
    if (await metaOf(key)) return;
    const last = await latestRound(s.id);
    if (n !== last + 1) throw new Fail(409, `${s.name} is on round ${last}, so round ${n} cannot start.`);
    const prev = await metaOf(`${s.id}:R${last}`);
    if (prev.status !== 'approved') throw new Fail(409, `Round ${last} at ${s.name} must be approved before round ${n} starts.`);
    const d = date(o.date); if (!d) throw new Fail(400, 'Enter the visit date.');
    const claimed = await redis('HSETNX', 'visits', key, JSON.stringify({ status: 'draft', by: u.name, at: new Date().toISOString(), note: '' }));
    if (!claimed) return;
    await write(key, toFields(startVisit(await read(`${s.id}:R${last}`), `R${last}`, d)));
    await bump(key); await log(u, `Started round ${n}`, s.name);
  },
  async set(u, o) {
    const s = site(o.site), key = `${s.id}:R${roundNo(o.round)}`, m = await metaOf(key);
    if (!m) throw new Fail(409, 'That visit has not been started.');
    if (m.status === 'approved') throw new Fail(409, `${s.name} ${o.round} is approved and locked. Your change to ${o.field} was not saved.`);
    if (m.status === 'submitted' && u.role !== 'admin') throw new Fail(409, `${s.name} ${o.round} is with the reviewer. Your change to ${o.field} was not saved.`);
    const field = String(o.field), v = clean(s, field, o.val), t = Math.min(Number(o.t) || 0, Date.now() + 60000);
    const raw = await redis('HGET', `visit:${key}`, field), old = raw ? JSON.parse(raw) : null;
    if (old && old.t >= t) return;
    await write(key, [[field, { ...v, by: u.name, t }]]); await bump(key);
    if (m.status === 'submitted') await log(u, `Corrected ${field.replace(/^l:/, 'line ').replace(/^p:/, 'hold point ').replace(/^s:.*/, 'a snag').replace(/^x:.*/, 'a not-in-scope item').replace(/^h$/, 'visit details')} during review`, `${s.name} ${o.round}`);
  },
  async submit(u, o) {
    const s = site(o.site), n = roundNo(o.round), key = `${s.id}:R${n}`, m = await metaOf(key);
    if (!m || m.status === 'approved') throw new Fail(409, 'That visit cannot be submitted.');
    if (m.status === 'submitted') return;
    const bad = problems(s, await read(key), n > 1 ? await read(`${s.id}:R${n - 1}`) : null);
    if (bad.length) throw new Fail(400, `${s.name} ${o.round} was not submitted: ${bad[0].text}${bad.length > 1 ? ` (${bad.length - 1} more)` : ''}`);
    await setMeta(key, { ...m, status: 'submitted', submittedBy: u.name, submittedAt: new Date().toISOString(), note: '' }); await bump(key); await log(u, 'Submitted for review', `${s.name} ${o.round}`);
  },
  async review(u, o) {
    adminOnly(u);
    const s = site(o.site), n = roundNo(o.round), key = `${s.id}:R${n}`, m = await metaOf(key), to = o.to, note = text(o.note, 1000);
    if (!m) throw new Fail(404, 'No such visit.');
    if (to === 'approved') {
      if (m.status !== 'submitted') throw new Fail(409, 'Only a submitted visit can be approved.');
      const bad = problems(s, await read(key), n > 1 ? await read(`${s.id}:R${n - 1}`) : null);
      if (bad.length) throw new Fail(400, `Not approved yet: ${bad[0].text}`);
    } else if (to === 'returned') { if (m.status !== 'submitted') throw new Fail(409, 'Only a submitted visit can be returned.'); if (!note) throw new Fail(400, 'Say what the team should correct.'); }
    else if (to === 'reopened') { if (m.status !== 'approved') throw new Fail(409, 'Only an approved visit can be reopened.'); if (!note) throw new Fail(400, 'Say why it is being reopened.'); if ((await latestRound(s.id)) !== n) throw new Fail(409, 'A later round has started, so this one stays locked.'); }
    else throw new Fail(400, 'Unknown decision.');
    await setMeta(key, { ...m, status: to === 'approved' ? 'approved' : 'draft', reviewedBy: u.name, reviewedAt: new Date().toISOString(), note });
    await bump(key); await log(u, `${{ approved: 'Approved', returned: 'Returned for correction', reopened: 'Reopened' }[to]}${note ? `: ${note}` : ''}`, `${s.name} ${o.round}`);
  },
  async discard(u, o) {
    adminOnly(u);
    const s = site(o.site), n = roundNo(o.round), key = `${s.id}:R${n}`, m = await metaOf(key);
    if (!m) return; if (n === 1 || m.status !== 'draft') throw new Fail(409, 'Only an unsubmitted visit can be discarded.');
    await redis('HDEL', 'visits', key); await redis('DEL', `visit:${key}`); await bump(key); await log(u, 'Discarded the visit', `${s.name} ${o.round}`);
  },
};

async function state(u, have = {}) {
  const [metaRaw, revRaw, st, all] = await Promise.all([redis('HGETALL', 'visits'), redis('HGETALL', 'revs'), settings(), users()]);
  const obj = (a) => (Array.isArray(a) ? Object.fromEntries(a.flatMap((x, i) => (i % 2 ? [] : [[x, a[i + 1]]]))) : a ?? {});
  const metas = obj(metaRaw), revs = obj(revRaw), visits = {};
  await Promise.all(Object.entries(metas).map(async ([k, m]) => { const rev = Number(revs[k]) || 0; visits[k] = { rev, meta: typeof m === 'string' ? JSON.parse(m) : m, ...(have[k] === rev ? {} : { data: await read(k) }) }; }));
  const pub = (x) => ({ id: x.id, name: x.name, username: x.username, role: x.role, active: x.active });
  return { me: pub(u), settings: st, visits, now: new Date().toISOString(), ...(u.role === 'admin' ? { users: all.map(pub), log: (await redis('LRANGE', 'log', 0, 199)).map((x) => JSON.parse(x)) } : {}) };
}

async function limit(req, extra = '') {
  const ip = String(req.headers['x-real-ip'] ?? req.headers['x-forwarded-for'] ?? 'unknown').split(',')[0].trim(), key = `tries:${sha(ip + extra)}`, n = await redis('INCR', key);
  if (n === 1) await redis('EXPIRE', key, 900);
  if (n > 10) throw new Fail(429, 'Too many attempts. Wait 15 minutes, then try again.');
  return key;
}
async function signIn(res, u) {
  const t = token(); await setJson(`session:${sha(t)}`, { id: u.id, epoch: u.epoch }, 'EX', DAYS * 86400);
  res.setHeader('Set-Cookie', `${COOKIE}=${t}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${DAYS * 86400}`);
}
const saveUser = (u) => redis('HSET', 'users', u.id, JSON.stringify(u));

const open = {
  async status(req) { const u = await whoami(req); return { ready: Boolean(await redis('EXISTS', 'users')), signedIn: Boolean(u) }; },
  async setup(req, res, b) {
    await limit(req);
    if ((process.env.SETUP_CODE ?? '').length < 12) throw new Fail(503, 'SETUP_CODE is missing or shorter than 12 characters. Set it in Vercel, then redeploy.');
    if (!same(process.env.SETUP_CODE, b.code ?? '')) throw new Fail(401, 'That setup code is not right.');
    const u = { id: randomUUID(), name: name(b.name, 'your name'), username: username(b.username), role: 'admin', active: true, epoch: 1, hash: await hashPassword(password(b.password)) };
    if (await redis('EXISTS', 'users') || (await redis('SET', 'setup', '1', 'NX')) !== 'OK') throw new Fail(409, 'This app is already set up. Sign in instead.');
    try {
      for (const s of SITES) { const k = `${s.id}:R1`; await write(k, toFields(R1[s.id])); await setMeta(k, { status: 'approved', by: 'Round 1 workbook', at: R1[s.id].h.date, reviewedBy: 'Imported', note: '' }); await bump(k); }
      await setJson('settings', { plan: DEFAULT_PLAN, map: {} }); await saveUser(u);
    } catch (e) { await redis('DEL', 'setup'); throw e; }
    await log(u, 'Set up the app and imported round 1 for all eight sites'); await signIn(res, u); return {};
  },
  async login(req, res, b) {
    const un = text(b.username, 40).toLowerCase(), key = await limit(req, un), u = (await users()).find((x) => x.username === un);
    if (!(await checkPassword(b.password, u?.hash)) || !u?.active) throw new Fail(401, 'That username and password do not match an active account.');
    await redis('DEL', key); await signIn(res, u); return {};
  },
};

const guarded = {
  async sync(u, b) {
    const results = [];
    for (const o of Array.isArray(b.ops) ? b.ops.slice(0, 400) : []) {
      try { if (!Object.hasOwn(ops, o.op)) throw new Fail(400, 'Unknown action.'); await ops[o.op](u, o); results.push({ id: o.id, ok: true }); }
      catch (e) { if (!(e instanceof Fail)) throw e; results.push({ id: o.id, ok: false, error: e.message }); }
    }
    return { results, ...(await state(u, b.have ?? {})) };
  },
  async sites() { return { SITES, SECTIONS }; },
  async addUser(u, b) {
    adminOnly(u); const un = username(b.username);
    if ((await users()).some((x) => x.username === un)) throw new Fail(400, 'That username is taken.');
    const n = { id: randomUUID(), name: name(b.name, 'their name'), username: un, role: b.role === 'admin' ? 'admin' : 'officer', active: true, epoch: 1, hash: await hashPassword(password(b.password)) };
    await saveUser(n); await log(u, `Added ${n.name} as ${n.role === 'admin' ? 'an admin' : 'a field officer'}`); return state(u, b.have);
  },
  async updateUser(u, b) {
    adminOnly(u); const x = (await users()).find((y) => y.id === b.id); if (!x) throw new Fail(404, 'No such person.');
    if (x.id === u.id && (b.active === false || b.role === 'officer')) throw new Fail(400, 'You cannot remove your own admin access.');
    if (typeof b.active === 'boolean') { x.active = b.active; x.epoch++; await log(u, `${b.active ? 'Restored' : 'Removed'} access for ${x.name}`); }
    if (['admin', 'officer'].includes(b.role)) { x.role = b.role; await log(u, `Made ${x.name} ${b.role === 'admin' ? 'an admin' : 'a field officer'}`); }
    if (b.password) { x.hash = await hashPassword(password(b.password)); x.epoch++; await log(u, `Reset the password for ${x.name}`); }
    await saveUser(x); return state(u, b.have);
  },
  async changePassword(u, b, req, res) {
    await limit(req, u.id); if (!(await checkPassword(b.current, u.hash))) throw new Fail(400, 'The current password is not right.');
    u.hash = await hashPassword(password(b.next)); u.epoch++; await saveUser(u); await signIn(res, u); return state(u, b.have);
  },
  async saveSettings(u, b) {
    adminOnly(u); const plan = {}, map = {};
    for (const [id, d] of Object.entries(DEFAULT_PLAN)) {
      const p = b.settings?.plan?.[id] ?? d, start = date(p.start), end = date(p.end);
      if (!start || !end || end < start) throw new Fail(400, `Check the dates for milestone ${id.slice(1)}: the end must not be before the start.`);
      plan[id] = { name: text(p.name, 60) || d.name, start, end, weight: d.weight };
    }
    const kinds = new Set(SITES.flatMap((s) => s.lines.map(kindOf)));
    for (const [k, v] of Object.entries(b.settings?.map ?? {})) if (kinds.has(k) && DEFAULT_PLAN[v]) map[k] = v;
    await setJson('settings', { plan, map }); await log(u, 'Changed the milestone plan'); return state(u, b.have);
  },
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== 'POST') throw new Fail(405, 'Use POST.');
    if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) throw new Fail(415, 'Send JSON.');
    sameOrigin(req);
    const b = req.body ?? {}, a = String(b.action);
    if (Object.hasOwn(open, a)) return res.status(200).json(await open[a](req, res, b));
    if (a === 'logout') { const t = cookieOf(req); if (t) await redis('DEL', `session:${sha(t)}`); res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`); return res.status(200).json({}); }
    if (!Object.hasOwn(guarded, a)) throw new Fail(404, 'Unknown action.');
    const u = await whoami(req); if (!u) throw new Fail(401, 'Sign in again to continue.');
    return res.status(200).json(await guarded[a](u, b, req, res));
  } catch (e) {
    if (e instanceof Fail) return res.status(e.status).json({ error: e.message });
    if (e instanceof NotConfigured) return res.status(503).json({ error: 'The database is not connected. In Vercel, open Storage, add Upstash Redis to this project, then redeploy.' });
    console.error(e); return res.status(500).json({ error: 'Something failed on the server. Try again, or check the function logs in Vercel.' });
  }
}
