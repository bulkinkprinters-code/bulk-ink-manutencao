// Guarda o App de Manutenção no aparelho para abrir mesmo sem internet.
// Sempre busca a versão nova primeiro; o que está guardado só é usado sem internet.
const CACHE = 'bie-gestao-v25';
const FILES = ['./', './index.html', './app.js', './pdf.js', './jspdf.umd.min.js', './logo-doc.png', './manifest.webmanifest', 'app-icone.svg', './logo-icone.svg', 'app-icon-192.png', 'app-icon-512.png', 'app-icon-180.png', './assinatura-tecnico.png', './rubrica-tecnico.png'];
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(f => fetch(f, {cache: 'reload'}).then(r => r.ok && c.put(f, r)).catch(() => {})))));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('bie-gestao') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const fresh = req.mode === 'navigate' ? new Request(req.url, {cache: 'no-store'}) : new Request(req, {cache: 'no-cache'});
  e.respondWith(fetch(fresh).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return r; })
    .catch(() => caches.match(req, {ignoreSearch: true}).then(m => m || caches.match('./index.html'))));
});
