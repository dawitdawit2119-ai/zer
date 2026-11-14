# Monthly MODIS greenness (NDVI) 2001-01..2025-12 for every SI training point,
# decoded from NASA GIBS map tiles: layer MODIS_Terra_L3_NDVI_Monthly
# (MOD13A3, ~1 km), TileMatrixSet GoogleMapsCompatible_Level7, zoom 7
# (~1.2 km pixels at the equator). Palette colours are turned back into NDVI
# with the official GIBS colormap MODIS_NDVI.xml (midpoint of each entry's
# value range, i.e. +-0.005); transparent / nodata / water -> null. Each point
# gets the median of the valid pixels in the 3x3 window around it (null if
# fewer than 3 are valid).
#
# Output: <data>/ndvi/<id>.json = {source, level: 7, months: {"2001-01": 0.43|null, ...}}
#
# Usage:   python scripts/si/fetch-ndvi-gibs.py [C:/Users/dawit/zer-data]
#          (env ONLY=id,id limits the run; showcase points first)
# Resume:  each (tile, month) is downloaded once and cached as the decoded
#          3x3 windows of the points in that tile, in
#          <data>/tiles/ndvi7/<YYYY-MM>/<ty>_<tx>.json (a few hundred bytes,
#          instead of ~15 KB PNGs: the disk is nearly full). A month GIBS does
#          not have (404, e.g. 2025-04) is cached as {"_missing": true}. A
#          cached tile that lacks a newly added point is fetched again.
#          Re-running is safe and only fetches what is missing.
import json
import os
import statistics
import sys
import threading
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gibs_common import http_get, write_atomic, window, parse_colormap, range_mid, decode_rgba  # noqa: E402

DATA = sys.argv[1] if len(sys.argv) > 1 else "C:/Users/dawit/zer-data"
HERE = os.path.dirname(os.path.abspath(__file__))
Z = 7
CONC = 16
URL = ("https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_L3_NDVI_Monthly/default/"
       "{m}-01/GoogleMapsCompatible_Level7/7/{ty}/{tx}.png")
SOURCE = ("NASA MODIS Terra monthly NDVI (MOD13A3) via NASA GIBS WMTS tiles "
          "(MODIS_Terra_L3_NDVI_Monthly, GoogleMapsCompatible_Level7, z7 ~1.2 km), palette decoded with "
          "GIBS colormap MODIS_NDVI.xml (bin midpoint, +-0.005); median of valid pixels in a 3x3 window")
MONTHS = [f"{y}-{m:02d}" for y in range(2001, 2026) for m in range(1, 13)]


def load_cmap():
    p = os.path.join(DATA, "meta", "ndvi.xml")
    if not os.path.exists(p):
        write_atomic(p, http_get("https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_NDVI.xml"))
    lut = {}
    for e in parse_colormap(open(p, encoding="utf-8").read()):
        lut[e["rgb"]] = None if (e["transparent"] or e["nodata"]) else range_mid(e["value"])
    return lut


def main():
    lut = load_cmap()
    pts = json.load(open(os.path.join(HERE, "training-points.json"), encoding="utf-8"))["points"]
    only = [s for s in os.environ.get("ONLY", "").split(",") if s]
    if only:
        pts = [p for p in pts if p["id"] in only]
    tiles = {}
    order = []
    for p in sorted(pts, key=lambda p: not p.get("showcase")):
        tx, ty, win = window(p["lat"], p["lon"], Z)
        if (tx, ty) not in tiles:
            tiles[(tx, ty)] = []
            order.append((tx, ty))
        tiles[(tx, ty)].append((p["id"], win))
    print(f"{len(pts)} points in {len(tiles)} z7 tiles; {len(tiles) * len(MONTHS)} tile-months", flush=True)

    unknown = [0]
    lock = threading.Lock()

    def tile_month(tx, ty, month):
        items = tiles[(tx, ty)]
        path = os.path.join(DATA, "tiles", "ndvi7", month, f"{ty}_{tx}.json")
        if os.path.exists(path):
            try:
                c = json.load(open(path, encoding="utf-8"))
                if c.get("_missing") or all(i in c for i, _ in items):
                    return c
            except ValueError:
                pass
        raw = http_get(URL.format(m=month, tx=tx, ty=ty), ok404=True)
        if raw is None:
            c = {"_missing": True}
        else:
            im = decode_rgba(raw)
            px = im.load()
            c = {}
            for pid, win in items:
                vals = []
                for x, y in win:
                    r, g, b, a = px[x, y]
                    if a == 0:
                        vals.append(None)
                        continue
                    if (r, g, b) not in lut:
                        with lock:
                            unknown[0] += 1
                    vals.append(lut.get((r, g, b)))
                c[pid] = vals
        write_atomic(path, json.dumps(c), text=True)
        return c

    done_pts = 0
    with ThreadPoolExecutor(CONC) as ex:
        for ti, (tx, ty) in enumerate(order):
            res = list(ex.map(lambda m: tile_month(tx, ty, m), MONTHS))
            for pid, _ in tiles[(tx, ty)]:
                months = {}
                for m, c in zip(MONTHS, res):
                    if c.get("_missing"):
                        months[m] = None
                        continue
                    v = [x for x in c.get(pid, []) if x is not None]
                    months[m] = round(statistics.median(v), 3) if len(v) >= 3 else None
                missing = sorted(m for m, c in zip(MONTHS, res) if c.get("_missing"))
                out = {"source": SOURCE, "level": Z, "tile": [Z, tx, ty], "monthsNotInGibs": missing, "months": months}
                write_atomic(os.path.join(DATA, "ndvi", f"{pid}.json"), json.dumps(out), text=True)
                done_pts += 1
            print(f"tile {ti + 1}/{len(order)} ({tx},{ty}): {done_pts}/{len(pts)} points done", flush=True)
    if unknown[0]:
        print(f"warning: {unknown[0]} pixels had colours not in the colormap (treated as null)", flush=True)
    print("done", flush=True)


if __name__ == "__main__":
    main()
