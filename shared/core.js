// Scoring and visit rules, shared by the server and the app. Formulas match the inspection workbooks.
export const LADDER = [0, 25, 50, 75, 100];
export const GATES = {
  G2: 'Instalment 2 (40%): sections 1, 5, 6, 7 (first fix), 11 and the tiling in section 2',
  G3: 'Instalment 3 (10%): sections 3, 4, 8, 9 and 10',
  GF: 'Instalment 4 (10%): final cleaning, defects corrected, handover signed',
};
export const DEFAULT_PLAN = {
  M1: { name: 'Shell', start: '2026-10-15', end: '2026-11-30', weight: 30 },
  M2: { name: 'Closing in', start: '2026-12-01', end: '2027-01-15', weight: 25 },
  M3: { name: 'Finishes and fittings', start: '2027-01-16', end: '2027-02-28', weight: 25 },
  M4: { name: 'Fit-out and handover', start: '2027-03-01', end: '2027-03-14', weight: 20 },
};
const num = (x) => typeof x === 'number' && Number.isFinite(x);
// Same item at every site shares one milestone. Building names after the colon are ignored, except paint details.
export const kindOf = (line) => `${line.sec}|${line.item.split(':')[0]}`;
export const milestoneOf = (line, settings) => settings?.map?.[kindOf(line)] ?? line.m;

export function score(line, v) {
  if (!v || v.grade === 'C') return 0;
  const st = num(v.status) ? v.status : null;
  if (num(line.req) && line.req > 0 && num(v.found)) {
    const c = Math.floor((v.found / line.req) * 100 + 0.5);
    return st === null ? Math.min(100, c) : Math.min(st, c);
  }
  return st ?? 0;
}
export const confirmed = (line, v) => score(line, v) === 100 && (v.grade === 'A' || (v.grade === 'B' && v.cleared === 'Y'));
export const holdVerdict = (h) => (h?.inspected === 'Y' ? 'Satisfactory' : h?.inspected === 'N' ? (h.sample === 'Y' ? 'Sample opened up' : 'Covered without inspection: open up a sample') : 'Not reached');
export const live = (map) => Object.entries(map ?? {}).filter(([, x]) => !x.deleted).map(([id, x]) => ({ id, ...x }));

const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const day = (s) => Date.parse(`${s}T00:00:00Z`);
export function expected(m, today) {
  const s = day(m.start), e = day(m.end), t = day(today);
  return t < s ? 0 : t >= e ? 100 : ((t - s) / (e - s)) * 100;
}

