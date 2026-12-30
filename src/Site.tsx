import { useMemo, useState } from 'react';
import { GATES, LADDER, holdVerdict, lagosToday, live, milestoneOf, problems, score, summarise } from '../shared/core.js';
import { api, getState, latest, queue, sync, useStore } from './store';
import { Bar, Choice, Field, MS, Tag, Text, VS, day, pct, useForm } from './ui';
import { Photos } from './photos';

type Ctx = { site: any; round: string; v: any; r: any; prev: any; prevRound: string; locked: boolean; set: (field: string, val: any) => void; today: string };
const TABS: [string, string][] = [['overview', 'Progress'], ['inspect', 'Inspect'], ['snags', 'Snags'], ['holds', 'Hold points'], ['extra', 'Not in scope'], ['visit', 'Visit details'], ['review', 'Submit and review']];

export function SitePage({ site, tab, arg }: { site: any; tab: string; arg?: string }) {
  const s = useStore(), last = latest(site.id), [pick, setPick] = useState<number | null>(null), n = Math.min(pick ?? last, last), round = `R${n}`, v = s.visits[`${site.id}:${round}`], today = lagosToday();
  const r = useMemo(() => summarise(site, v.data, s.SECTIONS, s.settings, today) as any, [site, v.data, s.SECTIONS, s.settings, today]);
  const st = v.meta.status, locked = n !== last || st === 'approved' || (st === 'submitted' && s.me.role !== 'admin');
  const c: Ctx = { site, round, v, r, prev: n > 1 ? s.visits[`${site.id}:R${n - 1}`]?.data : null, prevRound: `R${n - 1}`, locked, today, set: (field, val) => queue({ op: 'set', site: site.id, round, field, val }) };
  return <>
    <div className="top"><div><a href="#/" className="back">All sites</a><h1>{site.name} PHC</h1><p>{site.lga} LGA. {site.about.charAt(0).toUpperCase() + site.about.slice(1)}.</p></div>
      <div className="score"><strong>{pct(r.verified, 1)}</strong><span>verified, plan {pct(r.planned, 0)}</span></div></div>
    <div className="roundbar"><label>Round <select value={n} onChange={(e) => setPick(Number(e.target.value))}>{Array.from({ length: last }, (_, i) => last - i).map((x) => <option key={x} value={x}>R{x}, {day(s.visits[`${site.id}:R${x}`].data.h.date)}</option>)}</select></label><Tag t={VS[st]} />
      {n === last && st === 'draft' && <span>{r.seen} of {r.lines} lines checked this visit</span>}{n === last && st === 'approved' && <Start site={site} next={last + 1} onStart={() => setPick(null)} />}</div>
    {v.meta.note && st === 'draft' && <div className="banner warn"><span><b>{v.meta.reviewedBy} asked for changes:</b> {v.meta.note}</span></div>}
    <nav className="tabs" aria-label={`${site.name} sections`}>{TABS.map(([k, t]) => <a key={k} href={`#/site/${site.id}/${k}`} aria-current={k === tab ? 'page' : undefined}>{t}{k === 'snags' && r.openSnags > 0 ? ` (${r.openSnags})` : ''}</a>)}</nav>
    {tab === 'inspect' ? <Inspect c={c} sec={arg} /> : tab === 'snags' ? <Snags c={c} /> : tab === 'holds' ? <Holds c={c} /> : tab === 'extra' ? <Extra c={c} /> : tab === 'visit' ? <VisitForm c={c} /> : tab === 'review' ? <Review c={c} /> : <Overview c={c} />}
  </>;
}

function Start({ site, next, onStart }: { site: any; next: number; onStart: () => void }) {
  const [open, setOpen] = useState(false), today = lagosToday(), [d, setD] = useState(today);
  if (!open) return <button className="btn main" onClick={() => setOpen(true)}>Start round {next}</button>;
  return <form className="start" onSubmit={(e) => { e.preventDefault(); queue({ op: 'start', site: site.id, round: `R${next}`, date: d }); onStart(); setOpen(false); location.hash = `#/site/${site.id}/inspect`; }}>
    <label>Visit date <input type="date" value={d} onChange={(e) => setD(e.target.value)} required /></label><button className="btn main">Start round {next}</button><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button></form>;
}

