"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Place, PlaceMetrics } from "@/lib/contracts";
import type { L } from "@/lib/i18n";
import { useLang, fmt } from "./lang";
import { WORLD, project, unproject } from "./data-source";
import { Icon } from "./ui";

export type LayerId = "none" | "shift" | "fail" | "frost" | "rain" | "erosion";

type Scale = { kind: "seq" | "div" | "cat"; get: (m: PlaceMetrics) => number | null; domain: [number, number]; unit: L; ends: [L, L]; label: L; fmt: (v: number) => string };
export const LAYERS: Record<Exclude<LayerId, "none">, Scale> = {
  shift: { kind: "div", get: (m) => m.seasonShiftDays, domain: [-15, 15], unit: { en: "days", am: "ቀን" }, label: { en: "Season start shift", am: "የወቅት መጀመሪያ ለውጥ" },
    ends: [{ en: "earlier", am: "ቀድሞ" }, { en: "later", am: "ዘግይቶ" }], fmt: (v) => `${v > 0 ? "+" : ""}${Math.round(v)}` },
  fail: { kind: "seq", get: (m) => m.failRate * 100, domain: [0, 60], unit: { en: "% of years", am: "% ዓመታት" }, label: { en: "Failed seasons", am: "የወደቁ ወቅቶች" },
    ends: [{ en: "rare", am: "አልፎ አልፎ" }, { en: "often", am: "ብዙ ጊዜ" }], fmt: (v) => `${Math.round(v)}%` },
  frost: { kind: "seq", get: (m) => m.frostNights, domain: [0, 150], unit: { en: "nights a year", am: "ሌሊቶች በዓመት" }, label: { en: "Frost nights", am: "የውርጭ ሌሊቶች" },
    ends: [{ en: "none", am: "የለም" }, { en: "many", am: "ብዙ" }], fmt: (v) => `${Math.round(v)}` },
  rain: { kind: "div", get: (m) => -m.rainTrendPctPerDecade, domain: [-12, 12], unit: { en: "% per decade", am: "% በአሥር ዓመት" }, label: { en: "Season rain trend", am: "የወቅት ዝናብ አዝማሚያ" },
    ends: [{ en: "wetter", am: "እርጥብ" }, { en: "drier", am: "ደረቅ" }], fmt: (v) => `${v > 0 ? "−" : "+"}${Math.abs(v).toFixed(1)}` },
  erosion: { kind: "cat", get: (m) => m.erosion, domain: [0, 2], unit: { en: "", am: "" }, label: { en: "Erosion risk", am: "የመሸርሸር አደጋ" },
    ends: [{ en: "low", am: "ዝቅተኛ" }, { en: "high", am: "ከፍተኛ" }], fmt: (v) => ["low", "medium", "high"][Math.round(v)] ?? "" },
};

// Colour-blind-safe ramps: blue ↔ sand ↔ vermilion (diverging), sand → ochre → oxblood (sequential).
const DIV = ["#2a6a88", "#7fa9bd", "#e9dfc6", "#dd8c5f", "#b5432c"];
const SEQ = ["#f1e4bd", "#e2b55e", "#c47a25", "#9a4a1f", "#5e2416"];
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const ramp = (stops: string[], f: number) => {
  const p = Math.max(0, Math.min(1, f)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(p)), k = p - i;
  const a = hex(stops[i]), b = hex(stops[i + 1]);
  return `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * k)).join(",")})`;
};
export function layerColor(layer: LayerId, m?: PlaceMetrics): string | null {
  if (layer === "none" || !m) return null;
  const s = LAYERS[layer], v = s.get(m);
  if (v === null || Number.isNaN(v)) return null;
  const f = (v - s.domain[0]) / (s.domain[1] - s.domain[0]);
  return ramp(s.kind === "div" ? DIV : SEQ, s.kind === "cat" ? [0.1, 0.5, 0.9][Math.round(v)] ?? f : f);
}

