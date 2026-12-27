// Shared by every page: small helpers, notes kept on the device, and "where am I".
const Trails = (() => {
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const link = (name, url, cls) => {
    const a = el('a', cls, name);
    if (/^https:/.test(url)) a.href = url;
    return a;
  };

  // Notes about spots to check. They stay in this browser until they are
  // copied from notes.html. One note is
  // { area, areaTitle, num, title, text, at: [lat, lng], choice, comment, time, here: [lat, lng, meters] }
  const KEY = 'andover-trails-notes';
  const notes = {
    all() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } },
    // Both return false if the browser refuses to store anything.
    save(id, note) { return write({ ...notes.all(), [id]: note }); },
    remove(id) { const all = notes.all(); delete all[id]; return write(all); },
    // A spot keeps its note even if spots are numbered again later.
    id: (area, at) => area + '@' + at.map(v => v.toFixed(5)).join(','),
  };
  function write(all) {
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { return false; }
    showCount();
    return true;
  }
  function showCount() {
    const n = Object.keys(notes.all()).length;
    for (const a of document.querySelectorAll('[data-notes]')) a.textContent = n ? 'My notes (' + n + ')' : 'My notes';
  }
  addEventListener('storage', showCount);
  addEventListener('pageshow', showCount);
  showCount();

  // The location button. It adds a dot that follows the reader.
  // inside(latlng) says whether the dot is on this map; say(title, text) shows a message.
  function locator(map, { button, inside, say, away, zoom, pane }) {
    let watching = false, follow = false, me = null, ring = null, last = null;
    // Browsers only allow this on the site's own https address.
    if (navigator.geolocation && isSecureContext && self === top) button.hidden = false;
    function stop() {
      map.stopLocate();
      me?.remove(); ring?.remove();
      me = ring = last = null;
      watching = follow = false;
      button.setAttribute('aria-pressed', 'false');
    }
    button.onclick = () => {
      if (watching && (follow || !me)) return stop();
      follow = true;
      if (watching) return inside(me.getLatLng()) && map.setView(me.getLatLng());
      watching = true;
      button.setAttribute('aria-pressed', 'true');
      map.locate({ watch: true, enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
    };
    map.on('dragstart', () => { follow = false; });
    map.on('locationfound', e => {
      if (!watching) return;
      const first = !last;
      last = e;
      if (!inside(e.latlng)) {
        if (first) say('You are off this map', away(e.latlng));
        me?.remove(); ring?.remove();
        me = ring = null;
        return;
      }
      if (!me) {
        ring = L.circle(e.latlng, { pane, radius: e.accuracy, color: '#0a5cff', weight: 1, fillOpacity: 0.12, interactive: false }).addTo(map);
        me = L.marker(e.latlng, { interactive: false, keyboard: false, zIndexOffset: 1000, icon: L.divIcon({ className: '', html: el('div', 'me'), iconSize: [20, 20] }) }).addTo(map);
        map.setView(e.latlng, Math.max(map.getZoom(), zoom));
      } else if (follow) map.panTo(e.latlng);
      me.setLatLng(e.latlng);
      ring.setLatLng(e.latlng).setRadius(e.accuracy);
    });
    map.on('locationerror', e => {
      if (e.code === 1) {
        stop();
        say('Location is turned off', 'Allow location for this site in your browser or phone settings, then try again.');
      } else if (!last) say('No position yet', 'Still looking. It can take a minute under trees.');
    });
    return { position: () => me && last && [last.latitude, last.longitude, last.accuracy] };
  }

  // Directions to a place, given as "lat,lng" or an address.
  const google = to => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(to);
  const apple = to => 'https://maps.apple.com/?daddr=' + encodeURIComponent(to);

  return { $, el, link, notes, locator, google, apple };
})();
