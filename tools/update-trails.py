#!/usr/bin/env python3
"""Put edited trail lines on the website.

1. In QGIS, right-click "Trails (edit me)" > Export > Save Features As.
   Format GeoJSON, CRS EPSG:4326 (WGS 84).
2. Run:  python3 tools/update-trails.py path/to/export.geojson

An export from the town-wide "Andover trails" project updates every area in it.
An export from the "Pole Hill trails" project updates Pole Hill.

It writes docs/data/<area>/trails.json and the mileages in docs/data/areas.json,
with only what the public pages need. Working notes and parcel measurements stay
out of the website, and so do trails with the status Not on website or Remove.

Trails that are closed, or may be closed or abandoned, go to
docs/data/<area>/closed.json and are drawn as dotted lines. Paths left off for
being on private land or crossing the tracks go there too, and are drawn in
yellow and black dashes. Set one to Remove to hide it.

Trails that are not in the QGIS project are kept as they are: those found only in
the state's data ("source": "state"), and those past the Andover town line
("beyond": true in trails.json, "source": "beyond" in closed.json).
"""
import json
import math
import pathlib
import sys

KEEP = ["trail_id", "name", "blaze_color", "trail_type", "status"]
HIDE = {"Closed", "Not on website", "Remove"}
# Drawn as "may be closed or abandoned": this reason in left_off, or these ids.
MAYBE_REASON = "May be one of the closed inside trails"
MAYBE = {"HP-77"}  # OpenStreetMap marks it as abandoned
# Drawn as "stay off": (state, why) for these reasons in left_off.
AVOID = {"Marked private on OpenStreetMap": ("private", "osm"), "Mostly on private land": ("private", "land"),
         "Crosses rail tracks on foot": ("rail", "rail")}
# Marked as private in the QGIS project, but on public land past the town line.
PUBLIC = {"HK-357", "HP-03", "MR-34", "WR-22", "WR-23", "WR-25", "WR-29", "WR-30", "WR-32", "WR-33"}
# Also left off the website. Add a trail_id such as "PH-02" to hide it.
LEAVE_OUT = set()
DATA = pathlib.Path(__file__).resolve().parent.parent / "docs" / "data"


def lines(geometry):
    if geometry["type"] == "LineString":
        return [geometry["coordinates"]]
    if geometry["type"] == "MultiLineString":
        return geometry["coordinates"]
    raise SystemExit(f"Expected lines, found {geometry['type']}")


def dotted(p):
    """Whether a trail is closed, may be, or neither."""
    status = p.get("status")
    if status == "Closed":
        return "closed"
    if status in ("Checked on foot", "Remove"):
        return None
    if p.get("trail_id") in MAYBE or p.get("left_off") == MAYBE_REASON:
        return "maybe"
    if p.get("left_off") in AVOID:
        return AVOID[p["left_off"]][0]
    return None


def meters(a, b):
    lat = math.radians((a[1] + b[1]) / 2)
    return math.hypot((a[0] - b[0]) * math.cos(lat), a[1] - b[1]) * 111195


def write(file, features):
    body = ",\n".join(json.dumps(f, separators=(",", ":")) for f in features)
    file.write_text('{"type":"FeatureCollection","features":[\n' + body + "\n]}\n", encoding="utf-8")


def count_miles(area, features):
    """Miles shown from the start, and in each kind that waits for the button."""
    sums = {"mapped": 0, "other": 0, "doubt": 0}
    for f in features:
        p = f["properties"]
        kind = "mapped" if p.get("mapped") else "doubt" if p.get("unconfirmed") else "other"
        sums[kind] += sum(meters(a, b) for part in lines(f["geometry"]) for a, b in zip(part, part[1:])) / 1609.344
    area["mapped"] = round(sums["mapped"], 1)
    area["more"] = {k: round(sums[k], 2) for k in ("other", "doubt")}


def keep_marks(features, old):
    """Carry over which trails AVIS's map shows. Returns the ids that are new."""
    marks = {f["properties"].get("trail_id"): f["properties"].get("mapped") for f in old}
    for f in features:
        if marks.get(f["properties"].get("trail_id")):
            f["properties"]["mapped"] = True
    return [str(f["properties"].get("trail_id")) for f in features if f["properties"].get("trail_id") not in marks]


