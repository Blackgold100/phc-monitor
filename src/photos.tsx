import { useEffect, useRef, useState } from 'react';
import { metres } from '../shared/core.js';
import { pics } from './db';
import { countPhotos, sync } from './store';

const locate = () => new Promise<GeolocationPosition | null>((ok) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(ok, () => ok(null), { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }) : ok(null));

async function prepare(file: File, id: string, title: string) {
  const { default: exifr } = await import('exifr');
  const [gps, meta] = await Promise.all([exifr.gps(file).catch(() => null), exifr.parse(file, ['DateTimeOriginal']).catch(() => null)]);
  const taken: Date = meta?.DateTimeOriginal instanceof Date ? meta.DateTimeOriginal : new Date(file.lastModified);
  let lat: number | null = null, lng: number | null = null, acc: number | null = null, src = '';
  if (gps && Number.isFinite(gps.latitude)) { lat = gps.latitude; lng = gps.longitude; src = 'photo'; }
  // The phone's position only counts for a photo taken just now. An older gallery photo stays without a location.
  else if (Date.now() - taken.getTime() < 5 * 60e3) { const p = await locate(); if (p) { lat = p.coords.latitude; lng = p.coords.longitude; acc = Math.round(p.coords.accuracy); src = 'phone'; } }
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext('2d')!; g.drawImage(img, 0, 0, c.width, c.height); img.close();
  const f = Math.max(15, Math.round(c.width / 46)), rows = [`${id}  ${title}`, `${taken.toLocaleString('en-GB')}  ${lat === null ? 'No GPS' : `${lat.toFixed(5)}, ${lng!.toFixed(5)}${acc ? ` (±${acc} m)` : ''}`}`];
  g.fillStyle = 'rgba(10,20,40,.72)'; g.fillRect(0, c.height - f * 3.3, c.width, f * 3.3); g.fillStyle = '#fff'; g.font = `600 ${f}px sans-serif`;
  rows.forEach((t, i) => g.fillText(t, f * 0.7, c.height - f * (1.95 - i * 1.25), c.width - f * 1.4));
  const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('This photo could not be read.'))), 'image/jpeg', 0.78));
  return { blob, rec: { id, at: taken.toISOString(), lat, lng, acc, src } };
}

export function Photos({ site, round, code, title, list, locked, onChange }: { site: any; round: string; code: string; title: string; list: any[]; locked: boolean; onChange: (l: any[]) => void }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), input = useRef<HTMLInputElement>(null);
  async function add(files: FileList | null) {
    if (!files?.length) return; setBusy(true); setErr('');
    const out = [...list];
    try {
      for (const f of Array.from(files)) {
        // The random tail keeps IDs apart when two people photograph the same line offline.
        const n = String(out.length + 1).padStart(2, '0'), tail = crypto.randomUUID().slice(0, 4).toUpperCase(), id = `${site.prefix}-${round}-S${code}-${n}-${tail}`;
        const { blob, rec } = await prepare(f, id, title); await pics.put({ id, blob, sent: false }); out.push(rec);
      }
    } catch (e) { setErr(`${(e as Error).message || 'That photo could not be added.'} Use a JPEG or take the photo with the camera.`); }
    if (out.length !== list.length) onChange(out);
    if (input.current) input.current.value = ''; setBusy(false); await countPhotos(); void sync();
  }
  return <div className="photos">
    {list.map((p) => <Thumb key={p.id} p={p} site={site} onRemove={locked ? undefined : () => { onChange(list.filter((x) => x.id !== p.id)); void pics.del(p.id).then(countPhotos); }} />)}
    {!locked && <label className={`addphoto${busy ? ' busy' : ''}`}><input ref={input} type="file" accept="image/*" multiple disabled={busy} onChange={(e) => add(e.target.files)} />{busy ? 'Adding photo' : 'Add photo'}</label>}
    {err && <p className="error" role="alert">{err}</p>}
  </div>;
}

function Thumb({ p, site, onRemove }: { p: any; site: any; onRemove?: () => void }) {
  const [src, setSrc] = useState(''), [big, setBig] = useState(false), [ask, setAsk] = useState(false), dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => { let url = ''; let live = true; pics.get(p.id).then((q) => { if (!live) return; if (q) { url = URL.createObjectURL(q.blob); setSrc(url); } else setSrc(`/api/photo?id=${encodeURIComponent(p.id)}`); }).catch(() => setSrc(`/api/photo?id=${encodeURIComponent(p.id)}`)); return () => { live = false; if (url) URL.revokeObjectURL(url); }; }, [p.id]);
  useEffect(() => { if (big) dlg.current?.showModal(); }, [big]);
  const away = p.lat !== null && site.geo ? metres([p.lat, p.lng], site.geo) : null, far = away !== null && away > 1000;
  const where = p.lat === null ? 'No GPS' : far ? `${(away! / 1000).toFixed(1)} km from site` : 'GPS on site';
  return <figure><button className="thumb" onClick={() => setBig(true)} aria-label={`Open photo ${p.id}`}>{src && <img src={src} alt="" loading="lazy" onError={() => setSrc('')} />}{!src && <span>Not on this phone yet</span>}</button>
    <figcaption className={p.lat === null || far ? 'warn' : ''}>{p.lat !== null && !site.geo ? 'GPS saved' : where}</figcaption>
    {big && <dialog ref={dlg} onClose={() => { setBig(false); setAsk(false); }}><img src={src} alt={p.id} /><p><b>{p.id}</b><br />{new Date(p.at).toLocaleString('en-GB')}, {p.lat === null ? 'no GPS position' : `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`}</p>
      <div className="acts"><button className="btn" onClick={() => dlg.current?.close()}>Close</button>{onRemove && (ask ? <button className="btn danger" onClick={onRemove}>Remove from this line</button> : <button className="btn" onClick={() => setAsk(true)}>Remove</button>)}</div></dialog>}</figure>;
}
