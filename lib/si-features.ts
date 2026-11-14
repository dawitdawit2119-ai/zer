// Season features for the SI model. Pure: the training script
// (scripts/si/build-training.ts) and the app (lib/analyze.ts) both call this,
// so a season is described by exactly the same numbers in both places.
//
// One row per growing season per year. Season windows come from the engine's
// own season plan (detectPlan) so they match what the app shows. The weather
// inside each window is always read from NASA POWER (the model was trained on
// POWER everywhere): `data.rainModel` when the place also has satellite rain,
// else `data.rain`. Root-zone soil wetness is NASA POWER GWETROOT (`data.soil`);
// when it is absent the soil features are NaN and the trees take their
// "missing" branch.
//
// Most features are anomalies against the place's own normal for that season
// (ratios for rain, differences for the rest), so the trees can carry what
// they learn from one place to another. Three static features (dryness of the
// climate, season temperature, distance from the equator) tell the trees
// where each driver matters.
import type { LocationData, Scenario } from "./contracts.ts";
import type { L } from "./i18n.ts";
import { type Plan, type Prepared, prepare, onset, sum, longestDry, drySpells, bucket, HEAVY_RAIN_MM, KILLING_FROST_C } from "./climate.ts";

export type SIFeatureDef = { key: string; label: L; unit: string };

/** Feature order is the column order of the exported trees. Do not reorder without re-training. */
export const SI_FEATURES: SIFeatureDef[] = [
  { key: "rain", label: { en: "Season rain", am: "የወቅቱ ዝናብ" }, unit: "× normal" },
  { key: "rainEarly", label: { en: "Rain early in the season", am: "የወቅቱ መጀመሪያ ዝናብ" }, unit: "× normal" },
  { key: "rainLate", label: { en: "Rain late in the season", am: "የወቅቱ መጨረሻ ዝናብ" }, unit: "× normal" },
  { key: "rainBefore", label: { en: "Rain in the 2 months before", am: "ከወቅቱ በፊት ባሉት 2 ወራት ዝናብ" }, unit: "× normal" },
  { key: "onsetDelay", label: { en: "Late start of the season", am: "የወቅቱ መዘግየት" }, unit: "days" },
  { key: "dryLongest", label: { en: "Longest dry spell", am: "ረጅሙ ደረቅ ጊዜ" }, unit: "days vs normal" },
  { key: "dry10", label: { en: "10-day dry spells", am: "የ10 ቀን ደረቅ ጊዜያት" }, unit: "count vs normal" },
  { key: "heavy", label: { en: "Heavy-rain days", am: "ከባድ ዝናብ ቀናት" }, unit: "days vs normal" },
  { key: "tmax", label: { en: "Daytime heat", am: "የቀን ሙቀት" }, unit: "°C vs normal" },
  { key: "hot32", label: { en: "Hot days (32 °C or more)", am: "ሞቃት ቀናት (32 °ሴ እና ከዚያ በላይ)" }, unit: "days vs normal" },
  { key: "hot35", label: { en: "Very hot days (35 °C or more)", am: "በጣም ሞቃት ቀናት (35 °ሴ እና ከዚያ በላይ)" }, unit: "days" },
  { key: "frost", label: { en: "Frost nights", am: "የውርጭ ሌሊቶች" }, unit: "nights vs normal" },
  { key: "soil", label: { en: "Soil wetness", am: "የአፈር እርጥበት" }, unit: "vs normal (0–1 scale)" },
  { key: "soilMin", label: { en: "Driest soil in the season", am: "በወቅቱ በጣም የደረቀው አፈር" }, unit: "vs normal (0–1 scale)" },
  { key: "soilStart", label: { en: "Soil wetness at sowing", am: "በዘር ወቅት የአፈር እርጥበት" }, unit: "vs normal (0–1 scale)" },
  { key: "water", label: { en: "Rain minus evaporation", am: "ዝናብ ሲቀነስ ትነት" }, unit: "share of normal evaporation" },
  { key: "aridity", label: { en: "How wet the climate is", am: "የአየር ንብረቱ እርጥበት" }, unit: "yearly rain ÷ evaporation" },
  { key: "tSeason", label: { en: "Usual season temperature", am: "የወቅቱ የተለመደ ሙቀት" }, unit: "°C" },
  { key: "absLat", label: { en: "Distance from the equator", am: "ከወገብ ያለው ርቀት" }, unit: "° latitude" },
];
export const SI_KEYS = SI_FEATURES.map((f) => f.key);

export type SIRow = {
  year: number;
  seasonKey: string; // "kiremt" | "belg" | "main" | "second" | "growing"
  season: L;
  seasonIndex: number; // index in plan.seasons ([0] = main)
  start: number; end: number; // absolute day indices of the window (index 0 = data.start)
  x: number[]; // in SI_FEATURES order; NaN = missing
};

const NONE: Scenario = { rainFactor: 1, tempDelta: 0 };

