# Andover trails

Interactive draft maps of the trails in Andover, Massachusetts: a town map, plus a page for each of 28 areas. The trail lines have not been checked on the ground.

`docs/` is the whole website: plain files, no build step. To try it, run `python3 -m http.server` inside `docs/` and open http://localhost:8000.

- `index.html` and `home.js`: the greyscale town map and the list of areas, from `data/areas.json` and `data/town.json`.
- `area.html?a=<area>` and `map.js`: one area, from `data/<area>/` and `img/<area>/`. The text, rules and links are in `data/<area>/about.json`.
- `pole-hill.html`: Pole Hill, which also has a suggested loop.
- `notes.html` and `notes.js`: notes made at the spots to check. They are kept in the reader's own browser (`localStorage`) and copied out as text.
- `history.html` and `history.js`: every historic feature by reservation, read from each `data/<area>/historic.json`. Its links use the `#historic-...` addresses that `map.js` makes, so keep the two in step.
- `walk.js`: recording a walk, notes anywhere on a map, and the GPX file that `notes.html` sends or saves. Walks stay in the reader's browser and never change the map by themselves.
- `common.js`: notes, the location button and directions links, shared by all pages.
- `private.json` holds the private land striped in red: lots the paths cross or run within 10 m of. It has outlines only, no owners.
- `check-spots.json` holds the numbered spots. To retire one, give it a `settled` text saying what was decided: its pin goes, and "Find a spot" shows the text. Don't reuse its number.
- `"mapped":true` on a line in `trails.json` or `closed.json` means it shows from the start. These are the lines on the Andover Trails map that AVIS links to, or in the state's data past the town line and in Harold Parker. Every other line waits for the "All other trails" button. To change one, add or remove the mark, then run `tools/build-town-map.py`. `tools/update-trails.py` keeps the marks and lists new trails that have none.
- `historic.json` holds historic features. Only list abandoned places, and only link photos that fit them, not places still in use. `"state":"known"` means a historical source backs it up, listed in `sources`. `"possible"` means it is only a shape in the state's elevation data. Don't add anything that could be a burial or a Native American site. `images` holds pictures (files in `docs/img/historic/`, with caption and credit; only ones free to reuse) and `photo_links` holds links to photos that cannot be copied.
- `closed.json` holds paths to stay off: closed, maybe abandoned, on private land, or across the tracks.
- Visits to places are kept in the reader's own browser (`localStorage`), like notes.
- Parking signs come from the `parking_spots` list in `data/<area>/about.json`, best first. Each one is on the area's map. The main page's list offers the first four, copied to `parks` in `data/areas.json` by `tools/update-trails.py`. `label` adds a heading such as "Near entrance", and `mapOnly` keeps a spot out of the list.
- Directions come from the `directions` list in `data/<area>/about.json`: a name, and either "lat,lng" or an address.

## Update the trail lines after editing in QGIS

1. Right-click "Trails (edit me)", then Export > Save Features As. Choose GeoJSON and EPSG:4326 (WGS 84).
2. Run `python3 tools/update-trails.py path/to/export.geojson`, then commit and push.

Set a trail's status to Closed to draw it as red dots, or to Not on website or Remove to hide it. Set it to Checked on foot to draw it as a solid line. The town map is drawn from `data/town.json`, so rebuild it after trails or boundaries change: `python3 tools/build-town-map.py <folder>`. The script says which OpenStreetMap files it needs.

## Credits

Trails, roads and water: © OpenStreetMap contributors, Open Database License, partly by way of the Overture Maps Foundation. Terrain, aerial photos, state trails and boundaries: MassGIS. Area descriptions are short summaries of pages by [Andover Trails](https://www.andovertrails.org/our-trails.html) and [AVIS](https://avisandover.org/reservations.html), linked from each area. Map library: Leaflet. Typeface: National Park, SIL Open Font License.