function Overview({ c: { site, r, v, today } }: { c: Ctx }) {
  const s = useStore(), n = latest(site.id);
  const hist = Array.from({ length: n }, (_, i) => { const x = s.visits[`${site.id}:R${i + 1}`]; return { r: i + 1, d: x.data.h.date, p: (summarise(site, x.data, s.SECTIONS, s.settings, x.data.h.date || today) as any) }; });
  return <>
    <section><h2>Milestones</h2><div className="scroll"><table className="stack"><thead><tr><th>Milestone</th><th>Dates</th><th>Status</th><th>Progress against plan</th><th className="r">Lines closed</th></tr></thead><tbody>{r.milestones.map((m: any) => <tr key={m.id}><td data-l="Milestone"><b>{m.id} {m.name}</b></td><td data-l="Dates">{day(m.start)} to {day(m.end)}</td><td data-l="Status"><Tag t={MS[m.status]} /></td><td data-l="Progress"><div className="mp"><span>{pct(m.progress)}, plan {pct(m.expected)}</span><Bar value={m.progress} plan={m.expected} label={m.name} /></div></td><td data-l="Lines closed" className="r">{m.done} of {m.lines}</td></tr>)}</tbody></table></div>
      <p className="hint">A line closes at 100% with grade A, or grade B once its snag is cleared. A milestone is met when every line in it is closed.</p></section>
    <section><h2>Progress by section</h2><div className="scroll"><table className="stack"><thead><tr><th>Section</th><th className="r">Weight</th><th>Progress</th><th className="r">Lines at 0</th></tr></thead><tbody>{r.sections.map((x: any) => <tr key={x.no}><td data-l="Section"><a href={`#/site/${site.id}/inspect/${x.no}`}>{x.no}. {x.name}</a></td><td data-l="Weight" className="r">{pct(x.weight * 100, 1)}</td><td data-l="Progress"><div className="mp"><span>{pct(x.progress)}</span><Bar value={x.progress} label={x.name} /></div></td><td data-l="Lines at 0" className="r">{x.zero} of {x.lines}</td></tr>)}</tbody></table></div></section>
    <div className="two"><section><h2>Payment stages</h2>{r.gates.map((g: any) => <div className="gate-row" key={g.id}><Tag t={g.ok ? ['Confirmed', 'good'] : ['Not confirmed', 'calm']} /><div><b>{g.done} of {g.need} lines</b><small>{(GATES as any)[g.id]}</small></div></div>)}<p className="hint">{r.open} open defects: {r.openSnags} on the snag list, {r.openB} grade B lines and {r.gradeC} grade C lines.</p></section>
      <section><h2>By building</h2>{r.buildings.map((b: any) => <div className="bld" key={b.id}><span>{b.name}</span><b>{pct(b.progress)}</b><Bar value={b.progress} label={b.name} /></div>)}</section></div>
    <section><h2>Visits</h2><div className="scroll"><table><thead><tr><th>Round</th><th>Date</th><th className="r">Verified</th><th className="r">Planned that day</th><th className="r">Open defects</th></tr></thead><tbody>{hist.map((h, i) => <tr key={h.r}><td>R{h.r}</td><td>{day(h.d)}</td><td className="r">{pct(h.p.verified, 1)}{i > 0 && <small> {h.p.verified >= hist[i - 1].p.verified ? '+' : '−'}{Math.abs(h.p.verified - hist[i - 1].p.verified).toFixed(1)}</small>}</td><td className="r">{pct(h.p.planned, 1)}</td><td className="r">{h.p.open}</td></tr>)}</tbody></table></div></section>
    <Export c={{ site, r, v }} />
  </>;
}

