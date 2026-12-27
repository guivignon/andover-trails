{
  const { $, el, notes } = Trails;
  const when = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const place = at => at[0].toFixed(6) + ', ' + at[1].toFixed(6);

  // Notes grouped by area, in spot order.
  function grouped() {
    const areas = new Map();
    for (const [id, n] of Object.entries(notes.all())) {
      if (!areas.has(n.area)) areas.set(n.area, { title: n.areaTitle, list: [] });
      areas.get(n.area).list.push({ id, ...n });
    }
    for (const a of areas.values()) a.list.sort((x, y) => x.num - y.num);
    return [...areas].sort((a, b) => a[1].title.localeCompare(b[1].title));
  }

  // Everything Claude needs to find each spot and fix it.
  function asText() {
    const out = ['These are my notes from checking the Andover trails maps in person. Please use them to correct the maps.'];
    for (const [id, a] of grouped()) {
      out.push('', '## ' + a.title + ' (' + id + ')');
      for (const n of a.list) {
        out.push('', 'Spot ' + n.num + ': ' + n.title, '- On the map: ' + n.text, '- Spot location: ' + place(n.at));
        if (n.choice) out.push('- What I found: ' + n.choice);
        if (n.comment) out.push('- My note: ' + n.comment.trim().replace(/\n+/g, ' / '));
        out.push('- Noted: ' + when(n.time) + (n.here ? ', standing at ' + place(n.here) + ' (GPS within ' + Math.round(n.here[2] * 3.28084) + ' ft)' : ''));
      }
    }
    return out.join('\n');
  }

  function show() {
    const areas = grouped(), total = areas.reduce((s, [, a]) => s + a.list.length, 0);
    $('empty').hidden = total > 0;
    $('have').hidden = !total;
    $('count').textContent = total === 1 ? '1 note' : total + ' notes';
    $('list').replaceChildren(...areas.map(([id, a]) => {
      const box = el('section', 'notearea');
      box.append(el('h2', '', a.title), ...a.list.map(n => {
        const item = el('article', 'noteitem'), edit = el('a', '', 'Change'), drop = el('button', 'quiet', 'Delete'), row = el('p', 'acts');
        item.append(el('h3', '', n.num + '. ' + n.title));
        if (n.choice) item.append(el('p', 'found', n.choice));
        if (n.comment) item.append(el('p', 'said', n.comment));
        item.append(el('p', 'soft', when(n.time) + (n.here ? ', with your position' : '')));
        edit.href = (id === 'pole-hill' ? 'pole-hill.html' : 'area.html?a=' + encodeURIComponent(id)) + '#spot-' + n.num;
        drop.onclick = () => { notes.remove(n.id); show(); };
        row.append(edit, drop);
        item.append(row);
        return item;
      }));
      return box;
    }));
    $('text').value = asText();
    $('delete').textContent = 'Delete all notes';
    delete $('delete').dataset.sure;
  }

  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(asText());
      $('status').textContent = 'Copied. Now paste it into Claude.';
    } catch {
      $('raw').open = true;
      $('text').focus();
      $('text').select();
      $('status').textContent = 'Your browser blocked copying. The text is selected below, so copy it from there.';
    }
  };
  // The first press asks, the second deletes.
  $('delete').onclick = () => {
    const b = $('delete');
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Press again to delete them all'; return; }
    for (const id of Object.keys(notes.all())) notes.remove(id);
    $('status').textContent = '';
    show();
  };
  addEventListener('pageshow', show);
  if ('serviceWorker' in navigator && self === top) navigator.serviceWorker.register('sw.js').catch(err => console.warn('Offline copy not saved', err));
}
