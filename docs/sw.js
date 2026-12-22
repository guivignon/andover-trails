// Saves the whole site on the device. Fresh files are used when the network
// answers within three seconds, and the saved copy otherwise.
const CACHE = 'andover-trails';
const FILES = ['./', 'style.css', 'map.js', 'manifest.webmanifest',
  'data/basemap.json', 'data/trails.json', 'data/places.json', 'data/check-spots.json',
  'img/relief.jpg', 'img/aerial.jpg', 'img/roadbed.jpg', 'img/icon-180.png',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/national-park.woff2'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const fresh = fetch(e.request, { cache: 'no-cache' }).then(async r => {
    if (r.ok) await (await caches.open(CACHE)).put(e.request, r.clone());
    return r;
  });
  e.waitUntil(fresh.catch(() => {}));
  const late = new Promise((_, no) => setTimeout(no, 3000));
  e.respondWith(Promise.race([fresh, late]).catch(async () =>
    await caches.match(e.request, { ignoreSearch: true }) || fresh));
});
