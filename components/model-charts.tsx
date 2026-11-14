"use client";
// Charts for the SI model (gradient-boosted trees trained on NASA data from ~300 cropland places).
// Hand-made SVG like charts.tsx: role="img" + aria-label, colour always paired with a glyph or a word.
import type { Analysis, SIModel, SISeason } from "@/lib/contracts";
import type { L } from "@/lib/i18n";
import { useLang, fmt } from "./lang";

export type SI = NonNullable<SIModel>;

/** The model as the screens can trust it: null while the engine still returns an older shape. */
export function siModelOf(a: Analysis | null | undefined): SI | null {
  const m = a?.model as Partial<SI> | null | undefined;
  if (!m || typeof m !== "object" || !m.skill || !Array.isArray(m.local) || !Array.isArray(m.drivers) || !m.outlook) return null;
  return m as SI;
}

/** How likely a season is to be poor, as a mark the eye reads without colour: × likely poor, ~ at risk, ✓ likely fine. */
export function poorMark(p: number): { glyph: string; cls: string; label: L } {
  if (p >= 0.5) return { glyph: "×", cls: "st-failed", label: { en: "Likely poor", am: "ደካማ ሊሆን ይችላል" } };
  if (p >= 0.3) return { glyph: "~", cls: "st-weak", label: { en: "At risk", am: "ስጋት አለ" } };
  return { glyph: "✓", cls: "st-good", label: { en: "Likely fine", am: "ደህና ሊሆን ይችላል" } };
}