function Export({ c }: { c: { site: any; r: any; v: any } }) {
  const s = useStore(), [msg, setMsg] = useState(''), n = Object.keys(s.visits).find((k) => s.visits[k] === c.v)?.split(':')[1] ?? '';
  return <section><h2>Take it out</h2><div className="acts"><button className="btn" onClick={async () => { setMsg('Preparing the workbook'); try { const { exportBook } = await import('./excel'); await exportBook(c.site, n, c.v, c.r, s.settings); setMsg('Workbook downloaded.'); } catch { setMsg('The workbook could not be made. Try again.'); } }}>Download Excel workbook</button>
    <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(update(c.site, n, c.v, c.r)); setMsg('Website update copied. Paste it into “Post an update”.'); } catch { setMsg('This browser blocked copying.'); } }}>Copy website update</button></div>{msg && <p role="status">{msg}</p>}</section>;
}
function update(site: any, round: string, v: any, r: any) {
  const best = [...r.sections].filter((x: any) => x.progress > 0).sort((a: any, b: any) => b.progress - a.progress).slice(0, 3).map((x: any) => `${x.name.toLowerCase()} (${pct(x.progress)})`), none = r.sections.filter((x: any) => !x.progress).map((x: any) => x.name.toLowerCase());
  const cur = r.milestones.find((m: any) => m.status !== 'met');
  return [`Date: ${day(v.data.h.date)}`, 'Kind of update: Monitoring visit', `Title: ${site.name} PHC, inspection ${round}`, '', `What happened: ZHDI inspected ${site.name} PHC, ${site.lga} LGA. Verified progress is ${pct(r.verified, 1)}. Furthest along: ${best.join(', ') || 'none yet'}.${none.length ? ` Not started: ${none.join(', ')}.` : ''} ${r.open} defects are open.`, '', `Status change: ${cur ? `Milestone ${cur.id.slice(1)} (${cur.name.toLowerCase()}) ${MS[cur.status][0].toLowerCase()}` : 'All milestones met'}`, `Progress %: ${Math.round(r.verified)}`, 'Next visit date and purpose: '].join('\n');
}

function Inspect({ c, sec }: { c: Ctx; sec?: string }) {
  const s = useStore(), { site, r, v, locked } = c, [bld, setBld] = useState(''), [only, setOnly] = useState(false), no = Number(sec) || 1, cur = r.sections.find((x: any) => x.no === no);
  const rows = r.rows.filter((x: any) => x.line.sec === no && (!bld || x.line.bld === bld) && (!only || x.v?.carry)), carry = rows.filter((x: any) => x.v?.carry && !locked);
  return <>
    {locked && <p className="banner calm">{v.meta.status === 'approved' ? 'This round is approved and locked.' : c.round === `R${latest(site.id)}` ? 'This round is with the reviewer.' : 'This is an earlier round.'}</p>}
    <div className="live"><span><strong>{pct(r.verified, 1)}</strong> site</span><span><strong>{pct(cur.progress)}</strong> this section</span>{!locked && <span><strong>{r.seen}</strong> of {r.lines} checked</span>}</div>
    <div className="secs">{r.sections.map((x: any) => <a key={x.no} href={`#/site/${site.id}/inspect/${x.no}`} aria-current={x.no === no ? 'page' : undefined} title={x.name}>{x.no}<small>{!locked && x.unseen ? `${x.unseen} left` : pct(x.progress)}</small></a>)}</div>
    <h2 className="sech">{no}. {cur.name}</h2>
    <div className="filters">{site.buildings.length > 1 && <select aria-label="Building" value={bld} onChange={(e) => setBld(e.target.value)}><option value="">All buildings</option>{site.buildings.map(([id, name]: any) => <option key={id} value={id}>{name.split(' (')[0]}</option>)}</select>}
      {!locked && <label className="check"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />Only lines not checked yet</label>}</div>
    {rows.map((x: any) => <Line key={x.line.ref} c={c} x={x} m={milestoneOf(x.line, s.settings)} />)}
    {!rows.length && <p className="empty">{only ? 'Every line shown here has been checked.' : 'This building has no lines in this section.'}</p>}
    {carry.length > 1 && <AllSame n={carry.length} run={() => carry.forEach(({ line, v: q }: any) => { const { carry: _c, by: _b, t: _t, ...rest } = q; c.set(`l:${line.ref}`, rest); })} />}
    <div className="acts pager">{no > 1 && <a className="btn" href={`#/site/${site.id}/inspect/${no - 1}`}>Section {no - 1}</a>}{no < 13 ? <a className="btn main" href={`#/site/${site.id}/inspect/${no + 1}`}>Section {no + 1}</a> : <a className="btn main" href={`#/site/${site.id}/review`}>Go to submit</a>}</div>
  </>;
}
function AllSame({ n, run }: { n: number; run: () => void }) {
  const [ask, setAsk] = useState(false);
  return <div className="acts same">{ask ? <><span>You looked at all {n} and nothing changed?</span><button className="btn main" onClick={() => { run(); setAsk(false); }}>Yes, record no change</button><button className="btn" onClick={() => setAsk(false)}>Go back</button></> : <button className="btn" onClick={() => setAsk(true)}>No change on the {n} lines left here</button>}</div>;
}

