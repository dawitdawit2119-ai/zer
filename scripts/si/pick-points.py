# Picks ~300 real cropland training points for the SI model, spread over world
# regions, and writes scripts/si/training-points.json.
#
# How: a 0.5-degree candidate grid inside each region's boxes is checked against
# the NASA GIBS MODIS land-cover map (MCD12Q1 IGBP, layer
# MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual, year LC_YEAR, zoom 6 tiles,
# ~2.4 km pixels). A candidate is cropland when >= 6 of the 3x3 pixels around
# it are IGBP 12 (Croplands) or 14 (Cropland/Natural Vegetation Mosaic).
# Inside each region, points are chosen by farthest-point sampling (so drylands,
# irrigated belts and wet areas all get picked, not just the densest belt),
# >= MIN_SEP degrees apart (different NASA POWER grid cells), capped per region.
# The 11 showcase places of lib/places.ts are always included (id = slug).
#
# Usage:   python scripts/si/pick-points.py [C:/Users/dawit/zer-data]
# Resume:  land-cover tiles are cached in <data>/tiles/landcover/; re-runs are
#          offline and deterministic once the tiles are on disk.
import json
import math
import os
import re
import sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gibs_common import http_get, write_atomic, window, parse_colormap, decode_rgba  # noqa: E402

DATA = sys.argv[1] if len(sys.argv) > 1 else "C:/Users/dawit/zer-data"
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
LC_YEAR = "2020"  # newest IGBP year checked to exist in GIBS for this layer at the time of writing
Z = 6
STEP = 0.5
MIN_SEP = 0.75
CAP = 24  # points per region, showcase places included
LC_URL = ("https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual/"
          "default/{y}-01-01/GoogleMapsCompatible_Level8/{z}/{ty}/{tx}.png")

# region -> list of boxes (lat0, lat1, lon0, lon1). Earlier regions win where boxes overlap.
REGIONS = [
    ("Ethiopian highlands", [(5.5, 14.8, 34.5, 43.0)]),
    ("East Africa", [(-12.0, 5.0, 28.5, 42.0)]),
    ("Sahel & West Africa", [(5.0, 17.0, -17.5, 16.0)]),
    ("Central & Southern Africa", [(-35.0, -12.0, 12.0, 41.0), (-12.0, 5.0, 12.0, 28.5)]),
    ("North Africa & Middle East", [(26.0, 37.5, -10.0, 12.0), (24.0, 34.0, 28.0, 36.0), (30.0, 42.5, 26.0, 63.0)]),
    ("Europe", [(36.0, 62.0, -10.0, 26.0), (42.5, 56.0, 26.0, 40.0)]),
    ("Russia & Central Asia", [(42.5, 58.0, 40.0, 90.0), (36.0, 42.5, 63.0, 76.0)]),
    ("South Asia", [(6.0, 35.0, 63.0, 93.0)]),
    ("East Asia", [(20.0, 50.0, 100.0, 132.0)]),
    ("Southeast Asia", [(-10.0, 20.0, 93.0, 125.0)]),
    ("North America", [(25.0, 56.0, -125.0, -65.0)]),
    ("Mexico & Central America", [(7.0, 25.0, -112.0, -77.0)]),
    ("South America", [(-42.0, 12.0, -82.0, -34.0)]),
    ("Australia", [(-40.0, -14.0, 112.0, 154.0)]),
]


def region_of(lat, lon):
    for name, boxes in REGIONS:
        for a, b, c, d in boxes:
            if a <= lat <= b and c <= lon <= d:
                return name
    return None