/** "−0.6" with a real minus sign, in z units. */
export const signed = (v: number, d = 1) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(d)}`;

// ---------------------------------------------------------------- where it learned
// Drawn on top of satellite imagery (always dark), so fixed colours are fine here.
const REGION_COLORS = ["#e9b949", "#8cc4a2", "#74b6d8", "#ec7056", "#d6a8f0", "#f0e68c", "#5fd0c5", "#e48fb8", "#c99d72", "#9fb6c8", "#ffffff", "#ffa94d", "#a3e635", "#7dd3fc"];
// Region ids may arrive as names ("East Africa") or slugs ("east-africa", "s-asia"); both map to plain words.
const REGION_L: Record<string, L> = {
  "east-africa": { en: "East Africa", am: "ምሥራቅ አፍሪካ" }, "west-africa": { en: "West Africa", am: "ምዕራብ አፍሪካ" },
  "west-africa-sahel": { en: "West Africa & Sahel", am: "ምዕራብ አፍሪካና ሳሕል" }, sahel: { en: "Sahel", am: "ሳሕል" },
  "southern-africa": { en: "Southern Africa", am: "ደቡባዊ አፍሪካ" }, "s-africa": { en: "Southern Africa", am: "ደቡባዊ አፍሪካ" },
  "north-africa": { en: "North Africa", am: "ሰሜን አፍሪካ" }, "n-africa": { en: "North Africa", am: "ሰሜን አፍሪካ" },
  "central-africa": { en: "Central Africa", am: "መካከለኛው አፍሪካ" }, "c-africa": { en: "Central Africa", am: "መካከለኛው አፍሪካ" },
  "south-asia": { en: "South Asia", am: "ደቡብ እስያ" }, "s-asia": { en: "South Asia", am: "ደቡብ እስያ" },
  "east-asia": { en: "East Asia", am: "ምሥራቅ እስያ" }, "e-asia": { en: "East Asia", am: "ምሥራቅ እስያ" },
  "southeast-asia": { en: "Southeast Asia", am: "ደቡብ ምሥራቅ እስያ" }, "se-asia": { en: "Southeast Asia", am: "ደቡብ ምሥራቅ እስያ" },
  "central-asia": { en: "Central Asia", am: "መካከለኛው እስያ" }, "c-asia": { en: "Central Asia", am: "መካከለኛው እስያ" },
  "middle-east": { en: "Middle East", am: "መካከለኛው ምሥራቅ" }, europe: { en: "Europe", am: "አውሮፓ" },
  "north-america": { en: "North America", am: "ሰሜን አሜሪካ" }, "n-america": { en: "North America", am: "ሰሜን አሜሪካ" },
  "south-america": { en: "South America", am: "ደቡብ አሜሪካ" }, "s-america": { en: "South America", am: "ደቡብ አሜሪካ" },
  "central-america": { en: "Central America", am: "መካከለኛው አሜሪካ" }, "c-america": { en: "Central America", am: "መካከለኛው አሜሪካ" },
  australia: { en: "Australia", am: "አውስትራሊያ" }, oceania: { en: "Oceania", am: "ኦሽንያ" },
  // the 14 regions of scripts/si/training-points.json
  "ethiopian-highlands": { en: "Ethiopian highlands", am: "የኢትዮጵያ ደጋማ አካባቢዎች" },
  "sahel-west-africa": { en: "Sahel & West Africa", am: "ሳሕልና ምዕራብ አፍሪካ" },
  "central-southern-africa": { en: "Central & Southern Africa", am: "መካከለኛውና ደቡባዊ አፍሪካ" },
  "north-africa-middle-east": { en: "North Africa & Middle East", am: "ሰሜን አፍሪካና መካከለኛው ምሥራቅ" },
  "russia-central-asia": { en: "Russia & Central Asia", am: "ሩሲያና መካከለኛው እስያ" },
  "mexico-central-america": { en: "Mexico & Central America", am: "ሜክሲኮና መካከለኛው አሜሪካ" },
};

// Units of the SI model's features (lib/si-features.ts SI_FEATURES), in Amharic.
const UNIT_AM: Record<string, string> = {
  "× normal": "× ከተለመደው", "days": "ቀናት", "days vs normal": "ቀናት ከተለመደው ጋር", "count vs normal": "ብዛት ከተለመደው ጋር",
  "°C vs normal": "°ሴ ከተለመደው ጋር", "nights vs normal": "ሌሊቶች ከተለመደው ጋር", "vs normal (0–1 scale)": "ከተለመደው ጋር (0–1 መለኪያ)",
  "share of normal evaporation": "ከተለመደው ትነት ድርሻ", "yearly rain ÷ evaporation": "ዓመታዊ ዝናብ ÷ ትነት", "°C": "°ሴ", "° latitude": "° ኬክሮስ",
};
export const unitL = (u: string): L => ({ en: u, am: UNIT_AM[u] ?? u });
const slug = (r: string) => r.toLowerCase().replace(/&/g, " ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const regionName = (r: string): L => {
  const k = slug(r);
  const hit = REGION_L[k] ?? REGION_L[k.replace(/-[a-z0-9]$/, "")];
  if (hit) return hit;
  const en = /[A-Z ]/.test(r) ? r : r.replace(/-/g, " ").replace(/(^|\s)\w/g, (c) => c.toUpperCase());
  return { en, am: en };
};

/** Regions grouped by their plain name (so "east-africa" and "east-africa-b" are one), largest first, each with a colour. */
export function regionsOf(sites: SI["trainingSites"]) {
  const count = new Map<string, { label: L; n: number }>();
  for (const s of sites) { const l = regionName(s.region); const c = count.get(l.en); if (c) c.n++; else count.set(l.en, { label: l, n: 1 }); }
  return [...count.entries()].sort((a, b) => b[1].n - a[1].n).map(([name, v], i) => ({ name, label: v.label, n: v.n, color: REGION_COLORS[i % REGION_COLORS.length] }));
}

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile";
const merc = (lat: number, lon: number): [number, number] => {
  const s = Math.sin((Math.max(-84, Math.min(84, lat)) * Math.PI) / 180);
  return [((lon + 180) / 360) * 1000, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 1000];
};

/** World map of the training places: real imagery when it loads, dots on night when it doesn't (offline). */
export function TrainingMap({ sites, here, focus }: { sites: SI["trainingSites"]; here?: { lat: number; lon: number }; focus?: string | null }) {
  const { t } = useLang();
  const regions = regionsOf(sites);
  const color = new Map(regions.map((r) => [r.name, r.color]));
  const top = merc(72, 0)[1], bottom = merc(-52, 0)[1];
  const Z = 2, n = 2 ** Z, ts = 1000 / n;
  const tiles = Array.from({ length: n * n }, (_, i) => ({ x: i % n, y: Math.floor(i / n) })).filter((k) => (k.y + 1) * ts > top && k.y * ts < bottom);
  const h = here ? merc(here.lat, here.lon) : null;
  const r = sites.length < 80 ? 6.5 : sites.length < 200 ? 4.6 : 3.6; // fewer places, bigger dots
  const H = bottom - top;
  return (
    <div className="relative w-full overflow-hidden" style={{ aspectRatio: `1000 / ${H}`, background: "#071219" }}>
      {/* imagery as plain <img> tiles (same as SatStrip); hidden one by one if they fail offline */}
      {tiles.map((k) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={`${k.x}-${k.y}`} src={`${ESRI}/${Z}/${k.y}/${k.x}`} alt="" aria-hidden decoding="async" draggable={false}
          onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = "hidden"; }}
          className="absolute max-w-none select-none"
          style={{ left: `${(k.x * ts) / 10}%`, top: `${((k.y * ts - top) / H) * 100}%`, width: `${ts / 10 + 0.05}%`, height: `${(ts / H) * 100 + 0.1}%` }} />
      ))}
      <svg viewBox={`0 ${top} 1000 ${H}`} className="absolute inset-0 block h-full w-full" role="img"
        aria-label={`${t({ en: "Where the model learned", am: "ሞዴሉ የተማረበት" })}: ${regions.map((r) => `${t(r.label)} ${r.n}`).join(", ")}`}>
        <rect x="0" y={top} width="1000" height={H} fill="#03080c" opacity=".42" />
        {/* graticule: the only geography left when the imagery is offline */}
        {[-30, 0, 30, 60].map((lat) => <line key={lat} x1="0" x2="1000" y1={merc(lat, 0)[1]} y2={merc(lat, 0)[1]} stroke="#fff" strokeOpacity={lat === 0 ? 0.16 : 0.08} strokeDasharray={lat === 0 ? undefined : "2 6"} />)}
        {[-120, -60, 0, 60, 120].map((lon) => <line key={lon} y1={top} y2={bottom} x1={merc(0, lon)[0]} x2={merc(0, lon)[0]} stroke="#fff" strokeOpacity=".08" strokeDasharray="2 6" />)}
        {sites.map((s, i) => {
          const [x, y] = merc(s.lat, s.lon);
          const key = regionName(s.region).en;
          const dim = focus && focus !== key;
          return <circle key={i} cx={x} cy={y} r={r} fill={color.get(key)} stroke="#03080c" strokeWidth="1" opacity={dim ? 0.18 : 0.95} />;
        })}
        {h && (
          <g>
            <circle cx={h[0]} cy={h[1]} r="9" fill="none" stroke="#fff" strokeWidth="2" className="ping" />
            <circle cx={h[0]} cy={h[1]} r="5.5" fill="#fff" stroke="#03080c" strokeWidth="1.5" />
          </g>
        )}
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------- partial dependence
/** One driver's effect on predicted greenness; the area below zero ("poorer") is shaded. */
export function CurveChart({ c }: { c: SI["curves"][number] }) {
  const { t } = useLang();
  const W = 320, H = 166, pad = { l: 22, r: 8, t: 26, b: 30 };
  if (c.x.length < 2) return null;
  const x0 = c.x[0], x1 = c.x[c.x.length - 1];
  const ext = Math.max(0.5, ...c.y.map((v) => Math.abs(v)));
  const lo = -ext * 1.1, hi = ext * 1.1;
  const x = (v: number) => pad.l + ((v - x0) / (x1 - x0 || 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + ((hi - v) / (hi - lo)) * (H - pad.t - pad.b);
  const line = c.x.map((v, i) => `${i ? "L" : "M"}${x(v).toFixed(1)},${y(c.y[i]).toFixed(1)}`).join("");
  const below = `${c.x.map((v, i) => `${i ? "L" : "M"}${x(v).toFixed(1)},${y(Math.min(0, c.y[i])).toFixed(1)}`).join("")}L${x(x1)},${y(0)}L${x(x0)},${y(0)}Z`;
  const above = `${c.x.map((v, i) => `${i ? "L" : "M"}${x(v).toFixed(1)},${y(Math.max(0, c.y[i])).toFixed(1)}`).join("")}L${x(x1)},${y(0)}L${x(x0)},${y(0)}Z`;
  const nice = (v: number) => (Math.abs(x1 - x0) >= 10 ? fmt(v) : fmt(v, 1));
  const iMin = c.y.indexOf(Math.min(...c.y)), iMax = c.y.indexOf(Math.max(...c.y));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img"
      aria-label={`${t(c.label)}: ${t({ en: "lowest greenness at", am: "ዝቅተኛው ልምላሜ በ" })} ${nice(c.x[iMin])} ${t(unitL(c.unit))} (${signed(c.y[iMin])}), ${t({ en: "highest at", am: "ከፍተኛው በ" })} ${nice(c.x[iMax])} ${t(unitL(c.unit))} (${signed(c.y[iMax])})`}>
      <path d={below} fill="var(--failed)" opacity=".16" />
      <path d={above} fill="var(--good)" opacity=".1" />
      <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="var(--line-2)" />
      <text x={pad.l - 6} y={y(0) + 4} textAnchor="end" fontSize="11" fill="var(--ink-3)">0</text>
      <text x={pad.l} y={12} fontSize="11" fill="var(--good)">↑ {t({ en: "greener", am: "የለመለመ" })}</text>
      <text x={W - pad.r} y={12} textAnchor="end" fontSize="11" fill="var(--failed)">↓ {t({ en: "poorer", am: "ደካማ" })}</text>
      <path d={line} fill="none" stroke="var(--ink)" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
      <text x={pad.l} y={H - 8} fontSize="11" fill="var(--ink-2)">{nice(x0)}</text>
      <text x={(pad.l + W - pad.r) / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--ink-3)">{t(unitL(c.unit))}</text>
      <text x={W - pad.r} y={H - 8} textAnchor="end" fontSize="11" fill="var(--ink-2)">{nice(x1)}</text>
    </svg>
  );
}

// ---------------------------------------------------------------- this farm
const SW = 760, SH = 260, SP = { l: 40, r: 12, t: 18, b: 30 };
export const SEASON_CHART_PAD = { left: `${(SP.l / SW) * 100}%`, right: `${(SP.r / SW) * 100}%` };

/** Measured vs predicted anomaly per season; seasons the model calls likely poor sit on a tinted column. */
export function SeasonChart({ seasons, active, onHover, onPick }: {
  seasons: SISeason[]; active: number | null; onHover: (i: number | null) => void; onPick: (i: number) => void;
}) {
  const { t } = useLang();
  const n = seasons.length;
  if (!n) return null;
  const vals = seasons.flatMap((s) => (s.actual === null ? [s.predicted] : [s.predicted, s.actual]));
  const ext = Math.max(1, Math.ceil(Math.max(...vals.map(Math.abs)) * 2) / 2);
  const cw = (SW - SP.l - SP.r) / n;
  const cx = (i: number) => SP.l + cw * (i + 0.5);
  const y = (v: number) => SP.t + ((ext - v) / (2 * ext)) * (SH - SP.t - SP.b);
  const pred = seasons.map((s, i) => `${i ? "L" : "M"}${cx(i).toFixed(1)},${y(s.predicted).toFixed(1)}`).join("");
  const poor = seasons.filter((s) => s.pPoor >= 0.5).length;
  const firstOfYear = (i: number) => i === 0 || seasons[i - 1].year !== seasons[i].year;
  return (
    <svg viewBox={`0 0 ${SW} ${SH}`} className="block h-auto w-full" role="img" onMouseLeave={() => onHover(null)}
      aria-label={`${t({ en: "Measured and predicted greenness per season", am: "በየወቅቱ የተለካና የተገመተ ልምላሜ" })}: ${n} ${t({ en: "seasons", am: "ወቅቶች" })}, ${poor} ${t({ en: "called likely poor by the model", am: "ሞዴሉ ደካማ ሊሆኑ ይችላሉ ያላቸው" })}`}>
      {seasons.map((s, i) => s.pPoor >= 0.5 && (
        <rect key={`p${i}`} x={cx(i) - cw / 2 + 0.5} y={SP.t} width={cw - 1} height={SH - SP.t - SP.b} fill="var(--failed)" opacity={0.07 + (s.pPoor - 0.5) * 0.3} />
      ))}
      {active !== null && <rect x={cx(active) - cw / 2} y={SP.t} width={cw} height={SH - SP.t - SP.b} fill="none" stroke="var(--ink)" strokeWidth="1.5" rx="2" />}
      {[-ext, 0, ext].map((v) => (
        <g key={v}>
          <line x1={SP.l} x2={SW - SP.r} y1={y(v)} y2={y(v)} stroke={v === 0 ? "var(--line-2)" : "var(--line)"} strokeDasharray={v === 0 ? undefined : "2 4"} />
          <text x={SP.l - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--ink-2)">{v === 0 ? t({ en: "usual", am: "ተለመደ" }) : signed(v, 0)}</text>
        </g>
      ))}
      <text x={SP.l + 4} y={SP.t + 11} fontSize="10.5" fill="var(--good)">{t({ en: "greener than usual", am: "ከተለመደው የለመለመ" })}</text>
      <text x={SP.l + 4} y={SH - SP.b - 5} fontSize="10.5" fill="var(--failed)">{t({ en: "browner than usual", am: "ከተለመደው የደረቀ" })}</text>
      {seasons.map((s, i) => firstOfYear(i) && (s.year % 5 === 0 || i === 0) && (
        <text key={`y${i}`} x={cx(i) - cw / 2} y={SH - 9} fontSize="11" fill="var(--ink-2)">{s.year}</text>
      ))}
      <path d={pred} fill="none" stroke="var(--rain)" strokeWidth="2" strokeLinejoin="round" />
      {seasons.map((s, i) => s.actual !== null && (
        <line key={`d${i}`} x1={cx(i)} x2={cx(i)} y1={y(s.predicted)} y2={y(s.actual)} stroke="var(--ink-3)" strokeWidth="1" opacity=".5" />
      ))}
      {seasons.map((s, i) => (
        <g key={`m${i}`}>
          <circle cx={cx(i)} cy={y(s.predicted)} r={active === i ? 4.5 : 3} fill="var(--rain)" />
          {s.actual !== null && <rect x={cx(i) - 3.6} y={y(s.actual) - 3.6} width="7.2" height="7.2" transform={`rotate(45 ${cx(i)} ${y(s.actual)})`} fill="var(--card)" stroke="var(--ink)" strokeWidth="1.6" />}
        </g>
      ))}
      {/* tall hit areas so a whole column is easy to tap or point at */}
      {seasons.map((s, i) => (
        <rect key={`h${i}`} x={cx(i) - cw / 2} y={SP.t} width={cw} height={SH - SP.t - SP.b} fill="transparent" style={{ cursor: "pointer" }}
          onMouseEnter={() => onHover(i)} onClick={() => onPick(i)} />
      ))}
    </svg>
  );
}