function Line({ c, x, m }: { c: Ctx; x: any; m: string }) {
  const { line, v } = x, { site, locked, set, prev } = c, [open, setOpen] = useState(false), [added, setAdded] = useState(false);
  const { carry, by, t, ...val } = v, save = (p: any) => set(`l:${line.ref}`, { ...val, ...p }), was = prev?.l?.[line.ref];
  const drop = was && !carry && x.score < score(line, was), snagged = live(c.v.data.s).some((q: any) => q.ref === line.ref && q.cleared !== 'Y');
  const steps = (line.bin ? [0, 100] : LADDER) as number[], WORDS: any = { 0: 'Not started', 25: 'Materials on site', 50: 'Under way', 75: 'Installed, to finish', 100: 'Complete, tested' };
  return <article className={`line ${carry ? 'carry' : ''}`} id={`l${line.ref}`}>
    <div className="lh"><span className="ref">{line.ref}</span><div><h3>{line.item}</h3><p>{line.bld} <span className="dim">{m}{line.gate ? `, ${({ G2: 'Instalment 2', G3: 'Instalment 3', GF: 'Completion' } as any)[line.gate]}` : ''}</span></p></div><strong className={x.ok ? 'done' : ''}>{x.score}</strong></div>
    <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide what to check' : 'What to check'}</button>
    {open && <div className="scope"><p><b>Scope.</b> {line.scope}</p><p><b>How to verify.</b> {line.verify}</p></div>}
    {carry && !locked && <div className="was"><p><b>Last checked in {carry}: {score(line, v)}%{v.grade && `, grade ${v.grade}`}.</b> {v.remark}</p><button className="btn main" onClick={() => save({})}>No change</button></div>}
    {!carry && was && !locked && <p className="dim">{c.prevRound} was {score(line, was)}%{was.grade && `, grade ${was.grade}`}.</p>}
    {line.req !== null && <div className="count"><span>Found</span><Text type="number" label={`Number found for ${line.ref}`} value={v.found ?? ''} disabled={locked} onSave={(q) => save({ found: q.trim() === '' || Number.isNaN(Number(q)) ? null : Math.max(0, Number(q)) })} /><span>{line.req > 0 ? `of ${line.req} required` : 'no number set in the BOQ'}</span></div>}
    <Choice label={`Status of ${line.ref}`} value={v.status} disabled={locked} options={steps.map((q) => [q, String(q), WORDS[q]])} onPick={(q) => save({ status: q })} />
    <p className="dim">{v.status === null || v.status === undefined ? 'No status chosen' : WORDS[v.status]}</p>
    <div className="pair"><div><span>Grade</span><Choice label="Grade" value={v.grade || null} disabled={locked} options={[['A', 'A', 'Conforms'], ['B', 'B', 'Minor snag'], ['C', 'C', 'Rejected, scores 0']]} onPick={(q) => save({ grade: q ?? '', ...(q === 'B' ? {} : { cleared: '' }) })} /></div>
      <div><span>Conformance</span><Choice label="Conformance" value={v.conf || null} disabled={locked} options={[['C', 'Matches'], ['V', 'Variation'], ['X', 'Omitted']]} onPick={(q) => save({ conf: q ?? '' })} /></div></div>
    {v.grade === 'B' && <label className="check"><input type="checkbox" checked={v.cleared === 'Y'} disabled={locked} onChange={(e) => save({ cleared: e.target.checked ? 'Y' : 'N' })} />I saw this snag corrected</label>}
    {v.grade === 'C' && <p className="error">Rejected work scores 0 until it is redone.</p>}{drop && <p className="error">This is lower than {c.prevRound}. Say why in the remarks.</p>}
    <Text rows={2} label={`Remarks for ${line.ref}`} placeholder="Remarks" value={v.remark} disabled={locked} max={1500} onSave={(q) => save({ remark: q })} />
    <Photos site={site} round={c.round} code={line.ref.replace('.', '-')} title={line.item} list={v.photos ?? []} locked={locked} onChange={(photos) => save({ photos })} />
    {v.photoIds && <p className="dim">Earlier photos: {v.photoIds}</p>}
    {!locked && ['B', 'C'].includes(v.grade) && v.cleared !== 'Y' && (snagged || added ? <p className="dim">On the snag list.</p> : <button className="btn" onClick={() => { addSnag(c, { sec: String(line.sec), ref: line.ref, loc: line.bld, defect: v.remark || line.item, grade: v.grade }); setAdded(true); }}>Add to snag list</button>)}
  </article>;
}