export function LayerLegend({ layer }: { layer: LayerId }) {
  const { t } = useLang();
  if (layer === "none") return null;
  const s = LAYERS[layer];
  const stops = s.kind === "div" ? DIV : SEQ;
  return (
    <div className="min-w-[220px]" role="img" aria-label={`${t(s.label)}: ${t(s.ends[0])} ${s.fmt(s.domain[0])} – ${t(s.ends[1])} ${s.fmt(s.domain[1])} ${t(s.unit)}`}>
      <div className="small font-semibold">{t(s.label)} {t(s.unit) && <span className="faint font-normal">({t(s.unit)})</span>}</div>
      <div className="mt-1.5 h-2.5 rounded-full" style={{ background: s.kind === "cat" ? `linear-gradient(90deg, ${ramp(SEQ, .1)} 0 33%, ${ramp(SEQ, .5)} 33% 66%, ${ramp(SEQ, .9)} 66%)` : `linear-gradient(90deg, ${stops.join(",")})` }} />
      <div className="mt-1 flex justify-between text-[11.5px] muted num">
        <span>{s.kind === "cat" ? t(s.ends[0]) : `${s.fmt(s.domain[0])} ${t(s.ends[0])}`}</span>
        <span>{s.kind === "cat" ? t(s.ends[1]) : `${s.fmt(s.domain[1])} ${t(s.ends[1])}`}</span>
      </div>
    </div>
  );
}

