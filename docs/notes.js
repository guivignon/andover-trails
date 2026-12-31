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
    for (const a of areas.values()) a.list.sort((x, y) => (x.num ?? 1e9) - (y.num ?? 1e9) || x.time - y.time);
    return [...areas].sort((a, b) => a[1].title.localeCompare(b[1].title));
  }

  // Everything Claude needs to find each spot and fix it.
  function asText() {
    const out = ['These are my notes from checking the Andover trails maps in person. Please use them to correct the maps.'];
    for (const [id, a] of grouped()) {
      out.push('', '## ' + a.title + ' (' + id + ')');
      for (const n of a.list) {
        if (n.num == null) out.push('', 'Note added on the walk', '- Location: ' + place(n.at));
        else out.push('', 'Spot ' + n.num + ': ' + n.title, '- On the map: ' + n.text, '- Spot location: ' + place(n.at));
        if (n.choice) out.push('- What I found: ' + n.choice);
        if (n.comment) out.push('- My note: ' + n.comment.trim().replace(/\n+/g, ' / '));
        out.push('- Noted: ' + when(n.time) + (n.here ? ', standing at ' + place(n.here) + ' (GPS within ' + Math.round(n.here[2] * 3.28084) + ' ft)' : ''));
      }
    }
    const walks = Walks.all();
    if (walks.length) out.push('', '## Walks', 'Points are latitude, longitude. A new line means the path was lost in between, so do not join the lines.');
    for (const w of walks) {
      out.push('', w.areaTitle + ' (' + w.area + '), ' + when(w.start) + ': ' + Walks.about(w) + (w.source ? ', from ' + w.source : ''));
      for (const part of w.parts) {
        // A point every 8 m or so is enough here. The file has them all.
        let from = null;
        out.push(part.filter((p, i) => (!from || i === part.length - 1 || Walks.apart(from, p) >= 8) && (from = p)).map(p => p[0].toFixed(5) + ',' + p[1].toFixed(5)).join(' '));
      }
    }
    return out.join('\n');
  }

  function show() {
    const areas = grouped(), total = areas.reduce((s, [, a]) => s + a.list.length, 0);
    const walks = Walks.all().sort((a, b) => b.start - a.start);
    $('empty').hidden = total + walks.length > 0;
    $('have').hidden = !(total + walks.length);
    $('count').textContent = [total && (total === 1 ? '1 note' : total + ' notes'), walks.length && (walks.length === 1 ? '1 walk' : walks.length + ' walks')].filter(Boolean).join(', ');
    $('delete').hidden = !total;
    $('walk-list').replaceChildren(...walks.map(w => {
      const item = el('article', 'noteitem'), open = el('a', '', 'Show on the map'), drop = el('button', 'quiet', 'Delete'), row = el('p', 'acts');
      item.append(el('h3', '', w.areaTitle + ', ' + when(w.start)), el('p', 'soft', Walks.about(w) + (w.source ? '. From ' + w.source : '')));
      open.href = Walks.page(w.area) + '#walk-' + w.id;
      // The first press asks, the second deletes.
      drop.onclick = () => { if (!drop.dataset.sure) { drop.dataset.sure = 1; drop.textContent = 'Press again to delete'; return; } Walks.remove(w.id); show(); };
      row.append(open, drop);
      item.append(row);
      return item;
    }));
    $('list').replaceChildren(...areas.map(([id, a]) => {
      const box = el('section', 'notearea');
      box.append(el('h2', '', a.title), ...a.list.map(n => {
        const item = el('article', 'noteitem'), edit = el('a', '', 'Change'), drop = el('button', 'quiet', 'Delete'), row = el('p', 'acts');
        item.append(el('h3', '', n.num == null ? 'Your note' : n.num + '. ' + n.title));
        if (n.choice) item.append(el('p', 'found', n.choice));
        if (n.comment) item.append(el('p', 'said', n.comment));
        item.append(el('p', 'soft', when(n.time) + (n.here ? ', with your position' : '')));
        edit.href = (id === 'pole-hill' ? 'pole-hill.html' : 'area.html?a=' + encodeURIComponent(id)) + (n.num == null ? '#note-' + n.id.split('@')[1] : '#spot-' + n.num);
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

  // One file with everything in it. Some browsers only share plain text files.
  function file(ending) {
    const d = new Date(), day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
    return new File([Walks.gpx(Walks.all(), Object.values(notes.all()), asText())], 'andover-trails-' + day + ending, { type: ending === '.gpx' ? 'application/gpx+xml' : 'text/plain' });
  }
  const shareable = () => ['.gpx', '.txt'].map(file).find(f => { try { return navigator.canShare?.({ files: [f] }); } catch { return false; } });
  $('send').hidden = !navigator.share || !shareable();
  $('send').onclick = async () => {
    try {
      await navigator.share({ files: [shareable()], title: 'Andover trails notes' });
      $('status').textContent = 'Handed over to the app you picked. Check there that it was sent.';
    } catch (err) {
      if (err.name !== 'AbortError') $('status').textContent = 'Your browser blocked sharing. Use "Save as a file" instead.';
    }
  };
  $('save').onclick = () => {
    const a = el('a'), f = file('.gpx');
    a.href = URL.createObjectURL(f);
    a.download = f.name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    $('status').textContent = 'Saved as ' + f.name + '.';
  };

  // A path recorded by another app
  $('gpx').onchange = async () => {
    const f = $('gpx').files[0];
    $('gpx').value = '';
    if (!f) return;
    try {
      const walk = Walks.parse(await f.text(), f.name), points = walk.parts.flat(), mid = points[points.length >> 1];
      const areas = (await (await fetch('data/areas.json')).json()).sort((a, b) => Walks.apart(a.center, mid) - Walks.apart(b.center, mid));
      const pick = el('select'), label = el('label', '', 'Which place is this walk at?'), ok = el('button', 'cta', 'Add this walk');
      pick.append(...areas.map(a => { const o = el('option', '', a.title); o.value = a.id; return o; }));
      label.append(pick);
      ok.onclick = () => {
        const a = areas.find(a => a.id === pick.value), saved = Walks.add({ ...walk, area: a.id, areaTitle: a.title });
        $('gpx-status').replaceChildren(saved ? 'Added.' : 'Not saved. This browser is full or blocks storage.');
        show();
      };
      $('gpx-status').replaceChildren(el('p', '', f.name + ': ' + Walks.about(walk)
        + (Walks.apart(areas[0].center, mid) > 8000 ? '. This path looks far from Andover.' : '')), label, ok);
    } catch (err) {
      console.warn(err);
      $('gpx-status').textContent = 'There is no path in that file. Choose a GPX file with a recorded track.';
    }
  };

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
  addEventListener('pageshow', () => { show(); Walks.remind(); });
  if ('serviceWorker' in navigator && self === top) navigator.serviceWorker.register('sw.js').catch(err => console.warn('Offline copy not saved', err));
}