const nextNo = (map: any) => Math.max(0, ...Object.values<any>(map ?? {}).map((x) => x.no ?? 0)) + 1;
const addSnag = (c: Ctx, p: any) => c.set(`s:${crypto.randomUUID().slice(0, 18)}`, { no: nextNo(c.v.data.s), sec: '', loc: '', defect: '', grade: 'B', raised: c.v.data.h.date || c.today, due: '', owner: '', cleared: 'N', photoIds: '', photos: [], ...p });

function Snags({ c }: { c: Ctx }) {
  const all = (live(c.v.data.s) as any[]).sort((a, b) => Number(a.cleared === 'Y') - Number(b.cleared === 'Y') || a.no - b.no), { me } = useStore();
  const f = useForm(async (v) => addSnag(c, v));
  return <>
    {all.map((x) => { const { id, by, t, ...val } = x, save = (p: any) => c.set(`s:${id}`, { ...val, ...p }), late = x.cleared !== 'Y' && x.due && x.due < c.today;
      return <article className={`line ${x.cleared === 'Y' ? 'closed' : ''}`} key={id}><div className="lh"><span className="ref">{x.no}</span><div><h3>{x.defect}</h3><p>{x.loc} <span className="dim">Section {x.ref || x.sec}, grade {x.grade}, raised {day(x.raised)}</span></p></div><Tag t={x.cleared === 'Y' ? ['Cleared', 'good'] : late ? ['Past due', 'bad'] : ['Open', 'warn']} /></div>
        <div className="grid3"><Field label="Who fixes it"><Text value={x.owner} disabled={c.locked} max={120} onSave={(owner) => save({ owner })} /></Field><Field label="Fix by"><Text type="date" value={x.due} disabled={c.locked} onSave={(due) => save({ due })} /></Field>
          <div className="field"><span>Status</span><label className="check"><input type="checkbox" checked={x.cleared === 'Y'} disabled={c.locked} onChange={(e) => save(e.target.checked ? { cleared: 'Y', clearedDate: c.v.data.h.date || c.today, verifiedBy: me.name } : { cleared: 'N', clearedDate: '', verifiedBy: '' })} />Seen corrected</label>{x.cleared === 'Y' && <small>{day(x.clearedDate)}, {x.verifiedBy}</small>}</div></div>
        <Photos site={c.site} round={c.round} code={`SNAG-${x.no}`} title={`Snag ${x.no}`} list={x.photos ?? []} locked={c.locked} onChange={(photos) => save({ photos })} />{x.photoIds && <p className="dim">Earlier photos: {x.photoIds}</p>}
        {!c.locked && <Del what="this snag" run={() => save({ deleted: true })} />}</article>; })}
    {!all.length && <p className="empty">No snags recorded.</p>}
    {!c.locked && <section><h2>Add a snag</h2><form onSubmit={f.submit} className="grid3"><Field label="Defect"><input name="defect" maxLength={1000} required /></Field><Field label="Building and room"><input name="loc" maxLength={300} required /></Field><Field label="Section"><select name="sec">{useSections().map(([n, t]) => <option key={n} value={n}>{n}. {t}</option>)}</select></Field><Field label="Grade"><select name="grade"><option value="B">B, minor</option><option value="C">C, redo</option></select></Field><Field label="Who fixes it"><input name="owner" maxLength={120} /></Field><Field label="Fix by"><input name="due" type="date" /></Field><button className="btn main">Add snag</button></form></section>}
  </>;
}
const useSections = () => getState().SECTIONS;
function Del({ what, run }: { what: string; run: () => void }) { const [a, setA] = useState(false); return a ? <p className="acts"><button className="btn danger" onClick={run}>Delete {what}</button><button className="btn" onClick={() => setA(false)}>Keep it</button></p> : <button className="link" onClick={() => setA(true)}>Added by mistake?</button>; }

