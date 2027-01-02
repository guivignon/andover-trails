(async () => {
  const { $, el, link, notes, locator, othersButton, visits, googlePin, applePin, pinchZoom } = Trails;
  const load = f => fetch('data/' + f).then(r => { if (!r.ok) throw Error(f + ' ' + r.status); return r.json(); });
  const page = a => a.id === 'pole-hill' ? 'pole-hill.html' : 'area.html?a=' + a.id;
  const BIKE = { yes: 'bikes allowed', no: 'no bikes', ask: 'bikes: check first' };
  const RUN = { yes: 'good running', ok: 'fair running' };

  let areas, town;
  try {
    [areas, town] = await Promise.all(['areas.json', 'town.json'].map(load));
  } catch (err) {
    console.error(err);
    $('trails').replaceChildren(el('li', 'wait', 'The map could not load. Reload the page to try again.'));
    return;
  }
  // The kinds of other trail drawn in each style
  const MORE = { trails: ['other', 'doubt'], closed: ['closed'], maybe: ['maybe'], avoid: ['private', 'rail'] };
  const milesIn = a => a.mapped + ['other', 'doubt'].filter(others.has).reduce((s, k) => s + (a.more[k] || 0), 0);
  const totals = () => { $('totals').textContent = areas.length + ' places with about ' + Math.round(areas.reduce((s, a) => s + milesIn(a), 0)) + ' miles of trail, counting the parts past the town line. Tap a green area’s name to open its map. Zoom in to see every name.'; };

  const others = othersButton(new Set(town.areas.flatMap(a => Object.keys(a.rest).filter(k => a.rest[k].length))), () => { totals(); list(); base.remove().addTo(map); });
  totals();

  // Unpack the drawing into web map units, where the whole world is 256 wide.
  // The format is described in tools/build-town-map.py.
  const [lng0, lat0] = town.origin;
  const world = (lat, lng) => {
    const s = Math.sin(lat * Math.PI / 180);
    return [(lng + 180) / 360 * 256, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256];
  };
  function unpack(line) {
    const pts = new Float64Array(line.length);
    let x = 0, y = 0;
    for (let i = 0; i < line.length; i += 2) {
      x += line[i]; y += line[i + 1];
      [pts[i], pts[i + 1]] = world(lat0 + y * town.unit, lng0 + x * town.unit);
    }
    return pts;
  }
  // A shape is one or more lines drawn together, with the box they fit in.
  function shapeOf(lines) {
    const parts = lines.map(unpack), box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of parts) for (let i = 0; i < p.length; i += 2) {
      box[0] = Math.min(box[0], p[i]); box[1] = Math.min(box[1], p[i + 1]);
      box[2] = Math.max(box[2], p[i]); box[3] = Math.max(box[3], p[i + 1]);
    }
    return { parts, box };
  }
  const single = list => list.map(l => shapeOf([l]));
  const border = town.town.map(shapeOf), water = town.water.map(shapeOf);
  const streams = single(town.streams), rail = single(town.rail), buildings = single(town.buildings);
  const roads = Object.entries(town.roads).map(([kind, list]) => [kind, single(list)]);
  const land = new Map(town.areas.map(a => [a.id, { ...a, land: a.land.map(shapeOf), beyond: a.beyond.map(shapeOf), trails: single(a.trails), closed: single(a.closed), maybe: single(a.maybe), avoid: single(a.avoid),
    rest: Object.fromEntries(Object.entries(a.rest).map(([k, v]) => [k, single(v)])) }]));

  function contains(shapes, latlng) {
    const [x, y] = world(latlng.lat, latlng.lng);
    return shapes.some(({ parts, box }) => {
      if (x < box[0] || y < box[1] || x > box[2] || y > box[3]) return false;
      let inside = false;
      for (const p of parts) for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        if ((p[i + 1] > y) !== (p[j + 1] > y) && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) inside = !inside;
      }
      return inside;
    });
  }

  // Road widths in pixels at zoom 12 to 18, close to OpenStreetMap's own map.
  const WIDTH = {
    service: [0, 0, 0.8, 2, 3.5, 6, 9], minor: [0.6, 1, 2.6, 4.5, 6, 11, 16], tertiary: [1.2, 2, 4, 7, 9, 14, 20],
    secondary: [1.6, 2.6, 5, 8, 10, 16, 22], primary: [2, 3.2, 5.5, 8.5, 11, 17, 24], motorway: [2.6, 3.8, 6, 9, 12, 18, 26],
  };
  let shown = areas;
  const use = new Set(); // what the reader asked for; an area has to match all of it

  const Base = L.GridLayer.extend({
    createTile(coords) {
      const tile = document.createElement('canvas'), size = this.getTileSize(), z = coords.z;
      const sharp = Math.min(3, (devicePixelRatio || 1) * 1.2); // tiles are stretched between whole zooms
      // One pixel of overlap hides the seams between stretched tiles.
      tile.width = (size.x + 1) * sharp;
      tile.height = (size.y + 1) * sharp;
      const c = tile.getContext('2d'), k = 2 ** z, x0 = coords.x * size.x, y0 = coords.y * size.y;
      const pad = 16, view = [(x0 - pad) / k, (y0 - pad) / k, (x0 + size.x + pad) / k, (y0 + size.y + pad) / k];
      c.scale(sharp, sharp);
      c.lineJoin = c.lineCap = 'round';
      const trace = (shapes, close) => {
        c.beginPath();
        for (const { parts, box } of shapes) {
          if (box[0] > view[2] || box[1] > view[3] || box[2] < view[0] || box[3] < view[1]) continue;
          for (const p of parts) {
            c.moveTo(p[0] * k - x0, p[1] * k - y0);
            for (let i = 2; i < p.length; i += 2) c.lineTo(p[i] * k - x0, p[i + 1] * k - y0);
            if (close) c.closePath();
          }
        }
      };
      const fill = (shapes, color) => { trace(shapes, true); c.fillStyle = color; c.fill('evenodd'); };
      const stroke = (shapes, color, width, dash = []) => { trace(shapes); c.strokeStyle = color; c.lineWidth = width; c.setLineDash(dash); c.stroke(); };

      // Nothing is drawn outside Andover.
      c.save();
      trace(border, true);
      c.clip('evenodd');
      c.fillStyle = '#f2f2f2';
      c.fillRect(0, 0, size.x + 1, size.y + 1);
      for (const a of areas) fill(land.get(a.id).land, shown.includes(a) ? '#79c487' : '#d5ddd6');
      stroke(streams, '#c2c2c2', z < 14 ? 0.7 : 1.5);
      fill(water, '#c2c2c2');
      if (use.has('water')) { // the water these areas are chosen for
        const pick = (key, from) => [...new Set(shown.flatMap(a => land.get(a.id)[key]))].map(i => from[i]);
        const wide = z < 14 ? 3 : z < 16 ? 5 : 9;
        stroke(pick('rivers', streams), '#4f9fc4', wide + 1.5);
        fill(pick('ponds', water), '#a5d5ea');
        c.setLineDash([]); c.strokeStyle = '#4f9fc4'; c.lineWidth = 0.8; c.stroke();
        stroke(pick('rivers', streams), '#a5d5ea', wide);
      }
      if (z >= 13) {
        fill(buildings, z < 14 ? '#d2d2d2' : '#cbcbcb');
        if (z >= 15) { c.setLineDash([]); c.strokeStyle = '#aaa'; c.lineWidth = 0.7; c.stroke(); }
      }
      const at = kind => WIDTH[kind][Math.max(0, Math.min(6, z - 12))];
      for (const [kind, list] of roads) if (at(kind)) stroke(list, kind === 'service' || kind === 'minor' ? '#b9b9b9' : '#8f8f8f', at(kind) + (z < 14 ? 0 : 1.6));
      if (z >= 14) for (const [kind, list] of roads) if (at(kind)) stroke(list, kind === 'motorway' ? '#d9d9d9' : '#fff', at(kind));
      stroke(rail, '#777', z < 14 ? 1.2 : 2.5);
      if (z >= 14) stroke(rail, '#fff', 1.2, [7, 7]);
      const drawn = (a, kind) => [...land.get(a.id)[kind], ...(MORE[kind].filter(others.has).flatMap(k => land.get(a.id).rest[k]))];
      for (const a of areas) stroke(drawn(a, 'trails'), shown.includes(a) ? '#17693a' : '#a9b5ab', z < 14 ? 1 : z < 16 ? 1.8 : 2.6);
      // Dotted: closed, and maybe closed or abandoned. Yellow and black: stay off.
      if (z >= 14) for (const a of areas) if (shown.includes(a)) {
        stroke(drawn(a, 'closed'), '#d0021b', z < 16 ? 2.5 : 4, [0.1, z < 16 ? 5 : 8]);
        stroke(drawn(a, 'maybe'), '#5b3fb5', z < 16 ? 2.5 : 4, [0.1, z < 16 ? 5 : 8]);
        stroke(drawn(a, 'avoid'), '#ffd21f', z < 16 ? 3 : 5);
        stroke(drawn(a, 'avoid'), '#231c00', z < 16 ? 1.5 : 2.5, [6, 6]);
      }
      c.restore();
      return tile;
    },
  });

  const map = L.map('map', { zoomSnap: 0.25, zoomDelta: 0.5, minZoom: 11, maxZoom: 18, scrollWheelZoom: false, zoomControl: false,
    maxBounds: L.latLngBounds(town.bounds).pad(0.2) });
  L.control.zoom({ position: 'topleft' }).addTo(map);
  L.control.scale({ position: 'bottomleft' }).addTo(map);
  map.attributionControl.setPrefix(false).addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, MassGIS');
  pinchZoom?.(map); // missing if the browser still holds the older common.js
  map.on('click dragstart', () => map.scrollWheelZoom.enable());
  $('map').addEventListener('mouseleave', () => map.scrollWheelZoom.disable());
  map.fitBounds(town.bounds, { padding: [4, 4] });
  map.setMinZoom(map.getZoom() - 0.5);
  const base = new Base({ updateWhenZooming: false, keepBuffer: 3 }).addTo(map);
  const outline = line => {
    const pts = [];
    let x = 0, y = 0;
    for (let i = 0; i < line.length; i += 2) {
      x += line[i]; y += line[i + 1];
      pts.push([lat0 + y * town.unit, lng0 + x * town.unit]);
    }
    return pts;
  };
  L.polygon(town.town.map(p => p.map(outline)), { fill: false, color: '#5a5a5a', weight: 1.75, interactive: false }).addTo(map);

  // The only names on the map: one for each green area. A name moves to stay on
  // the part of its area in view. Where names would collide, the larger area
  // keeps its name until the reader zooms in.
  const labels = new Map(), marks = new Map();
  for (const a of areas) {
    const name = el('a', 'island', a.title);
    name.href = page(a);
    name.draggable = false;
    // The map can be dragged and pinched from a name, so only a clean tap opens the page.
    name.addEventListener('click', e => { e.stopPropagation(); if (map.dragging.moved()) e.preventDefault(); });
    const spot = el('div');
    spot.append(name);
    marks.set(a.id, L.marker(land.get(a.id).label, { keyboard: false, interactive: false, icon: L.divIcon({ className: 'islandmark', html: spot, iconSize: [0, 0] }) }).addTo(map));
    labels.set(a.id, name);
  }
  const bySize = [...areas].sort((a, b) => land.get(b.id).size - land.get(a.id).size);
  const STEP = 20; // pixels between the places tried for a name
  // Places for a name, best first: its usual place, where it is now, on the green in
  // view with the most green around it, then just above or below a small area.
  function* placesFor(a, w, h, size) {
    const { label, land: shapes } = land.get(a.id), k = 2 ** map.getZoom(), o = map.getPixelBounds().min;
    yield map.latLngToContainerPoint(label);
    yield map.latLngToContainerPoint(marks.get(a.id).getLatLng());
    const box = [Infinity, Infinity, -Infinity, -Infinity], green = new Map();
    for (const { box: b } of shapes) {
      const x0 = b[0] * k - o.x, y0 = b[1] * k - o.y, x1 = b[2] * k - o.x, y1 = b[3] * k - o.y;
      if (x1 < 0 || y1 < 0 || x0 > size.x || y0 > size.y) continue;
      box[0] = Math.min(box[0], x0); box[1] = Math.min(box[1], y0); box[2] = Math.max(box[2], x1); box[3] = Math.max(box[3], y1);
    }
    if (box[0] === Infinity) return;
    const i1 = Math.floor(Math.min(size.x, box[2]) / STEP), j1 = Math.floor(Math.min(size.y, box[3]) / STEP);
    for (let i = Math.ceil(Math.max(0, box[0]) / STEP); i <= i1; i++) for (let j = Math.ceil(Math.max(0, box[1]) / STEP); j <= j1; j++) {
      if (contains(shapes, map.containerPointToLatLng([i * STEP, j * STEP]))) green.set(i * 1000 + j, [i, j]);
    }
    const around = ([i, j]) => {
      let n = 0;
      for (let di = -3; di <= 3; di++) for (let dj = -2; dj <= 2; dj++) if (green.has((i + di) * 1000 + j + dj)) n++;
      return n;
    };
    yield* [...green.values()].map(g => [around(g), g]).sort((p, q) => q[0] - p[0]).map(([, [i, j]]) => L.point(i * STEP, j * STEP));
    // Above or below the area's largest piece, and never touching another area's green.
    const wide = ({ box: b }) => (b[2] - b[0]) * (b[3] - b[1]);
    const { box: main } = shapes.reduce((p, q) => wide(q) > wide(p) ? q : p);
    const x = (main[0] + main[2]) / 2 * k - o.x, y0 = main[1] * k - o.y, y1 = main[3] * k - o.y;
    if ((main[2] - main[0]) * k > 2.5 * w || y1 - y0 > 5 * h) return;
    yield* [L.point(x, y1 + h), L.point(x, y0 - h)].filter(p => [-1, -0.5, 0, 0.5, 1].every(i => [-1, 0, 1].every(j => {
      const under = areaAt(map.containerPointToLatLng([p.x + i * w, p.y + j * h]));
      return !under || under === a;
    })));
  }
  function placeLabels() {
    const size = map.getSize(), frame = $('map').getBoundingClientRect(), taken = [];
    for (const e of [...document.querySelectorAll('.leaflet-control'), $('locate')]) {
      const r = e.getBoundingClientRect();
      if (r.width) taken.push({ x: r.left - frame.left + r.width / 2, y: r.top - frame.top + r.height / 2, w: r.width / 2, h: r.height / 2 });
    }
    for (const a of bySize) {
      const name = labels.get(a.id), w = name.offsetWidth / 2 + 2, h = name.offsetHeight / 2 + 1;
      let spot = null;
      if (shown.includes(a)) for (const p of placesFor(a, w, h, size)) {
        if (p.x < w || p.y < h || p.x > size.x - w || p.y > size.y - h) continue;
        if (taken.some(t => Math.abs(t.x - p.x) < t.w + w && Math.abs(t.y - p.y) < t.h + h)) continue;
        spot = p;
        break;
      }
      name.classList.toggle('off', !spot);
      if (spot) {
        taken.push({ x: spot.x, y: spot.y, w, h });
        marks.get(a.id).setLatLng(map.containerPointToLatLng(spot));
      } else marks.get(a.id).setLatLng(land.get(a.id).label);
    }
  }

  // Pointing at an area outlines all of it and shows its name. On a touch
  // screen the first tap does that, and the name then opens the area's map.
  const areaAt = latlng => contains(border, latlng) && [...bySize].reverse().find(a => shown.includes(a) && contains(land.get(a.id).land, latlng));
  map.on('moveend resize', placeLabels);
  placeLabels();
  document.fonts?.ready.then(placeLabels);
  const edges = new Map(), beside = L.tooltip({ className: 'areaname', direction: 'top', offset: [0, -10], opacity: 1 });
  let lit = null;
  function light(a) {
    if (lit === a) return;
    if (lit) {
      labels.get(lit.id).classList.remove('on');
      edges.get(lit.id).remove();
      beside.remove();
    }
    lit = a;
    if (!a) return;
    if (!edges.has(a.id)) {
      const parts = town.areas.find(t => t.id === a.id).land.map(p => p.map(outline)), look = { fill: false, interactive: false, lineJoin: 'round' };
      edges.set(a.id, L.layerGroup([L.polygon(parts, { ...look, color: '#fff', weight: 7 }), L.polygon(parts, { ...look, color: '#0a3a1f', weight: 3.5 })]));
    }
    edges.get(a.id).addTo(map);
    labels.get(a.id).classList.add('on');
    nameBeside(null);
  }
  // Where the area's own name is hidden, show it above the outline. Where that
  // is out of sight too, show it by the pointer.
  function nameBeside(latlng) {
    const view = map.getBounds(), name = labels.get(lit.id);
    if (!name.classList.contains('off') && view.contains(marks.get(lit.id).getLatLng())) return beside.remove();
    const box = L.latLngBounds(town.areas.find(t => t.id === lit.id).land.flatMap(p => outline(p[0])));
    const top = L.latLng(box.getNorth(), box.getCenter().lng), at = view.pad(-0.06).contains(top) || !latlng ? top : latlng;
    beside.setContent(el('span', '', lit.title)).setLatLng(at).addTo(map);
  }
  function point(latlng) {
    const a = areaAt(latlng) || null;
    light(a);
    $('map').style.cursor = a ? 'pointer' : '';
    if (a) nameBeside(latlng);
    return a;
  }
  let touch = false;
  $('map').addEventListener('pointerdown', e => { touch = e.pointerType !== 'mouse'; }, true);
  map.on('mousemove', e => { if (!touch) point(e.latlng); });
  map.on('mouseout', () => { if (!touch) light(null); });
  map.on('click', e => {
    if (!touch) { const a = areaAt(e.latlng); if (a) location.href = page(a); return; }
    // Some areas are thin, so a finger may land just beside the green.
    const near = [e.containerPoint, ...[7, 14].flatMap(r => [0, 1, 2, 3, 4, 5, 6, 7].map(i => e.containerPoint.add([r * Math.cos(i * Math.PI / 4), r * Math.sin(i * Math.PI / 4)])))];
    const a = near.map(q => areaAt(map.containerPointToLatLng(q))).find(Boolean) || null;
    light(a);
    if (!a) { $('info').hidden = true; return; }
    const open = el('a', 'poplink', 'Open the map');
    open.href = page(a);
    say(a.title, open);
  });
  for (const a of areas) {
    const name = labels.get(a.id);
    name.addEventListener('mouseenter', () => { if (!touch) light(a); });
    name.addEventListener('focus', () => light(a));
    name.addEventListener('blur', () => light(null));
  }

  // In town, or close enough that the true position could be.
  function nearTown(p, meters) {
    if (contains(border, p)) return true;
    const up = Math.min(meters, 8000) / 111320, across = up / Math.cos(p.lat * Math.PI / 180);
    return [0, 1, 2, 3, 4, 5, 6, 7].some(i => contains(border, L.latLng(p.lat + up * Math.sin(i * Math.PI / 4), p.lng + across * Math.cos(i * Math.PI / 4))));
  }
  function say(title, text) {
    const close = el('button', '', '×');
    close.setAttribute('aria-label', 'Close message');
    close.onclick = () => { $('info').hidden = true; };
    $('info').replaceChildren(el('b', '', title), text.nodeType ? text : el('div', '', text), close);
    $('info').hidden = false;
  }
  const placeAt = p => {
    const at = L.latLng(p.lat, p.lng), a = [...bySize].reverse().find(a => contains(land.get(a.id).land, at) || contains(land.get(a.id).beyond, at));
    return a ? { id: a.id, title: a.title } : null;
  };
  locator(map, { button: $('locate'), found: visits.offer($('visit'), placeAt, () => { showVisits(); list(); }), inside: nearTown, say, zoom: 15,
    away: p => placeAt(p) ? 'You are past the Andover town line. Open the ' + placeAt(p).title + ' map to see your dot.' : 'Your device puts you about ' + (p.distanceTo(L.latLngBounds(town.bounds).getCenter()) / 1609.344).toFixed(1) + ' miles from the middle of Andover. Your dot will show when you are in town.' });

  // Visit log
  function showVisits() {
    const all = visits.all().sort((a, b) => b.time - a.time), places = new Set(all.map(v => v.id)).size;
    $('visit-count').textContent = all.length ? places + ' of ' + areas.length + ' places so far.' : 'No visits yet.';
    $('visit-list').replaceChildren(...all.map(v => {
      const li = el('li'), a = areas.find(a => a.id === v.id), name = el(a ? 'a' : 'span', '', v.title), drop = el('button', 'quiet', 'Remove');
      if (a) name.href = page(a);
      drop.setAttribute('aria-label', 'Remove visit to ' + v.title);
      drop.onclick = () => { visits.remove(v.time); showVisits(); list(); };
      li.append(name, el('span', 'soft', new Date(v.time).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })), drop);
      return li;
    }));
  }
  showVisits();
  addEventListener('pageshow', showVisits);

  // List of areas
  function list() {
    shown = areas.filter(a => [...use].every(k => a[k] === 'yes'));
    $('matches').textContent = !use.size ? 'Pick more than one to narrow the list.'
      : !shown.length ? 'No place matches all of these.' : shown.length === 1 ? '1 place matches.' : shown.length + ' places match.';
    placeLabels();
    const done = Object.values(notes.all()).filter(n => n.num != null), been = new Set(visits.all().map(v => v.id));
    $('trails').replaceChildren(...shown.map(a => {
      const li = el('li'), row = el('a', 'arearow'), name = el('span', '', a.title), n = done.filter(d => d.area === a.id).length;
      row.href = page(a);
      name.append(el('small', '', ['walking', RUN[a.run], BIKE[a.bike], a.water === 'yes' && 'by the water'].filter(Boolean).join(', ')));
      if (been.has(a.id)) name.append(el('small', '', '✓ visited'));
      if (n) name.append(el('small', '', n + ' of ' + a.spots + ' spots noted'));
      row.append(name, el('span', 'len', milesIn(a).toFixed(1) + ' mi'));
      row.addEventListener('mouseenter', () => light(a));
      row.addEventListener('mouseleave', () => light(null));
      li.append(row);
      if (a.parks.length) li.prepend(...parking(a));
      return li;
    }));
  }
  // A blue P beside the name, which opens the area's best parking spots under it.
  function parking(a) {
    const button = el('button', 'parkbtn', 'P'), box = el('div', 'parkbox'), few = a.parks.slice(0, 4);
    button.setAttribute('aria-label', 'Parking for ' + a.title);
    button.title = 'Parking: ' + few.map(p => p.label || p.name).join(', ');
    button.setAttribute('aria-expanded', false);
    box.hidden = true;
    for (const { name, at, note, label } of few) {
      const maps = el('p', 'maps');
      maps.append(link('Google Maps', googlePin(at)), ' ', link('Apple Maps', applePin(at, name)));
      box.append(el('b', '', label ? label + ': ' + name : name));
      // The same note under every spot would only be noise.
      if (note && few.find(p => p.note === note).name === name) box.append(el('div', '', note));
      box.append(maps);
    }
    if (a.parks.length > few.length) box.append(el('div', '', 'More parking is on its map.'));
    button.onclick = () => {
      const open = box.hidden;
      for (const b of document.querySelectorAll('.parkbtn[aria-expanded=true]')) { b.setAttribute('aria-expanded', false); b.nextElementSibling.hidden = true; }
      box.hidden = !open;
      button.setAttribute('aria-expanded', open);
    };
    return [button, box];
  }
  for (const b of document.querySelectorAll('.filter button')) b.onclick = () => {
    const k = b.dataset.use;
    if (k === 'all') use.clear();
    else if (!use.delete(k)) use.add(k);
    for (const o of document.querySelectorAll('.filter button')) o.setAttribute('aria-pressed', o.dataset.use === 'all' ? !use.size : use.has(o.dataset.use));
    light(null);
    list();
    // Adding the layer again redraws it. Leaflet's redraw() would use tiles between whole zooms.
    base.remove().addTo(map);
  };
  list();
  if (typeof Walks !== 'undefined') { Walks.remind(); addEventListener('pageshow', Walks.remind); }
  new ResizeObserver(() => map.invalidateSize()).observe($('map'));
  if ('serviceWorker' in navigator && self === top) navigator.serviceWorker.register('sw.js').catch(err => console.warn('Offline copy not saved', err));
})();
