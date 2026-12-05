/* Orbit Assay lab app service worker.
   The shell is cached at install so the app opens offline. Everything is network-first:
   API calls always try the network and fall back to the last response only when offline. */
const CACHE = 'oa-app-v1';
const SHELL = ['/app/', '/app/index.html', '/app/app.css', '/app/main.js', '/app/manifest.webmanifest',
  '/app/icons/icon-192.png', '/app/icons/icon-512.png', '/app/icons/apple-touch-icon.png', '/app/mock/invite.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const isApi = url.pathname.startsWith('/api/');
  const isShell = url.pathname.startsWith('/app/');
  if (!isApi && !isShell) return;
  e.respondWith(fetch(req).then((res) => {
    if (res.ok && (isShell || isApi)) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: isShell }).then((hit) => hit || (isShell ? caches.match('/app/') : Response.json({ error: 'You are offline.' }, { status: 503 })))));
});