def main():
    cmap = parse_colormap(open(os.path.join(DATA, "meta", "igbp.xml"), encoding="utf-8").read()) \
        if os.path.exists(os.path.join(DATA, "meta", "igbp.xml")) else \
        parse_colormap(http_get("https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_IGBP_Land_Cover_Type.xml").decode())
    rgb2cls = {}
    for e in cmap:
        if e["source"] and not e["nodata"]:
            rgb2cls[e["rgb"]] = int(e["source"].split(",")[-1])
    crop_rgb = {rgb for rgb, c in rgb2cls.items() if c in (12, 14)}

    # candidate grid, region-tagged
    cands = []
    seen = set()
    for name, boxes in REGIONS:
        for a, b, c, d in boxes:
            lat = math.ceil(a / STEP) * STEP
            while lat <= b + 1e-9:
                lon = math.ceil(c / STEP) * STEP
                while lon <= d + 1e-9:
                    k = (round(lat, 2), round(lon, 2))
                    if k not in seen and region_of(*k) == name:
                        seen.add(k)
                        cands.append((k[0], k[1], name))
                    lon += STEP
                lat += STEP
    by_tile = {}
    for lat, lon, name in cands:
        tx, ty, pts = window(lat, lon, Z)
        by_tile.setdefault((tx, ty), []).append((lat, lon, name, pts))
    print(f"{len(cands)} candidates in {len(by_tile)} z{Z} tiles", flush=True)

    tdir = os.path.join(DATA, "tiles", "landcover", LC_YEAR, str(Z))

    def get_tile(key):
        tx, ty = key
        p = os.path.join(tdir, f"{ty}_{tx}.png")
        if not os.path.exists(p):
            data = http_get(LC_URL.format(y=LC_YEAR, z=Z, ty=ty, tx=tx), ok404=True)
            write_atomic(p, data or b"")
        return key, p

    with ThreadPoolExecutor(16) as ex:
        paths = dict(ex.map(get_tile, by_tile))

    good = []
    for key, items in by_tile.items():
        raw = open(paths[key], "rb").read()
        if not raw:
            continue
        im = decode_rgba(raw)
        px = im.load()
        for lat, lon, name, pts in items:
            n = sum(1 for x, y in pts if px[x, y][3] > 0 and px[x, y][:3] in crop_rgb)
            if n >= 6:
                good.append((lat, lon, name, n))
    print(f"{len(good)} cropland candidates", flush=True)

    # showcase places from lib/places.ts
    src = open(os.path.join(REPO, "lib", "places.ts"), encoding="utf-8").read()
    show = []
    for m in re.finditer(r'id: "([a-z0-9-]+)",[^\n]*?country: "([^"]+)"[^\n]*?showcase: true, lat: (-?[\d.]+), lon: (-?[\d.]+)', src):
        show.append({"id": m.group(1), "lat": float(m.group(3)), "lon": float(m.group(4)), "country": m.group(2)})
    for m in re.finditer(r'id: "([a-z0-9-]+)", \.\.\.ET, lat: (-?[\d.]+), lon: (-?[\d.]+)', src):
        show.append({"id": m.group(1), "lat": float(m.group(2)), "lon": float(m.group(3)), "country": "Ethiopia"})
    assert len(show) == 11, show

    def dist(a, b):  # degrees, longitude shrunk by latitude
        dl = (a[1] - b[1]) * math.cos(math.radians((a[0] + b[0]) / 2))
        return math.hypot(a[0] - b[0], dl)

    out = []
    for s in show:
        out.append({"id": s["id"], "lat": s["lat"], "lon": s["lon"], "region": region_of(s["lat"], s["lon"]),
                    "country": s["country"], "showcase": True})
    for name, _ in REGIONS:
        chosen = [(p["lat"], p["lon"]) for p in out if p["region"] == name]
        pool = [(lat, lon) for lat, lon, r, n in good if r == name]
        # keep apart from every point already chosen anywhere (regions touch)
        allpts = [(p["lat"], p["lon"]) for p in out]
        pool = [c for c in pool if all(max(abs(c[0] - q[0]), abs(c[1] - q[1])) >= MIN_SEP for q in allpts)]
        picked = []
        if not chosen and pool:  # deterministic seed: the candidate nearest the pool's centroid
            cy = sum(p[0] for p in pool) / len(pool); cx = sum(p[1] for p in pool) / len(pool)
            first = min(pool, key=lambda c: (c[0] - cy) ** 2 + (c[1] - cx) ** 2)
            picked.append(first); chosen.append(first)
        while len(chosen) < CAP:
            pool = [c for c in pool if all(max(abs(c[0] - q[0]), abs(c[1] - q[1])) >= MIN_SEP for q in chosen)]
            if not pool:
                break
            best = max(pool, key=lambda c: (min(dist(c, q) for q in chosen), -c[0], c[1]))
            picked.append(best); chosen.append(best)
        for lat, lon in picked:
            out.append({"id": f"si_{lat:+.2f}_{lon:+.2f}".replace("+", "p").replace("-", "m").replace(".", "_"),
                        "lat": lat, "lon": lon, "region": name})
        print(f"{name}: {len(chosen)} points (pool {len([1 for g in good if g[2] == name])})", flush=True)

    doc = {
        "source": f"MODIS MCD12Q1 IGBP land cover {LC_YEAR} via NASA GIBS (z{Z} tiles); cropland = >=6/9 pixels IGBP 12 or 14",
        "lcYear": int(LC_YEAR),
        "minSeparationDeg": MIN_SEP,
        "capPerRegion": CAP,
        "points": out,
    }
    lines = ["{"]
    for k in ("source", "lcYear", "minSeparationDeg", "capPerRegion"):
        lines.append(f'  {json.dumps(k)}: {json.dumps(doc[k])},')
    lines.append('  "points": [')
    lines.append(",\r\n".join("    " + json.dumps(p, ensure_ascii=False) for p in out))
    lines.append("  ]")
    lines.append("}")
    write_atomic(os.path.join(REPO, "scripts", "si", "training-points.json"), "\r\n".join(lines) + "\r\n", text=True)
    print(f"wrote {len(out)} points", flush=True)


if __name__ == "__main__":
    main()
