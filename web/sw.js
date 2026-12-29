const CACHE = 'sg-shell-1.2.0-b3';
const here = new URL('./', self.location.href);
const shell = [
  './',
  'index.html',
  'app.js',
  'features.js',
  'cuba-time.js',
  'return-time.js',
  'interpret.js',
  'municipios.js',
  'icon192.png',
  'icon512.png',
  'style.css',
  'manifest.webmanifest',
  'lecturas.js',
  'admin.html',
  'admin.css',
  'admin.js',
].map((f) => new URL(f, here).href);
self.addEventListener('install', (e) =>
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(shell))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('sg-shell-') && k !== CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  u.search = '';
  if (e.request.method === 'GET' && shell.includes(u.href))
    e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(u.href)) || fetch(e.request)));
});
self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data.json();
  } catch {}
  e.waitUntil(
    self.registration.showNotification(d.title || 'Llegó la Luz', {
      body: d.body || 'Consulta la información eléctrica.',
      icon: new URL('icon192.png', here).href,
      tag: d.url || 'luz',
      data: { query: new URL(d.url || './', here).search },
    }),
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow(here.href + (e.notification.data?.query || '')));
});
