# Shared helpers for the SI data scripts: resume-safe HTTP with retry/backoff,
# Web-Mercator tile maths, and GIBS palette colour maps (parsed from the
# official GIBS colormap XML). Imported by pick-points.py and fetch-ndvi-gibs.py.
import http.client
import io
import math
import os
import random
import re
import threading
import time
import urllib.parse

UA = {"User-Agent": "zer-si-data/1.0 (NASA Space Apps research script)"}


_local = threading.local()


class HTTPStatus(Exception):
    def __init__(self, code, url):
        super().__init__(f"HTTP {code}: {url}")
        self.code = code


def _get_once(url, timeout):
    """One GET over a per-thread keep-alive HTTPS connection (a new TLS
    handshake per tile costs ~5 s on this network; reuse makes it ~1.5 s)."""
    u = urllib.parse.urlsplit(url)
    conns = getattr(_local, "conns", None)
    if conns is None:
        conns = _local.conns = {}
    c = conns.get(u.netloc)
    if c is None:
        c = conns[u.netloc] = http.client.HTTPSConnection(u.netloc, timeout=timeout)
    try:
        c.request("GET", u.path + ("?" + u.query if u.query else ""), headers=UA)
        r = c.getresponse()
        body = r.read()
    except Exception:
        c.close()
        conns.pop(u.netloc, None)
        raise
    if r.status != 200:
        raise HTTPStatus(r.status, url)
    return body


def http_get(url, timeout=90, tries=8, ok404=False):
    """GET with exponential backoff. Returns bytes, or None for 404 when ok404."""
    delay = 2.0
    for attempt in range(1, tries + 1):
        try:
            return _get_once(url, timeout)
        except HTTPStatus as e:
            if e.code == 404 and ok404:
                return None
            if 400 <= e.code < 500 and e.code not in (408, 429):
                raise
            err = e
        except Exception as e:  # network drop, timeout, reset
            err = e
        if attempt == tries:
            raise RuntimeError(f"{url}: {err}")
        time.sleep(delay + random.random())
        delay = min(delay * 2, 120)


def write_atomic(path, data, text=False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".part"
    if text:
        with open(tmp, "w", encoding="utf-8", newline="") as f:
            f.write(data)
    else:
        with open(tmp, "wb") as f:
            f.write(data)
    os.replace(tmp, path)


def tile_pixel(lat, lon, z):
    """Global pixel coordinate (float) in a 256-px Web-Mercator pyramid at zoom z."""
    n = 256 * (2 ** z)
    x = (lon + 180.0) / 360.0 * n
    s = math.sin(math.radians(max(-85.05, min(85.05, lat))))
    y = (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n
    return x, y


def window(lat, lon, z, half=1):
    """(tileX, tileY, [(px, py), ...]) for the (2*half+1)^2 window centred on the point.
    Window pixels that fall into a neighbouring tile are clamped to this tile's edge."""
    x, y = tile_pixel(lat, lon, z)
    gx, gy = int(x), int(y)
    tx, ty = gx // 256, gy // 256
    px, py = gx % 256, gy % 256
    pts = []
    for dy in range(-half, half + 1):
        for dx in range(-half, half + 1):
            pts.append((min(255, max(0, px + dx)), min(255, max(0, py + dy))))
    return tx, ty, pts


def parse_colormap(xml_text):
    """List of dicts {rgb:(r,g,b), transparent, nodata, value(str|None), source(str|None)}."""
    out = []
    for m in re.finditer(r"<ColorMapEntry\s([^>]*)/>", xml_text):
        a = dict(re.findall(r'(\w+)="([^"]*)"', m.group(1)))
        r, g, b = (int(v) for v in a["rgb"].split(","))
        out.append({
            "rgb": (r, g, b),
            "transparent": a.get("transparent") == "true",
            "nodata": a.get("nodata") == "true",
            "value": a.get("value"),
            "source": a.get("sourceValue"),
        })
    return out


def range_mid(s):
    """'[0.40,0.41)' -> 0.405"""
    nums = re.findall(r"-?\d+(?:\.\d+)?", s or "")
    if len(nums) == 2:
        return (float(nums[0]) + float(nums[1])) / 2
    if len(nums) == 1:
        return float(nums[0])
    return None


def decode_rgba(png_bytes):
    """PNG bytes -> PIL RGBA image (palette or RGB tiles alike)."""
    from PIL import Image
    im = Image.open(io.BytesIO(png_bytes))
    return im.convert("RGBA")