export function summarise(site, data, sections, settings, today) {
  const rows = site.lines.map((line) => { const v = data.l?.[line.ref]; return { line, v, score: score(line, v), ok: confirmed(line, v), m: milestoneOf(line, settings) }; });
  const total = sections.reduce((s, x) => s + x[2], 0);
  const secs = sections.map(([no, name, sum]) => {
    const r = rows.filter((x) => x.line.sec === no);
    return { no, name, sum, weight: sum / total, progress: avg(r.map((x) => x.score)), lines: r.length, zero: r.filter((x) => !x.score).length, unseen: r.filter((x) => x.v?.carry).length };
  });
  const verified = secs.reduce((s, x) => s + x.weight * x.progress, 0);
  const lineWeight = (l) => { const s = secs.find((x) => x.no === l.sec); return s.weight / s.lines; };
  const plan = settings?.plan ?? DEFAULT_PLAN;
  const milestones = Object.entries(plan).map(([id, m]) => {
    const r = rows.filter((x) => x.m === id), w = r.reduce((s, x) => s + lineWeight(x.line), 0);
    const progress = w ? r.reduce((s, x) => s + lineWeight(x.line) * x.score, 0) / w : 0, exp = expected(m, today), done = r.filter((x) => x.ok).length;
    const status = r.length && done === r.length ? 'met' : today > m.end ? 'overdue' : today < m.start ? (progress > 0 ? 'early' : 'later') : progress < exp - 10 ? 'behind' : 'ontrack';
    return { id, ...m, lines: r.length, done, progress, expected: exp, share: w, status };
  });
  const snags = live(data.s), openSnags = snags.filter((s) => s.defect && s.cleared !== 'Y');
  const gradeC = rows.filter((x) => x.v?.grade === 'C').length, openB = rows.filter((x) => x.v?.grade === 'B' && x.v.cleared !== 'Y').length;
  const open = openSnags.length + gradeC + openB;
  const g = (id) => { const r = rows.filter((x) => x.line.gate === id); return { id, need: r.length, done: r.filter((x) => x.ok).length }; };
  const G2 = g('G2'), G3 = g('G3'), GF = g('GF');
  G2.ok = G2.done === G2.need; G3.ok = G3.done === G3.need;
  GF.ok = G2.ok && G3.ok && GF.done === GF.need && open === 0 && data.h?.handover === 'Y';
  return {
    rows, sections: secs, verified, planned: milestones.reduce((s, m) => s + m.share * m.expected, 0), milestones, gates: [G2, G3, GF],
    buildings: site.buildings.map(([id, name]) => { const r = rows.filter((x) => x.line.bld === id); return { id, name, lines: r.length, progress: avg(r.map((x) => x.score)), zero: r.filter((x) => !x.score).length, unseen: r.filter((x) => x.v?.carry).length }; }),
    open, openSnags: openSnags.length, overdueSnags: openSnags.filter((s) => s.due && s.due < today).length, gradeC, openB,
    seen: rows.filter((x) => !x.v?.carry).length, lines: rows.length, holdsMissed: site.holds.filter(([n]) => data.p?.[n]?.inspected === 'N' && data.p[n].sample !== 'Y').length,
  };
}

// A new visit starts from the last approved one. Every line is marked "carry" until someone checks it on site.
export function startVisit(prev, prevRound, date) {
  const l = {};
  for (const [ref, v] of Object.entries(prev.l)) l[ref] = { ...v, photos: [], carry: v.carry ?? prevRound, t: 1 };
  const again = (m) => Object.fromEntries(Object.entries(m ?? {}).filter(([, x]) => !x.deleted).map(([k, x]) => [k, { ...x, t: 1 }]));
  return { h: { date, inspectors: prev.h?.inspectors ?? '', contractor: '', lead: '', state: '', access: '', handover: prev.h?.handover ?? '', t: 1 }, l, p: again(prev.p), s: again(prev.s), x: again(prev.x) };
}

// Things to fix before a visit can be submitted.
export function problems(site, data, prev) {
  const out = [];
  if (!data.h?.date) out.push({ where: 'visit', text: 'Enter the inspection date.' });
  if (!data.h?.inspectors) out.push({ where: 'visit', text: 'Enter who carried out the inspection.' });
  let seen = 0;
  for (const line of site.lines) {
    const v = data.l?.[line.ref]; if (!v || v.carry) continue;
    seen++;
    const say = (text) => out.push({ where: line.ref, text: `${line.ref} ${line.item}: ${text}` });
    if (!num(v.status) && !num(v.found)) { if (!v.remark) say('choose a status, or say in the remarks why it could not be checked.'); continue; }
    const sc = score(line, v);
    if (sc === 100 && !v.grade) say('a complete line needs a grade.');
    if (['B', 'C'].includes(v.grade) && !v.remark) say(`grade ${v.grade} needs a remark saying what is wrong.`);
    if (['V', 'X'].includes(v.conf) && !v.remark) say('a variation or omission needs a remark.');
    const p = prev?.l?.[line.ref];
    if (p && sc < score(line, p) && (!v.remark || v.remark === p.remark)) say(`the score fell from ${score(line, p)} to ${sc}. Update the remark to say why.`);
  }
  if (!seen) out.push({ where: 'lines', text: 'No line has been checked on this visit yet.' });
  return out;
}

export const metres = (a, b) => {
  const r = Math.PI / 180, x = (b[1] - a[1]) * r * Math.cos(((a[0] + b[0]) / 2) * r), y = (b[0] - a[0]) * r;
  return Math.round(Math.sqrt(x * x + y * y) * 6371000);
};
export const lagosToday = () => new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
