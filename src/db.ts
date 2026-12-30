let open: Promise<IDBDatabase> | null = null;
const db = () => (open ??= new Promise((ok, no) => {
  const r = indexedDB.open('phc', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('photos'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => { open = null; no(r.error); };
}));
async function run<T>(store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const d = await db();
  return new Promise((ok, no) => { const t = d.transaction(store, mode), r = f(t.objectStore(store)); t.oncomplete = () => ok(r.result as T); t.onerror = t.onabort = () => no(t.error); });
}
export const kv = { get: <T,>(k: string) => run<T | undefined>('kv', 'readonly', (s) => s.get(k)), set: (k: string, v: unknown) => run('kv', 'readwrite', (s) => s.put(v, k)) };
export interface Queued { id: string; blob: Blob; sent: boolean }
export const pics = {
  get: (id: string) => run<Queued | undefined>('photos', 'readonly', (s) => s.get(id)), put: (p: Queued) => run('photos', 'readwrite', (s) => s.put(p, p.id)),
  del: (id: string) => run('photos', 'readwrite', (s) => s.delete(id)), all: () => run<Queued[]>('photos', 'readonly', (s) => s.getAll()),
};
export async function wipe() { await run('kv', 'readwrite', (s) => s.clear()); await run('photos', 'readwrite', (s) => s.clear()); }
