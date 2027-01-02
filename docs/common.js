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
  // A note made anywhere else on a map has kind: 'free' and no num. See walk.js.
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
  // once the reader presses the button. found(latlng, meters) hears every position.
  function locator(map, { button, inside, say, away, zoom, pane, quiet, found }) {
    let watching = false, follow = false, silent = quiet, me = null, ring = null, last = null;
    button.hidden = false;
    const facing = compass(button, () => me?.getElement()?.querySelector('.facing'));
    function hide() {
      me?.remove(); ring?.remove();
      me = ring = null;
      facing.update();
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
      facing.ask();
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
      found?.(e.latlng, e.accuracy);
      if (!inside(e.latlng, e.accuracy)) {
        if (first && !silent) say('You are off this map', away(e.latlng, e.accuracy));
        hide();
        return;
      }
      const fresh = !me;
      if (fresh) {
        ring = L.circle(e.latlng, { pane, radius: e.accuracy, color: '#0a5cff', weight: 1, fillOpacity: 0.12, interactive: false }).addTo(map);
        me = L.marker(e.latlng, { interactive: false, keyboard: false, zIndexOffset: 1000, icon: L.divIcon({ className: '', html: dot(), iconSize: [20, 20] }) }).addTo(map);
        if (e.accuracy > 800 && !silent) say('Rough location only', 'Your device only knows where you are to within about ' + (e.accuracy / 1609.344).toFixed(1) + ' miles. Turning on Wi-Fi often helps.');
      }
      me.setLatLng(e.latlng);
      facing.moving(e.speed > 0.7 && e.heading >= 0 ? e.heading : null);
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
  // The button for trails that AVIS's map doesn't show, and the kinds to show when it is
  // on. Every page shares the choice. "present" is the kinds this page has.
  const OTHERS = 'andover-trails-others', HIDDEN = 'andover-trails-hidden-kinds';
  const KINDS = { other: 'Not on AVIS’s map', doubt: 'May not exist', maybe: 'May be closed or abandoned', closed: 'Closed', private: 'On private land', rail: 'Crosses train tracks' };
  function othersButton(present, changed) {
    const button = $('others'), types = el('button', '', 'Types'), panel = el('div'), boxes = {};
    let on = false, hidden = [];
    try {
      on = localStorage.getItem(OTHERS) === '1';
      hidden = (localStorage.getItem(HIDDEN) || '').split(' ').filter(k => k in KINDS);
    } catch { /* starts hidden, with every kind ticked */ }
    types.id = 'types';
    types.type = 'button';
    types.setAttribute('aria-controls', panel.id = 'kinds');
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', 'Other trails to show');
    const open = to => { panel.hidden = !to; types.setAttribute('aria-expanded', to); };
    const draw = () => {
      button.setAttribute('aria-pressed', on);
      types.hidden = !on || !panel.childElementCount;
      if (!on) open(false);
      for (const k in boxes) boxes[k].checked = !hidden.includes(k);
      types.textContent = Object.keys(boxes).some(k => hidden.includes(k)) ? 'Types (filtered)' : 'Types';
    };
    const save = () => {
      try { localStorage.setItem(OTHERS, on ? '1' : '0'); localStorage.setItem(HIDDEN, hidden.join(' ')); } catch { /* this page only */ }
      draw();
      changed();
    };
    for (const k in KINDS) if (present.has(k)) {
      const row = el('label', 'chk'), box = boxes[k] = el('input');
      box.type = 'checkbox';
      box.value = k;
      box.onchange = () => { hidden = hidden.filter(h => h !== k); if (!box.checked) hidden.push(k); save(); };
      row.append(box, KINDS[k]);
      panel.append(row);
    }
    button.onclick = () => { on = !on; save(); if (on && innerWidth > 819) open(true); };
    types.onclick = () => open(panel.hidden);
    button.after(types, panel);
    open(false);
    draw();
    const has = k => on && !hidden.includes(k);
    // show() turns on what is needed to see these kinds.
    return { on: () => on, has, show: (...kinds) => { if (kinds.every(has)) return; on = true; hidden = hidden.filter(h => !kinds.includes(h)); save(); } };
  }
  function dot() {
    const box = el('div', 'here');
    box.append(el('div', 'facing'), el('div', 'me'));
    return box;
  }
  // The way the device is facing, as a beam from the dot. It comes from the compass, or
  // without one from the direction of travel. Compasses point to magnetic north, which is
  // about 14 degrees west of true north in Andover.
  const MAGNETIC = -14;
  function compass(button, beam) {
    // iPhones have one kind of event, with the heading ready made, and ask first.
    const Event = window.DeviceOrientationEvent, absolute = 'ondeviceorientationabsolute' in window;
    const mustAsk = !absolute && typeof Event?.requestPermission === 'function';
    const kind = absolute ? 'deviceorientationabsolute' : 'deviceorientation';
    const offer = el('button', 'facebtn', 'Show which way I’m facing');
    let heading = null, heard = 0, course = null, turned = 0, frame, allowed = !mustAsk;
    offer.type = 'button';
    offer.hidden = true;
    offer.onclick = ask;
    button.after(offer);
    function draw() {
      frame = null;
      const at = beam(), to = heading !== null && Date.now() - heard < 5000 ? heading : course;
      offer.hidden = allowed || !at;
      if (!at) return;
      at.hidden = to === null;
      if (to === null) return;
      turned += ((to - turned) % 360 + 540) % 360 - 180; // the short way round
      at.style.transform = 'rotate(' + turned.toFixed(1) + 'deg)';
    }
    const update = () => { frame ??= requestAnimationFrame(draw); };
    function turn(e) {
      const held = (screen.orientation?.angle ?? window.orientation) || 0, rad = Math.PI / 180;
      let to;
      if (typeof e.webkitCompassHeading === 'number') {
        if (e.webkitCompassHeading < 0 || e.webkitCompassAccuracy < 0) return;
        to = e.webkitCompassHeading + held;
      } else {
        if (!e.absolute || e.alpha === null) return;
        // Where the top of the screen points, or the back of the phone when it is upright.
        const a = e.alpha * rad, b = e.beta * rad, g = e.gamma * rad, h = held * rad;
        const [sa, ca, sb, cb, sg, cg] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(g), Math.cos(g)];
        const x = [ca * cg - sa * sb * sg, cg * sa + ca * sb * sg], y = [-cb * sa, ca * cb], z = [ca * sg + cg * sa * sb, sa * sg - ca * cg * sb];
        const [east, north] = [0, 1].map(i => x[i] * Math.sin(h) + y[i] * Math.cos(h) - z[i]);
        if (Math.hypot(east, north) < 0.2) return;
        to = Math.atan2(east, north) / rad;
      }
      heading = (to + MAGNETIC + 720) % 360;
      heard = Date.now();
      update();
    }
    const start = () => { allowed = true; addEventListener(kind, turn); update(); };
    // iPhones want a tap before they ask about the compass.
    function ask() {
      if (allowed) return;
      Event.requestPermission().then(answer => {
        if (answer === 'granted') return start();
        allowed = true; // they said no, so don't keep offering
        update();
      }).catch(() => {});
    }
    if (mustAsk) ask(); else if (Event) start();
    return { ask, update, moving: to => { course = to; update(); } };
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

  // The same spot as a pin, not a route.
  const googlePin = at => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(at.join(','));
  const applePin = (at, name) => 'https://maps.apple.com/?ll=' + at.join(',') + '&q=' + encodeURIComponent(name);

  // Places the reader has been. Like notes, these stay in this browser.
  // A visit is { id, title, time }, one for each place and day.
  const LOG = 'andover-trails-visits';
  const day = t => new Date(t).toDateString();
  const visits = {
    all() { try { return JSON.parse(localStorage.getItem(LOG)) || []; } catch { return []; } },
    today: id => visits.all().some(v => v.id === id && day(v.time) === day(Date.now())),
    add(place) { return visits.today(place.id) || keep([...visits.all(), { id: place.id, title: place.title, time: Date.now() }]); },
    remove(time) { return keep(visits.all().filter(v => v.time !== time)); },
    // For locator's found: shows "You are at ..." with a button in bar.
    // where(latlng) gives the place at a position, or null.
    offer(bar, where, changed = () => {}) {
      let now = null;
      const show = (place, text) => {
        const button = el('button', 'cta', 'Log this visit'), done = visits.today(place.id);
        button.type = 'button';
        button.onclick = () => {
          const ok = visits.add(place);
          show(place, ok ? '' : 'Not saved. This browser is blocking storage.');
          if (ok) changed();
        };
        bar.replaceChildren(el('span', '', text || (done ? 'Visit logged today: ' : 'You are at ') + place.title), ...(done ? [] : [button]));
        bar.hidden = false;
      };
      return (latlng, meters) => {
        // A very rough position can't tell one place from the next.
        const place = meters > 250 ? null : near(latlng, Math.min(meters, 40)).map(where).find(Boolean) || null;
        if (place?.id === now) return;
        now = place?.id;
        if (place) show(place); else bar.hidden = true;
      };
    },
  };
  function keep(list) {
    try { localStorage.setItem(LOG, JSON.stringify(list)); return true; } catch { return false; }
  }
  // The position itself, then eight points around it.
  const near = (p, meters) => [p, ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => {
    const up = meters / 111320, a = i * Math.PI / 4;
    return { lat: p.lat + up * Math.sin(a), lng: p.lng + up * Math.cos(a) / Math.cos(p.lat * Math.PI / 180) };
  })];
  // Whether a position is inside any of these polygons, given as rings of [lng, lat].
  function within(polygons, p) {
    return polygons.some(rings => {
      let inside = false;
      for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        if ((r[i][1] > p.lat) !== (r[j][1] > p.lat) && p.lng < (r[j][0] - r[i][0]) * (p.lat - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
      }
      return inside;
    });
  }

  // Pinching on a trackpad zooms the map. Left alone, the browser would enlarge the
  // whole page like a picture. Most browsers report the pinch as a wheel with ctrl
  // held; Safari on a Mac has its own gesture events.
  function pinchZoom(map) {
    const box = map.getContainer();
    let zoom = null, center, frame, timer, from;
    const draw = () => { frame = null; map._move(center, zoom, { pinch: true, round: false }); };
    const by = (levels, e) => {
      if (zoom === null) { map._stop(); zoom = map.getZoom(); center = map.getCenter(); map._moveStart(true, false); }
      const off = map.mouseEventToContainerPoint(e).subtract(map.getSize().divideBy(2));
      const held = map.unproject(map.project(center, zoom).add(off), zoom);
      zoom = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), zoom + levels));
      center = map.unproject(map.project(held, zoom).subtract(off), zoom);
      frame ??= requestAnimationFrame(draw);
      clearTimeout(timer);
      timer = setTimeout(end, 160);
    };
    const end = () => {
      cancelAnimationFrame(frame);
      frame = null;
      const to = map._limitZoom(zoom), at = center;
      zoom = null;
      map._resetView(at, to, true);
    };
    const own = e => { e.preventDefault(); e.stopPropagation(); };
    box.addEventListener('wheel', e => {
      if (!e.ctrlKey) return;
      own(e);
      by(-Math.max(-40, Math.min(40, e.deltaY * (e.deltaMode ? 20 : 1))) / 69, e);
    }, { passive: false, capture: true });
    if ('ontouchstart' in window) return; // Leaflet handles fingers on a screen
    box.addEventListener('gesturestart', e => { own(e); from = e.scale; }, { passive: false });
    box.addEventListener('gesturechange', e => { own(e); by(Math.log2(e.scale / from), e); from = e.scale; }, { passive: false });
    box.addEventListener('gestureend', own, { passive: false });
  }

  return { $, el, link, notes, locator, othersButton, google, apple, googlePin, applePin, visits, within, pinchZoom };
})();
