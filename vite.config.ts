import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Writes a service worker that stores the whole app on the phone, so it opens with no signal.
const offline = (): Plugin => ({
  name: 'offline', apply: 'build', enforce: 'post',
  generateBundle(_o, bundle) {
    const files = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', ...Object.keys(bundle).filter((f) => !f.endsWith('.html') && !/(vietnamese|latin-ext)/.test(f)).map((f) => `/${f}`)];
    const ver = Object.keys(bundle).sort().join('').split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const V='phc-${ver}',F=${JSON.stringify(files)};
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(F)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/api/'))return;
if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).catch(()=>caches.match('/')));return}
e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)))});` });
  },
});
export default defineConfig({ plugins: [react(), offline()], build: { chunkSizeWarningLimit: 900 } });
