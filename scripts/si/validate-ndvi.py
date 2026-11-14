# Checks that greenness decoded from GIBS map tiles (fetch-ndvi-gibs.py) can be
# trusted: for the 11 showcase places it compares each year's in-season peak
# from the monthly GIBS series with the precise MOD13Q1 (250 m, 16-day, ORNL
# DAAC) peaks in lib/ndvi.json, 2016-2025, using the same per-place peak
# windows as scripts/fetch-ndvi.mjs (PEAK; null = whole calendar year).
# Monthly peak = max of the months that overlap the window.
# Reports Pearson r (all place-years), mean bias (GIBS - MOD13Q1), RMSE, and
# the correlation of within-place anomalies (what the SI model actually uses).
#
# Usage:   python scripts/si/validate-ndvi.py [C:/Users/dawit/zer-data]
# Read-only: needs <data>/ndvi/<showcase-id>.json; writes nothing.
import datetime
import json
import math
import os
import re
import statistics
import sys

DATA = sys.argv[1] if len(sys.argv) > 1 else "C:/Users/dawit/zer-data"
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def peaks_windows():
    src = open(os.path.join(REPO, "scripts", "fetch-ndvi.mjs"), encoding="utf-8").read()
    block = src[src.index("const PEAK"):]
    block = block[:block.index("};")]
    out = {}
    for m in re.finditer(r'"?([a-z-]+)"?:\s*(null|\[(\d+),\s*(\d+)\])', block):
        out[m.group(1)] = None if m.group(2) == "null" else (int(m.group(3)), int(m.group(4)))
    return out


def months_overlapping(year, win):
    if win is None:
        return [f"{year}-{m:02d}" for m in range(1, 13)]
    a = datetime.date(year, 1, 1) + datetime.timedelta(win[0] - 1)
    b = datetime.date(year, 1, 1) + datetime.timedelta(win[1] - 1)
    return [f"{year}-{m:02d}" for m in range(a.month, b.month + 1)]


def pearson(x, y):
    mx, my = statistics.fmean(x), statistics.fmean(y)
    sx = math.sqrt(sum((a - mx) ** 2 for a in x)); sy = math.sqrt(sum((b - my) ** 2 for b in y))
    return sum((a - mx) * (b - my) for a, b in zip(x, y)) / (sx * sy) if sx and sy else float("nan")


def main():
    ref = json.load(open(os.path.join(REPO, "lib", "ndvi.json"), encoding="utf-8"))["sites"]
    wins = peaks_windows()
    xs, ys, ax, ay = [], [], [], []
    print(f"{'place':15s} {'n':>3s} {'r':>6s} {'bias':>7s} {'MOD13Q1':>8s} {'GIBS':>6s}")
    for pid, site in ref.items():
        f = os.path.join(DATA, "ndvi", f"{pid}.json")
        if not os.path.exists(f):
            print(f"{pid:15s} no GIBS file yet")
            continue
        months = json.load(open(f, encoding="utf-8"))["months"]
        px, py = [], []
        for row in site["peaks"]:
            if row["peak"] is None:
                continue
            vals = [months.get(m) for m in months_overlapping(row["year"], wins.get(pid))]
            vals = [v for v in vals if v is not None]
            if not vals:
                continue
            px.append(row["peak"]); py.append(max(vals))
        if len(px) < 3:
            print(f"{pid:15s} too few years"); continue
        xs += px; ys += py
        mx, my = statistics.fmean(px), statistics.fmean(py)
        ax += [v - mx for v in px]; ay += [v - my for v in py]
        print(f"{pid:15s} {len(px):3d} {pearson(px, py):6.2f} {my - mx:+7.3f} {mx:8.3f} {my:6.3f}")
    if not xs:
        return
    bias = statistics.fmean(b - a for a, b in zip(xs, ys))
    rmse = math.sqrt(statistics.fmean((b - a) ** 2 for a, b in zip(xs, ys)))
    print(f"\nall place-years: n={len(xs)}  r={pearson(xs, ys):.3f}  mean bias (GIBS-MOD13Q1)={bias:+.3f}  RMSE={rmse:.3f}")
    print(f"within-place anomalies: r={pearson(ax, ay):.3f}")


if __name__ == "__main__":
    main()