def main(path):
    source = json.loads(pathlib.Path(path).read_text(encoding="utf-8"))
    index_file = DATA / "areas.json"
    index = json.loads(index_file.read_text(encoding="utf-8"))
    by_title = {a["title"]: a for a in index}
    pole_hill = next(a for a in index if a["id"] == "pole-hill")
    out, length, shut, unknown = {}, {}, {}, set()
    for f in source["features"]:
        p = f["properties"]
        if p.get("trail_id") in PUBLIC and p.get("status") == "Not on website":
            p = {**p, "status": "Draft", "left_off": None}
        if "area" in p:
            area = by_title.get(p["area"])
            if area is None:
                unknown.add(str(p["area"]))
                continue
        else:
            area = pole_hill
        key = area["id"]
        out.setdefault(key, [])
        length.setdefault(key, 0)
        shut.setdefault(key, [])
        if not f.get("geometry") or p.get("trail_id") in LEAVE_OUT or (p.get("status") in HIDE and not dotted(p)):
            continue
        parts = [[[round(c[0], 7), round(c[1], 7)] for c in part] for part in lines(f["geometry"])]
        lon, lat = parts[0][0]
        if not (-72 < lon < -70 and 42 < lat < 43):
            raise SystemExit("These coordinates are not in Andover. Export again with CRS EPSG:4326.")
        if dotted(p):
            props = {"state": dotted(p), "source": "project", "trail_id": p.get("trail_id"), "name": p.get("name")}
            if p.get("left_off") in AVOID:
                props["why"] = AVOID[p["left_off"]][1]
            shut[key].append({"type": "Feature", "properties": props,
                              "geometry": {"type": "MultiLineString", "coordinates": parts}})
            continue
        props = {k: p.get(k) for k in KEEP}
        # Paths that no other trail map shows are drawn dashed, until someone has checked them.
        doubtful = p["unconfirmed"] if "unconfirmed" in p else (p.get("notes") or "").startswith("Not on the Andover Trails map")
        props["unconfirmed"] = bool(doubtful) and p.get("status") != "Checked on foot"
        out[key].append({"type": "Feature", "properties": props,
                         "geometry": {"type": "MultiLineString", "coordinates": parts}})
        length[key] += sum(meters(a, b) for part in parts for a, b in zip(part, part[1:]))
    for key, features in shut.items():
        file = DATA / key / "closed.json"
        old = json.loads(file.read_text(encoding="utf-8"))["features"] if file.exists() else []
        keep_marks(features, old)
        features = [f for f in old if f["properties"].get("source") in ("state", "beyond")] + features
        write(file, features)
    for key, features in out.items():
        if not features:
            print(f"Skipped {key}: every trail in the export is hidden, so the website copy was left alone.")
            continue
        old = json.loads((DATA / key / "trails.json").read_text(encoding="utf-8"))["features"]
        new = keep_marks(features, old)
        if new:
            print(f"{key}: new trails, shown only under All other trails until marked: {', '.join(new)}")
        beyond = [f for f in old if f["properties"].get("beyond")]
        length[key] += sum(meters(a, b) for f in beyond for part in lines(f["geometry"]) for a, b in zip(part, part[1:]))
        features = features + beyond
        write(DATA / key / "trails.json", features)
        for a in index:
            if a["id"] == key:
                a["miles"] = round(length[key] / 1609.344, 1)
                count_miles(a, features)
        print(f"{key}: {len(features)} segments, {length[key] / 1609.344:.1f} miles")
    # The list on the main page offers each area's parking spots, in the order of its about.json.
    for a in index:
        spots = json.loads((DATA / a["id"] / "about.json").read_text(encoding="utf-8")).get("parking_spots")
        a["parks"] = [s for s in spots or [] if not s.get("mapOnly")]
        a.pop("park", None)
    index_file.write_text(json.dumps(index, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    if unknown:
        print("Not on the website, so skipped: " + ", ".join(sorted(unknown)))


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
