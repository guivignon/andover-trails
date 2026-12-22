#!/usr/bin/env python3
"""Put edited trail lines on the website.

1. In QGIS, right-click "Trails (edit me)" > Export > Save Features As.
   Format GeoJSON, CRS EPSG:4326 (WGS 84).
2. Run:  python3 tools/update-trails.py path/to/export.geojson

It writes docs/data/trails.json with only what the public page needs. Working
notes and parcel measurements stay out of the website.
"""
import json
import pathlib
import sys

KEEP = ["trail_id", "name", "blaze_color", "trail_type", "status"]
# Left off the website for now. Take an id out of this set to show it again.
LEAVE_OUT = {"PH-33"}  # outer branch of the Marland Trail
OUT = pathlib.Path(__file__).resolve().parent.parent / "docs" / "data" / "trails.json"


def lines(geometry):
    if geometry["type"] == "LineString":
        return [geometry["coordinates"]]
    if geometry["type"] == "MultiLineString":
        return geometry["coordinates"]
    raise SystemExit(f"Expected lines, found {geometry['type']}")


def main(path):
    source = json.loads(pathlib.Path(path).read_text(encoding="utf-8"))
    features = []
    for f in source["features"]:
        if not f.get("geometry") or f["properties"].get("trail_id") in LEAVE_OUT:
            continue
        p = f["properties"]
        parts = [[[round(c[0], 7), round(c[1], 7)] for c in part] for part in lines(f["geometry"])]
        lon, lat = parts[0][0]
        if not (-72 < lon < -70 and 42 < lat < 43):
            raise SystemExit("These coordinates are not in Andover. Export again with CRS EPSG:4326.")
        props = {k: p.get(k) for k in KEEP}
        # Paths that no published trail map shows are drawn as unconfirmed.
        props["unconfirmed"] = (p.get("notes") or "").startswith("Not on the Andover Trails map")
        features.append({"type": "Feature", "properties": props,
                         "geometry": {"type": "MultiLineString", "coordinates": parts}})
    body = ",\n".join(json.dumps(f, separators=(",", ":")) for f in features)
    OUT.write_text('{"type":"FeatureCollection","features":[\n' + body + "\n]}\n", encoding="utf-8")
    print(f"Wrote {len(features)} trail segments to {OUT}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
