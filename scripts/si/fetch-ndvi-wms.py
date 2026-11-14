# Monthly MODIS greenness (NDVI) 2001-01..2025-12 for every SI training point,
# read from NASA GIBS through WMS GetMap: a 3x3-pixel image (~100 bytes)
# centred on each point, instead of whole 256x256 WMTS tiles (~40 KB).
# On a slow link this is ~400x less data than fetch-ndvi-gibs.py, which
# downloads tiles shared by points; the values are the same product
# (MODIS_Terra_L3_NDVI_Monthly = MOD13A3, ~1 km), decoded with the same
# official colormap (MODIS_NDVI.xml, bin midpoint +-0.005).
#
# Output: <data>/ndvi/<id>.json = {source, months: {"2001-01": 0.43|null, ...}}
#         (same shape as fetch-ndvi-gibs.py; points it already finished are kept)
#
# Usage:   python scripts/si/fetch-ndvi-wms.py [C:/Users/dawit/zer-data]
#          env ONLY=id,id limits the run; CHECK=1 compares with existing tile-based files
# Resume:  each point's finished months are saved in <data>/wms/<id>.json every
#          few seconds; a re-run only fetches what is missing. A month GIBS does
#          not have (e.g. 2025-04) is stored as "_missing". Network failures never
#          stop the run: failed months are retried in later passes.
import json
import os
import statistics
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from gibs_common import http_get, write_atomic, parse_colormap, range_mid, decode_rgba  # noqa: E402

DATA = sys.argv[1] if len(sys.argv) > 1 else "C:/Users/dawit/zer-data"
CONC = int(os.environ.get("CONC", "12"))
HALF = 0.0125  # 1.5 pixels of 1/120 degree: a 3x3 window of the ~1 km product
WMS = ("https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0"
       "&LAYERS=MODIS_Terra_L3_NDVI_Monthly&STYLES=&CRS=EPSG:4326&BBOX={s},{w},{n},{e}"
       "&WIDTH=3&HEIGHT=3&FORMAT=image/png&TIME={m}-01")
SOURCE = ("NASA MODIS Terra monthly NDVI (MOD13A3, ~1 km) via NASA GIBS WMS "
          "(MODIS_Terra_L3_NDVI_Monthly, 3x3 pixels around the point), palette decoded with "
          "GIBS colormap MODIS_NDVI.xml (bin midpoint, +-0.005); median of valid pixels")
MONTHS = [f"{y}-{m:02d}" for y in range(2001, 2026) for m in range(1, 13)]


def load_cmap():
    p = os.path.join(DATA, "meta", "ndvi.xml")
    if not os.path.exists(p):
        write_atomic(p, http_get("https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_NDVI.xml"))
    lut = {}
    for e in parse_colormap(open(p, encoding="utf-8").read()):
        lut[e["rgb"]] = None if (e["transparent"] or e["nodata"]) else range_mid(e["value"])
    return lut


def median_of(vals):
    v = [x for x in vals if x is not None]
    return round(statistics.median(v), 3) if len(v) >= 3 else None


def main():
    lut = load_cmap()
    pts = json.load(open(os.path.join(HERE, "training-points.json"), encoding="utf-8"))["points"]
    only = [s for s in os.environ.get("ONLY", "").split(",") if s]
    check = os.environ.get("CHECK") == "1"
    if only:
        pts = [p for p in pts if p["id"] in only]
    if not check:  # keep points the tile downloader already finished
        pts = [p for p in pts if not os.path.exists(os.path.join(DATA, "ndvi", f"{p['id']}.json"))]
    os.makedirs(os.path.join(DATA, "wms"), exist_ok=True)

    lock = threading.Lock()
    caches = {}
    for p in pts:
        cp = os.path.join(DATA, "wms", f"{p['id']}.json")
        caches[p["id"]] = json.load(open(cp, encoding="utf-8")) if os.path.exists(cp) else {}
    unknown = [0]

    def one(p, m):
        url = WMS.format(s=p["lat"] - HALF, w=p["lon"] - HALF, n=p["lat"] + HALF, e=p["lon"] + HALF, m=m)
        raw = http_get(url, timeout=60, tries=3, ok404=True)
        if raw is None or raw[:4] != b"\x89PNG":  # 404, or a WMS error document
            return "_missing"
        im = decode_rgba(raw)
        out = []
        for y in range(im.height):
            for x in range(im.width):
                r, g, b, a = im.getpixel((x, y))
                if a == 0:
                    out.append(None)
                    continue
                if (r, g, b) not in lut:
                    unknown[0] += 1
                out.append(lut.get((r, g, b)))
        return out

    def save(pid):
        write_atomic(os.path.join(DATA, "wms", f"{pid}.json"), json.dumps(caches[pid]), text=True)

    for attempt in range(1, 30):  # passes: retry whatever failed until all is in
        todo = [(p, m) for p in pts for m in MONTHS if m not in caches[p["id"]]]
        print(f"pass {attempt}: {len(todo)} point-months to fetch ({len(pts)} points)", flush=True)
        if not todo:
            break
        failed = 0
        last_save = time.time()
        dirty = set()
        with ThreadPoolExecutor(CONC) as ex:
            futs = {ex.submit(one, p, m): (p, m) for p, m in todo}
            for i, f in enumerate(as_completed(futs), 1):
                p, m = futs[f]
                try:
                    v = f.result()
                except Exception:
                    failed += 1
                    continue
                with lock:
                    caches[p["id"]][m] = v
                    dirty.add(p["id"])
                if time.time() - last_save > 10:
                    for pid in dirty:
                        save(pid)
                    dirty.clear()
                    last_save = time.time()
                if i % 500 == 0:
                    print(f"  {i}/{len(todo)} done, {failed} failed", flush=True)
        for pid in dirty:
            save(pid)
        if failed:
            print(f"  pass {attempt}: {failed} failed (network); waiting 60 s then retrying", flush=True)
            time.sleep(60)

    done = 0
    for p in pts:
        c = caches[p["id"]]
        if any(m not in c for m in MONTHS):
            continue
        months = {m: (None if c[m] == "_missing" else median_of(c[m])) for m in MONTHS}
        if check:
            old = json.load(open(os.path.join(DATA, "ndvi", f"{p['id']}.json"), encoding="utf-8"))["months"]
            pairs = [(old[m], months[m]) for m in MONTHS if old.get(m) is not None and months[m] is not None]
            if pairs:
                diffs = [abs(a - b) for a, b in pairs]
                print(f"check {p['id']}: {len(pairs)} months, mean |diff| {statistics.mean(diffs):.4f}, max {max(diffs):.3f}", flush=True)
            continue
        missing = sorted(m for m in MONTHS if c[m] == "_missing")
        out = {"source": SOURCE, "level": "wms-3x3", "monthsNotInGibs": missing, "months": months}
        write_atomic(os.path.join(DATA, "ndvi", f"{p['id']}.json"), json.dumps(out), text=True)
        done += 1
    if unknown[0]:
        print(f"warning: {unknown[0]} pixels had colours not in the colormap (treated as null)", flush=True)
    print(f"done: {done} points written", flush=True)


if __name__ == "__main__":
    main()
