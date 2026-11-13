"use client";
// A real-imagery slippy map (Web Mercator tiles), written by hand so the app
// needs no map library. Layers:
//   • Clear view   — NASA Blue Marble when zoomed out, sharp satellite photos
//                    (Esri World Imagery) when zoomed in to the fields.
//   • On a date    — NASA HLS (Landsat 8/9 from 2013, Sentinel-2 from 2019),
//                    30 m, the clearest pass near the chosen date; MODIS Terra
//                    true colour of that day when zoomed out.
//   • Greenness    — NASA MODIS 16-day NDVI (2001 → now) on top.
// All NASA layers come from GIBS (gibs.earthdata.nasa.gov), no login needed.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Place, PlaceMetrics } from "@/lib/contracts";
import { useLang } from "./lang";
import { Icon } from "./ui";
import { LAYERS, layerColor, type LayerId } from "./map-layers";

const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best";
const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";

type Source = { id: string; min: number; max: number; url: (z: number, x: number, y: number) => string; opacity?: number; cors?: boolean };

const blueMarble: Source = { id: "bm", min: 1, max: 8, url: (z, x, y) => `${GIBS}/BlueMarble_NextGeneration/default/GoogleMapsCompatible_Level8/${z}/${y}/${x}.jpeg` };
const esri: Source = { id: "esri", min: 1, max: 18, url: (z, x, y) => `${ESRI}/World_Imagery/MapServer/tile/${z}/${y}/${x}` };
const labels: Source = { id: "lbl", min: 1, max: 18, url: (z, x, y) => `${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/${z}/${y}/${x}` };
const modisDay = (date: string): Source => ({ id: `modis-${date}`, min: 1, max: 9, url: (z, x, y) => `${GIBS}/MODIS_Terra_CorrectedReflectance_TrueColor/default/${date}/GoogleMapsCompatible_Level9/${z}/${y}/${x}.jpg` });
const hls = (sensor: "L30" | "S30", date: string): Source => ({ id: `hls-${sensor}-${date}`, min: 7, max: 12, url: (z, x, y) => `${GIBS}/HLS_${sensor}_Nadir_BRDF_Adjusted_Reflectance/default/${date}/GoogleMapsCompatible_Level12/${z}/${y}/${x}.png` });
const ndvi = (date: string): Source => ({ id: `ndvi-${date}`, min: 1, max: 9, opacity: 0.72, url: (z, x, y) => `${GIBS}/MODIS_Terra_L3_NDVI_16Day/default/${date}/GoogleMapsCompatible_Level9/${z}/${y}/${x}.png` });

// ---------- Web Mercator, normalised to 0..1
const TILE = 256;
const MAX_Z = 18;
const mx = (lon: number) => (lon + 180) / 360;
const my = (lat: number) => { const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
const lonOf = (x: number) => { let l = x * 360 - 180; l = ((((l + 180) % 360) + 360) % 360) - 180; return l; };
const latOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

type View = { x: number; y: number; z: number };
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const iso = (d: Date) => d.toISOString().slice(0, 10);

export type ImageryMode = "clear" | "date";

/** Find the clearest HLS pass near `target` for the tile under (lat, lon). Reads pixels, so it needs CORS (GIBS sends `*`). */
async function clearestPass(lat: number, lon: number, target: string, signal: AbortSignal): Promise<{ sensor: "L30" | "S30"; date: string; cloud: number } | null> {
  const z = 12, n = 2 ** z;
  const x = Math.floor(mx(lon) * n), y = Math.floor(my(lat) * n);
  const t0 = new Date(target + "T00:00:00Z");
  const year = t0.getUTCFullYear();
  const sensors: ("L30" | "S30")[] = year >= 2019 ? ["S30", "L30"] : ["L30"];
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = 48;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  let best: { sensor: "L30" | "S30"; date: string; cloud: number; score: number } | null = null;
  // walk outward from the target date: 0, -1, +1, -2, +2 … up to ±20 days
  const offsets = [0]; for (let i = 1; i <= 20; i++) offsets.push(-i, i);
  let probes = 0;
  for (const off of offsets) {
    for (const s of sensors) {
      if (signal.aborted || probes >= 30) return best;
      const d = new Date(t0); d.setUTCDate(d.getUTCDate() + off);
      if (d > new Date()) continue;
      const date = iso(d);
      probes++;
      const img = await new Promise<HTMLImageElement | null>((res) => {
        const im = new Image(); im.crossOrigin = "anonymous";
        im.onload = () => res(im); im.onerror = () => res(null);
        im.src = hls(s, date).url(z, x, y);
      });
      if (!img) continue;
      ctx.clearRect(0, 0, 48, 48); ctx.drawImage(img, 0, 0, 48, 48);
      let px: Uint8ClampedArray;
      try { px = ctx.getImageData(0, 0, 48, 48).data; } catch { continue; }
      let covered = 0, cloud = 0;
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 10) continue;
        covered++;
        if (px[i] > 175 && px[i + 1] > 175 && px[i + 2] > 175) cloud++;
      }
      const cov = covered / (48 * 48);
      if (cov < 0.5) continue; // no pass over this field that day
      const cf = cloud / covered;
      const score = cf + Math.abs(off) * 0.004;
      if (!best || score < best.score) best = { sensor: s, date, cloud: cf, score };
      if (cf < 0.08) return best; // clear enough, stop early
    }
  }
  return best;
}

