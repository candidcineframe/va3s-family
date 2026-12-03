// Lets VA3S be installed on the home screen. Always uses the network for family data.
const SHELL = 'va3s-shell-v1';
const FILES = ['./', 'index.html', 'app.js', 'strings.js', 'manifest.json', 'icon-192.png', 'icon-512.png', 'games.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // database calls go straight to the network
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone();
    caches.open(SHELL).then(c => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request)));
});
