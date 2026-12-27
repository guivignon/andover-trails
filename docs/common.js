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

  // The reader's position. It is asked for as soon as the page opens, and the
  // dot appears without moving the map. The button then centers on it.
  // inside(latlng, meters) says whether the dot belongs on this map;
  // say(title, text) shows a message. With quiet, trouble is only reported
  // once the reader presses the button.
  function locator(map, { button, inside, say, away, zoom, pane, quiet }) {
    let watching = false, follow = false, silent = quiet, me = null, ring = null, last = null;
    button.hidden = false;
    function hide() {
      me?.remove(); ring?.remove();
      me = ring = null;
    }
    function stop() {
      map.stopLocate();
      hide();
      last = null;
      watching = follow = false;
      button.setAttribute('aria-pressed', 'false');
    }
    function begin() {
      if (!navigator.geolocation || !isSecureContext) {
        if (!silent) say('No location here', 'This browser does not share locations. Open the site in Safari or Chrome instead.');
        return;
      }
      watching = true;
      button.setAttribute('aria-pressed', 'true');
      map.locate({ watch: true, enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
    }
    const center = () => map.setView(me.getLatLng(), Math.max(map.getZoom(), zoom));
    button.onclick = () => {
      silent = false;
      if (watching && me && follow) return stop();
      follow = true;
      if (!watching) begin();
      else if (me) center();
      else if (last) say('You are off this map', away(last.latlng, last.accuracy));
      else say('Looking for you', 'If your browser asks to use your location, choose Allow.');
    };
    map.on('dragstart', () => { follow = false; });
    map.on('locationfound', e => {
      if (!watching) return;
      const first = !last;
      last = e;
      if (!inside(e.latlng, e.accuracy)) {
        if (first && !silent) say('You are off this map', away(e.latlng, e.accuracy));
        hide();
        return;
      }
      const fresh = !me;
      if (fresh) {
        ring = L.circle(e.latlng, { pane, radius: e.accuracy, color: '#0a5cff', weight: 1, fillOpacity: 0.12, interactive: false }).addTo(map);
        me = L.marker(e.latlng, { interactive: false, keyboard: false, zIndexOffset: 1000, icon: L.divIcon({ className: '', html: el('div', 'me'), iconSize: [20, 20] }) }).addTo(map);
        if (e.accuracy > 800 && !silent) say('Rough location only', 'Your device only knows where you are to within about ' + (e.accuracy / 1609.344).toFixed(1) + ' miles. Turning on Wi-Fi often helps.');
      }
      me.setLatLng(e.latlng);
      ring.setLatLng(e.latlng).setRadius(e.accuracy);
      if (follow) fresh ? center() : map.panTo(e.latlng);
    });
    map.on('locationerror', e => {
      if (!watching || (last && e.code !== 1)) return;
      const heard = !silent;
      if (e.code !== 3) stop();
      if (!heard) return;
      if (e.code === 3) say('No position yet', 'Still looking. It can take a minute, especially under trees.');
      else say(e.code === 1 ? 'Location is blocked' : 'Your device gave no location', howToAllow() + ' Then reload this page.');
    });
    begin();
    return { position: () => me && last && [last.latitude, last.longitude, last.accuracy] };
  }
  function howToAllow() {
    const ua = navigator.userAgent;
    if (/iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'In Settings, open Privacy & Security, then Location Services, and allow your browser (Safari is listed as Safari Websites).';
    if (/Macintosh/.test(ua)) return 'In System Settings, open Privacy & Security, then Location Services, and turn on your browser. Also allow location for this site in the browser. If you opened this page inside another app, use Safari or Chrome.';
    return 'Allow location for this site in your browser and device settings.';
  }

  // Directions to a place, given as "lat,lng" or an address.
  const google = to => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(to);
  const apple = to => 'https://maps.apple.com/?daddr=' + encodeURIComponent(to);

  return { $, el, link, notes, locator, google, apple };
})();
