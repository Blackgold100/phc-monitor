import { lagosToday, summarise } from '../shared/core.js';
import { latest, useStore } from './store';
import { Bar, MS, Tag, VS, day, pct } from './ui';

export function Dashboard() {
  const s = useStore(), today = lagosToday();
  const rows = s.SITES.map((site) => { const n = latest(site.id), v = s.visits[`${site.id}:R${n}`]; return { site, n, v, r: summarise(site, v.data, s.SECTIONS, s.settings, today) as any }; });
  const mean = (k: 'verified' | 'planned') => rows.reduce((a, x) => a + x.r[k], 0) / rows.length;
  const waiting = rows.filter((x) => x.v.meta.status === 'submitted'), current = Object.entries<any>(s.settings.plan).find(([, m]) => today <= m.end);
  return <>
    <h1>{pct(mean('verified'), 1)} verified across eight sites</h1>
    <p className="lede">The milestone plan expects {pct(mean('planned'), 1)} by {day(today)}. {current ? `Milestone ${current[0].slice(1)}, ${current[1].name.toLowerCase()}, ${today < current[1].start ? `starts ${day(current[1].start)}` : `closes ${day(current[1].end)}`}.` : 'All milestone dates have passed.'}</p>
    {waiting.length > 0 && s.me.role === 'admin' && <div className="banner info">Waiting for your review: {waiting.map((x, i) => <span key={x.site.id}>{i > 0 && ', '}<a href={`#/site/${x.site.id}/review`}>{x.site.name} R{x.n}</a></span>)}</div>}
    <div className="legend"><span><i className="v" />Verified progress</span><span><i className="p" />Planned by today</span></div>
    <div className="sites">{rows.sort((a, b) => a.r.verified - a.r.planned - (b.r.verified - b.r.planned)).map(({ site, n, v, r }) => <a className="site" key={site.id} href={`#/site/${site.id}`}>
      <div className="name"><b>{site.name}</b><small>{site.lga}</small></div>
      <div className="prog"><span><strong>{pct(r.verified, 1)}</strong> <small>plan {pct(r.planned, 0)}</small></span><Bar value={r.verified} plan={r.planned} label={site.name} /></div>
      <div className="ms">{r.milestones.map((m: any) => <span key={m.id} className={`tag ${MS[m.status][1]}`}>{m.id} {MS[m.status][0]}</span>)}</div>
      <div className="more"><span>{r.open} open {r.open === 1 ? 'defect' : 'defects'}{r.overdueSnags > 0 && <b className="error">, {r.overdueSnags} past due</b>}</span><span>R{n}, {day(v.data.h.date)} <Tag t={VS[v.meta.status]} /></span></div>
    </a>)}</div>
    <p className="hint">Sites furthest behind plan come first. Planned progress spreads each milestone evenly between its start and end dates.</p>
  </>;
}
