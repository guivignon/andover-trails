// Walks and free notes: recording the reader's path, adding a note anywhere, and
// passing both on as a GPX file. Everything stays in this browser until it is sent.
//
// A browser gives a page no positions while the page is hidden or the screen is
// off (W3C Geolocation, "Request a position"). So the screen is kept awake, a
// dark pocket screen guards against stray touches, and time without positions
// becomes a gap in the path, never a straight line across it.
//
// One walk is { id, area, areaTitle, start, end, heard, meters, missed, source,
// parts: [[[lat, lng, accuracy in meters, ms since start], ...], ...] }
const Walks = (() => {
  const { $, el, notes } = Trails;
  const NOW = 'andover-trails-walk-now', DONE = 'andover-trails-walks';
  const read = (key, none) => { try { return JSON.parse(localStorage.getItem(key)) || none; } catch { return none; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
  const all = () => read(DONE, []);
  const add = walk => write(DONE, [...all().filter(w => w.id !== walk.id), walk]);
  const remove = id => write(DONE, all().filter(w => w.id !== id));
  const current = () => read(NOW, null);

  const apart = (a, b) => {
    const r = Math.PI / 180, x = (b[1] - a[1]) * r * Math.cos((a[0] + b[0]) / 2 * r), y = (b[0] - a[0]) * r;
    return Math.hypot(x, y) * 6371008;
  };
  const lengthOf = parts => parts.reduce((sum, p) => sum + p.slice(1).reduce((s, c, i) => s + apart(p[i], c), 0), 0);
  const miles = m => (m / 1609.344).toFixed(2) + ' mi';
  const span = ms => {
    const min = Math.round(ms / 60000);
    return min < 1 ? 'under a minute' : min < 60 ? min + ' min' : Math.floor(min / 60) + ' hr ' + min % 60 + ' min';
  };
  const about = w => [miles(w.meters), w.end > w.start && span(w.end - w.start), w.missed > 0 && span(w.missed) + ' missing'].filter(Boolean).join(', ');
  const page = area => area === 'pole-hill' ? 'pole-hill.html' : 'area.html?a=' + encodeURIComponent(area);

  // GPX, which QGIS, Strava and most map apps can open.
  const esc = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  function gpx(walks, marks, text) {
    const out = ['<?xml version="1.0" encoding="UTF-8"?>',
      '<gpx version="1.1" creator="Andover trails" xmlns="http://www.topografix.com/GPX/1/1" xmlns:at="https://guivignon.github.io/andover-trails/">',
      '<metadata><name>Andover trails notes and walks</name><desc>' + esc(text) + '</desc></metadata>'];
    for (const n of marks) {
      out.push('<wpt lat="' + n.at[0] + '" lon="' + n.at[1] + '"><time>' + new Date(n.time).toISOString() + '</time><name>' + esc(n.areaTitle + ': ' + (n.num != null ? 'spot ' + n.num + ', ' : '') + n.title)
        + '</name><desc>' + esc([n.choice, n.comment].filter(Boolean).join('. ')) + '</desc></wpt>');
    }
    for (const w of walks) {
      out.push('<trk><name>' + esc(w.areaTitle + ', ' + new Date(w.start).toLocaleString()) + '</name><desc>' + esc(about(w)) + '</desc>');
      for (const part of w.parts) {
        out.push('<trkseg>', ...part.map(p => '<trkpt lat="' + p[0] + '" lon="' + p[1] + '">' + (p[3] == null ? '' : '<time>' + new Date(w.start + p[3]).toISOString() + '</time>')
          + (p[2] == null ? '' : '<extensions><at:accuracy>' + p[2] + '</at:accuracy></extensions>') + '</trkpt>'), '</trkseg>');
      }
      out.push('</trk>');
    }
    return out.concat('</gpx>').join('\n');
  }
  // The walks in a GPX file, as one walk. Throws if there is no path in it.
  function parse(text, name) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const times = [], parts = [];
    for (const seg of doc.querySelectorAll('trkseg, rte')) {
      const part = [];
      for (const p of seg.querySelectorAll('trkpt, rtept')) {
        const at = [+p.getAttribute('lat'), +p.getAttribute('lon')], time = Date.parse(p.querySelector('time')?.textContent);
        if (!p.hasAttribute('lat') || !p.hasAttribute('lon') || !at.every(Number.isFinite)) continue;
        if (time) times.push(time);
        part.push([+at[0].toFixed(6), +at[1].toFixed(6), null, time || null]);
      }
      if (part.length > 1) parts.push(part);
    }
    if (!parts.length) throw Error('No path in this file');
    const start = times.length ? times.reduce((a, b) => Math.min(a, b)) : Date.now(), end = times.length ? times.reduce((a, b) => Math.max(a, b)) : start;
    for (const part of parts) for (const p of part) p[3] = p[3] && p[3] - start;
    return { id: Date.now(), start, end, heard: end, meters: lengthOf(parts), missed: 0, source: name, parts };
  }

  // On pages without a trail map: say that a walk is waiting.
  function remind() {
    const w = current();
    $('walk-waiting')?.remove();
    if (!w) return;
    const bar = el('div'), back = el('a', '', 'Go back to it');
    bar.id = 'walk-waiting';
    back.href = page(w.area);
    bar.append(el('span', '', 'Your walk at ' + w.areaTitle + ' is paused while this page is open.'), back);
    document.body.append(bar);
  }

  // Everything on a trail map. hooks: area, title, position(), card(title, content), reset(), remember(hash), finder (a control for the bar)
  function onMap(map, hooks) {
    map.createPane('walk').style.zIndex = 395;
    const renderer = L.svg({ pane: 'walk', padding: 0.5 }), look = { pane: 'walk', renderer, interactive: false };
    const bar = el('div'), lines = L.layerGroup().addTo(map), pins = L.layerGroup().addTo(map);
    bar.id = 'walk';
    document.querySelector('.cards').append(bar);

    function draw(w) {
      lines.clearLayers();
      if (!w) return;
      for (const [color, weight] of [['#fff', 9], ['#0a5cff', 5]]) for (const p of w.parts) L.polyline(p.map(q => [q[0], q[1]]), { ...look, color, weight }).addTo(lines);
      // Rings mark where the path breaks off and picks up again.
      w.parts.forEach((p, i) => {
        for (const q of [i && p[0], i < w.parts.length - 1 && p.at(-1)]) if (q) L.circleMarker([q[0], q[1]], { ...look, radius: 6, color: '#0a5cff', weight: 3, fillColor: '#fff', fillOpacity: 1 }).addTo(lines);
      });
    }

    // Recording
    let walk = null, watch = null, lock = null, free = null, timer, saved = 0, jumps = 0, trouble = '', weak = false, last = null, sure = false;
    const button = (text, cls, act) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = act; return b; };
    function save(force) {
      if (!walk || (!force && Date.now() - saved < 5000)) return;
      saved = Date.now();
      if (!write(NOW, walk)) trouble = 'Not saving. This browser is blocking storage or is full.';
    }
    async function awake() {
      if (lock || document.hidden || !walk) return;
      try {
        lock = await navigator.wakeLock.request('screen');
        lock.addEventListener('release', () => { lock = null; });
        if (!walk) lock?.release();
      } catch { lock = null; }
      render();
    }
    function listen() {
      navigator.geolocation.clearWatch(watch);
      watch = navigator.geolocation.watchPosition(got, e => {
        if (e.code === 1) trouble = 'Location is blocked, so nothing is being recorded. Allow location for this site.';
        else weak = true;
        render();
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 60000 });
    }
    function got({ coords: c }) {
      if (!walk) return;
      const now = Date.now(), p = [+c.latitude.toFixed(6), +c.longitude.toFixed(6), Math.round(c.accuracy), now - walk.start];
      weak = c.accuracy > 50; // too rough to draw a trail from
      if (weak) { last ??= p; return render(); }
      if (/^Location/.test(trouble)) trouble = '';
      const part = walk.parts.at(-1), prev = part?.at(-1);
      if (!prev) {
        walk.parts.push([p]);
      } else {
        const quiet = now - walk.heard, d = apart(prev, p);
        if (quiet > 120000 || (quiet > 30000 && d > 25)) {
          walk.missed += quiet;
          walk.parts.push([p]);
          draw(walk);
        } else if (d / Math.max(1, (p[3] - prev[3]) / 1000) > 8 && jumps < 3) {
          jumps++; // faster than anyone runs, so probably a stray position
          return;
        } else if (d >= Math.max(4, Math.min(c.accuracy / 2, 10))) {
          part.push(p);
          walk.meters += d;
          draw(walk);
        }
      }
      jumps = 0;
      last = p;
      walk.heard = now;
      save();
      render();
    }
    // Only one tab records at a time.
    const alone = () => !navigator.locks ? Promise.resolve(true) : new Promise(ok => {
      navigator.locks.request('andover-trails-walk', { ifAvailable: true }, got => { ok(!!got); return got && new Promise(r => { free = r; }); }).catch(() => ok(true));
    });
    async function record(w) {
      if (!navigator.geolocation || !isSecureContext) return hooks.card('No location here', 'This browser does not share locations. Open the site in Safari or Chrome instead.');
      if (!await alone()) return hooks.card('Already recording', 'Your walk is being recorded in another tab. Use that one.');
      walk = w;
      trouble = '';
      weak = sure = false;
      navigator.storage?.persist?.().catch(() => {});
      save(true);
      draw(walk);
      listen();
      awake();
      clearInterval(timer);
      timer = setInterval(render, 1000);
      render();
    }
    function start() {
      const now = Date.now();
      hooks.reset();
      record({ id: now, area: hooks.area, areaTitle: hooks.title, start: now, end: now, heard: now, meters: 0, missed: 0, parts: [] });
    }
    function stop() {
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
      walk = watch = null;
      lock?.release();
      free?.();
      free = null;
      if (pocket.open) pocket.close();
    }
    function finish(w) {
      w.end = w.heard;
      w.parts = w.parts.filter(p => p.length > 1);
      const ok = !w.parts.length || add(w);
      if (!ok) { trouble = 'Not saved. This browser is full or blocks storage, so the walk is still open.'; render(); return; }
      stop();
      try { localStorage.removeItem(NOW); } catch { /* nothing was stored */ }
      render();
      if (!w.parts.length) { draw(null); return hooks.card('No walk to save', 'Your phone gave no path good enough to draw.'); }
      show(w, 'Walk saved');
    }
    function show(w, title) {
      const box = el('div'), more = el('a', 'poplink', 'Send it from My notes');
      draw(w);
      more.href = 'notes.html#walks';
      box.append(el('div', '', about(w) + '.' + (w.parts.length > 1 ? ' Rings mark where the path was lost.' : '')), more);
      hooks.card(title, box);
    }

    // The bar at the foot of the map
    const line = el('span'), clock = () => { const s = Math.floor((Date.now() - walk.start) / 1000), two = n => String(n).padStart(2, '0'); return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + two(Math.floor(s / 60) % 60) + ':' + two(s % 60); };
    let drawn = '';
    function render() {
      const waiting = !walk && current(), state = walk ? 'on' + sure : waiting ? 'waiting' : 'off';
      if (state !== drawn) {
        drawn = state;
        bar.className = walk || waiting ? 'busy' : '';
        const note = button('Add a note', 'cta', () => openNote());
        if (walk) {
          bar.replaceChildren(line, button('Pocket screen', 'cta', openPocket), note, button(sure ? 'Tap again to finish' : 'Finish', 'cta', () => {
            if (sure) return finish(walk);
            sure = true;
            render();
            setTimeout(() => { sure = false; render(); }, 4000);
          }));
        } else if (waiting) {
          bar.replaceChildren(line, button('Keep recording', 'cta', () => { const w = current(); if (w) record(w); }), button('Finish', 'cta', () => { const w = current(); if (w) finish(w); }), note);
        } else bar.replaceChildren(button('Log a walk', 'cta', start), note);
        if (hooks.finder) bar.append(hooks.finder);
      }
      let text = '';
      if (walk) {
        text = 'Recording: ' + miles(walk.meters) + ', ' + clock() + (walk.missed ? '. ' + span(walk.missed) + ' missing, while the screen was off or GPS was lost' : '');
        if (trouble) text = trouble;
        else if (!walk.parts.length || weak) text += '. Waiting for a good GPS signal';
        else if (!lock) text += '. Keep the screen on yourself: this browser won’t';
      } else if (waiting) text = trouble || 'Unfinished walk: ' + miles(waiting.meters) + ', from ' + new Date(waiting.start).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
      if (line.textContent !== text) line.textContent = text;
      if (walk && pocket.open) {
        pocketFigures.textContent = miles(walk.meters) + '  ' + clock();
        pocketState.textContent = trouble || (weak ? 'Weak GPS signal' : lock ? 'Recording' : 'Recording, but this phone may turn its screen off');
      }
    }

    // A black screen for the pocket. Only a long press gets out of it.
    const pocket = el('dialog'), pocketState = el('p'), pocketFigures = el('p', 'figures'), hold = el('button', '', 'Press and hold to open the map');
    pocket.id = 'pocket';
    pocket.setAttribute('aria-label', 'Pocket screen');
    hold.type = 'button';
    pocket.append(pocketState, pocketFigures, el('p', '', 'Don’t press the side button. Recording stops while the screen is off.'), hold);
    document.body.append(pocket);
    let holding;
    const leave = () => { if (pocket.open) pocket.close(); };
    hold.onpointerdown = () => { hold.classList.add('held'); clearTimeout(holding); holding = setTimeout(leave, 1200); };
    for (const e of ['pointerup', 'pointercancel', 'pointerleave']) hold.addEventListener(e, () => { hold.classList.remove('held'); clearTimeout(holding); });
    hold.onclick = e => { if (!e.detail) leave(); }; // from a keyboard or screen reader
    pocket.addEventListener('contextmenu', e => e.preventDefault());
    pocket.addEventListener('cancel', e => e.preventDefault());
    pocket.addEventListener('close', () => { hold.classList.remove('held'); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); });
    function openPocket() {
      pocket.showModal();
      pocket.requestFullscreen?.().catch(() => {});
      awake();
      render();
    }

    document.addEventListener('visibilitychange', () => {
      if (!walk) return;
      if (document.hidden) return save(true);
      listen(); // some phones never revive the old watch
      awake();
    });
    addEventListener('pagehide', () => save(true));

    // Notes anywhere on the map
    const KINDS = ['Trail is closed', 'Trail is blocked', 'Intersection is wrong', 'Trail is in the wrong place', 'Trail is missing from the map', 'No trail here', 'Bench, sign or other feature is in the wrong place', 'Feature is missing from the map', 'Something else'];
    let open = null;
    const icon = on => L.divIcon({ className: '', html: el('div', 'spot mine' + (on ? ' open' : ''), '✎'), iconSize: [28, 28] });
    function drawPins() {
      pins.clearLayers();
      for (const [id, n] of Object.entries(notes.all())) {
        if (n.kind !== 'free' || n.area !== hooks.area || id === open?.id) continue;
        L.marker(n.at, { title: n.choice || 'Your note', alt: 'Your note', icon: icon(false) }).on('click', () => openNote(id)).addTo(pins);
      }
    }
    function openNote(id) {
      hooks.reset();
      const old = id && notes.all()[id], here = hooks.position() || (walk && last && last.slice(0, 3)), time = old?.time || Date.now();
      const c = map.getCenter(), at = old?.at || (here ? here.slice(0, 2) : [+c.lat.toFixed(6), +c.lng.toFixed(6)]);
      open = { id: id || 'note:' + hooks.area + '@' + time, at };
      const form = $('sheet'), menu = el('fieldset'), more = el('label', '', 'Anything to add?'), comment = el('textarea'), status = el('span', 'soft');
      const drop = button('Delete note', 'quiet', () => { notes.remove(open.id); hooks.reset(); }), done = button('Done', 'cta', hooks.reset), close = button('×', 'x', hooks.reset), row = el('div', 'acts');
      close.setAttribute('aria-label', 'Close');
      status.setAttribute('role', 'status');
      menu.append(el('legend', '', 'What did you find?'), ...KINDS.map((text, i) => {
        const pick = el('label', 'pick'), radio = el('input');
        radio.type = 'radio'; radio.name = 'choice'; radio.id = 'choice-' + i; radio.value = text;
        radio.checked = old?.choice === text;
        pick.append(radio, el('span', '', text));
        return pick;
      }));
      comment.id = 'comment';
      comment.rows = 2;
      comment.value = old?.comment || '';
      more.append(comment);
      row.append(status, drop, done);
      form.replaceChildren(el('b', '', old ? 'Your note' : 'Add a note'), el('p', '', old || here ? 'The pin is at your position. Tap the map or drag the pin to move it.' : 'Your position isn’t known. Tap the map or drag the pin to the right place.'), menu, more, row, close);
      if (old) form.querySelector('p').textContent = 'Tap the map or drag the pin to move it.';
      const tell = () => { const has = open.id in notes.all(); drop.hidden = !has; status.textContent = has ? 'Saved in My notes' : ''; };
      const keep = () => {
        const choice = form.querySelector('[name=choice]:checked')?.value || '', text = comment.value;
        const ok = !choice && !text.trim() ? notes.remove(open.id)
          : notes.save(open.id, { kind: 'free', area: hooks.area, areaTitle: hooks.title, title: 'Note', text: '', at: open.at, choice, comment: text, time, ...((old?.here || here) && { here: old?.here || here }), ...((old?.walk || walk) && { walk: old?.walk || walk.id }) });
        tell();
        if (!ok) status.textContent = 'Not saved. This browser is blocking storage, so write it down elsewhere.';
      };
      form.oninput = keep;
      form.onsubmit = e => e.preventDefault();
      open.pin = L.marker(at, { draggable: true, title: 'Drag to move', alt: 'Place of this note', zIndexOffset: 2000, icon: icon(true) }).addTo(map);
      open.move = p => { open.at = [+p.lat.toFixed(6), +p.lng.toFixed(6)]; open.pin.setLatLng(p); if (choiceMade()) keep(); };
      const choiceMade = () => form.querySelector('[name=choice]:checked') || comment.value.trim();
      open.pin.on('dragend', () => open.move(open.pin.getLatLng()));
      tell();
      form.hidden = false;
      form.scrollTop = 0;
      drawPins();
      $('map').classList.add('placing'); // taps on trails move the pin too
      $('map').scrollIntoView({ block: 'nearest' });
      const m = $('map').getBoundingClientRect(), f = form.getBoundingClientRect();
      if (map.getZoom() < 17) map.setView(at, 17, { animate: false });
      if (f.width > m.width * 0.8) map.panInside(at, { paddingTopLeft: [100, 90], paddingBottomRight: [40, Math.min(m.height - 120, Math.max(0, m.bottom - f.top)) + 24] });
      else map.panInside(at, { paddingTopLeft: [70, 80], paddingBottomRight: [f.width + 40, 60] });
    }
    // The map page closed the menu, or the reader tapped the map while it was open.
    function closed() {
      if (!open) return;
      open.pin?.remove();
      $('map').classList.remove('placing');
      open = null;
      drawPins();
    }
    const place = latlng => { if (!open) return false; open.move(latlng); return true; };

    function fromHash() {
      const [, kind, id] = location.hash.match(/^#(walk|note)-(\d+)$/) || [];
      if (kind === 'note') { const key = 'note:' + hooks.area + '@' + id; if (key in notes.all()) openNote(key); }
      const w = kind === 'walk' && all().find(w => w.id === +id);
      if (!w) return;
      show(w, w.source || new Date(w.start).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }));
      map.fitBounds(L.latLngBounds(w.parts.flat().map(p => [p[0], p[1]])), { padding: [50, 70], maxZoom: 18 });
    }
    addEventListener('hashchange', fromHash);
    addEventListener('pageshow', drawPins);
    drawPins();
    render();
    // After a reload or a short trip to another page, carry on by itself.
    const w = current();
    if (w && Date.now() - w.heard < 900000) record(w);
    else if (w) draw(w);
    fromHash();
    return { closed, place };
  }

  return { all, add, remove, current, about, page, gpx, parse, apart, remind, onMap };
})();
