(async () => {
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const load = f => fetch('data/' + f).then(r => { if (!r.ok) throw Error(f + ' ' + r.status); return r.json(); });
  const page = a => a.id === 'pole-hill' ? 'pole-hill.html' : 'area.html?a=' + a.id;
  const BIKE = { yes: 'bikes allowed', no: 'no bikes', ask: 'bikes: check first' };
  const RUN = { yes: 'good running', ok: 'fair running' };

  let areas, over;
  try {
    [areas, over] = await Promise.all(['areas.json', 'overview.json'].map(load));
  } catch (err) {
    console.error(err);
    $('trails').replaceChildren(el('li', 'wait', 'The list could not load. Reload the page to try again.'));
    return;
  }
  const total = Math.round(areas.reduce((s, a) => s + a.miles, 0));
  $('totals').textContent = areas.length + ' places with about ' + total + ' miles of trail. Pick one on the map or in the list.';

  const map = L.map('map', { zoomSnap: 0.25, zoomDelta: 0.5, minZoom: 11, maxZoom: 17, scrollWheelZoom: false, zoomControl: false });
  L.control.zoom({ position: 'topleft' }).addTo(map);
  L.control.scale({ position: 'bottomleft' }).addTo(map);
  map.attributionControl.setPrefix(false).addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, MassGIS');
  map.on('click dragstart', () => map.scrollWheelZoom.enable());
  $('map').addEventListener('mouseleave', () => map.scrollWheelZoom.disable());
  const draw = (name, style) => L.geoJSON(over[name], { interactive: false, style }).addTo(map);
  const town = draw('town', { color: '#1f6b43', weight: 2, fillColor: '#fff', fillOpacity: 1 });
  draw('land', { stroke: false, fillColor: '#4d9a5f', fillOpacity: 0.28 });
  draw('water', { color: '#4f9fc4', weight: 1, fillColor: '#a5d5ea', fillOpacity: 1 });
  draw('roads', f => ({ color: f.properties.big ? '#a9a49a' : '#d3d0c8', weight: f.properties.big ? 3 : 1.5 }));
  draw('trails', { color: '#b3261e', weight: 1.75 });
  map.fitBounds(town.getBounds(), { padding: [6, 6] });

  const marks = new Map();
  let use = 'all';
  areas.forEach((a, i) => {
    const icon = L.divIcon({ className: '', html: el('div', 'num', i + 1), iconSize: [30, 30] });
    const m = L.marker(a.center, { icon, title: a.title, alt: (i + 1) + '. ' + a.title }).addTo(map);
    m.on('click', () => { location.href = page(a); });
    marks.set(a.id, m);
  });

  function list() {
    const shown = areas.filter(a => use === 'all' || a[use] === 'yes');
    areas.forEach(a => shown.includes(a) ? marks.get(a.id).addTo(map) : marks.get(a.id).remove());
    $('trails').replaceChildren(...shown.map(a => {
      const li = el('li'), link = el('a', 'arearow'), name = el('span', '', a.title);
      link.href = page(a);
      name.append(el('small', '', ['walking', RUN[a.run], BIKE[a.bike]].join(', ')));
      link.append(el('i', 'num', areas.indexOf(a) + 1), name, el('span', 'len', a.miles.toFixed(1) + ' mi'));
      const near = on => marks.get(a.id).getElement()?.firstChild.classList.toggle('on', on);
      link.addEventListener('mouseenter', () => near(true));
      link.addEventListener('mouseleave', () => near(false));
      li.append(link);
      return li;
    }));
  }
  for (const b of document.querySelectorAll('.filter button')) b.onclick = () => {
    use = b.dataset.use;
    for (const o of document.querySelectorAll('.filter button')) o.setAttribute('aria-pressed', o === b);
    list();
  };
  list();
  new ResizeObserver(() => map.invalidateSize()).observe($('map'));
  if ('serviceWorker' in navigator && self === top) navigator.serviceWorker.register('sw.js').catch(err => console.warn('Offline copy not saved', err));
})();
