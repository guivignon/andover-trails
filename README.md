# Andover trails

Interactive draft maps of the trails in Andover, Massachusetts: a town map, plus a page for each of 28 areas. The trail lines have not been checked on the ground.

`docs/` is the whole website: plain files, no build step. To try it, run `python3 -m http.server` inside `docs/` and open http://localhost:8000.

- `index.html` and `home.js`: the town map and the list of areas, from `data/areas.json` and `data/overview.json`.
- `area.html?a=<area>` and `map.js`: one area, from `data/<area>/` and `img/<area>/`. The text, rules and links are in `data/<area>/about.json`.
- `pole-hill.html`: Pole Hill, which also has a suggested loop.

## Update the trail lines after editing in QGIS

1. Right-click "Trails (edit me)", then Export > Save Features As. Choose GeoJSON and EPSG:4326 (WGS 84).
2. Run `python3 tools/update-trails.py path/to/export.geojson`, then commit and push.

Set a trail's status to Closed, Not on website or Remove to hide it. Set it to Checked on foot to draw it as a solid line. The thin red lines on the town map come from `data/overview.json`, which this script does not change.

## Credits

Trails, roads and water: © OpenStreetMap contributors, Open Database License, partly by way of the Overture Maps Foundation. Terrain, aerial photos, state trails and boundaries: MassGIS. Area descriptions are short summaries of pages by [Andover Trails](https://www.andovertrails.org/our-trails.html) and [AVIS](https://avisandover.org/reservations.html), linked from each area. Map library: Leaflet. Typeface: National Park, SIL Open Font License.
