{
  // Which area this page shows. Files are in data/<area>/ and img/<area>/.
  const AREA = document.body.dataset.area || new URLSearchParams(location.search).get('a') || '';
  const POLE_HILL = AREA === 'pole-hill';
  // How each trail is drawn. Trails without a known blaze get a map color of
  // their own. A trail that is not listed here still shows, in dark brown.
  const BLAZE = { Blue: '#2b7de0', Red: '#d9292e', Yellow: '#ffcb05', White: '#ffffff' };
  const TRAILS = !POLE_HILL ? { 'Bay Circuit Trail': { color: '#e8590c' } } : {
    'Wood Trail': { color: '#8a5a34', note: 'The old woods road, from the Pole Hill Drive side down along the river.' },
    'Marland Trail': { color: '#8e3f97', labelOn: 'PH-09', note: 'Runs south from Marland Street and forks near the river. The outer branch, by the railroad, goes onto MBTA property for about 270 ft.' },
    'Summit Trail': { note: 'Crosses the 209 ft high point between the Marland Trail and the Dance Hall Trail.' },
    'Dance Hall Trail': { labelOn: 'PH-23', note: 'Passes near the site of the old dance hall and down to the river side.' },
    "John's Trail": { note: 'Curves around the south and east sides of the hill.' },
    'White Trail': { note: 'Climbs from the Wood Trail to the Summit Trail.' },
    'Town Right of Way': { color: '#5d6b64', note: 'Links Tewksbury Street to the reservation, running past house lots. Please stay on the path.' },
    'Canoe launch path': { color: '#0b7f8a', note: 'Short path from the woods road to the river.' },
  };
  const LOOP = ['PH-05', 'PH-13', 'PH-18', 'PH-25', 'PH-34', 'PH-35', 'PH-32', 'PH-26', 'PH-21', 'PH-16', 'PH-15', 'PH-10', 'PH-08', 'PH-17', 'PH-23', 'PH-29'];
  const LOOP_TWICE = ['PH-05', 'PH-13', 'PH-18', 'PH-25']; // walked out and back
  const OTHER = POLE_HILL ? 'Unnamed paths' : 'Unnamed trails', DOUBTFUL = 'Unconfirmed paths';
  // Lines to keep off, from closed.json. Dots are closed or doubtful trails.
  // Yellow and black dashes are paths that nobody should use as they are.
  const SHUT = {
    closed: { name: 'Closed trails', color: '#d0021b', sub: 'Red dots on the map', tip: 'Closed trail', note: 'Closed by the town. Please stay off these.' },
    maybe: { name: 'May be closed or abandoned', color: '#5b3fb5', sub: 'Purple dots on the map', tip: 'May be closed or abandoned',
      note: AREA === 'doyle-link' ? 'The town has closed many trails here, and these may be among them. Please stay off any with a closed sign.' : 'On older or single sources only. They may be overgrown, closed or gone.' },
    private: { name: 'On private land', color: '#231c00', dashed: true, sub: 'Yellow and black dashes. Stay off without permission.', tip: 'On private land',
      note: 'Dashed because these paths are mostly on private land or marked private. Stay off them unless you have the owner’s permission.' },
    rail: { name: 'Crosses live train tracks', color: '#231c00', dashed: true, sub: 'Yellow and black dashes. Do not use.', tip: 'Crosses live train tracks',
      note: 'Dashed because this path crosses live MBTA tracks, and no legal crossing is on record. Trains can come at any time. Do not cross here.' },
  };
  const PRIVATE_NOTE = 'The tax maps show this as private land. Stay off it unless you have the owner’s permission. Where an open trail runs through, keep to the trail and follow the signs.';
  const ON_MAP = ' It shows from the start because AVIS’s map or the state’s has it as a trail. Follow the signs there.';
  const WHY = {
    osm: 'Dashed because OpenStreetMap marks this path as private. Stay off it unless you have the owner’s permission.',
    land: 'Dashed because the tax maps show this path mostly on private land. Stay off it unless you have the owner’s permission.',
    state: 'Dashed because the state’s data shows a path here, but on private land. It may not exist any more. Stay off it unless you have the owner’s permission.',
  };
  const PALETTE = ['#8a5a34', '#8e3f97', '#0b7f8a', '#c2255c', '#2b7de0', '#5c7c0f', '#5f3dc4', '#b08900'];

  const { $, el, link, notes, locator, othersButton, google, apple, googlePin, applePin, visits, within, pinchZoom } = Trails;
  const slug = s => s.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-');
  const miles = m => (m / 1609.344).toFixed(2) + ' mi';
  const load = f => fetch('data/' + AREA + '/' + f).then(r => { if (!r.ok) throw Error(f + ' ' + r.status); return r.json(); });
  const flip = part => part.map(c => [c[1], c[0]]);
  // Meters from a point to a stretch of line, all as [lat, lng].
  const gap = (p, a, b) => {
    const k = Math.cos(p[0] * Math.PI / 180), ax = (a[1] - p[1]) * k, ay = a[0] - p[0], dx = (b[1] - a[1]) * k, dy = b[0] - a[0];
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(ax + t * dx, ay + t * dy) * 111320;
  };
  const lengthOf = parts => parts.reduce((sum, p) => sum + p.slice(1).reduce((s, c, i) => s + L.latLng(p[i]).distanceTo(c), 0), 0);

  const glyph = {
    Entrance: '<rect x="2" y="2" width="18" height="18" rx="3" fill="#123a2c" stroke="#fff" stroke-width="2"/><path d="M7 11h8M11.5 7.500l3.500 3.500-3.500 3.500" stroke="#fff" stroke-width="2" fill="none"/>',
    Parking: '<rect x="1" y="1" width="20" height="20" rx="3" fill="#1559c7" stroke="#fff" stroke-width="2"/><path d="M8 17V5.500h4a3.400 3.400 0 0 1 0 6.800H8" stroke="#fff" stroke-width="2.600" fill="none"/>',
    Viewpoint: '<path d="M11 3l9 16H2z" fill="#123a2c" stroke="#fff" stroke-width="2"/>',
    'River access': '<circle cx="11" cy="11" r="9" fill="#0b7f8a" stroke="#fff" stroke-width="2"/><path d="M5 11q3-3 6 0t6 0" stroke="#fff" stroke-width="2" fill="none"/>',
    Caution: '<path d="M11 2l10 18H1z" fill="#ffd21f" stroke="#231c00" stroke-width="2" stroke-linejoin="round"/><path d="M11 8v6M11 16v2" stroke="#231c00" stroke-width="2"/>',
    Historic: '<rect x="1" y="1" width="20" height="20" rx="3" fill="#5a3517" stroke="#fff" stroke-width="2"/><path d="M5 9l6-4 6 4zM7 10.500v5M11 10.500v5M15 10.500v5M5 17h12" stroke="#fff" stroke-width="1.600" fill="none"/>',
    'Possible historic': '<rect x="1" y="1" width="20" height="20" rx="3" fill="#f6e3b4" stroke="#5a3517" stroke-width="2"/><path d="M8 8.500q0-3 3-3t3 2.700q0 1.600-1.500 2.400T11 13M11 15.300v2" stroke="#5a3517" stroke-width="2" fill="none"/>',
    other: '<circle cx="11" cy="11" r="6" fill="#fff" stroke="#123a2c" stroke-width="3"/>',
  };

  function start([base, trailData, places, spots, about, shut, privateLand, historic]) {
    if (!POLE_HILL) document.title = about.title + ' | Andover trails';
    showAbout(about);
    const narrow = innerWidth < 600;
    const map = L.map('map', { zoomSnap: 0.25, zoomDelta: 0.5, minZoom: 12, maxZoom: 20, scrollWheelZoom: false,
      maxBounds: L.latLngBounds(base.bounds).pad(0.15), zoomControl: false });
    L.control.zoom({ position: 'topleft' }).addTo(map);
    L.control.scale({ position: 'bottomleft', metric: true }).addTo(map);
    map.attributionControl.setPrefix(false).addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, MassGIS');
    pinchZoom?.(map); // missing if the browser still holds the older common.js
    // The wheel scrolls the page until the reader starts using the map.
    map.on('click dragstart', () => map.scrollWheelZoom.enable());
    $('map').addEventListener('mouseleave', () => map.scrollWheelZoom.disable());

    ['bg', 'ctx', 'private', 'historic', 'glow', 'trail', 'text'].forEach((n, i) => { map.createPane(n).style.zIndex = 300 + i * 20; });
    map.getPane('text').style.pointerEvents = 'none';
    // The largest maps draw their background on a canvas, which stays quick on phones.
    const large = base.contours_10ft.features.length && trailData.features.length > 300;
    const draw = { ctx: large ? L.canvas({ pane: 'ctx', padding: 0.4 }) : L.svg({ pane: 'ctx', padding: 0.6 }) };
    for (const p of ['private', 'historic', 'glow', 'trail']) draw[p] = L.svg({ pane: p, padding: 0.6 });
    const reserve = L.geoJSON(base.reservation_boundary);
    const all = L.latLngBounds(trailData.features.flatMap(f => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates).flatMap(flip)));
    map.fitBounds((POLE_HILL ? reserve.getBounds() : all).pad(narrow ? 0 : 0.03));
    map.setMinZoom(Math.min(15, Math.floor(map.getZoom() * 4) / 4 - 0.5));

    // Background
    const images = {
      relief: L.imageOverlay('img/' + AREA + '/relief.jpg', base.bounds, { pane: 'bg' }),
      aerial: L.imageOverlay('img/' + AREA + '/aerial.jpg', base.bounds, { pane: 'bg' }),
    };
    const ctx = (name, style) => L.geoJSON(base[name], { pane: 'ctx', renderer: draw.ctx, interactive: false, style });
    // Leaflet stacks these in the order they are made, so each is made in its place.
    // The two rivers are mostly recorded as a line, drawn about as wide as the water.
    const course = color => L.geoJSON(base.water, { pane: 'ctx', renderer: draw.ctx, interactive: false, style: { color, lineCap: 'round' },
      filter: f => /^(Shawsheen|Merrimack) River$/.test(f.properties.name) && f.geometry.type.endsWith('LineString') });
    const road = (color, minor, main) => Object.assign(ctx('roads', { color }), { size: f => f.properties.minor ? minor : main });
    let river, riverEdge, roadLayers;
    const drawn = L.layerGroup([
      ctx('open_space', { stroke: false, fillColor: '#4d9a5f', fillOpacity: 0.22 }),
      ctx('contours_10ft', f => ({ color: '#7d5b3d', weight: f.properties.elev_ft % 50 ? 0.7 : 1.5, opacity: 0.5 })),
      riverEdge = course('#4f9fc4'),
      ctx('water', { color: '#4f9fc4', weight: 1, fillColor: '#a5d5ea', fillOpacity: 1 }),
      river = course('#a5d5ea'),
      ctx('buildings', { stroke: false, fillColor: '#a39a90', fillOpacity: 0.65 }),
      ...(roadLayers = [road('#8b948f', 5, 9), road('#fff', 3.5, 7)]),
      ctx('railway', { color: '#3a3f3c', weight: 3, dashArray: '10 5' }),
    ]);
    const edge = ctx('reservation_boundary', { color: '#1f6b43', weight: 2.5, fill: false });
    function background(name) {
      for (const k in images) k === name ? images[k].addTo(map) : images[k].remove();
      name === 'relief' ? drawn.addTo(map) : drawn.remove();
      edge.remove().addTo(map).setStyle({ color: name === 'relief' ? '#1f6b43' : '#c8ffd9' });
      $('bg-relief').setAttribute('aria-pressed', name === 'relief');
      $('bg-aerial').setAttribute('aria-pressed', name === 'aerial');
    }
    $('bg-relief').onclick = () => background('relief');
    $('bg-aerial').onclick = () => background('aerial');
    background('relief');
    $('layers').onclick = () => $('layers').setAttribute('aria-expanded', $('tools').classList.toggle('open'));

    // Private land the paths cross or run beside: thin red stripes, left clear along open trails
    const NS = 'http://www.w3.org/2000/svg';
    const stripes = document.createElementNS(NS, 'svg');
    stripes.setAttribute('aria-hidden', 'true');
    stripes.style.cssText = 'position:absolute;width:0;height:0';
    stripes.innerHTML = '<defs><pattern id="stripes" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M1 0V9" stroke="#d0021b" stroke-width="1.5"/></pattern></defs>';
    document.body.append(stripes);
    const striped = L.geoJSON(privateLand, { pane: 'private', renderer: draw.private, style: { stroke: false, fillColor: 'url(#stripes)', fillOpacity: 0.75, fillRule: 'evenodd' } })
      .on('click', e => {
        L.DomEvent.stopPropagation(e);
        if (chosen) clear();
        card('Private land', PRIVATE_NOTE);
      }).addTo(map);
    $('private-row').hidden = !privateLand.features.length;
    $('show-private').onchange = e => e.target.checked ? striped.addTo(map) : striped.remove();

    // Trails
    // Trails that AVIS's map shows are always drawn. The rest wait for the button.
    const groups = new Map(), segments = [];
    let picked = 0;
    const mapped = L.layerGroup().addTo(map), rest = {};
    const kindOf = p => p.state || (p.unconfirmed ? 'doubt' : 'other');
    const layerFor = p => p.mapped ? mapped : rest[kindOf(p)] ??= L.layerGroup();
    const others = othersButton(new Set([...trailData.features, ...shut.features].filter(f => !f.properties.mapped).map(f => kindOf(f.properties))), () => {
      if (chosen) clear();
      showOthers();
      trailList();
      nameLines();
      drawLabels();
    });
    function showOthers() {
      for (const k in rest) {
        if (!others.has(k)) { rest[k].remove(); continue; }
        rest[k].addTo(map); // under the trails already there
        rest[k].getLayers().reverse().forEach(l => l.bringToBack?.());
      }
      for (const s of checks) if (s.aside) others.has(s.aside) ? s.marker.addTo(spotLayer) : spotLayer.removeLayer(s.marker);
    }
    const inView = s => s.mapped || others.has(s.kind), seen = g => g.segs.filter(inView);
    for (const f of trailData.features) {
      const p = f.properties, name = p.name || (p.unconfirmed && !POLE_HILL ? DOUBTFUL : OTHER);
      const parts = (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates).map(flip);
      const look = TRAILS[name] || {}, blaze = BLAZE[p.blaze_color];
      if (!groups.has(name) && !POLE_HILL && p.name && !look.color) TRAILS[name] = { color: PALETTE[picked++ % PALETTE.length] };
      const color = blaze || TRAILS[name]?.color || (POLE_HILL ? '#4a3a2c' : '#b3261e');
      if (!groups.has(name)) groups.set(name, { name, color, blaze: p.blaze_color, note: look.note, segs: [] });
      const layer = layerFor(p), thin = !p.name && (POLE_HILL || p.unconfirmed);
      const opts = { pane: 'trail', renderer: draw.trail, noClip: true, smoothFactor: 0, lineCap: 'round' };
      const casing = L.polyline(parts, { ...opts, color: thin ? '#fff' : '#14261e', weight: thin ? 5 : 7.5, interactive: false }).addTo(layer);
      const line = L.polyline(parts, { ...opts, color: thin ? '#3c4a43' : color, weight: thin ? 2.5 : 4.5, dashArray: p.unconfirmed ? '6 6' : null, interactive: false }).addTo(layer);
      const hit = L.polyline(parts, { ...opts, color: '#000', opacity: 0, weight: 24 }).addTo(layer);
      const seg = { id: p.trail_id, mapped: !!p.mapped, kind: kindOf(p), name, parts, length: lengthOf(parts), layers: [casing, line], weights: thin ? [5, 2.5] : [7.5, 4.5] };
      hit.on('click', e => { L.DomEvent.stopPropagation(e); select(name); });
      hit.bindTooltip(document.createTextNode(p.unconfirmed ? 'Unconfirmed path' : p.name || 'Unnamed path').textContent.replace(/[&<]/g, ''), { sticky: true });
      segments.push(seg);
      groups.get(name).segs.push(seg);
    }
    // Zoomed out, lines get thinner and signs smaller, so a large map stays readable.
    function fitLines() {
      const z = map.getZoom(), k = z >= 16 ? 1 : z >= 15 ? 0.7 : z >= 14 ? 0.4 : 0.22, t = z >= 15 ? 1 : z >= 14 ? 0.75 : 0.55;
      for (const l of roadLayers) l.setStyle(f => ({ weight: Math.max(0.6, l.size(f) * k) }));
      const wide = Math.max(2.5, 14 / (156543 * Math.cos(42.65 * Math.PI / 180) / 2 ** z));
      river.setStyle({ weight: wide });
      riverEdge.setStyle({ weight: wide + 2 });
      for (const s of segments) s.layers.forEach((l, i) => l.setStyle({ weight: s.weights[i] * t }));
      $('map').classList.toggle('wide', z < 15);
    }
    // Closed trails, and ones that may be closed or abandoned
    for (const f of shut.features) {
      const shutLayer = layerFor(f.properties);
      const look = SHUT[f.properties.state], parts = f.geometry.coordinates.map(flip);
      const opts = { pane: 'trail', renderer: draw.trail, noClip: true, smoothFactor: 0, interactive: false };
      const under = L.polyline(parts, { ...opts, color: look.dashed ? '#ffd21f' : '#fff', weight: look.dashed ? 6 : 8, opacity: look.dashed ? 1 : 0.8 }).addTo(shutLayer);
      const dots = L.polyline(parts, { ...opts, color: look.color, ...(look.dashed ? { weight: 3, dashArray: '7 7', lineCap: 'butt' } : { weight: 5, dashArray: '0.1 9' }) }).addTo(shutLayer);
      L.polyline(parts, { ...opts, interactive: true, color: '#000', opacity: 0, weight: 24 })
        .on('click', e => { L.DomEvent.stopPropagation(e); select(look.name, seg, (WHY[f.properties.why] || look.note) + (f.properties.mapped ? ON_MAP : '')); }).bindTooltip(look.tip, { sticky: true }).addTo(shutLayer);
      const seg = { id: f.properties.trail_id, mapped: !!f.properties.mapped, kind: f.properties.state, name: look.name, parts, length: lengthOf(parts), layers: [under, dots], weights: look.dashed ? [6, 3] : [8, 5] };
      segments.push(seg);
      if (!groups.has(look.name)) groups.set(look.name, { ...look, shut: true, segs: [] });
      groups.get(look.name).segs.push(seg);
    }
    // A no-entry sign on the longer closed trails
    for (const s of groups.get(SHUT.closed.name)?.segs || []) {
      if (s.length < 90) continue;
      const line = s.parts.reduce((a, b) => lengthOf([b]) > lengthOf([a]) ? b : a);
      L.marker(line[Math.floor(line.length / 2)], { interactive: false, keyboard: false, icon: L.divIcon({ className: '', html: el('div', 'noentry'), iconSize: [20, 20] }) }).addTo(rest.closed);
    }
    for (const s of groups.get(SHUT.rail.name)?.segs || []) {
      const line = s.parts.reduce((a, b) => lengthOf([b]) > lengthOf([a]) ? b : a), pin = el('div', 'pin minor');
      pin.innerHTML = '<svg viewBox="0 0 22 22" aria-hidden="true">' + glyph.Caution + '</svg>';
      L.marker(line[Math.floor(line.length / 2)], { interactive: false, keyboard: false, icon: L.divIcon({ className: '', html: pin, iconSize: [22, 22] }) }).addTo(rest.rail);
    }

    // Names that follow their line. Trail names go first, then road names,
    // longest road first. A name that would touch anything already placed moves
    // along its line, or is left out until the reader zooms in.
    const labels = [];
    const lineLabel = (parts, text, cls) => labels.push({ text, cls, id: 'label' + labels.length,
      lines: [...parts].sort((a, b) => lengthOf([b]) - lengthOf([a])).slice(0, 6).map(l => l[0][1] > l[l.length - 1][1] ? [...l].reverse() : l) });
    const nameLines = () => {
    labels.length = 0;
    for (const g of groups.values()) {
      if (!seen(g).length || g.name === OTHER || g.name === DOUBTFUL || g.shut) continue;
      const first = seen(g).find(s => s.id === TRAILS[g.name]?.labelOn);
      lineLabel(first ? first.parts : seen(g).flatMap(s => s.parts), g.name, 'tl');
    }
    const roads = new Map();
    for (const f of base.roads.features) {
      if (!f.properties.name) continue;
      const parts = (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates).map(flip);
      roads.set(f.properties.name, [...(roads.get(f.properties.name) || []), ...parts]);
    }
    for (const [name, parts] of [...roads].sort((a, b) => lengthOf(b[1]) - lengthOf(a[1]))) lineLabel(parts, name, 'rl');
    };
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'leaflet-zoom-hide');
    svg.style.cssText = 'position:absolute;overflow:visible;width:1px;height:1px';
    map.getPane('text').append(svg);
    const pen = document.createElement('canvas').getContext('2d');
    const widthOf = l => {
      pen.font = (l.cls === 'tl' ? '700 14px' : '600 13px') + ' "National Park","Trebuchet MS",sans-serif';
      return pen.measureText(l.text).width;
    };
    const steps = pts => { // a point every 4 pixels
      const px = pts.map(c => map.latLngToLayerPoint(c)), even = [];
      let carry = 0;
      for (let i = 1; i < px.length; i++) {
        const a = px[i - 1], d = a.distanceTo(px[i]);
        for (; carry <= d; carry += 4) even.push(a.add(px[i].subtract(a).multiplyBy(carry / (d || 1))));
        carry -= d;
      }
      return even;
    };
    // A gently smoothed stretch of the line, so letters don't collide at bends.
    function stretch(even, width, where) {
      const room = Math.ceil((width + 24) / 4);
      if (even.length < room) return null; // no room at this zoom
      const from = Math.round((even.length - room) * where), mid = even.slice(from, from + room);
      const soft = mid.map((_, i) => {
        const r = Math.min(14, i, mid.length - 1 - i), near = mid.slice(i - r, i + r + 1);
        return near.reduce((s, q) => s.add(q), L.point(0, 0)).divideBy(near.length);
      });
      const heading = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
      for (let i = 4; i < soft.length - 4; i++) {
        const turn = Math.abs(heading(soft[i - 4], soft[i]) - heading(soft[i], soft[i + 4]));
        if (Math.min(turn, 2 * Math.PI - turn) > 0.38) return null; // letters would run into each other
      }
      let run = 0;
      for (let i = 1; i < soft.length; i++) run += soft[i].distanceTo(soft[i - 1]);
      // Too tight a bend, or not enough left for the whole name
      return run < width + 4 || soft[0].distanceTo(soft[soft.length - 1]) < run * 0.88 ? null : soft;
    }
    const discs = (box, corner) => { // a rectangle on the page, as a row of circles
      const r = box.height / 2, out = [];
      if (!r) return out;
      for (let x = Math.min(r, box.width / 2); ; x += r) {
        out.push({ x: box.left - corner.left + Math.min(x, box.width - r), y: box.top - corner.top + r, r: r + 1 });
        if (x >= box.width - r) return out;
      }
    };
    const touches = (a, b) => a.some(p => b.some(q => (p.x - q.x) ** 2 + (p.y - q.y) ** 2 < (p.r + q.r) ** 2));
    function drawLabels() {
      $('map').classList.toggle('far', map.getZoom() < 17);
      const corner = map.getPane('mapPane').getBoundingClientRect(), taken = [];
      const signs = [...document.querySelectorAll('#map .pin, #map .spot')];
      for (const e of signs) taken.push(...discs((e.querySelector('svg') || e).getBoundingClientRect(), corner));
      // Names of entrances and other places
      for (const e of signs) {
        const name = e.querySelector('span');
        if (!name) continue;
        name.classList.remove('gone');
        const box = name.getBoundingClientRect();
        if (!box.width) continue;
        const own = discs((e.querySelector('svg')).getBoundingClientRect(), corner);
        const row = discs(box, corner), others = taken.filter(t => !own.some(o => o.x === t.x && o.y === t.y));
        if (touches(row, others)) name.classList.add('gone');
        else taken.push(...row);
      }
      svg.replaceChildren();
      for (const l of labels) {
        const width = widthOf(l);
        let path = null, row;
        search: for (const line of l.lines) {
          const even = steps(line);
          for (const where of [0.5, 0.35, 0.65, 0.2, 0.8, 0.05, 0.95]) {
            const soft = stretch(even, width, where);
            if (!soft) continue;
            // Trail names sit above their line, road names on it.
            row = soft.map((p, i) => {
              const a = soft[Math.max(0, i - 1)], b = soft[Math.min(soft.length - 1, i + 1)], d = a.distanceTo(b) || 1, up = l.cls === 'tl' ? 12 : 0;
              return { x: p.x + (b.y - a.y) / d * up, y: p.y - (b.x - a.x) / d * up, r: 9 };
            });
            if (!touches(row, taken)) { path = soft; break search; }
          }
        }
        if (!path) continue;
        taken.push(...row);
        const track = document.createElementNS(NS, 'path'), text = document.createElementNS(NS, 'text'), tp = document.createElementNS(NS, 'textPath');
        track.id = l.id;
        track.setAttribute('fill', 'none');
        track.setAttribute('d', 'M' + path.map(q => q.x.toFixed(1) + ' ' + q.y.toFixed(1)).join('L'));
        text.setAttribute('class', l.cls);
        text.setAttribute('dy', l.cls === 'tl' ? -7 : 4);
        text.setAttribute('text-anchor', 'middle');
        tp.setAttribute('href', '#' + l.id);
        tp.setAttribute('startOffset', '50%');
        tp.textContent = l.text;
        text.append(tp);
        const halo = text.cloneNode(true);
        halo.classList.add('halo');
        svg.append(track, halo, text);
      }
    }

    // Places
    const crowded = places.features.filter(f => f.properties.kind === 'Entrance').length > 5;
    for (const f of places.features) {
      const p = f.properties, pin = el('div', 'pin' + (p.kind !== 'Entrance' ? ' minor' : crowded ? ' minor many' : narrow ? ' under' : ''));
      pin.innerHTML = '<svg viewBox="0 0 22 22" aria-hidden="true">' + (glyph[p.kind] || glyph.other) + '</svg>';
      pin.append(el('span', '', (narrow ? p.name.replace(' entrance', '') : p.name) + (p.approx ? ' (approx.)' : '')));
      L.marker(flip([f.geometry.coordinates])[0], { interactive: false, keyboard: false, icon: L.divIcon({ className: '', html: pin, iconSize: [22, 22] }) }).addTo(map);
    }

    // Historic features: a pale band under the trails, and a sign that tells the story.
    // A broken band is only a shape in the elevation data, not backed by a source.
    const old = L.layerGroup(), stories = [];
    for (const f of historic.features) {
      const same = stories.filter(s => s.name === f.properties.name).length; // two dams can share a name
      const hash = 'historic-' + slug(f.properties.name) + (same ? '-' + (same + 1) : '');
      const p = f.properties, sure = p.state === 'known', at = flip([p.at || f.geometry.coordinates])[0];
      const tell = () => {
        if (chosen) clear();
        highlight(null);
        const box = el('div');
        box.className = 'story';
        box.append(el('div', 'proof', sure ? 'Historic feature' : 'Possible historic feature, not confirmed'));
        const words = el('div', '', p.text);
        for (const i of p.images || []) { // photos, old maps and elevation pictures. A tap opens the full picture
          const fig = el('figure'), img = el('img'), open = el('a'), cap = el('figcaption', 'soft', i.caption + ' ');
          Object.assign(img, { src: i.src, alt: i.alt, width: i.w, height: i.h });
          open.href = i.src;
          open.target = '_blank';
          open.append(img);
          cap.append(link(i.credit, i.credit_url), i.license ? ', ' + i.license : '');
          fig.append(open, cap);
          box.append(fig);
          if (!words.parentNode) box.append(words); // the first picture goes above the text
        }
        if (!words.parentNode) box.append(words);
        if (p.photo_links) {
          const more = el('div', 'soft', 'See photos: ');
          p.photo_links.forEach((s, i) => more.append(i ? ', ' : '', link(s.name, s.url)));
          box.append(more);
        }
        if (p.sources) {
          const from = el('div', 'soft', p.sources.length > 1 ? 'Sources: ' : 'Source: ');
          p.sources.forEach((s, i) => from.append(i ? ', ' : '', link(s.name, s.url)));
          box.append(from);
        }
        card(p.name + (p.approx ? ' (approx.)' : ''), box);
        const m = $('map').getBoundingClientRect(), top = $('info').getBoundingClientRect().top;
        map.panInside(at, { animate: false, paddingTopLeft: [70, 125], paddingBottomRight: [40, Math.min(m.height - 160, m.bottom - top + 24)] });
        remember(hash);
      };
      if (f.geometry.type !== 'Point') {
        const parts = f.geometry.coordinates.map(flip), opts = { pane: 'historic', renderer: draw.historic, smoothFactor: 0, lineCap: 'butt', dashArray: sure ? null : '12 7', interactive: false };
        L.polyline(parts, { ...opts, color: '#5a3517', weight: 15 }).addTo(old);
        L.polyline(parts, { ...opts, color: '#f6e3b4', weight: 11 }).addTo(old);
      }
      const pin = el('div', 'pin minor'), label = p.name + (p.approx ? ' (approx.)' : '');
      pin.innerHTML = '<svg viewBox="0 0 22 22" aria-hidden="true">' + glyph[sure ? 'Historic' : 'Possible historic'] + '</svg>';
      pin.append(el('span', '', label));
      L.marker(at, { title: label, alt: label, icon: L.divIcon({ className: 'oldmark', html: pin, iconSize: [30, 30] }) }).on('click', tell).addTo(old);
      stories.push({ hash, name: p.name, at, tell });
    }
    const showOld = $('show-historic'); // missing if the browser still holds the older page
    if (showOld) {
      showOld.closest('label').hidden = !stories.length;
      showOld.onchange = () => { if (showOld.checked) old.addTo(map); else old.remove(); drawLabels(); };
    }
    old.addTo(map);

    // Parking. A tap offers the spot in Google Maps or Apple Maps.
    for (const p of about.parking_spots) {
      const pin = el('div', 'pin');
      pin.innerHTML = '<svg viewBox="0 0 22 22" aria-hidden="true">' + glyph.Parking + '</svg>';
      L.marker(p.at, { title: 'Parking: ' + p.name, alt: 'Parking: ' + p.name, zIndexOffset: 500, icon: L.divIcon({ className: 'parkmark', html: pin, iconSize: [30, 30] }) }).on('click', () => {
        highlight(null);
        press(null);
        const box = el('div'), row = el('p', 'maps');
        if (p.note) box.append(el('div', '', p.note));
        row.append(link('Google Maps', googlePin(p.at)), ' ', link('Apple Maps', applePin(p.at, p.name)));
        box.append(row);
        card(p.label ? p.label + ': ' + p.name : /park/i.test(p.name) ? p.name : 'Parking: ' + p.name, box);
        map.panInside(p.at, { paddingTopLeft: [70, 80], paddingBottomRight: [40, 260] });
      }).addTo(map);
    }

    // Choosing a trail or the loop
    let glow = null, chosen = null, walking = null, ghost = null;
    function highlight(segs) {
      glow?.remove();
      glow = segs && L.polyline(segs.flatMap(s => s.parts), { pane: 'glow', renderer: draw.glow, color: '#ff8a00', weight: 17, opacity: 0.85, interactive: false }).addTo(map);
      for (const s of segments) for (const l of s.layers) l.setStyle({ opacity: !segs || segs.includes(s) ? 1 : 0.35 });
    }
    function card(title, text) {
      closeSpot();
      ghost?.remove();
      const close = el('button', '', '×');
      close.setAttribute('aria-label', 'Clear selection');
      close.onclick = clear;
      $('info').replaceChildren(el('b', '', title), text.nodeType ? text : el('div', '', text), close);
      $('info').hidden = false;
    }
    function show(title, text, segs) {
      highlight(segs);
      card(title, text);
      const b = L.latLngBounds(segs.flatMap(s => s.parts.flat()));
      map.flyToBounds(b, { paddingTopLeft: [40, 70], paddingBottomRight: [40, narrow ? 220 : 150], maxZoom: 18, duration: 0.6, animate: !matchMedia('(prefers-reduced-motion:reduce)').matches });
    }
    function press(name) {
      chosen = name;
      for (const b of document.querySelectorAll('#trails button')) b.setAttribute('aria-pressed', b.dataset.name === name);
    }
    function remember(hash) { try { history.replaceState(null, '', '#' + hash); } catch { /* the link just won't update */ } }
    function clear() {
      closeSpot();
      ghost?.remove();
      highlight(null);
      press(null);
      $('info').hidden = true;
      remember('map-section');
    }
    function select(name, one, why) {
      const g = groups.get(name);
      if (!g) return;
      if (one) { // a single path to keep off, with its own reason
        press(name);
        highlight([one]);
        card(name, miles(one.length) + '. ' + (why || g.note));
        return;
      }
      if (!seen(g).length) others.show(...new Set(g.segs.map(s => s.kind)));
      press(name);
      show(name, [miles(far(seen(g))) + (POLE_HILL ? '' : ' on this map'), g.blaze ? g.blaze.toLowerCase() + ' blazes' : ''].filter(Boolean).join(', ') + '. ' + (g.note || ''), seen(g));
      remember(slug(name));
    }
    map.on('click', e => { if (walking?.place(e.latlng)) return; closeSpot(); if (!$('info').hidden) clear(); });

    nameLines();

    if (POLE_HILL) {
    const loop = segments.filter(s => LOOP.includes(s.id));
    const loopLength = loop.reduce((sum, s) => sum + s.length * (LOOP_TWICE.includes(s.id) ? 2 : 1), 0);
    if (loop.length === LOOP.length) $('loop-len').textContent = (loopLength / 1609.344).toFixed(1) + ' miles';
    else { $('loop').hidden = true; } // a loop segment was renamed or removed in QGIS
    $('show-loop').onclick = () => {
      if (!loop.every(inView)) others.show(...new Set(loop.filter(s => !inView(s)).map(s => s.kind)));
      press(null);
      chosen = 'loop';
      show('Along the river and over the hill', miles(loopLength) + ' from the Pole Hill Drive entrance.', loop);
      $('map').scrollIntoView({ block: 'center' });
    };
    }

    // Spots to check in person
    // A spot with "settled" text has been dealt with. It has no pin, but can still be found.
    const spotLayer = L.layerGroup(), checks = [], settled = [];
    const aside = at => {
      const away = list => Math.min(...list.flatMap(s => s.parts.flatMap(p => p.slice(1).map((c, i) => gap(at, p[i], c)))), 1e9);
      const near = away(segments.filter(s => s.mapped));
      if (near <= 15) return null;
      const [d, kind] = Object.keys(rest).map(k => [away(segments.filter(s => !s.mapped && s.kind === k)), k]).sort((a, b) => a[0] - b[0])[0] || [1e9];
      return d < near ? kind : null; // the kind of trail it is about
    };
    for (const f of spots.features) {
      const p = f.properties;
      if (f.geometry.type !== 'Point') {
        L.polyline(flip(f.geometry.coordinates), { pane: 'trail', renderer: draw.trail, color: '#6a1fb0', weight: 3, dashArray: '4 6', interactive: false }).addTo(spotLayer);
        continue;
      }
      const at = flip([f.geometry.coordinates])[0];
      if (p.settled) { settled.push({ ...p, at }); continue; }
      const id = notes.id(AREA, at), face = el('div', 'spot', p.num);
      const s = { ...p, at, id, face };
      s.marker = L.marker(at, { title: p.title, alt: 'Spot ' + p.num, icon: L.divIcon({ className: '', html: face, iconSize: [28, 28] }) })
        .on('click', () => openSpot(s)).addTo(spotLayer);
      // A spot about a hidden trail is hidden with it.
      s.aside = aside(at);
      checks.push(s);
      mark(s);
    }
    function mark(s) {
      const done = s.id in notes.all();
      s.face.classList.toggle('done', done);
      s.face.textContent = done ? '✓' : s.num;
    }

    // The menu for one spot. Everything is saved as soon as it is chosen or typed.
    function openSpot(s) {
      ghost?.remove();
      walking?.closed();
      highlight(null);
      press(null);
      $('info').hidden = true;
      for (const o of checks) o.face.classList.toggle('open', o === s);
      const saved = notes.all()[s.id] || {}, form = $('sheet');
      const close = el('button', 'x', '×'), menu = el('fieldset'), more = el('label', '', 'Anything to add?');
      const comment = el('textarea'), status = el('span', 'soft'), drop = el('button', 'quiet', 'Delete note'), done = el('button', 'cta', 'Done');
      for (const b of [close, drop, done]) b.type = 'button';
      close.setAttribute('aria-label', 'Close');
      status.setAttribute('role', 'status');
      menu.append(el('legend', '', 'What did you find?'), ...choices(s.title).map((text, i) => {
        const pick = el('label', 'pick'), radio = el('input');
        radio.type = 'radio'; radio.name = 'choice'; radio.id = 'choice-' + i; radio.value = text;
        radio.checked = saved.choice === text;
        pick.append(radio, el('span', '', text));
        return pick;
      }));
      comment.id = 'comment';
      comment.rows = 2;
      comment.value = saved.comment || '';
      more.append(comment);
      const row = el('div', 'acts');
      row.append(status, drop, done);
      form.replaceChildren(el('b', '', s.num + '. ' + s.title), el('p', '', s.text), menu, more, row, close);
      const tell = () => { const has = s.id in notes.all(); drop.hidden = !has; status.textContent = has ? 'Saved in My notes' : ''; };
      form.oninput = () => {
        const choice = form.querySelector('[name=choice]:checked')?.value || '', text = comment.value;
        const here = where.position() || notes.all()[s.id]?.here;
        const ok = !choice && !text.trim() ? notes.remove(s.id)
          : notes.save(s.id, { area: AREA, areaTitle: about.title, num: s.num, title: s.title, text: s.text, at: s.at, choice, comment: text, time: Date.now(), ...(here && { here }) });
        mark(s);
        tell();
        if (!ok) status.textContent = 'Not saved. This browser is blocking storage, so write it down elsewhere.';
      };
      form.onsubmit = e => e.preventDefault();
      drop.onclick = () => { notes.remove(s.id); openSpot(s); mark(s); };
      close.onclick = done.onclick = closeSpot;
      tell();
      form.scrollTop = 0;
      form.hidden = false;
      remember('spot-' + s.num);
      // Keep the spot in view beside or above the menu.
      const m = $('map').getBoundingClientRect(), f = form.getBoundingClientRect();
      if (f.width > m.width * 0.8) map.panInside(s.at, { paddingTopLeft: [100, 180], paddingBottomRight: [40, Math.min(m.height - 200, Math.max(0, m.bottom - f.top)) + 24] });
      else map.panInside(s.at, { paddingTopLeft: [70, 80], paddingBottomRight: [f.width + 40, 60] });
    }
    // Finding a spot by its number
    function goTo(s) {
      if (s.aside) others.show(s.aside);
      if (!$('show-spots').checked) $('show-spots').click();
      map.setView(s.at, Math.max(map.getZoom(), 18), { animate: false });
      $('map').scrollIntoView({ block: innerWidth < 820 ? 'start' : 'nearest', behavior: 'instant' }); // before the menu measures the room left
      if (!s.settled) return openSpot(s);
      highlight(null);
      press(null);
      card(s.num + '. ' + s.title, s.settled);
      ghost = L.marker(s.at, { interactive: false, keyboard: false, icon: L.divIcon({ className: '', html: el('div', 'spot settled', s.num), iconSize: [28, 28] }) }).addTo(map);
      const m = $('map').getBoundingClientRect(), top = $('info').getBoundingClientRect().top;
      map.panInside(s.at, { paddingTopLeft: [80, 80], paddingBottomRight: [40, Math.min(m.height - 120, m.bottom - top + 24)] });
      remember('spot-' + s.num);
    }
    function finder() {
      const list = [...checks, ...settled].sort((a, b) => a.num - b.num);
      if (!list.length) return null;
      const label = el('label', 'cta filepick', 'Find a spot'), pick = el('select');
      const fill = () => pick.replaceChildren(new Option('Go to spot…', ''), ...list.map(s => new Option(s.num + '. ' + s.title + (s.settled ? ' (settled)' : s.id in notes.all() ? ' (noted)' : ''), s.num)));
      pick.setAttribute('aria-label', 'Find a spot to check by its number');
      pick.onfocus = pick.onpointerdown = () => { if (pick.value === '') fill(); };
      pick.onchange = () => { const s = list.find(s => s.num === +pick.value); pick.value = ''; if (s) goTo(s); };
      fill();
      label.append(pick);
      return label;
    }
    function closeSpot() {
      if ($('sheet').hidden) return;
      $('sheet').hidden = true;
      walking?.closed();
      for (const o of checks) o.face.classList.remove('open');
      remember('map-section');
    }
    addEventListener('pageshow', () => checks.forEach(mark));
    if ($('show-spots').checked) spotLayer.addTo(map);
    $('show-spots').onchange = e => { if (e.target.checked) spotLayer.addTo(map); else { spotLayer.remove(); closeSpot(); } drawLabels(); };

    // Your position, and a button to log a visit while you are here
    const land = base.reservation_boundary.features.flatMap(f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates);
    const area = L.latLngBounds(base.bounds);
    const where = locator(map, { button: $('locate'), inside: p => area.contains(p), say: card, zoom: 18, pane: 'glow', quiet: true, found: visits.offer($('visit'), p => within(land, p) ? { id: AREA, title: about.title } : null),
      away: p => 'About ' + (p.distanceTo(area.getCenter()) / 1609.344).toFixed(1) + ' miles from the middle of it. Your dot will show when you get there.' });

    // Walks, and notes anywhere on the map
    if (typeof Walks !== 'undefined') walking = Walks.onMap(map, { area: AREA, title: about.title, position: where.position, card, reset: clear, remember, finder: finder() });

    // Trail list
    const other = groups.get(OTHER);
    const doubt = groups.get(DOUBTFUL);
    if (doubt) doubt.note = 'On OpenStreetMap, but not on the other maps checked. They may not be real trails.';
    const far = segs => segs.reduce((sum, s) => sum + s.length, 0);
    if (other) other.note = !POLE_HILL ? 'Trails with no name on the maps checked.' : 'Short connecting paths. The dashed ones are not on the Andover Trails map and may not be real trails.';
    function trailList() {
    const rows = [...groups.values()].filter(g => seen(g).length).sort((a, b) => !!a.shut - !!b.shut || (a === doubt) - (b === doubt) || (a === other) - (b === other) || !a.blaze - !b.blaze || far(seen(b)) - far(seen(a)));
    $('trails').replaceChildren(...rows.map(g => {
      const li = el('li'), b = el('button'), name = el('span', '', g.name), mark = el('i', 'blaze' + (g.dashed ? ' tape' : g.shut ? ' dots' : g === doubt || (g === other && POLE_HILL) ? ' dash' : ''));
      mark.style.setProperty('--c', g.color);
      const sub = g.shut ? g.sub : g === doubt ? 'Dashed on the map' : g === other ? (POLE_HILL ? 'Some unconfirmed' : '') : g.blaze ? g.blaze + ' blazes' : POLE_HILL ? 'Blaze not known' : '';
      if (sub) name.append(el('small', '', sub));
      b.dataset.name = g.name;
      b.setAttribute('aria-pressed', 'false');
      b.append(mark, name, el('span', 'len', miles(far(seen(g)))));
      b.onclick = () => chosen === g.name ? clear() : select(g.name);
      li.append(b);
      return li;
    }));
    if (!rows.length) $('trails').append(el('li', 'wait', 'AVIS’s map shows no trails here. Turn on “All other trails” to see the rest.'));

    for (const [state, name, sub] of [['known', 'Historic features', 'Pale band or brown sign. Tap the sign to read about it.'], ['possible', 'Possible historic features', 'Broken band or “?” sign. Seen in elevation data, not confirmed.']]) {
      if (!historic.features.some(f => f.properties.state === state)) continue;
      const li = el('li', 'key'), text = el('span', '', name);
      text.append(el('small', '', sub));
      li.append(el('i', 'blaze old ' + state), text);
      $('trails').append(li);
    }
    if (privateLand.features.length) {
      const li = el('li', 'key'), name = el('span', '', 'Private land');
      name.append(el('small', '', 'Thin red stripes. Stay off, except on a trail running through.'));
      li.append(el('i', 'blaze stripes'), name);
      $('trails').append(li);
    }
    }

    const fromHash = () => {
      const story = stories.find(s => s.hash === location.hash.slice(1));
      if (story) {
        if (showOld && !showOld.checked) showOld.click();
        map.setView(story.at, 17, { animate: false });
        story.tell();
        return $('map').scrollIntoView({ block: 'start' });
      }
      const spot = checks.find(s => 'spot-' + s.num === location.hash.slice(1));
      if (spot) {
        if (spot.aside) others.show(spot.aside);
        if ($('show-spots').checked === false) $('show-spots').click();
        if ($('sheet').hidden || !spot.face.classList.contains('open')) { map.setView(spot.at, 18); openSpot(spot); $('map').scrollIntoView({ block: 'start' }); }
        return;
      }
      const old = settled.find(s => 'spot-' + s.num === location.hash.slice(1));
      if (old) return goTo(old);
      const g = [...groups.values()].find(r => slug(r.name) === location.hash.slice(1)); if (g && g.name !== chosen) select(g.name);
    };
    trailList();
    showOthers();
    addEventListener('hashchange', fromHash);
    fromHash();
    new ResizeObserver(() => map.invalidateSize()).observe($('map'));
    map.on('zoomend viewreset', () => { fitLines(); drawLabels(); });
    fitLines();
    drawLabels();
    document.fonts?.ready.then(drawLabels);
  }

  // Ways to put right each kind of doubt. "Something else" goes with the text box.
  function choices(title) {
    const side = title.match(/a little (\S+) of the line/);
    const [, list] = [
      [side, ['The line is right', 'Trail is to the ' + side?.[1], 'Trail is somewhere else', 'No trail here']],
      [/Which line|follow the woods road/.test(title), ['The line is right', 'Trail is off to one side', 'No trail here']],
      [/public way in/.test(title), ['Yes, with a sign', 'Yes, but no sign', 'No way in here']],
      [/^Is there a/.test(title), ['Yes, a clear trail', 'Yes, but faint', 'Abandoned', 'Closed', 'No trail here']],
      [/paths real/.test(title), ['All real trails', 'Some are real', 'None are real', 'Private or closed']],
      [/cross the water/.test(title), ['Bridge', 'Boardwalk', 'Stepping stones', 'Wade across', 'Trail stops at the water', 'No trail here']],
      [/path end/.test(title), ['Ends where the map shows', 'Ends sooner', 'Keeps going', 'Private or closed', 'No path here']],
      [/rail line/.test(title), ['Crossing is open', 'Crossing is closed', 'No crossing here']],
      [/closed|closure/.test(title), ['Saw closed signs', 'No closed signs']],
      [/Claus Dengler/.test(title), ['Signs say Claus Dengler', 'Signs say Vale', 'Both names', 'No signs']],
      [/connector/.test(title), ['The one on the map', 'The one to the north-west', 'Both', 'Neither']],
      [/One path/.test(title), ['One path, as drawn', 'Two paths', 'No path here']],
      [/way in from/.test(title), ['One path, as drawn', 'Two paths side by side', 'Somewhere else']],
      [/meet the road/.test(title), ['Where the map shows', 'Somewhere else']],
      [true, ['The map is right', 'The map is wrong']],
    ].find(([test]) => test);
    return [...list, "Couldn't tell", 'Something else'];
  }

  // What the area is like, and what it is good for.
  const VERDICT = { yes: 'Good', ok: 'Fair', no: 'Not allowed', ask: 'Check first' };
  const verdict = (k, u) => k === 'bike' && u.ok === 'yes' ? 'Allowed' : VERDICT[u.ok];
  function showAbout(a) {
    const [first] = a.directions, open = to => {
      const p = el('p', 'maps');
      p.append(link('Google Maps', google(to)), ' ', link('Apple Maps', apple(to)));
      return p;
    };
    $('go').append(el('b', '', 'Directions'), el('span', '', first.name), open(first.to));
    if ($('more-ways')) $('more-ways').append(...[...a.directions, ...a.parking_spots.filter(p => !a.directions.some(d => d.name === p.name)).map(p => ({ name: p.name, to: p.at.join() }))].map(d => { const li = el('li', '', d.name); li.append(open(d.to)); return li; }));
    const uses = [['walk', 'Walking'], ['run', 'Running'], ['bike', 'Biking']];
    $('uses').replaceChildren(...uses.map(([k, label]) => {
      const u = el('span', 'use ' + a.uses[k].ok);
      u.append(el('b', '', label), el('span', '', verdict(k, a.uses[k])));
      return u;
    }));
    if (a.checked) document.querySelector('.draft').replaceChildren(el('b', '', 'Draft map.'), ' ' + a.checked);
    if ($('about')) {
      $('title').textContent = a.title;
      $('lede').textContent = a.lede;
      $('alerts').replaceChildren(...a.alerts.map(t => el('li', '', t)));
      $('alerts').hidden = !a.alerts.length;
      $('description').textContent = a.description;
      $('manager').textContent = 'Looked after by ' + a.manager + '.';
      $('parking').textContent = a.parking;
      const credit = $('credit');
      credit.replaceChildren('Summarized from ');
      a.sources.forEach((s, i) => credit.append(i ? (i === a.sources.length - 1 ? ' and ' : ', ') : '', link(s.name, s.url)));
      credit.append('. The full descriptions are their work.');
    }
    $('use-notes')?.replaceChildren(...uses.filter(([k]) => a.uses[k].why).map(([k, label]) => {
      const li = el('li'), u = a.uses[k];
      li.append(el('b', '', label + ': ' + verdict(k, u).toLowerCase() + '. '), u.why, ' ');
      if (u.source) li.append(link('Source: ' + u.source.name, u.source.url));
      return li;
    }));
  }

  const AREA_FILES = ['basemap', 'trails', 'places', 'check-spots', 'about', 'closed', 'private', 'historic'].map(f => 'data/' + AREA + '/' + f + '.json')
    .concat(['relief', 'aerial'].map(f => 'img/' + AREA + '/' + f + '.jpg'), location.pathname + location.search);

  // Keep a copy on the phone, so the map opens without signal.
  if ('serviceWorker' in navigator && self === top) {
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready)
      .then(() => caches.open('andover-trails')).then(c => c.addAll(AREA_FILES)).then(() => {
      $('offline').textContent = 'Saved on this device. This area opens without signal.';
      $('offline').hidden = false;
    }).catch(err => console.warn('Offline copy not saved', err));
  }

  Promise.all(['basemap.json', 'trails.json', 'places.json', 'check-spots.json', 'about.json', 'closed.json', 'private.json'].map(load).concat(load('historic.json').catch(() => ({ features: [] })))).then(start).catch(err => {
    console.error(err);
    $('trails').replaceChildren(el('li', 'wait', 'The map could not load. Reload the page to try again.'));
  });
}