type View = { x: number; y: number; w: number };
const FULL: View = { x: 0, y: 0, w: WORLD.width };
const ASPECT = WORLD.height / WORLD.width;
const MIN_W = WORLD.width / 48;
const clampView = (v: View): View => {
  const w = Math.max(MIN_W, Math.min(WORLD.width, v.w)), h = w * ASPECT;
  return { w, x: Math.max(-w * 0.25, Math.min(WORLD.width - w * 0.75, v.x)), y: Math.max(-h * 0.25, Math.min(WORLD.height - h * 0.75, v.y)) };
};
const viewAround = (lat: number, lon: number, w: number): View => { const [cx, cy] = project(lat, lon); return clampView({ x: cx - w / 2, y: cy - (w * ASPECT) / 2, w }); };
export const ETHIOPIA_VIEW = () => viewAround(9.2, 39.6, WORLD.width / 10);

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function WorldMap({ places, selectedId, metrics, layer, pending, onPickPlace, onPickPoint, focusRequest }: {
  places: Place[]; selectedId: string | null; metrics: Record<string, PlaceMetrics>; layer: LayerId;
  pending: { lat: number; lon: number } | null;
  onPickPlace: (p: Place) => void; onPickPoint: (lat: number, lon: number) => void;
  /** change the `key` of this object to fly the map somewhere (e.g. after "Use my location") */
  focusRequest?: { key: number; lat: number; lon: number; zoom: number } | null;
}) {
  const { t } = useLang();
  const [view, setView] = useState<View>(FULL);
  const svgRef = useRef<SVGSVGElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef(view); viewRef.current = view;
  const anim = useRef<number | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: boolean; start?: { x: number; y: number }; pinch?: number }>({ moved: false });
  const [dragging, setDragging] = useState(false);

  const flyTo = useCallback((target: View) => {
    if (anim.current) cancelAnimationFrame(anim.current);
    target = clampView(target);
    if (reducedMotion()) { setView(target); return; }
    const from = viewRef.current, t0 = performance.now(), dur = 900;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      // interpolate zoom geometrically so the fly feels even
      const w = from.w * Math.pow(target.w / from.w, e);
      const cx = from.x + from.w / 2 + (target.x + target.w / 2 - from.x - from.w / 2) * e;
      const cy = from.y + (from.w * ASPECT) / 2 + (target.y + (target.w * ASPECT) / 2 - from.y - (from.w * ASPECT) / 2) * e;
      setView({ w, x: cx - w / 2, y: cy - (w * ASPECT) / 2 });
      if (k < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  }, []);

  useEffect(() => { if (focusRequest) flyTo(viewAround(focusRequest.lat, focusRequest.lon, WORLD.width / focusRequest.zoom)); }, [focusRequest, flyTo]);

  const toSvg = (clientX: number, clientY: number) => {
    const svg = svgRef.current!; const pt = svg.createSVGPoint(); pt.x = clientX; pt.y = clientY;
    const m = svg.getScreenCTM(); if (!m) return { x: 0, y: 0 };
    const p = pt.matrixTransform(m.inverse()); return { x: p.x, y: p.y };
  };
  const zoomAt = useCallback((cx: number, cy: number, factor: number) => {
    const v = viewRef.current;
    const w = Math.max(MIN_W, Math.min(WORLD.width, v.w / factor)), r = w / v.w;
    setView(clampView({ w, x: cx - (cx - v.x) * r, y: cy - (cy - v.y) * r }));
  }, []);

  // wheel zoom needs a non-passive listener to stop the page from scrolling
  useEffect(() => {
    const el = svgRef.current; if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (anim.current) cancelAnimationFrame(anim.current);
      const p = toSvg(e.clientX, e.clientY);
      zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0022));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (anim.current) cancelAnimationFrame(anim.current);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) gesture.current = { moved: false, start: { x: e.clientX, y: e.clientY } };
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current.pinch = Math.hypot(a.x - b.x, a.y - b.y); gesture.current.moved = true;
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId); if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, cur);
    if (pointers.current.size === 2 && gesture.current.pinch) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = toSvg((a.x + b.x) / 2, (a.y + b.y) / 2);
      zoomAt(mid.x, mid.y, d / gesture.current.pinch); gesture.current.pinch = d;
      return;
    }
    const s = gesture.current.start;
    if (s && !gesture.current.moved && Math.hypot(cur.x - s.x, cur.y - s.y) > 5) {
      gesture.current.moved = true; setDragging(true);
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    }
    if (gesture.current.moved) {
      const p0 = toSvg(prev.x, prev.y), p1 = toSvg(cur.x, cur.y);
      const v = viewRef.current;
      setView(clampView({ ...v, x: v.x - (p1.x - p0.x), y: v.y - (p1.y - p0.y) }));
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) setDragging(false);
    if (pointers.current.size < 2) gesture.current.pinch = undefined;
  };
  const onClick = (e: React.MouseEvent) => {
    if (gesture.current.moved) { gesture.current.moved = false; return; }
    if ((e.target as Element).closest("[data-place]")) return;
    const p = toSvg(e.clientX, e.clientY);
    if (p.x < 0 || p.y < 0 || p.x > WORLD.width || p.y > WORLD.height) return;
    const [lat, lon] = unproject(p.x, p.y);
    if (Math.abs(lat) > 72 || Number.isNaN(lat)) return;
    onPickPoint(Math.round(lat * 100) / 100, Math.round(lon * 100) / 100);
  };
  const onKey = (e: React.KeyboardEvent) => {
    const v = viewRef.current, step = v.w * 0.12;
    const cx = v.x + v.w / 2, cy = v.y + (v.w * ASPECT) / 2;
    const map: Record<string, () => void> = {
      ArrowLeft: () => setView(clampView({ ...v, x: v.x - step })), ArrowRight: () => setView(clampView({ ...v, x: v.x + step })),
      ArrowUp: () => setView(clampView({ ...v, y: v.y - step })), ArrowDown: () => setView(clampView({ ...v, y: v.y + step })),
      "+": () => zoomAt(cx, cy, 1.5), "=": () => zoomAt(cx, cy, 1.5), "-": () => zoomAt(cx, cy, 1 / 1.5), "0": () => flyTo(FULL),
    };
    if (e.target === svgRef.current && map[e.key]) { e.preventDefault(); map[e.key](); }
  };

  const k = view.w / WORLD.width; // marker sizes stay constant on screen
  const showLabels = k < 0.42;
  const graticule = useMemo(() => {
    const lines: string[] = [];
    for (let lat = -60; lat <= 60; lat += 30) { const pts: string[] = []; for (let lon = -180; lon <= 180; lon += 6) pts.push(project(lat, lon).map((n) => n.toFixed(1)).join(",")); lines.push("M" + pts.join("L")); }
    for (let lon = -180; lon <= 180; lon += 30) { const pts: string[] = []; for (let lat = -85; lat <= 85; lat += 5) pts.push(project(lat, lon).map((n) => n.toFixed(1)).join(",")); lines.push("M" + pts.join("L")); }
    return lines.join("");
  }, []);
  const outline = useMemo(() => {
    const pts: string[] = [];
    for (let lat = -90; lat <= 90; lat += 3) pts.push(project(lat, 180).map((n) => n.toFixed(1)).join(","));
    for (let lat = 90; lat >= -90; lat -= 3) pts.push(project(lat, -180).map((n) => n.toFixed(1)).join(","));
    return "M" + pts.join("L") + "Z";
  }, []);

  const h = view.w * ASPECT;
  return (
    <div ref={wrapRef} className={`map-wrap lift aspect-[4/3] sm:aspect-[16/9] lg:aspect-[2.05/1] ${dragging ? "dragging" : ""}`}>
      <svg ref={svgRef} viewBox={`${view.x} ${view.y} ${view.w} ${h}`} preserveAspectRatio="xMidYMid slice"
        tabIndex={0} role="application" onKeyDown={onKey}
        aria-label={t({ en: "World map. Drag or use arrow keys to move, plus and minus to zoom. Tap any farmland to analyse that point, or choose a showcase farm.", am: "የዓለም ካርታ። ለማንቀሳቀስ ይጎትቱ ወይም የቀስት ቁልፎችን ይጠቀሙ፤ ለማጉላት + እና −። ያንን ቦታ ለመተንተን ማንኛውንም የእርሻ መሬት ይንኩ፣ ወይም ምሳሌ እርሻ ይምረጡ።" })}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onClick={onClick}>
        <defs>
          <radialGradient id="zer-sea" cx="50%" cy="45%" r="70%">
            <stop offset="0%" stopColor="var(--card)" stopOpacity=".55" /><stop offset="100%" stopColor="var(--map-sea)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <path d={outline} fill="url(#zer-sea)" stroke="var(--line-2)" strokeWidth={1.2 * k} />
        <path d={graticule} fill="none" stroke="var(--map-line)" strokeWidth={1.2 * k} />
        {WORLD.countries.map((c) => (
          <path key={c.code + c.name} d={c.d} fill={c.code === "ET" ? "var(--map-land-hi)" : "var(--map-land)"} stroke="var(--map-sea)" strokeWidth={0.8 * k} strokeLinejoin="round">
            <title>{c.name}</title>
          </path>
        ))}
        {pending && (() => {
          const [x, y] = project(pending.lat, pending.lon);
          return (
            <g pointerEvents="none">
              <circle cx={x} cy={y} r={16 * k} fill="none" stroke="var(--gold)" strokeWidth={2 * k} className="ping" />
              <path d={`M${x},${y} l${-7 * k},${-16 * k} a${8 * k},${8 * k} 0 1 1 ${14 * k},0 z`} fill="var(--gold)" stroke="var(--card)" strokeWidth={1.5 * k} />
              <circle cx={x} cy={y - 18 * k} r={3 * k} fill="var(--card)" />
            </g>
          );
        })()}
        {places.map((p) => {
          const [x, y] = project(p.lat, p.lon);
          const on = p.id === selectedId;
          const fill = layerColor(layer, metrics[p.id]) ?? (p.countryCode === "ET" ? "var(--gold)" : "var(--forest)");
          const r = (on ? 9 : 6.5) * k;
          const m = metrics[p.id];
          const s = layer !== "none" ? LAYERS[layer] : null;
          const val = s && m ? s.get(m) : null;
          return (
            <g key={p.id} data-place={p.id} role="button" tabIndex={0} aria-pressed={on} className="cursor-pointer"
              aria-label={`${t(p.name)}, ${p.country}${s && val !== null ? ` — ${t(s.label)} ${s.fmt(val)} ${t(s.unit)}` : ""}`}
              onClick={(e) => { e.stopPropagation(); onPickPlace(p); }}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPickPlace(p); } }}>
              {on && <circle cx={x} cy={y} r={r} fill="none" stroke={fill} strokeWidth={2.5 * k} className="ping" />}
              <circle cx={x} cy={y} r={r + 7 * k} fill="transparent" />
              <circle cx={x} cy={y} r={r} fill={fill} stroke="var(--card)" strokeWidth={2.2 * k} />
              {(showLabels || on) && (
                <text x={x + r + 5 * k} y={y + 4.5 * k} fontSize={13 * k} fontWeight={on ? 700 : 500} fill="var(--ink)"
                  stroke="var(--map-sea)" strokeWidth={3.5 * k} paintOrder="stroke" strokeLinejoin="round">
                  {t(p.name)}{s && val !== null ? `  ${s.fmt(val)}` : ""}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="map-tools right-3 top-3 flex-col">
        <button type="button" className="btn btn-icon" onClick={() => { const v = viewRef.current; zoomAt(v.x + v.w / 2, v.y + (v.w * ASPECT) / 2, 1.6); }} aria-label={t({ en: "Zoom in", am: "አጉላ" })}><Icon name="plus" /></button>
        <button type="button" className="btn btn-icon" onClick={() => { const v = viewRef.current; zoomAt(v.x + v.w / 2, v.y + (v.w * ASPECT) / 2, 1 / 1.6); }} aria-label={t({ en: "Zoom out", am: "አሳንስ" })}><Icon name="minus" /></button>
        <button type="button" className="btn btn-icon" onClick={() => flyTo(FULL)} aria-label={t({ en: "Whole world", am: "መላው ዓለም" })}><Icon name="globe" /></button>
      </div>
      <div className="map-tools left-3 bottom-3">
        <button type="button" className="btn" onClick={() => flyTo(ETHIOPIA_VIEW())}>
          <span className="display text-[15px] font-semibold">{t({ en: "Ethiopia in depth", am: "ኢትዮጵያን በጥልቀት" })}</span>
        </button>
      </div>
      <div className="pointer-events-none absolute right-3 bottom-3 rounded-full px-2.5 py-1 text-[11px] faint num" style={{ background: "color-mix(in oklab, var(--card) 80%, transparent)" }}>
        {fmt(1 / k, 1)}×
      </div>
    </div>
  );
}
