// Lists the historic features of every area, straight from each data/<area>/historic.json.
(async () => {
  const { $, el, link } = Trails;
  const load = f => fetch('data/' + f).then(r => { if (!r.ok) throw Error(f + ' ' + r.status); return r.json(); });
  // The same address map.js gives each feature, so a link opens its sign on the map.
  const slug = s => s.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-');
  let places;
  try {
    const areas = await load('areas.json');
    places = await Promise.all(areas.map(async a => ({ ...a, old: await load(a.id + '/historic.json').then(h => h.features.map(f => f.properties)).catch(() => null) })));
  } catch (err) {
    console.error(err);
    $('places').replaceChildren(el('p', 'soft', 'The list could not load. Reload the page to try again.'));
    return;
  }
  const missing = places.filter(a => !a.old), shown = places.filter(a => a.old?.length).sort((a, b) => a.title.localeCompare(b.title));
  const count = state => shown.reduce((n, a) => n + a.old.filter(p => p.state === state).length, 0);
  $('tally').textContent = count('known') + ' historic features and ' + count('possible') + ' possible ones, in ' + shown.length + ' reservations.'
    + (missing.length ? ' ' + missing.length + ' reservations could not be loaded, so some may be missing.' : '');
  $('jump').replaceChildren(...shown.map(a => { const b = el('a', '', a.title); b.href = '#' + a.id; return b; }));
  $('places').replaceChildren(...shown.map(a => {
    const box = el('section', 'oldarea'), map = a.id === 'pole-hill' ? 'pole-hill.html' : 'area.html?a=' + a.id, head = el('div', 'oldhead');
    const open = el('a', 'cta', 'Open the map');
    open.href = map;
    open.setAttribute('aria-label', 'Open the map of ' + a.title);
    box.id = a.id;
    head.append(el('h2', '', a.title), open);
    box.append(head);
    const seen = {};
    const items = a.old.map(p => {
      const n = seen[p.name] = (seen[p.name] || 0) + 1, sure = p.state === 'known', item = el('article', 'olditem');
      const find = el('a', 'find', 'Find it on the map');
      find.href = map + '#historic-' + slug(p.name) + (n > 1 ? '-' + n : '');
      find.setAttribute('aria-label', 'Find it on the map: ' + p.name + ', ' + a.title);
      item.append(el('h3', '', p.name));
      if (!sure) item.append(el('p', 'proof', 'Possible, not confirmed'));
      if (p.approx) item.append(el('p', 'proof', 'The spot on the map is approximate'));
      item.append(el('p', '', p.text));
      if (p.sources) {
        const from = el('p', 'soft', p.sources.length > 1 ? 'Sources: ' : 'Source: ');
        p.sources.forEach((s, i) => from.append(i ? ', ' : '', link(s.name, s.url)));
        item.append(from);
      }
      for (const i of p.images || []) { // photos, old maps and elevation pictures
        const fig = el('figure'), img = el('img'), cap = el('figcaption', '', i.caption || '');
        Object.assign(img, { src: i.src, alt: i.alt || '', loading: 'lazy' });
        if (i.w && i.h) { img.width = i.w; img.height = i.h; }
        const credit = el('small');
        if (i.credit) credit.append(i.credit_url ? link(i.credit, i.credit_url) : i.credit);
        if (i.license) credit.append(i.credit ? ', ' : '', i.license_url ? link(i.license, i.license_url) : i.license);
        if (credit.childNodes.length) cap.append(credit);
        fig.append(img, cap);
        item.append(fig);
      }
      if (p.photo_links) {
        const more = el('p', 'soft', 'See photos: ');
        p.photo_links.forEach((s, i) => more.append(i ? ', ' : '', link(s.name, s.url)));
        item.append(more);
      }
      item.append(find);
      return { sure, item };
    });
    box.append(...items.sort((x, y) => y.sure - x.sure).map(x => x.item));
    return box;
  }));
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
})();
