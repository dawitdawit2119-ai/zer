// Builds the SI model's training table: one row per place × growing season × year.
//
//   features  ← NASA POWER daily weather (rain PRECTOTCORR, T2M_MAX, T2M_MIN,
//               root-zone soil wetness GWETROOT) through lib/si-features.ts,
//               the same code the app runs, with the engine's own season plan;
//   target    ← peak MODIS NDVI in the season: the highest monthly value among
//               the months that overlap the season window plus the month after
//               it (greenness lags rain by a few weeks); needs ≥ 2 valid months.
//
// Inputs (outside the repo):  <data>/power/<id>.json  <data>/ndvi/<id>.json
// Points:                     scripts/si/training-points.json  [{id, lat, lon, region}]
// Output:                     <data>/training.csv
//
// Run:  node scripts/si/build-training.ts [C:/Users/dawit/zer-data]      (POINTS=<file> overrides the points list)
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { LocationData } from "../../lib/contracts.ts";
import { prepare, detectPlan } from "../../lib/climate.ts";
import { SI_KEYS, siRowsFor } from "../../lib/si-features.ts";

const DATA = process.argv[2] ?? "C:/Users/dawit/zer-data";
const root = new URL("../../", import.meta.url);
type Pt = { id: string; lat: number; lon: number; region: string; country?: string; showcase?: boolean };
const ptsFile = process.env.POINTS ?? new URL("scripts/si/training-points.json", root);
const ptsJson = existsSync(ptsFile) ? JSON.parse(readFileSync(ptsFile, "utf8")) : [];
const points: Pt[] = Array.isArray(ptsJson) ? ptsJson : ptsJson.points ?? [];
const byId = new Map(points.map((p) => [p.id, p]));
// The Ethiopian showcase places use the engine's Ethiopian (Kiremt/Belg) calendar in the app, so they
// do here too. Every other point uses the global season rule, exactly as a live point does in the app.
const ET_SHOWCASE = new Set(["south-wollo", "north-shewa", "bale", "east-gojjam", "south-tigray"]);
const usesEtCalendar = (p: Pt) => ET_SHOWCASE.has(p.id) || (p.showcase === true && p.country === "Ethiopia");

const DAY = 86_400_000;

type PowerJson = { geometry?: { coordinates?: number[] }; properties: { parameter: Record<string, Record<string, number>> } };
function toData(pw: PowerJson, lat: number, lon: number): LocationData {
  const P = pw.properties.parameter;
  const days = Object.keys(P.T2M_MAX).sort();
  const get = (k: string) => days.map((d) => { const v = P[k]?.[d]; return typeof v === "number" && v > -900 ? v : (null as unknown as number); });
  const soil = P.GWETROOT ? get("GWETROOT").map((v) => (v === null ? NaN : v)) : undefined;
  const first = days[0];
  return {
    start: `${first.slice(0, 4)}-${first.slice(4, 6)}-${first.slice(6, 8)}`, lat, lon,
    elevation: pw.geometry?.coordinates?.[2] ?? 0,
    rain: get("PRECTOTCORR"), tmax: get("T2M_MAX"), tmin: get("T2M_MIN"),
    ...(soil && soil.some(Number.isFinite) ? { soil } : {}),
    rainSource: "NASA POWER", tempSource: "NASA POWER",
  };
}

const ym = (t: number) => { const d = new Date(t); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };
/** Month keys overlapping [a, b] (day indices from 2001-01-01), plus the month after when the window is shorter than ~11 months. */
function months(start: string, a: number, b: number): string[] {
  const t0 = Date.parse(start + "T00:00:00Z");
  const ta = t0 + a * DAY, tb = t0 + b * DAY;
  const out: string[] = [];
  const d = new Date(ta); d.setUTCDate(1);
  for (let t = d.getTime(); t <= tb; ) { out.push(ym(t)); const n = new Date(t); n.setUTCMonth(n.getUTCMonth() + 1); t = n.getTime(); }
  if (b - a < 330) { const n = new Date(Date.parse(out[out.length - 1] + "-01T00:00:00Z")); n.setUTCMonth(n.getUTCMonth() + 1); out.push(ym(n.getTime())); }
  return out;
}

const ids = readdirSync(join(DATA, "power")).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));
const header = ["id", "region", "lat", "lon", "year", "season", "seasonIdx", "nSeasons", ...SI_KEYS, "peakNdvi", "nMonths", "validMonths", "placeNdviMean", "placeNdviAmp", "placeValidFrac", "hasSoil"];
const lines = [header.join(",")];
let places = 0, skipped = 0;
const fmt = (v: number) => (Number.isFinite(v) ? String(Math.round(v * 1e5) / 1e5) : "");
for (const id of ids) {
  const nd = join(DATA, "ndvi", `${id}.json`);
  const pt = byId.get(id);
  if (!existsSync(nd) || !pt) { skipped++; continue; }
  let pw: PowerJson, ndvi: { months: Record<string, number | null> };
  try { pw = JSON.parse(readFileSync(join(DATA, "power", `${id}.json`), "utf8")); ndvi = JSON.parse(readFileSync(nd, "utf8")); }
  catch { skipped++; continue; } // a file still being written
  if (!pw?.properties?.parameter?.T2M_MAX || !ndvi?.months) { skipped++; continue; }
  const data = toData(pw, pt.lat, pt.lon);
  const plan = detectPlan(prepare(data, { rainFactor: 1, tempDelta: 0 }), usesEtCalendar(pt) ? "ET" : "");
  const rows = siRowsFor(data, plan);
  // place-level NDVI quality: mean, typical within-year amplitude, share of valid months
  const vals = Object.entries(ndvi.months);
  const valid = vals.filter(([, v]) => typeof v === "number") as [string, number][];
  const validFrac = vals.length ? valid.length / vals.length : 0;
  const nMean = valid.length ? valid.reduce((s, [, v]) => s + v, 0) / valid.length : NaN;
  const amps: number[] = [];
  for (let y = 2001; y <= 2025; y++) {
    const v = valid.filter(([k]) => k.startsWith(`${y}-`)).map(([, x]) => x);
    if (v.length >= 8) amps.push(Math.max(...v) - Math.min(...v));
  }
  const amp = amps.length ? amps.sort((a, b) => a - b)[Math.floor(amps.length / 2)] : NaN;
  for (const r of rows) {
    const ms = months(data.start, r.start, r.end);
    const v = ms.map((m) => ndvi.months[m]).filter((x): x is number => typeof x === "number");
    const peak = v.length >= 2 ? Math.max(...v) : NaN;
    lines.push([id, JSON.stringify(pt.region), pt.lat, pt.lon, r.year, r.seasonKey, r.seasonIndex, plan.seasons.length, ...r.x.map(fmt),
      fmt(peak), ms.length, v.length, fmt(nMean), fmt(amp), fmt(validFrac), data.soil ? 1 : 0].join(","));
  }
  places++;
}
const out = join(DATA, "training.csv");
writeFileSync(out, lines.join("\n") + "\n");
console.log(`training table: ${places} places, ${lines.length - 1} season rows → ${out} (${skipped} points skipped: no NDVI/point entry yet or unreadable)`);
