#!/usr/bin/env python3
"""Build docs/data/town.json, the greyscale town map on the home page.

Usage:  python3 tools/build-town-map.py <folder>

<folder> holds OpenStreetMap features for the area around Andover, downloaded
from Overture Maps (overturemaps.org) as GeoJSON: segment.geojson,
building.geojson and water.geojson. The town line comes from
docs/data/town-line.json, and the green areas and trails from docs/data/<area>/.
Run it again after trail lines or area boundaries change. Needs shapely.

Coordinates are stored as whole numbers to keep the file small. Each line is
[x, y, dx, dy, dx, dy, ...] in steps of UNIT degrees from ORIGIN, x east, y north.
"""
import json
import math
import pathlib
import sys

from shapely import make_valid
from shapely.affinity import scale
from shapely.geometry import box, shape
from shapely.ops import polylabel, unary_union
from shapely.prepared import prep

DATA = pathlib.Path(__file__).resolve().parent.parent / "docs" / "data"
ORIGIN = (-71.26, 42.59)
UNIT = 2e-6
SQUEEZE = math.cos(math.radians(42.65))  # a degree east is this much of a degree north
METER = 1 / 111_320                      # in degrees north

# Drawn from the bottom up. Names match the styles in docs/home.js.
ROADS = {"service": "service", "unknown": "service", "pedestrian": "service", "living_street": "minor",
         "residential": "minor", "unclassified": "minor", "tertiary": "tertiary", "secondary": "secondary",
         "primary": "primary", "trunk": "primary", "motorway": "motorway"}


def features(path):
    return json.loads(pathlib.Path(path).read_text(encoding="utf-8"))["features"]


def pack(coords):
    out, px, py = [], 0, 0
    for c in coords:
        x, y = round((c[0] - ORIGIN[0]) / UNIT), round((c[1] - ORIGIN[1]) / UNIT)
        if out and (x, y) == (px, py):
            continue
        out += [x - px, y - py] if out else [x, y]
        px, py = x, y
    return out


def polygons(g):
    return [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and not p.is_empty]


def lines(g):
    return [p for p in getattr(g, "geoms", [g]) if p.geom_type == "LineString" and not p.is_empty]


def rings(g):
    """Every polygon as a list of rings, the outer one first."""
    return [[pack(r.coords) for r in (p.exterior, *p.interiors)] for p in polygons(g)]


def label_point(g, town):
    """The middle of the roomiest part of an area, so its name sits inside the green."""
    inside = polygons(make_valid(g.intersection(town))) or polygons(g)
    flat = scale(max(inside, key=lambda p: p.area), SQUEEZE, 1, origin=(0, 0))
    p = polylabel(flat, 5 * METER)
    return [round(p.y, 6), round(p.x / SQUEEZE, 6)]


def main(folder):
    folder = pathlib.Path(folder)
    town = shape(json.loads((DATA / "town-line.json").read_text(encoding="utf-8"))["geometry"])
    near = town.buffer(40 * METER)
    touches = prep(near).intersects

    roads = {k: [] for k in dict.fromkeys(ROADS.values())}
    rail = []
    for f in features(folder / "segment.geojson"):
        p, g = f["properties"], shape(f["geometry"])
        kind = ROADS.get(p["class"]) if p["subtype"] == "road" else None
        if not (kind or p["subtype"] == "rail") or not touches(g):
            continue
        (roads[kind] if kind else rail).extend(pack(x.coords) for x in lines(g.simplify(0.7 * METER).intersection(near)))

    buildings = []
    for f in features(folder / "building.geojson"):
        g = shape(f["geometry"])
        if touches(g):
            for p in polygons(g.simplify(0.4 * METER)):
                buildings.append(pack(p.exterior.coords[:-1]))

    # big holds ponds of 2 acres or more, and rivers, with their places in the lists.
    water, streams, big = [], [], []
    for f in features(folder / "water.geojson"):
        p, g = f["properties"], shape(f["geometry"])
        if p["class"] == "swimming_pool" or not touches(g):
            continue
        size = g.area * SQUEEZE / METER**2
        g = g.simplify(1.5 * METER).intersection(near)
        shapes, courses = rings(make_valid(g)), [pack(x.coords) for x in lines(g)]
        if p["class"] == "river" or size >= 8000:
            big.append((g, range(len(water), len(water) + len(shapes)), range(len(streams), len(streams) + len(courses))))
        water += shapes
        streams += courses

    index = json.loads((DATA / "areas.json").read_text(encoding="utf-8"))
    by_water = {a["id"] for a in index if a["water"] == "yes"}
    land = {}
    for a in index:
        base = json.loads((DATA / a["id"] / "basemap.json").read_text(encoding="utf-8"))
        land[a["id"]] = unary_union([make_valid(shape(f["geometry"])) for f in base["reservation_boundary"]["features"]])
    areas = []
    for name, g in land.items():
        own = g.difference(unary_union([o for n, o in land.items() if n != name]))
        routes = features(DATA / name / "trails.json")
        trails = [shape(f["geometry"]) for f in routes]
        # The ponds and rivers that put this area under "By a pond or river"
        beside = unary_union(trails).buffer(100 * METER) if name in by_water else None
        shore = [(p, c) for g_, p, c in big if beside is not None and g_.intersects(beside)]
        # Lines without "mapped" go in "rest", which waits for the "All other trails" button.
        drawn = {"trails": [], "closed": [], "maybe": [], "avoid": []}
        rest = {"other": [], "doubt": [], "closed": [], "maybe": [], "private": [], "rail": []}
        for f, t in zip(routes, trails):
            p = f["properties"]
            (drawn["trails"] if p.get("mapped") else rest["doubt" if p.get("unconfirmed") else "other"]).extend(pack(x.coords) for x in lines(t.simplify(1 * METER).intersection(near)))
        for f in features(DATA / name / "closed.json"):
            p = f["properties"]
            kind = {"private": "avoid", "rail": "avoid"}.get(p["state"], p["state"]) if p.get("mapped") else p["state"]
            (drawn if p.get("mapped") else rest)[kind].extend(pack(x.coords) for x in lines(shape(f["geometry"]).simplify(1 * METER).intersection(near)))
        areas.append({"id": name, "label": label_point(own, town), "size": round(g.area * SQUEEZE / METER**2 / 4047),
                      "land": rings(make_valid(make_valid(g.intersection(town)).simplify(1.5 * METER))),
                      # Not drawn. It tells the visit log about land past the town line.
                      "beyond": rings(make_valid(make_valid(g.difference(near)).simplify(5 * METER))),
                      **drawn, "rest": rest,
                      "ponds": [i for p, _ in shore for i in p], "rivers": [i for _, c in shore for i in c]})

    west, south, east, north = town.bounds
    out = {"origin": ORIGIN, "unit": UNIT, "bounds": [[south, west], [north, east]], "town": rings(town),
           "water": water, "streams": streams, "rail": rail, "roads": roads, "buildings": buildings, "areas": areas}
    path = DATA / "town.json"
    path.write_text("{\n" + ",\n".join(f'"{k}":{json.dumps(v, separators=(",", ":"))}' for k, v in out.items()) + "\n}\n",
                    encoding="utf-8")
    print(f"{len(buildings)} buildings, {sum(map(len, roads.values()))} roads, {len(areas)} areas, "
          f"{path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