/** NASA POWER rain for the model: the model copy when the place's `rain` is satellite. */
export const modelRain = (data: LocationData) => (data.rainModel && data.rainModel.length ? data.rainModel : data.rain);

/** Prepared series on POWER rain (what the model was trained on), with an optional what-if scenario. */
export function modelSeries(data: LocationData, sc: Scenario = NONE): Prepared {
  return prepare(data, sc, modelRain(data));
}

const BUCKET_CAP = 110; // generic loam root zone, mm — only used to move soil wetness under a what-if scenario

/**
 * Soil wetness under a what-if scenario. GWETROOT is observed, so a rain or
 * temperature change cannot be applied to it directly. We move it by the change
 * in the engine's own soil-water bucket, scaled by how GWETROOT follows that
 * bucket at this place (least-squares slope over the record).
 */
export function scenarioSoil(soil: number[], base: Prepared, cur: Prepared): number[] {
  const b0 = bucket(base, BUCKET_CAP), b1 = bucket(cur, BUCKET_CAP);
  const n = Math.min(soil.length, base.n);
  let mx = 0, my = 0, k = 0;
  for (let i = 0; i < n; i++) { const s = soil[i]; if (!Number.isFinite(s)) continue; mx += b0[i] / BUCKET_CAP; my += s; k++; }
  if (!k) return soil;
  mx /= k; my /= k;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { const s = soil[i]; if (!Number.isFinite(s)) continue; const dx = b0[i] / BUCKET_CAP - mx; sxy += dx * (s - my); sxx += dx * dx; }
  const slope = sxx ? Math.max(0, sxy / sxx) : 0;
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const s = soil[i];
    out[i] = Number.isFinite(s) ? Math.max(0, Math.min(1, s + (slope * (b1[i] - b0[i])) / BUCKET_CAP)) : NaN;
  }
  return out;
}

type Raw = {
  rain: number; early: number; late: number; before: number; start: number | null; // start = day of year of onset / last frost + 1
  dryLongest: number; dry10: number; heavy: number; tmax: number; hot32: number; hot35: number; frost: number;
  soil: number; soilMin: number; soilStart: number; water: number; et0: number; tmean: number;
};

function count(arr: number[], a: number, b: number, pred: (v: number) => boolean) {
  let n = 0;
  for (let i = Math.max(0, a); i <= Math.min(arr.length - 1, b); i++) if (pred(arr[i])) n++;
  return n;
}
function meanOf(arr: number[], a: number, b: number) {
  let t = 0, k = 0;
  for (let i = Math.max(0, a); i <= Math.min(arr.length - 1, b); i++) { const v = arr[i]; if (Number.isFinite(v)) { t += v; k++; } }
  return k ? t / k : NaN;
}
/** Lowest 10-day mean in [a, b]. */
function minRun(arr: number[], a: number, b: number) {
  let best = Infinity;
  for (let i = Math.max(0, a); i + 9 <= Math.min(arr.length - 1, b); i += 5) {
    const m = meanOf(arr, i, i + 9);
    if (Number.isFinite(m) && m < best) best = m;
  }
  return Number.isFinite(best) ? best : NaN;
}

/** The raw weather of one season window in one year. */
function rawSeason(p: Prepared, plan: Plan, si: number, a: number, b: number, year: number, soil: number[] | undefined): Raw {
  const def = plan.seasons[si].def;
  const j = p.jan1(year);
  const len = b - a + 1, third = Math.max(1, Math.floor(len / 3));
  let start: number | null;
  if (def.limit === "frost") {
    // last killing frost in the spring half-year, +1 day
    const f = plan.frost.get(year);
    let last: number | null = null;
    if (f) for (let i = f.springFrom; i <= f.springTo; i++) if (p.tmin[i] <= KILLING_FROST_C) last = i;
    start = last === null ? a : last + 1;
  } else {
    start = onset(p.rain, j + def.searchFrom - 1, j + def.searchTo - 1);
  }
  const from = start ?? a;
  let et = 0, tx = 0, tm = 0;
  for (let i = a; i <= b; i++) { et += p.et0[i]; tx += p.tmax[i]; tm += p.tmean[i]; }
  const rain = sum(p.rain, a, b);
  const hasSoil = !!soil && soil.length > b;
  return {
    rain, early: sum(p.rain, a, a + third - 1), late: sum(p.rain, b - third + 1, b), before: a >= 60 ? sum(p.rain, a - 60, a - 1) : NaN,
    start: start === null ? null : start - j + 1,
    dryLongest: longestDry(p.rain, from, b), dry10: drySpells(p.rain, from, b, 10),
    heavy: count(p.rain, a, b, (r) => r >= HEAVY_RAIN_MM),
    tmax: tx / len, hot32: count(p.tmax, a, b, (t) => t >= 32), hot35: count(p.tmax, a, b, (t) => t >= 35),
    frost: count(p.tmin, a, b, (t) => t <= KILLING_FROST_C),
    soil: hasSoil ? meanOf(soil!, a, b) : NaN, soilMin: hasSoil ? minRun(soil!, a, b) : NaN,
    soilStart: hasSoil ? meanOf(soil!, from, from + 14) : NaN,
    water: rain - et, et0: et, tmean: tm / len,
  };
}

