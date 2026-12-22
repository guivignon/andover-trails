# Andover trails

An interactive map for better trail maps of Andover, Massachusetts, starting with Pole Hill Reservation. The trail lines are a draft and have not been checked on the ground.

`docs/` is the whole website: plain files, no build step. To try it, run `python3 -m http.server` inside `docs/` and open http://localhost:8000.

## Update the trail lines after editing in QGIS

1. Right-click "Trails (edit me)", then Export > Save Features As. Choose GeoJSON and EPSG:4326 (WGS 84).
2. Run `python3 tools/update-trails.py path/to/export.geojson`, then commit and push.

Lengths, the trail list and the loop distance update themselves.

## Credits

Trails, roads and water: © OpenStreetMap contributors, Open Database License. Terrain, aerial photo and boundaries: MassGIS. Map library: Leaflet. Typeface: National Park, SIL Open Font License.
