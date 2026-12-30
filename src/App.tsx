import { useEffect, useState } from 'react';
import { api, boot, clearRejected, enter, sync, useStore } from './store';
import { Field, useForm } from './ui';
import { Dashboard } from './Dashboard';
import { SitePage } from './Site';
import { Account, Activity, People, Plan } from './Admin';

const path = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
export function App() {
  const s = useStore(), [p, setP] = useState(path);
  useEffect(() => { const f = () => { setP(path()); scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  if (s.phase === 'loading') return <main className="gate"><h1>Opening PHC Monitor</h1></main>;
  if (s.phase === 'error') return <main className="gate"><h1>PHC Monitor could not open</h1><p>{s.problem}</p><button className="btn main" onClick={() => boot()}>Try again</button></main>;
  if (s.phase === 'setup') return <Setup />;
  if (s.phase === 'signin') return <SignIn />;
  const site = p[0] === 'site' ? s.SITES.find((x) => x.id === p[1]) : null, admin = s.me.role === 'admin';
  const tabs = [['', 'Sites'], ...(admin ? [['plan', 'Milestones'], ['people', 'People'], ['activity', 'Activity']] : []), ['account', 'Account']];
  return <>
    <header><a href="#/" className="brand">PHC Monitor<small>ZHDI, Bayelsa State</small></a>
      <nav aria-label="Main">{tabs.map(([k, t]) => <a key={k} href={`#/${k}`} aria-current={(k === (p[0] === 'site' ? '' : p[0] ?? '')) ? 'page' : undefined}>{t}</a>)}</nav><Sync /></header>
    {s.rejected.length > 0 && <div className="banner bad" role="alert"><div><b>Some entries were not accepted.</b><ul>{s.rejected.map((r, i) => <li key={i}>{r}</li>)}</ul></div><button className="btn" onClick={clearRejected}>Dismiss</button></div>}
    {s.problem && <div className="banner warn" role="status">{s.problem}</div>}
    <main>{site ? <SitePage key={site.id} site={site} tab={p[2] ?? 'overview'} arg={p[3]} /> : p[0] === 'people' && admin ? <People /> : p[0] === 'plan' && admin ? <Plan /> : p[0] === 'activity' && admin ? <Activity /> : p[0] === 'account' ? <Account /> : <Dashboard />}</main>
  </>;
}

function Sync() {
  const s = useStore(), n = s.outbox.length + s.photosWaiting;
  const what = [s.outbox.length && `${s.outbox.length} ${s.outbox.length === 1 ? 'entry' : 'entries'}`, s.photosWaiting && `${s.photosWaiting} ${s.photosWaiting === 1 ? 'photo' : 'photos'}`].filter(Boolean).join(' and ');
  return <button className={`sync ${!s.online ? 'off' : n ? 'wait' : ''}`} onClick={() => sync()} title="Send now" aria-live="polite">{!s.online ? (n ? `Offline. ${what} saved on this phone` : 'Offline. You can keep working') : s.syncing && n ? `Sending ${what}` : n ? `${what} waiting to send` : 'All entries sent'}</button>;
}
function SignIn() {
  const f = useForm(async (v) => { await api('login', v); await enter(); });
  return <main className="gate"><h1>PHC Monitor</h1><p>Inspection records for the eight Bayelsa PHC sites.</p><form onSubmit={f.submit}>
    <Field label="Username"><input name="username" autoComplete="username" autoCapitalize="none" required /></Field><Field label="Password"><input name="password" type="password" autoComplete="current-password" required /></Field>
    {f.note}<button className="btn main" disabled={f.busy}>{f.busy ? 'Signing in' : 'Sign in'}</button></form><p className="hint">Forgotten your password? Ask your admin to set a new one.</p></main>;
}
function Setup() {
  const f = useForm(async (v) => { if (v.password !== v.again) throw new Error('The two passwords do not match.'); await api('setup', v); await enter(); });
  return <main className="gate"><h1>Set up PHC Monitor</h1><p>This creates the first admin and loads the round 1 results for all eight sites.</p><form onSubmit={f.submit}>
    <Field label="Setup code" hint="The SETUP_CODE saved in Vercel"><input name="code" type="password" autoComplete="off" required /></Field><Field label="Your full name"><input name="name" autoComplete="name" required /></Field>
    <Field label="Username"><input name="username" autoComplete="username" autoCapitalize="none" required /></Field><Field label="Password" hint="At least 8 characters"><input name="password" type="password" minLength={8} autoComplete="new-password" required /></Field><Field label="Password again"><input name="again" type="password" minLength={8} autoComplete="new-password" required /></Field>
    {f.note}<button className="btn main" disabled={f.busy}>{f.busy ? 'Setting up' : 'Create admin and load round 1'}</button></form></main>;
}