export function SatelliteMap({ places, selectedId, metrics, layer, pending, onPickPlace, onPickPoint, focusRequest, className = "", children, panelExtra }: {
  places: Place[]; selectedId: string | null; metrics: Record<string, PlaceMetrics>; layer: LayerId;
  pending: { lat: number; lon: number } | null;
  onPickPlace: (p: Place) => void; onPickPoint: (lat: number, lon: number) => void;
  focusRequest?: { key: number; lat: number; lon: number; zoom: number } | null;
  className?: string;
  /** overlays drawn above the imagery (headline, farm card...); mark interactive ones with data-ui */
  children?: React.ReactNode;
  /** extra controls shown at the bottom of the imagery panel */
  panelExtra?: React.ReactNode;
}) {
  const { t, lang } = useLang();
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 960, h: 480 });
  const [view, setView] = useState<View>({ x: mx(20), y: my(18), z: 1.6 });
  const viewRef = useRef(view); viewRef.current = view;
  const anim = useRef<number | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: boolean; start?: { x: number; y: number }; pinch?: number }>({ moved: false });
  const [dragging, setDragging] = useState(false);
  const [flying, setFlying] = useState(false);
  const [wheelHint, setWheelHint] = useState(false);

  // imagery controls
  const thisYear = new Date().getUTCFullYear();
  const [mode, setMode] = useState<ImageryMode>("clear");
  const [green, setGreen] = useState(false);
  const [showLabels, setShowLabels] = useState(false);
  const [year, setYear] = useState(thisYear - 1);
  const [month, setMonth] = useState(9);
  const target = `${year}-${String(month).padStart(2, "0")}-15`;
  const [pass, setPass] = useState<{ sensor: "L30" | "S30"; date: string; cloud: number } | null | "searching">(null);

  useLayoutEffect(() => {
    const el = wrap.current; if (!el) return;
    let first = true;
    const ro = new ResizeObserver(([e]) => {
      const w = e.contentRect.width, h = e.contentRect.height;
      setSize({ w, h });
      // open on the whole Earth filling the width, Africa and Europe in view
      if (first && w > 0) { first = false; setView({ x: mx(w > 900 ? -8 : 22), y: my(14), z: Math.max(Math.log2(h / TILE), Math.log2(w / TILE) + 0.12) }); }
    });
    ro.observe(el); return () => ro.disconnect();
  }, []);

  const minZ = Math.max(0.5, Math.log2(size.h / TILE));
  const clamp = useCallback((v: View): View => {
    const z = Math.max(minZ, Math.min(MAX_Z, v.z));
    const W = TILE * 2 ** z, half = size.h / 2 / W;
    const y = half >= 0.5 ? 0.5 : Math.max(half, Math.min(1 - half, v.y));
    return { x: v.x, y, z };
  }, [minZ, size.h]);
  useEffect(() => { setView((v) => clamp(v)); }, [clamp]);

  const flyTo = useCallback((lat: number, lon: number, z: number) => {
    if (anim.current) cancelAnimationFrame(anim.current);
    const from = viewRef.current;
    // take the short way round the globe
    let tx = mx(lon); while (tx - from.x > 0.5) tx -= 1; while (from.x - tx > 0.5) tx += 1;
    const to = clamp({ x: tx, y: my(lat), z });
    if (reducedMotion()) { setView(to); setFlying(false); return; }
    setFlying(true);
    const distPx = Math.hypot(to.x - from.x, to.y - from.y) * TILE * 2 ** Math.min(from.z, to.z);
    const dip = Math.max(0, Math.min(5, Math.log2(Math.max(1, distPx / Math.max(size.w, 1)))));
    const dur = Math.min(2600, 900 + Math.abs(to.z - from.z) * 110 + dip * 160), t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      setView(clamp({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, z: from.z + (to.z - from.z) * e - dip * Math.sin(Math.PI * e) }));
      if (k < 1) anim.current = requestAnimationFrame(step); else { anim.current = null; setFlying(false); }
    };
    anim.current = requestAnimationFrame(step);
  }, [clamp, size.w]);
  const stopFlight = () => { if (anim.current) { cancelAnimationFrame(anim.current); anim.current = null; setFlying(false); } };

  useEffect(() => { if (focusRequest) flyTo(focusRequest.lat, focusRequest.lon, focusRequest.zoom); }, [focusRequest, flyTo]);

  // choosing a farm flies down to its fields (not on first render)
  const prevSel = useRef(selectedId);
  useEffect(() => {
    if (prevSel.current === selectedId) return;
    prevSel.current = selectedId;
    const p = places.find((q) => q.id === selectedId);
    if (p) flyTo(p.lat, p.lon, 12.5);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  // ---------- screen <-> map
  const W = TILE * 2 ** view.z;
  const toScreen = (lat: number, lon: number) => {
    let x = mx(lon); while (x - view.x > 0.5) x -= 1; while (view.x - x > 0.5) x += 1;
    return { left: (x - view.x) * W + size.w / 2, top: (my(lat) - view.y) * W + size.h / 2 };
  };
  const local = (cx: number, cy: number) => { const r = wrap.current!.getBoundingClientRect(); return { sx: cx - r.left, sy: cy - r.top }; };
  const zoomAround = useCallback((sx: number, sy: number, dz: number) => {
    const v = viewRef.current, Wv = TILE * 2 ** v.z;
    const px = v.x + (sx - size.w / 2) / Wv, py = v.y + (sy - size.h / 2) / Wv;
    const nz = Math.max(minZ, Math.min(MAX_Z, v.z + dz)), Wn = TILE * 2 ** nz;
    setView(clamp({ z: nz, x: px - (sx - size.w / 2) / Wn, y: py - (sy - size.h / 2) / Wn }));
  }, [clamp, minZ, size.w, size.h]);

  useEffect(() => {
    const el = wrap.current; if (!el) return;
    let hintTimer: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (e: WheelEvent) => {
      // plain scrolling scrolls the page; Ctrl/Cmd + scroll (and trackpad pinch) zooms
      if (!e.ctrlKey && !e.metaKey) {
        setWheelHint(true); clearTimeout(hintTimer); hintTimer = setTimeout(() => setWheelHint(false), 1400);
        return;
      }
      e.preventDefault();
      stopFlight();
      const { sx, sy } = local(e.clientX, e.clientY);
      zoomAround(sx, sy, -e.deltaY * 0.012);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomAround]);

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as Element).closest("[data-ui]")) return;
    stopFlight();
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) gesture.current = { moved: false, start: { x: e.clientX, y: e.clientY } };
    if (pointers.current.size === 2) { const [a, b] = [...pointers.current.values()]; gesture.current.pinch = Math.hypot(a.x - b.x, a.y - b.y); gesture.current.moved = true; }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId); if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, cur);
    if (pointers.current.size === 2 && gesture.current.pinch) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const { sx, sy } = local((a.x + b.x) / 2, (a.y + b.y) / 2);
      zoomAround(sx, sy, Math.log2(d / gesture.current.pinch)); gesture.current.pinch = d;
      return;
    }
    const s = gesture.current.start;
    if (s && !gesture.current.moved && Math.hypot(cur.x - s.x, cur.y - s.y) > 5) {
      gesture.current.moved = true; setDragging(true);
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    }
    if (gesture.current.moved) {
      const v = viewRef.current, Wv = TILE * 2 ** v.z;
      setView(clamp({ ...v, x: v.x - (cur.x - prev.x) / Wv, y: v.y - (cur.y - prev.y) / Wv }));
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) setDragging(false);
    if (pointers.current.size < 2) gesture.current.pinch = undefined;
  };
  const onClick = (e: React.MouseEvent) => {
    if (gesture.current.moved) { gesture.current.moved = false; return; }
    if ((e.target as Element).closest("[data-place],[data-ui]")) return;
    const { sx, sy } = local(e.clientX, e.clientY);
    const y = view.y + (sy - size.h / 2) / W, x = view.x + (sx - size.w / 2) / W;
    if (y < 0 || y > 1) return;
    const lat = latOf(y), lon = lonOf(x);
    if (Math.abs(lat) > 72) return;
    onPickPoint(Math.round(lat * 100) / 100, Math.round(lon * 100) / 100);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.target !== wrap.current) return;
    const v = viewRef.current, step = 120 / (TILE * 2 ** v.z);
    const keys: Record<string, () => void> = {
      ArrowLeft: () => setView(clamp({ ...v, x: v.x - step })), ArrowRight: () => setView(clamp({ ...v, x: v.x + step })),
      ArrowUp: () => setView(clamp({ ...v, y: v.y - step })), ArrowDown: () => setView(clamp({ ...v, y: v.y + step })),
      "+": () => zoomAround(size.w / 2, size.h / 2, 1), "=": () => zoomAround(size.w / 2, size.h / 2, 1), "-": () => zoomAround(size.w / 2, size.h / 2, -1),
      "0": () => flyTo(18, 20, minZ),
    };
    if (keys[e.key]) { e.preventDefault(); keys[e.key](); }
  };

  // ---------- which imagery to draw
  const centerLat = latOf(view.y), centerLon = lonOf(view.x);
  const dateMode = mode === "date";
  // find the clearest 30 m pass when the user settles on a field in date mode
  const settled = useDebouncedValue(dateMode && view.z >= 9 ? `${centerLat.toFixed(2)},${centerLon.toFixed(2)},${target}` : null, 700);
  const passKey = useRef<string | null>(null);
  useEffect(() => {
    if (!settled) return;
    const [la, lo, tg] = settled.split(",");
    // reuse the result while the user stays on the same tile and date
    const tileKey = `${Math.floor(mx(+lo) * 4096)}/${Math.floor(my(+la) * 4096)}/${tg}`;
    if (passKey.current === tileKey) return;
    passKey.current = tileKey;
    const ac = new AbortController();
    setPass("searching");
    clearestPass(+la, +lo, tg, ac.signal).then((r) => { if (!ac.signal.aborted) setPass(r); });
    return () => { ac.abort(); passKey.current = null; };
  }, [settled]);
  useEffect(() => { setPass(null); passKey.current = null; }, [target, mode]);

  const stack: Source[] = useMemo(() => {
    const s: Source[] = [blueMarble];
    // while flying, only the light world imagery: hundreds of sharp tiles along
    // the way would queue up and starve the ones needed where the flight lands
    if (flying) return s;
    if (dateMode) {
      s.push(modisDay(target));
      if (pass && pass !== "searching") s.push(hls(pass.sensor, pass.date));
      else if (view.z >= 11) s.push(esri); // no clear pass found: keep the land sharp
    } else if (view.z >= 6) s.push(esri);
    if (green) s.push(ndvi(target));
    if (showLabels) s.push(labels);
    return s;
  }, [flying, dateMode, target, pass, view.z, green, showLabels]);

  const tiles = useMemo(() => {
    const out: { key: string; src: string; left: number; top: number; size: number; opacity?: number; layer: number }[] = [];
    stack.forEach((src, li) => {
      const levels = [Math.max(src.min, Math.min(src.max, Math.round(view.z)))];
      // a coarser level underneath fills gaps while the sharp tiles load
      if (li === 0 || src.id === "esri") { const c = Math.max(src.min, levels[0] - 3); if (c < levels[0]) levels.unshift(c); }
      for (const tz of levels) {
        const n = 2 ** tz, ts = W / n;
        const x0 = Math.floor((view.x * W - size.w / 2) / ts), x1 = Math.floor((view.x * W + size.w / 2) / ts);
        const y0 = Math.max(0, Math.floor((view.y * W - size.h / 2) / ts)), y1 = Math.min(n - 1, Math.floor((view.y * W + size.h / 2) / ts));
        if ((x1 - x0 + 1) * (y1 - y0 + 1) > 400) continue;
        for (let tx = x0; tx <= x1; tx++) for (let ty = y0; ty <= y1; ty++) {
          const wx = ((tx % n) + n) % n;
          out.push({
            key: `${src.id}/${tz}/${tx}/${ty}`, src: src.url(tz, wx, ty), layer: li * 2 + (tz === levels[levels.length - 1] ? 1 : 0),
            left: tx * ts - view.x * W + size.w / 2, top: ty * ts - view.y * W + size.h / 2, size: ts, opacity: src.opacity,
          });
        }
      }
    });
    return out;
  }, [stack, view, W, size]);

  const months = lang === "am"
    ? ["ጃን", "ፌብ", "ማርች", "ኤፕ", "ሜይ", "ጁን", "ጁላይ", "ኦገ", "ሴፕ", "ኦክ", "ኖቬ", "ዲሴ"]
    : ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const years = Array.from({ length: thisYear - 2000 }, (_, i) => 2001 + i);
  const fmtDate = (d: string) => { const [y, m, dd] = d.split("-"); return `${+dd} ${months[+m - 1]} ${y}`; };

  let caption: string;
  if (!dateMode) caption = view.z >= 6 ? t({ en: "Satellite photo of the land", am: "የመሬቱ የሳተላይት ፎቶ" }) : t({ en: "NASA Blue Marble", am: "የናሳ ብሉ ማርብል" });
  else if (view.z < 9) caption = t({ en: `NASA MODIS, ${fmtDate(target)}. Zoom in to a field for 30 m.`, am: `ናሳ MODIS፣ ${fmtDate(target)}። ለ30 ሜ ወደ ማሳ ያጉሉ።` });
  else if (pass === "searching") caption = t({ en: "Finding the clearest 30 m pass…", am: "ጥርት ያለውን የ30 ሜ ምስል በመፈለግ ላይ…" });
  else if (pass) caption = t({ en: `${pass.sensor === "L30" ? "Landsat" : "Sentinel-2"} · NASA HLS 30 m · ${fmtDate(pass.date)}`, am: `${pass.sensor === "L30" ? "ላንድሳት" : "ሴንቲኔል-2"} · ናሳ HLS 30 ሜ · ${fmtDate(pass.date)}` });
  else caption = year < 2013
    ? t({ en: "30 m images start in 2013; showing NASA MODIS.", am: "የ30 ሜ ምስሎች በ2013 ይጀምራሉ፤ ናሳ MODIS ይታያል።" })
    : t({ en: "No clear 30 m pass near this date. Try another month.", am: "በዚህ ቀን አቅራቢያ ጥርት ያለ ምስል የለም። ሌላ ወር ይሞክሩ።" });

  const scale = Math.round((40075016 * Math.cos((centerLat * Math.PI) / 180)) / W * 100); // metres per 100 px
  const scaleText = scale >= 1000 ? `${Math.round(scale / 1000).toLocaleString("en-US")} km` : `${scale} m`;
  const labelsOn = view.z < 9;
  // keep farm labels out from under the headline (left column on wide screens, top band on phones)
  const inQuiet = (pos: { left: number; top: number }) => size.w >= 1024 ? pos.left < Math.min(560, size.w * 0.4) : pos.top < 300;

  return (
    <div ref={wrap} tabIndex={0} role="application" onKeyDown={onKey}
      aria-label={t({ en: "Satellite map. Drag or use arrow keys to move, plus and minus to zoom. Tap any farmland to analyse that point, or choose a showcase farm.", am: "የሳተላይት ካርታ። ለማንቀሳቀስ ይጎትቱ ወይም የቀስት ቁልፎችን ይጠቀሙ፤ ለማጉላት + እና −። ያንን ቦታ ለመተንተን ማንኛውንም የእርሻ መሬት ይንኩ፣ ወይም ምሳሌ እርሻ ይምረጡ።" })}
      className={`sat-map ${dragging ? "dragging" : ""} ${className}`}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onClick={onClick}>
      <div className="sat-tiles" aria-hidden>
        {tiles.map((tl) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={tl.key} src={tl.src} alt="" draggable={false} loading="eager" decoding="async"
            onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = "hidden"; }}
            style={{ left: tl.left, top: tl.top, width: tl.size + 0.5, height: tl.size + 0.5, zIndex: tl.layer, opacity: tl.opacity }} />
        ))}
      </div>

      {children}

      {pending && (() => {
        const p = toScreen(pending.lat, pending.lon);
        return (
          <div className="sat-pin" style={{ left: p.left, top: p.top }} aria-hidden>
            <span className="sat-ping" />
            <svg width="30" height="40" viewBox="0 0 30 40"><path d="M15 39C15 39 2 23 2 14a13 13 0 0 1 26 0c0 9-13 25-13 25z" fill="#e9b949" stroke="#fff" strokeWidth="2" /><circle cx="15" cy="14" r="4.5" fill="#fff" /></svg>
          </div>
        );
      })()}

      {places.map((p) => {
        const pos = toScreen(p.lat, p.lon);
        if (pos.left < -60 || pos.top < -40 || pos.left > size.w + 60 || pos.top > size.h + 40) return null;
        const on = p.id === selectedId;
        const fill = layerColor(layer, metrics[p.id]) ?? (p.countryCode === "ET" ? "#e9b949" : "#7fd1a3");
        const s = layer !== "none" ? LAYERS[layer] : null, m = metrics[p.id], val = s && m ? s.get(m) : null;
        return (
          <button key={p.id} type="button" data-place={p.id} aria-pressed={on}
            className={`sat-marker ${on ? "on" : ""}`} style={{ left: pos.left, top: pos.top }}
            aria-label={`${t(p.name)}, ${p.country}${s && val !== null ? ` — ${t(s.label)} ${s.fmt(val)} ${t(s.unit)}` : ""}`}
            onClick={(e) => { e.stopPropagation(); onPickPlace(p); }}>
            <span className="dot" style={{ background: fill }} />
            {((labelsOn && (p.countryCode !== "ET" || view.z >= 5) && !inQuiet(pos)) || on) && <span className="tag">{t(p.name)}{s && val !== null ? ` · ${s.fmt(val)}` : ""}</span>}
          </button>
        );
      })}

      <div data-ui className="sat-zoom">
        <button type="button" onClick={() => zoomAround(size.w / 2, size.h / 2, 1)} aria-label={t({ en: "Zoom in", am: "አጉላ" })}><Icon name="plus" /></button>
        <button type="button" onClick={() => zoomAround(size.w / 2, size.h / 2, -1)} aria-label={t({ en: "Zoom out", am: "አሳንስ" })}><Icon name="minus" /></button>
        <button type="button" onClick={() => flyTo(14, -8, minZ)} aria-label={t({ en: "Whole world", am: "መላው ዓለም" })}><Icon name="globe" /></button>
      </div>

      <div data-ui className="sat-panel">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="sat-seg" role="radiogroup" aria-label={t({ en: "Imagery", am: "ምስል" })}>
            <button type="button" role="radio" aria-checked={mode === "clear"} onClick={() => setMode("clear")}>{t({ en: "Today", am: "ዛሬ" })}</button>
            <button type="button" role="radio" aria-checked={mode === "date"} onClick={() => setMode("date")}>{t({ en: "On a date", am: "በአንድ ቀን" })}</button>
          </div>
          <button type="button" className={`sat-toggle ${green ? "on" : ""}`} aria-pressed={green} onClick={() => setGreen((g) => !g)}>
            <span className="sw" />{t({ en: "Greenness", am: "ልምላሜ" })}
          </button>
          <button type="button" className={`sat-toggle ${showLabels ? "on" : ""}`} aria-pressed={showLabels} onClick={() => setShowLabels((g) => !g)}>
            {t({ en: "Names", am: "ስሞች" })}
          </button>
          <button type="button" className="sat-toggle" onClick={() => flyTo(9.2, 39.6, 5.6)}>{t({ en: "Ethiopia", am: "ኢትዮጵያ" })}</button>
        </div>
        {(dateMode || green) && (
          <div className="mt-2.5 flex items-center gap-3">
            <select className="sat-select num" value={year} onChange={(e) => setYear(+e.target.value)} aria-label={t({ en: "Year", am: "ዓመት" })}>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <input type="range" min={1} max={12} value={month} onChange={(e) => setMonth(+e.target.value)} className="sat-range flex-1"
              aria-label={t({ en: "Month", am: "ወር" })} aria-valuetext={months[month - 1]} />
            <span className="w-[3.4em] text-[13px] font-semibold text-white">{months[month - 1]}</span>
          </div>
        )}
        {panelExtra}
        <p className="sat-caption" aria-live="polite"><Icon name="satellite" size={13} />{caption}</p>
      </div>

      <div className={`sat-hint ${wheelHint ? "on" : ""}`} aria-hidden>{t({ en: "Hold Ctrl and scroll to zoom the map", am: "ካርታውን ለማጉላት Ctrl ይዘው ያሽከርክሩ" })}</div>
      <div className="sat-scale" aria-hidden><span style={{ width: 100 }} />{scaleText}</div>
      <div className="sat-attrib">NASA GIBS: Blue Marble · MODIS · HLS | © Esri, Maxar, Earthstar Geographics</div>
    </div>
  );
}

function useDebouncedValue<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => { const id = setTimeout(() => setV(value), ms); return () => clearTimeout(id); }, [value, ms]);
  return v;
}
