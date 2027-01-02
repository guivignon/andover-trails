// Saves the site's pages and Pole Hill on the device. Each other area is saved
// when its page is opened. Fresh files are used when the network
// answers within three seconds, and the saved copy otherwise.
const CACHE = 'andover-trails';
const FILES = ['./', 'pole-hill.html', 'area.html', 'style.css', 'common.js', 'walk.js', 'map.js', 'home.js', 'notes.html', 'notes.js', 'history.html', 'history.js', 'manifest.webmanifest',
  'data/areas.json', 'data/town.json',
  ...['basemap', 'trails', 'places', 'check-spots', 'about', 'closed', 'private', 'historic'].map(f => 'data/pole-hill/' + f + '.json'),
  ...['relief', 'aerial', 'roadbed'].map(f => 'img/pole-hill/' + f + '.jpg'), 'img/icon-180.png',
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