function Holds({ c }: { c: Ctx }) {
  return <><p className="lede">The contractor gives 48 hours’ notice before each of these, and the work is inspected before it is covered.</p>{c.site.holds.map(([n, title, where]: any) => { const x = c.v.data.p?.[n] ?? {}, { by, t, ...val } = x, save = (p: any) => c.set(`p:${n}`, { ...val, ...p }), vd = holdVerdict(x);
    return <article className="line" key={n}><div className="lh"><span className="ref">{n}</span><div><h3>{title}</h3><p className="dim">{where}</p></div><Tag t={[vd.split(':')[0], vd === 'Satisfactory' ? 'good' : vd.startsWith('Covered') ? 'bad' : vd.startsWith('Sample') ? 'info' : 'calm']} /></div>
      <div className="grid3"><div className="field"><span>48 hours’ notice given</span><Choice label="Notice given" value={x.notice || null} disabled={c.locked} options={[['Y', 'Yes'], ['N', 'No']]} onPick={(q) => save({ notice: q ?? '' })} /></div><Field label="Date of notice"><Text type="date" value={x.noticeDate} disabled={c.locked} onSave={(noticeDate) => save({ noticeDate })} /></Field><div />
        <div className="field"><span>Inspected before it was covered</span><Choice label="Inspected before covered" value={x.inspected || null} disabled={c.locked} options={[['Y', 'Yes'], ['N', 'No']]} onPick={(q) => save({ inspected: q ?? '' })} /></div><Field label="Date inspected"><Text type="date" value={x.date} disabled={c.locked} onSave={(date) => save({ date })} /></Field><Field label="Inspector"><Text value={x.inspector} disabled={c.locked} onSave={(inspector) => save({ inspector })} /></Field></div>
      {x.inspected === 'N' && <div className="field"><span>A sample was opened up and seen</span><Choice label="Sample opened up" value={x.sample || null} disabled={c.locked} options={[['Y', 'Yes'], ['N', 'Not yet']]} onPick={(q) => save({ sample: q ?? '' })} /></div>}
      <Text rows={2} label={`Notes on hold point ${n}`} placeholder="Notes or result of opening up" value={x.result} disabled={c.locked} onSave={(result) => save({ result })} /></article>; })}</>;
}

