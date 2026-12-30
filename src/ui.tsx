import { useState, type FormEvent, type ReactNode } from 'react';
export const pct = (n: number, d = 0) => `${n.toFixed(d)}%`;
export const day = (s: string) => (s ? new Date(`${s.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export const MS: Record<string, [string, string]> = { met: ['Met', 'good'], overdue: ['Overdue', 'bad'], behind: ['Behind', 'warn'], ontrack: ['On track', 'good'], early: ['Started early', 'calm'], later: ['Not due yet', 'calm'] };
export const VS: Record<string, [string, string]> = { draft: ['In progress', 'warn'], submitted: ['Waiting for review', 'info'], approved: ['Approved', 'good'] };
export const Tag = ({ t }: { t: [string, string] }) => <span className={`tag ${t[1]}`}>{t[0]}</span>;
export const Field = ({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) => <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
export function Bar({ value, plan, label }: { value: number; plan?: number; label: string }) {
  return <div className="meter" role="img" aria-label={`${label}: ${pct(value)}${plan !== undefined ? `, planned ${pct(plan)}` : ''}`}><i style={{ width: `${Math.min(100, value)}%` }} />{plan !== undefined && plan > 0 && <b style={{ left: `${Math.min(100, plan)}%` }} />}</div>;
}
export function Choice({ value, options, onPick, label, disabled }: { value: any; options: [any, string, string?][]; onPick: (v: any) => void; label: string; disabled?: boolean }) {
  return <div className="choice" role="group" aria-label={label}>{options.map(([v, t, tip]) => <button key={String(v)} type="button" title={tip} aria-pressed={value === v} disabled={disabled} onClick={() => onPick(value === v ? null : v)}>{t}</button>)}</div>;
}
// Saves when the person leaves the box, so typing never fights with syncing.
export function Text({ value, onSave, rows, type = 'text', disabled, max, placeholder, label }: { value: any; onSave: (v: string) => void; rows?: number; type?: string; disabled?: boolean; max?: number; placeholder?: string; label?: string }) {
  const [draft, setDraft] = useState<string | null>(null), shown = draft ?? String(value ?? '');
  const done = () => { if (draft !== null && draft !== String(value ?? '')) onSave(draft); setDraft(null); };
  const p = { value: shown, disabled, maxLength: max ?? 1000, placeholder, 'aria-label': label, onChange: (e: any) => { if (type === 'date') { onSave(e.target.value); } else setDraft(e.target.value); }, onBlur: done };
  return rows ? <textarea rows={rows} {...p} /> : <input type={type} inputMode={type === 'number' ? 'decimal' : undefined} min={type === 'number' ? 0 : undefined} step="any" {...p} />;
}
export function useForm(run: (f: Record<string, string>) => Promise<unknown>) {
  const [error, setError] = useState(''), [ok, setOk] = useState(false), [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = e.currentTarget; setError(''); setOk(false); setBusy(true);
    try { await run(Object.fromEntries(new FormData(f)) as Record<string, string>); f.reset(); setOk(true); } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  return { submit, busy, ok, note: error ? <p className="error" role="alert">{error}</p> : null };
}