const avg = (xs: number[]) => {
  const v = xs.filter(Number.isFinite);
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : NaN;
};

/** Windows of every complete season-year in the plan (fixed calendar window from the plan's season definition). */
function windows(p: Prepared, plan: Plan) {
  const out: { si: number; year: number; a: number; b: number }[] = [];
  plan.seasons.forEach((s, si) => {
    for (const y of s.years) {
      const j = p.jan1(y.year);
      const a = j + s.def.startDoy - 1, b = j + s.def.endDoy - 1;
      if (a < 0 || b >= p.n) continue;
      out.push({ si, year: y.year, a, b });
    }
  });
  return out;
}

/**
 * Feature rows for every season-year.
 * @param plan  the app's season plan (detectPlan on the app's prepared series)
 * @param base  modelSeries(data) — POWER rain, recorded climate: defines each place's normal
 * @param cur   modelSeries(data, scenario) — the climate to describe (same object as base when no scenario)
 * @param soil  daily root-zone soil wetness for `cur` (data.soil, or scenarioSoil(...)); undefined = missing
 * @param baseSoil  daily soil wetness for `base` (data.soil)
 */
export function siRows(plan: Plan, base: Prepared, cur: Prepared, soil?: number[], baseSoil: number[] | undefined = soil, lat = base.lat): SIRow[] {
  const win = windows(base, plan);
  if (!win.length) return [];
  const normRaw = win.map((w) => rawSeason(base, plan, w.si, w.a, w.b, w.year, baseSoil));
  const curRaw = cur === base && soil === baseSoil ? normRaw : win.map((w) => rawSeason(cur, plan, w.si, w.a, w.b, w.year, soil));
  // static context from the recorded climate
  const mon = base.monthly;
  const annRain = mon.rain.reduce((s, v) => s + v, 0), annEt0 = mon.et0.reduce((s, v) => s + v, 0);
  const aridity = annEt0 ? annRain / annEt0 : NaN;
  const rows: SIRow[] = [];
  for (let si = 0; si < plan.seasons.length; si++) {
    const idx = win.map((w, k) => (w.si === si ? k : -1)).filter((k) => k >= 0);
    if (!idx.length) continue;
    const N = (f: (r: Raw) => number) => avg(idx.map((k) => f(normRaw[k])));
    const nRain = N((r) => r.rain), nEarly = N((r) => r.early), nLate = N((r) => r.late), nBefore = N((r) => r.before);
    const starts = idx.map((k) => normRaw[k].start).filter((s): s is number => s !== null);
    const nStart = starts.length ? avg(starts) : NaN;
    const nDry = N((r) => r.dryLongest), nDry10 = N((r) => r.dry10), nHeavy = N((r) => r.heavy), nTx = N((r) => r.tmax);
    const nHot = N((r) => r.hot32), nFrost = N((r) => r.frost), nSoil = N((r) => r.soil), nSoilMin = N((r) => r.soilMin), nSoilStart = N((r) => r.soilStart);
    const nWater = N((r) => r.water), nEt0 = N((r) => r.et0), tSeason = N((r) => r.tmean);
    const def = plan.seasons[si].def;
    const failedDelay = Number.isFinite(nStart) ? def.searchTo - nStart + 10 : NaN;
    const ratio = (x: number, n: number) => x / Math.max(n, 10);
    for (const k of idx) {
      const r = curRaw[k], w = win[k];
      rows.push({
        year: w.year, seasonKey: def.key, season: def.name, seasonIndex: si, start: w.a, end: w.b,
        x: [
          ratio(r.rain, nRain), ratio(r.early, nEarly), ratio(r.late, nLate), ratio(r.before, nBefore),
          r.start === null ? failedDelay : r.start - nStart,
          r.dryLongest - nDry, r.dry10 - nDry10, r.heavy - nHeavy, r.tmax - nTx, r.hot32 - nHot, r.hot35, r.frost - nFrost,
          r.soil - nSoil, r.soilMin - nSoilMin, r.soilStart - nSoilStart,
          nEt0 > 0 ? (r.water - nWater) / nEt0 : NaN,
          aridity, tSeason, Math.abs(lat),
        ],
      });
    }
  }
  return rows.sort((p, q) => p.year - q.year || p.seasonIndex - q.seasonIndex);
}

/** Convenience for scripts: rows of one place from its data and season plan, recorded climate. */
export function siRowsFor(data: LocationData, plan: Plan): SIRow[] {
  const base = modelSeries(data);
  const soil = data.soil && data.soil.length ? data.soil.map((v) => (typeof v === "number" ? v : NaN)) : undefined;
  return siRows(plan, base, base, soil, soil, data.lat);
}