function Extra({ c }: { c: Ctx }) {
  const all = live(c.v.data.x) as any[], f = useForm(async (v) => c.set(`x:${crypto.randomUUID().slice(0, 18)}`, { no: nextNo(c.v.data.x), photoIds: '', photos: [], ...v }));
  return <><p className="lede">Work found on site that is outside the Standard Rehabilitation Scope. It is recorded only. It is not scored and earns no payment.</p>
    {all.map((x) => { const { id, by, t, ...val } = x, save = (p: any) => c.set(`x:${id}`, { ...val, ...p }); return <article className="line" key={id}><div className="lh"><span className="ref">{x.no}</span><div><h3>{x.desc}</h3><p>{x.loc} <span className="dim">{x.size}</span></p></div></div><Text rows={2} label="Remarks" placeholder="Remarks, including any approval seen" value={x.remark} disabled={c.locked} onSave={(remark) => save({ remark })} /><Photos site={c.site} round={c.round} code={`NS-${x.no}`} title={x.desc} list={x.photos ?? []} locked={c.locked} onChange={(photos) => save({ photos })} />{x.photoIds && <p className="dim">Earlier photos: {x.photoIds}</p>}{!c.locked && <Del what="this item" run={() => save({ deleted: true })} />}</article>; })}
    {!all.length && <p className="empty">Nothing outside the scope has been recorded.</p>}
    {!c.locked && <section><h2>Record extra work</h2><form onSubmit={f.submit} className="grid3"><Field label="What it is"><input name="desc" maxLength={1000} required /></Field><Field label="Where"><input name="loc" maxLength={300} required /></Field><Field label="Size or quantity"><input name="size" maxLength={200} /></Field><button className="btn main">Record it</button></form></section>}</>;
}

function VisitForm({ c }: { c: Ctx }) {
  const h = c.v.data.h, { by, t, ...val } = h, save = (p: any) => c.set('h', { ...val, ...p }), F: [string, string][] = [['inspectors', 'ZHDI inspectors'], ['contractor', 'Works contractor representative present'], ['lead', 'Grassroots / Mcmitchell lead present'], ['state', 'State or LGA representative present'], ['access', 'Weather and site access']];
  return <div className="narrow"><Field label="Inspection date"><Text type="date" value={h.date} disabled={c.locked} onSave={(date) => save({ date })} /></Field>{F.map(([k, l]) => <Field key={k} label={l}><Text value={h[k]} disabled={c.locked} max={500} onSave={(q) => save({ [k]: q })} /></Field>)}
    <div className="field"><span>Handover form signed</span><Choice label="Handover form signed" value={h.handover || null} disabled={c.locked} options={[['Y', 'Yes'], ['N', 'No']]} onPick={(q) => save({ handover: q ?? '' })} /><small>Only at completion. Instalment 4 needs it.</small></div></div>;
}

function Review({ c }: { c: Ctx }) {
  const s = useStore(), { site, round, r, v, prev } = c, isAdmin = s.me.role === 'admin', st = v.meta.status, bad = problems(site, v.data, prev) as any[], op = { site: site.id, round }, left = r.lines - r.seen, mine = round === `R${latest(site.id)}`;
  const changed = prev ? r.rows.map((x: any) => ({ ...x, was: score(x.line, prev.l[x.line.ref]) })).filter((x: any) => !x.v.carry && x.was !== x.score) : [], waiting = s.outbox.length + s.photosWaiting;
  const [note, setNote] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const decide = async (to: string, name = 'review') => { setBusy(true); setMsg(''); await sync(); try { const d = await api('sync', { ops: [{ id: 'now', op: name, ...op, to, note }], have: {} }); if (!d.results[0].ok) setMsg(d.results[0].error); else setNote(''); } catch (e) { setMsg((e as Error).message === 'No connection.' ? 'Reviewing needs a connection.' : (e as Error).message); } await sync(); setBusy(false); };
  return <>
    <section><h2>{round} at a glance</h2><dl className="facts"><div><dt>Verified progress</dt><dd>{pct(r.verified, 1)}</dd></div><div><dt>Lines checked on this visit</dt><dd>{r.seen} of {r.lines}</dd></div><div><dt>Open defects</dt><dd>{r.open}</dd></div><div><dt>Hold points missed</dt><dd>{r.holdsMissed}</dd></div>{v.meta.submittedBy && <div><dt>Submitted by</dt><dd>{v.meta.submittedBy}, {day(v.meta.submittedAt)}</dd></div>}{v.meta.reviewedBy && <div><dt>Last reviewed by</dt><dd>{v.meta.reviewedBy}</dd></div>}</dl></section>
    {changed.length > 0 && <section><h2>What changed since {c.prevRound}</h2><div className="scroll"><table><thead><tr><th>Line</th><th className="r">{c.prevRound}</th><th className="r">Now</th><th>Remark</th><th>By</th></tr></thead><tbody>{changed.map((x: any) => <tr key={x.line.ref}><td><a href={`#/site/${site.id}/inspect/${x.line.sec}`}>{x.line.ref} {x.line.item}</a></td><td className="r">{x.was}</td><td className={`r ${x.score < x.was ? 'error' : ''}`}><b>{x.score}</b></td><td>{x.v.remark}</td><td>{x.v.by}</td></tr>)}</tbody></table></div></section>}
    {mine && st !== 'approved' && bad.length > 0 && <section><h2>Fix before {st === 'draft' ? 'submitting' : 'approving'}</h2><ul className="todo">{bad.map((b, i) => <li key={i}><a href={`#/site/${site.id}/${b.where === 'visit' ? 'visit' : `inspect/${b.where === 'lines' ? 1 : b.where.split('.')[0]}`}`}>{b.text}</a></li>)}</ul></section>}
    {mine && st === 'draft' && <section>{left > 0 && <p className="banner warn">{left} {left === 1 ? 'line was' : 'lines were'} not checked on this visit. {left === 1 ? 'It keeps its' : 'They keep their'} last verified score and will be marked as carried forward.</p>}
      <button className="btn main" disabled={bad.length > 0} onClick={() => queue({ op: 'submit', ...op })}>Submit {round} for review</button>{waiting > 0 && <p className="hint">You can submit while offline. It goes through when the phone reconnects.</p>}{isAdmin && round !== 'R1' && <Discard run={() => decide('', 'discard')} round={round} />}</section>}
    {mine && st === 'submitted' && (isAdmin ? <section><h2>Your decision</h2><Field label="Note to the team" hint="Needed if you return it."><textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} /></Field><div className="acts"><button className="btn main" disabled={busy || bad.length > 0} onClick={() => decide('approved')}>Approve {round}</button><button className="btn" disabled={busy} onClick={() => decide('returned')}>Return for correction</button></div></section> : <p>This round is waiting for an admin to review it.</p>)}
    {mine && st === 'approved' && isAdmin && <section><h2>Reopen {round}</h2><Field label="Why it needs changing"><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} /></Field><button className="btn" disabled={busy} onClick={() => decide('reopened')}>Reopen</button></section>}
    {msg && <p className="error" role="alert">{msg}</p>}
  </>;
}
function Discard({ run, round }: { run: () => void; round: string }) { const [a, setA] = useState(false); return <div className="acts same">{a ? <><span>Every entry in {round} will be deleted.</span><button className="btn danger" onClick={run}>Discard {round}</button><button className="btn" onClick={() => setA(false)}>Keep it</button></> : <button className="link" onClick={() => setA(true)}>Started by mistake?</button>}</div>; }
