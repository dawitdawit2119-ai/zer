// Climate analysis on daily series (GPM IMERG / NASA POWER). Pure functions so
// the browser, the build scripts and the checks all share the same numbers.
//
// Global seasons: the engine first asks what limits plant growth at this
// place, from the monthly climatology:
//  - rain   (tropics, Sahel, Mediterranean): seasons are runs of "wet" months
//            (rain ≥ half the evaporative demand); each year's start is the
//            rain-onset rule used in Ethiopian onset studies;
//  - frost  (temperate): the season runs from the last spring frost to the
//            first autumn frost, found every year from daily minimum temperature;
//  - both   ("mixed", e.g. Mediterranean cool wet winters): rain seasons, plus
//            spring and autumn sowing for frost-hardy crops.
// Windows that cross Dec → Jan (southern hemisphere, Mediterranean) are handled
// by working in absolute day indices; a season belongs to the year it starts in.
import type { LocationData, Range, Scenario, SoilType, Terrain, ClimateSummary, SeasonSummary, Trend } from "./contracts.ts";
import type { L } from "./i18n.ts";

export const SOIL_CAPACITY: Record<SoilType, number> = { clay: 150, loam: 110, sandy: 60 }; // generic root zone, mm (climate stats)
/** Plant-available water per metre of soil (mm/m). A crop's bucket = this × its rooting depth. */
export const AWC_PER_M: Record<SoilType, number> = { clay: 150, loam: 170, sandy: 80 };
export const FROST_NIGHT_C = 2; // 2 m air temp at/below this → ground frost likely
export const KILLING_FROST_C = 0; // air frost that ends the warm season
export const HOT_DAY_C = 30;
export const HEAVY_RAIN_MM = 20; // grid-average; local storms are stronger
export const DRY_DAY_MM = 1;
const DAY_MS = 86_400_000;
const MONTH_START = [1, 32, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335]; // day of year, common year
const MONTH_LEN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// ---------------------------------------------------------------- small maths
export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
export const meanOrNull = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null && Number.isFinite(x));
  return v.length ? mean(v) : null;
};
export function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
/** 10th / 50th / 90th percentile across years. */
export function range(xs: number[], digits = 0): Range {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  const k = 10 ** digits, r = (x: number) => Math.round(x * k) / k;
  return { low: r(quantile(s, 0.1)), mid: r(quantile(s, 0.5)), high: r(quantile(s, 0.9)) };
}
/** Least-squares slope (per x unit) and Pearson r, ignoring nulls. */
export function trend(points: { x: number; y: number | null }[]): { slope: number; r: number; n: number } {
  const p = points.filter((q): q is { x: number; y: number } => q.y !== null && Number.isFinite(q.y));
  const n = p.length;
  if (n < 3) return { slope: 0, r: 0, n };
  const mx = p.reduce((a, q) => a + q.x, 0) / n;
  const my = p.reduce((a, q) => a + q.y, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const q of p) { sxy += (q.x - mx) * (q.y - my); sxx += (q.x - mx) ** 2; syy += (q.y - my) ** 2; }
  return { slope: sxx ? sxy / sxx : 0, r: sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0, n };
}

// ---------------------------------------------------------------- prepared series
/** Everything that depends only on the data and the what-if scenario, computed once. */
export type Prepared = {
  start: string; n: number; lat: number;
  rain: number[]; tmax: number[]; tmin: number[]; tmean: number[];
  et0: number[]; // reference evapotranspiration, mm/day
  run7: number[]; // 7-day trailing mean temperature
  year: Int16Array; doy: Int16Array; // calendar year and day of year (1-based) of each index
  firstYear: number; lastYear: number;
  jan1: (y: number) => number; // index of 1 January of year y (may be <0 or ≥ n)
  monthly: { rain: number[]; et0: number[]; tmin: number[]; tmax: number[] };
  buckets: Map<number, number[]>; // soil-water bucket per soil capacity
};

/** FAO-56 extraterrestrial radiation (MJ/m²/day). */
function ra(latDeg: number, doy: number): number {
  const phi = (latDeg * Math.PI) / 180;
  const dr = 1 + 0.033 * Math.cos((2 * Math.PI * doy) / 365);
  const delta = 0.409 * Math.sin((2 * Math.PI * doy) / 365 - 1.39);
  const ws = Math.acos(Math.max(-1, Math.min(1, -Math.tan(phi) * Math.tan(delta))));
  return ((24 * 60) / Math.PI) * 0.082 * dr *
    (ws * Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.sin(ws));
}

const num = (x: unknown, fallback: number) => (typeof x === "number" && Number.isFinite(x) ? x : fallback);

export function prepare(data: LocationData, sc: Scenario, rainOverride?: number[]): Prepared {
  const src = rainOverride ?? data.rain;
  const n = Math.min(src.length, data.tmax.length, data.tmin.length);
  const t0 = Date.parse(data.start + "T00:00:00Z");
  const rain = new Array<number>(n), tmax = new Array<number>(n), tmin = new Array<number>(n), tmean = new Array<number>(n);
  const et0 = new Array<number>(n), run7 = new Array<number>(n);
  const year = new Int16Array(n), doy = new Int16Array(n);
  const raCache = new Map<number, number>();
  let acc = 0;
  for (let i = 0; i < n; i++) {
    // missing values (null) fall back to the previous day — rare gaps in the records
    rain[i] = Math.max(0, num(src[i], 0) * sc.rainFactor);
    tmax[i] = num(data.tmax[i], i ? tmax[i - 1] - sc.tempDelta : 20) + sc.tempDelta;
    tmin[i] = num(data.tmin[i], i ? tmin[i - 1] - sc.tempDelta : 10) + sc.tempDelta;
    if (tmin[i] > tmax[i]) tmin[i] = tmax[i];
    tmean[i] = (tmax[i] + tmin[i]) / 2;
    const dt = new Date(t0 + i * DAY_MS);
    const y = dt.getUTCFullYear();
    const d = Math.round((dt.getTime() - Date.UTC(y, 0, 1)) / DAY_MS) + 1;
    year[i] = y; doy[i] = d;
    let r = raCache.get(d);
    if (r === undefined) { r = ra(data.lat, d); raCache.set(d, r); }
    // Hargreaves–Samani reference evapotranspiration (mm/day)
    et0[i] = Math.max(0, 0.0023 * (tmean[i] + 17.8) * Math.sqrt(Math.max(0, tmax[i] - tmin[i])) * r * 0.408);
    acc += tmean[i];
    if (i >= 7) acc -= tmean[i - 7];
    run7[i] = acc / Math.min(7, i + 1);
  }
  const firstYear = n ? year[0] : 2001, lastYear = n ? year[n - 1] : 2001;
  const jan1 = (y: number) => Math.round((Date.UTC(y, 0, 1) - t0) / DAY_MS);
  // monthly climatology
  const m = Array.from({ length: 12 }, () => ({ r: 0, e: 0, tn: 0, tx: 0, d: 0 }));
  for (let i = 0; i < n; i++) {
    const mo = new Date(t0 + i * DAY_MS).getUTCMonth();
    const a = m[mo]; a.r += rain[i]; a.e += et0[i]; a.tn += tmin[i]; a.tx += tmax[i]; a.d++;
  }
  // per-month totals: daily mean × days in month (robust to partial years)
  const monthly = {
    rain: m.map((a, k) => (a.d ? (a.r / a.d) * MONTH_LEN[k] : 0)),
    et0: m.map((a, k) => (a.d ? (a.e / a.d) * MONTH_LEN[k] : 0)),
    tmin: m.map((a) => (a.d ? a.tn / a.d : 0)),
    tmax: m.map((a) => (a.d ? a.tx / a.d : 0)),
  };
  return { start: data.start, n, lat: data.lat, rain, tmax, tmin, tmean, et0, run7, year, doy, firstYear, lastYear, jan1, monthly, buckets: new Map() };
}

/**
 * Daily soil-water bucket (bare soil / generic crop). Water is used at the
 * full ET0 rate while the root zone is over half full, more slowly below.
 */
export function bucket(p: Prepared, cap: number): number[] {
  let b = p.buckets.get(cap);
  if (b) return b;
  b = new Array<number>(p.n);
  let w = 0;
  for (let i = 0; i < p.n; i++) {
    const aet = p.et0[i] * Math.min(1, w / (0.5 * cap));
    w = Math.max(0, Math.min(cap, w + p.rain[i] - aet));
    b[i] = w;
  }
  p.buckets.set(cap, b);
  return b;
}

/**
 * Water stored in a crop's future root zone before sowing. Between crops the
 * field is bare: only the top layer dries, so it loses water at about a third
 * of the reference rate, less as it dries out. This lets winter or early rain
 * recharge a deep profile (Nebraska, Spain) that the next crop then uses.
 */
export function storedWater(p: Prepared, cap: number): number[] {
  const key = -cap; // separate cache slot from the generic bucket
  let b = p.buckets.get(key);
  if (b) return b;
  b = new Array<number>(p.n);
  let w = 0;
  for (let i = 0; i < p.n; i++) {
    const evap = 0.35 * p.et0[i] * (w / cap);
    w = Math.max(0, Math.min(cap, w + p.rain[i] - evap));
    b[i] = w;
  }
  p.buckets.set(key, b);
  return b;
}

/**
 * Rainy-season start: first day in [from, to] where 3-day rain ≥ 20 mm, the
 * day itself is wet, and no 7-day dry spell follows within 30 days.
 * Returns a day index, or null for a failed start.
 */
export function onset(rain: number[], from: number, to: number): number | null {
  for (let d = Math.max(0, from); d <= to - 2 && d + 32 < rain.length; d++) {
    if (rain[d] < DRY_DAY_MM) continue;
    if (rain[d] + rain[d + 1] + rain[d + 2] < 20) continue;
    let run = 0, falseStart = false;
    for (let k = d + 1; k <= d + 30; k++) {
      run = rain[k] < DRY_DAY_MM ? run + 1 : 0;
      if (run >= 7) { falseStart = true; break; }
    }
    if (!falseStart) return d;
  }
  return null;
}

export function sum(arr: number[], from: number, to: number): number {
  let t = 0;
  for (let i = Math.max(0, from); i <= Math.min(arr.length - 1, to); i++) t += arr[i];
  return t;
}
function countWhere(arr: number[], from: number, to: number, pred: (v: number) => boolean): number {
  let n = 0;
  for (let i = Math.max(0, from); i <= Math.min(arr.length - 1, to); i++) if (pred(arr[i])) n++;
  return n;
}
/** Number of dry runs ≥ minLen days inside [from, to]. */
export function drySpells(rain: number[], from: number, to: number, minLen = 10): number {
  let n = 0, run = 0;
  for (let i = Math.max(0, from); i <= Math.min(rain.length - 1, to); i++) {
    run = rain[i] < DRY_DAY_MM ? run + 1 : 0;
    if (run === minLen) n++;
  }
  return n;
}
export function longestDry(rain: number[], from: number, to: number): number {
  let best = 0, run = 0;
  for (let i = Math.max(0, from); i <= Math.min(rain.length - 1, to); i++) {
    run = rain[i] < DRY_DAY_MM ? run + 1 : 0;
    if (run > best) best = run;
  }
  return best;
}

// ---------------------------------------------------------------- season detection
export type ClimateKind = ClimateSummary["kind"];
export type SeasonDef = {
  key: "kiremt" | "belg" | "main" | "second" | "growing";
  name: L;
  limit: "rain" | "frost";
  startDoy: number; endDoy: number; // window, may run past 365 (crosses the year end)
  searchFrom: number; searchTo: number; // onset search window (day of year, rain seasons)
};
export type SeasonYear = { year: number; onset: number | null; start: number; end: number; rain: number };
export type FrostYear = { year: number; lastSpringFrost: number | null; firstAutumnFrost: number | null; springFrom: number; springTo: number; autumnTo: number };
export type Plan = {
  kind: ClimateKind;
  seasons: { def: SeasonDef; years: SeasonYear[] }[]; // [0] = main season
  /** spring / autumn sowing makes sense (cold winters or a large yearly temperature swing) */
  temperate: boolean;
  autumnSowC: number; // autumn sowing when the 7-day mean temperature falls to this
  rainLimited: boolean;
  coldDoy: number; warmDoy: number; // middle of the coldest / warmest month
  frost: Map<number, FrostYear>; // by year, temperate/mixed places only
};

const NAMES: Record<SeasonDef["key"], L> = {
  kiremt: { en: "Kiremt", am: "ክረምት" },
  belg: { en: "Belg", am: "በልግ" },
  main: { en: "Main season", am: "ዋና ወቅት" },
  second: { en: "Second season", am: "ሁለተኛ ወቅት" },
  growing: { en: "Growing season", am: "የእድገት ወቅት" },
};

/** Runs of wet months (rain ≥ half the evaporative demand and ≥ 30 mm), wettest first. */
function rainRuns(mon: Prepared["monthly"]): { start: number; len: number; rain: number }[] {
  const wet = mon.rain.map((r, m) => r >= Math.max(30, 0.5 * mon.et0[m]));
  const total = mon.rain.reduce((a, b) => a + b, 0);
  if (wet.every(Boolean)) {
    // wet all year: start the "season" just after the driest month
    const dry = mon.rain.indexOf(Math.min(...mon.rain));
    return [{ start: (dry + 1) % 12, len: 12, rain: total }];
  }
  if (!wet.some(Boolean)) {
    // desert: the wettest three months, so failures can still be counted
    let best = 0, bestRain = -1;
    for (let s = 0; s < 12; s++) {
      const r = mon.rain[s] + mon.rain[(s + 1) % 12] + mon.rain[(s + 2) % 12];
      if (r > bestRain) { bestRain = r; best = s; }
    }
    return [{ start: best, len: 3, rain: bestRain }];
  }
  const d0 = wet.indexOf(false);
  const runs: { start: number; len: number; rain: number }[] = [];
  let cur: { start: number; len: number; rain: number } | null = null;
  for (let k = 1; k <= 12; k++) {
    const m = (d0 + k) % 12;
    if (wet[m]) {
      if (!cur) { cur = { start: m, len: 0, rain: 0 }; runs.push(cur); }
      cur.len++; cur.rain += mon.rain[m];
    } else cur = null;
  }
  return runs.sort((a, b) => b.rain - a.rain);
}

function runToDef(run: { start: number; len: number }, key: SeasonDef["key"]): SeasonDef {
  const startDoy = MONTH_START[run.start];
  let lenDays = 0;
  for (let k = 0; k < run.len; k++) lenDays += MONTH_LEN[(run.start + k) % 12];
  return {
    key, name: NAMES[key], limit: "rain", startDoy, endDoy: startDoy + lenDays - 1,
    searchFrom: startDoy - 20, searchTo: startDoy + Math.min(80, Math.max(25, lenDays - 30)),
  };
}

export function detectPlan(p: Prepared, countryCode: string, soilCap = 110): Plan {
  const mon = p.monthly;
  const tmeanM = mon.tmin.map((t, k) => (t + mon.tmax[k]) / 2);
  const annual = mon.rain.reduce((a, b) => a + b, 0);
  const coldMonths = tmeanM.filter((t) => t <= 5).length;
  const frostLimited = coldMonths >= 2 || mon.tmin.filter((t) => t <= -3).length >= 2;
  const coldM = tmeanM.indexOf(Math.min(...tmeanM)), warmM = tmeanM.indexOf(Math.max(...tmeanM));
  const coldDoy = MONTH_START[coldM] + 14, warmDoy = MONTH_START[warmM] + 14;

  let defs: SeasonDef[] = [];
  let kind: ClimateKind;
  let temperate = false, rainLimited = false;
  if (frostLimited) {
    // cold winters AND a dry warm season (e.g. inland Spain): both temperature and rain limit
    const warm = tmeanM.map((t, k) => (t >= 10 ? k : -1)).filter((k) => k >= 0);
    const warmRain = warm.reduce((a, k) => a + mon.rain[k], 0), warmEt0 = warm.reduce((a, k) => a + mon.et0[k], 0);
    kind = annual < 250 ? "dry" : warmEt0 && warmRain < 0.35 * warmEt0 ? "mixed" : "temperate-frost";
    temperate = true;
    rainLimited = false;
  } else {
    rainLimited = true;
    const runs = rainRuns(mon);
    const main = runs[0];
    const second = runs[1] && runs[1].rain >= Math.max(100, 0.3 * main.rain) ? runs[1] : undefined;
    const covers = (r: { start: number; len: number }, m: number) => ((m - r.start + 12) % 12) < r.len;
    if (countryCode === "ET" && runs.some((r) => covers(r, 6) || covers(r, 7))) {
      // Ethiopian highlands: keep the familiar Belg / Kiremt calendars (onset searched Jun 1–Aug 31 and Feb 1–Apr 30)
      defs.push({ key: "kiremt", name: NAMES.kiremt, limit: "rain", startDoy: 152, endDoy: 273, searchFrom: 152, searchTo: 243 });
      const belgRain = mon.rain[1] + mon.rain[2] + mon.rain[3] + mon.rain[4];
      if (belgRain >= 120) defs.push({ key: "belg", name: NAMES.belg, limit: "rain", startDoy: 32, endDoy: 151, searchFrom: 32, searchTo: 120 });
    } else if (second) {
      defs.push(runToDef(main, "main"), runToDef(second, "second"));
    } else {
      defs.push(runToDef(main, "growing"));
    }
    const wetMonths = runs.reduce((a, r) => a + r.len, 0);
    const allWet = main.len === 12;
    // frost nights a year inside the main rain season (cool wet winters)
    let seasonFrost = 0, yrs = 0;
    for (let y = p.firstYear; y <= p.lastYear; y++) {
      const a = p.jan1(y) + defs[0].startDoy - 1, b = p.jan1(y) + defs[0].endDoy - 1;
      if (a < 0 || b >= p.n) continue;
      seasonFrost += countWhere(p.tmin, a, b, (t) => t <= FROST_NIGHT_C); yrs++;
    }
    seasonFrost = yrs ? seasonFrost / yrs : 0;
    const dry = !allWet && (wetMonths <= 2 || annual < 400);
    const cool = seasonFrost >= 5 || Math.min(...tmeanM) < 10;
    // a big yearly swing (e.g. Punjab: 13 °C in January, 33 °C in June) opens a cool-season (rabi) sowing
    const swing = Math.max(...tmeanM) - Math.min(...tmeanM);
    kind = dry ? "dry" : cool || swing >= 10 ? "mixed" : "tropical-rain";
    temperate = cool || swing >= 8;
  }

  // ---- per-year frost dates (temperate and mixed places)
  const frost = new Map<number, FrostYear>();
  if (temperate) {
    const springLen = (warmDoy - coldDoy + 365) % 365 || 182;
    const autumnLen = (coldDoy - warmDoy + 365) % 365 || 183;
    for (let y = p.firstYear; y <= p.lastYear; y++) {
      const springFrom = p.jan1(y) + coldDoy - 1, springTo = springFrom + springLen, autumnTo = springTo + autumnLen;
      if (springFrom < 0 || autumnTo >= p.n) continue;
      let last: number | null = null, first: number | null = null;
      for (let i = springFrom; i <= springTo; i++) if (p.tmin[i] <= KILLING_FROST_C) last = i;
      for (let i = springTo; i <= autumnTo; i++) if (p.tmin[i] <= KILLING_FROST_C) { first = i; break; }
      frost.set(y, { year: y, lastSpringFrost: last, firstAutumnFrost: first, springFrom, springTo, autumnTo });
    }
  }
  if (frostLimited) {
    // one frost-free "growing season" per year
    const starts: number[] = [], ends: number[] = [];
    for (const f of frost.values()) {
      const s = f.lastSpringFrost !== null ? f.lastSpringFrost + 1 : firstWarm(p, f.springFrom, f.springTo);
      const e = f.firstAutumnFrost !== null ? f.firstAutumnFrost - 1 : f.autumnTo;
      starts.push(s - p.jan1(f.year) + 1); ends.push(e - p.jan1(f.year) + 1);
    }
    const sd = Math.round(mean(starts)) || coldDoy + 60, ed = Math.round(mean(ends)) || warmDoy + 60;
    defs = [{ key: "growing", name: NAMES.growing, limit: "frost", startDoy: sd, endDoy: ed, searchFrom: sd, searchTo: ed }];
  }

  // ---- yearly onsets and season rain
  const seasons = defs.map((def) => {
    const years: SeasonYear[] = [];
    for (let y = p.firstYear; y <= p.lastYear; y++) {
      const j = p.jan1(y);
      if (def.limit === "frost") {
        const f = frost.get(y);
        if (!f) continue;
        const s = f.lastSpringFrost !== null ? f.lastSpringFrost + 1 : firstWarm(p, f.springFrom, f.springTo);
        const e = f.firstAutumnFrost !== null ? f.firstAutumnFrost - 1 : f.autumnTo;
        years.push({ year: y, onset: s, start: s, end: e, rain: sum(p.rain, s, e) });
      } else {
        const start = j + def.startDoy - 1, end = j + def.endDoy - 1;
        if (start < 0 || end + 32 >= p.n) continue;
        const o = onset(p.rain, j + def.searchFrom - 1, j + def.searchTo - 1);
        years.push({ year: y, onset: o, start, end, rain: sum(p.rain, start, end) });
      }
    }
    return { def, years };
  });
  void soilCap;
  const autumnSowC = Math.max(15, Math.min(...tmeanM) + 6);
  return { kind, seasons, temperate, autumnSowC, rainLimited, coldDoy, warmDoy, frost };
}

/** First day in [from, to] when the 7-day mean temperature reaches 8 °C (spring without frost). */
function firstWarm(p: Prepared, from: number, to: number): number {
  for (let i = from; i <= to; i++) if (p.run7[i] >= 8) return i;
  return from;
}

/** Day-of-year of an absolute index, counted from 1 January of `year` (can exceed 365). */
export const doyIn = (p: Prepared, i: number, year: number) => i - p.jan1(year) + 1;

// ---------------------------------------------------------------- climate summary
const word = (r: number): L =>
  Math.abs(r) < 0.2 ? { en: "no clear trend", am: "ግልጽ አዝማሚያ የለም" }
    : Math.abs(r) < 0.4 ? { en: "weak trend — could be chance", am: "ደካማ አዝማሚያ — በአጋጣሚ ሊሆን ይችላል" }
      : { en: "clear trend", am: "ግልጽ አዝማሚያ" };

function mkTrend(key: string, label: L, ys: { x: number; y: number | null }[], unit: string,
  text: (abs: string, up: boolean) => L, digits = 1): Trend {
  const t = trend(ys);
  const per = t.slope * 10;
  const abs = Math.abs(per).toFixed(digits);
  const w = word(t.r);
  const core = text(abs, per >= 0);
  const r = t.r.toFixed(2);
  return {
    key, label, perDecade: Math.round(per * 10 ** digits) / 10 ** digits, unit, r: Math.round(t.r * 100) / 100,
    text: { en: `${core.en} (r = ${r}) — ${w.en}.`, am: `${core.am} (r = ${r}) — ${w.am}።` },
  };
}

export type YearClimate = { year: number; frostNights: number; hotDays: number; heavyRainDays: number; growingDays: number; annualRain: number };

export function yearClimate(p: Prepared, plan: Plan, cap: number): YearClimate[] {
  const out: YearClimate[] = [];
  const b = bucket(p, cap);
  const main = plan.seasons[0];
  const byYear = new Map(main?.years.map((s) => [s.year, s]) ?? []);
  for (let y = p.firstYear; y <= p.lastYear; y++) {
    const a = p.jan1(y), z = a + 364;
    if (a < 0 || z >= p.n) continue;
    let growing = 0;
    const s = byYear.get(y);
    if (s && s.onset !== null) {
      if (main.def.limit === "frost") growing = s.end - s.start + 1;
      else {
        // rain season: onset → the root zone stays under 10% full for 10 days
        let dry = 0, i = s.onset;
        for (; i < Math.min(p.n, s.onset + 330); i++) {
          dry = b[i] < 0.1 * cap ? dry + 1 : 0;
          if (dry >= 10) { i -= 10; break; }
        }
        growing = i - s.onset + 1;
      }
    }
    out.push({
      year: y,
      frostNights: countWhere(p.tmin, a, z, (t) => t <= FROST_NIGHT_C),
      hotDays: countWhere(p.tmax, a, z, (t) => t >= HOT_DAY_C),
      heavyRainDays: countWhere(p.rain, a, z, (r) => r >= HEAVY_RAIN_MM),
      growingDays: growing,
      annualRain: sum(p.rain, a, z),
    });
  }
  return out;
}

export function seasonSummaries(p: Prepared, plan: Plan): SeasonSummary[] {
  return plan.seasons.map(({ def, years }) => {
    const onsetDoy = years.map((s) => ({ year: s.year, doy: s.onset === null ? null : doyIn(p, s.onset, s.year) }));
    const early = onsetDoy.filter((o) => o.year >= 2001 && o.year <= 2010);
    const late = onsetDoy.filter((o) => o.year >= 2016 && o.year <= 2025);
    const r1 = (x: number | null) => (x === null ? null : Math.round(x));
    return {
      name: def.name,
      window: [def.startDoy, def.endDoy] as [number, number],
      onsetByYear: onsetDoy,
      earlyAvg: r1(meanOrNull(early.map((o) => o.doy))),
      lateAvg: r1(meanOrNull(late.map((o) => o.doy))),
      failedEarly: early.filter((o) => o.doy === null).length,
      failedLate: late.filter((o) => o.doy === null).length,
      rainByYear: years.map((s) => ({ year: s.year, mm: Math.round(s.rain) })),
    };
  });
}

export function climateTrends(p: Prepared, plan: Plan, yc: YearClimate[], isET: boolean): Trend[] {
  const main = plan.seasons[0];
  const nm = main.def.name;
  const out: Trend[] = [];
  out.push(mkTrend("seasonStart", { en: `${nm.en} start`, am: `የ${nm.am} መጀመሪያ` },
    main.years.map((s) => ({ x: s.year, y: s.onset === null ? null : doyIn(p, s.onset, s.year) })), "days",
    (abs, up) => ({
      en: `${nm.en} starts ${up ? "later" : "earlier"} by about ${abs} days per decade`,
      am: `${nm.am} በአስር ዓመት ወደ ${abs} ቀን ${up ? "ይዘገያል" : "ይቀድማል"}`,
    })));
  const rains = main.years.map((s) => ({ x: s.year, y: s.rain }));
  const avgRain = mean(main.years.map((s) => s.rain)) || 1;
  const rt = trend(rains);
  const pct = Math.round(((rt.slope * 10) / avgRain) * 100);
  out.push(mkTrend("seasonRain", { en: `${nm.en} rain`, am: `የ${nm.am} ዝናብ` }, rains, "mm",
    (abs, up) => ({
      en: `${nm.en} rain ${up ? "rises" : "falls"} by about ${abs} mm (${Math.abs(pct)}% of the average) per decade`,
      am: `የ${nm.am} ዝናብ በአስር ዓመት ወደ ${abs} ሚ.ሜ (ከአማካዩ ${Math.abs(pct)}%) ${up ? "ይጨምራል" : "ይቀንሳል"}`,
    }), 0));
  out.push(mkTrend("hotDays", { en: "Hot days (≥30 °C)", am: "ሞቃት ቀናት (≥30 °ሴ)" },
    yc.map((y) => ({ x: y.year, y: y.hotDays })), "days/yr",
    (abs, up) => ({
      en: `Hot days ${up ? "increase" : "decrease"} by about ${abs} a year per decade`,
      am: `ሞቃት ቀናት በአስር ዓመት በዓመት ወደ ${abs} ${up ? "ይጨምራሉ" : "ይቀንሳሉ"}`,
    })));
  out.push(mkTrend("frostNights", { en: "Frost nights (≤2 °C)", am: "የውርጭ ሌሊቶች (≤2 °ሴ)" },
    yc.map((y) => ({ x: y.year, y: y.frostNights })), "nights/yr",
    (abs, up) => ({
      en: `Frost nights ${up ? "increase" : "decrease"} by about ${abs} a year per decade`,
      am: `የውርጭ ሌሊቶች በአስር ዓመት በዓመት ወደ ${abs} ${up ? "ይጨምራሉ" : "ይቀንሳሉ"}`,
    })));
  void isET;
  return out;
}

/** Erosion risk from terrain slope shares and heavy-rain days (same rule as the old ErosionCard). */
export function erosionOf(terrain: Terrain | undefined, heavyDays: number): ClimateSummary["erosion"] {
  if (!terrain) return undefined;
  const sloped = terrain.moderate + terrain.steep + terrain.verySteep; // ≥ 8 % slope
  const level = (sloped >= 50 && heavyDays >= 6 ? 2 : sloped >= 25 || heavyDays >= 10 ? 1 : 0) as 0 | 1 | 2;
  const LEVEL: L[] = [{ en: "Low", am: "ዝቅተኛ" }, { en: "Medium", am: "መካከለኛ" }, { en: "High", am: "ከፍተኛ" }];
  const hd = Math.round(heavyDays);
  return {
    level, slopedSharePct: Math.round(sloped), heavyRainDays: Math.round(heavyDays * 10) / 10,
    text: {
      en: `${LEVEL[level].en}. ${Math.round(sloped)}% of the land within ~5 km slopes more than 8%, and about ${hd} days a year bring heavy rain (≥20 mm).`,
      am: `${LEVEL[level].am}። በ~5 ኪ.ሜ ውስጥ ካለው መሬት ${Math.round(sloped)}% ከ8% በላይ ተዳፋት ነው፤ በዓመት ወደ ${hd} ቀናት ከባድ ዝናብ (≥20 ሚ.ሜ) ይዘንባል።`,
    },
  };
}

/** Satellite (IMERG) vs weather-model (POWER) rain, when both are present. */
export function satelliteVsModel(data: LocationData, plan: Plan, isET: boolean): ClimateSummary["satelliteVsModel"] {
  if (!data.rainModel || data.rainModel.length < 365) return undefined;
  const sat = data.rain, mod = data.rainModel;
  const n = Math.min(sat.length, mod.length);
  const t0 = Date.parse(data.start + "T00:00:00Z");
  const years = n / 365.25;
  const stats = (r: number[]) => {
    let total = 0, dry = 0, heavy = 0;
    for (let i = 0; i < n; i++) { const v = r[i] ?? 0; total += v; if (v < DRY_DAY_MM) dry++; if (v >= HEAVY_RAIN_MM) heavy++; }
    // 10-day dry spells inside the main season window, per year
    const def = plan.seasons[0].def;
    let spells = 0, ys = 0;
    for (let y = new Date(t0).getUTCFullYear(); ; y++) {
      const j = Math.round((Date.UTC(y, 0, 1) - t0) / DAY_MS);
      const a = j + def.startDoy - 1, b = j + def.endDoy - 1;
      if (b >= n) break;
      if (a < 0) continue;
      spells += drySpells(r as number[], a, b); ys++;
    }
    return { total: total / years, dry: dry / years, heavy: heavy / years, spells: ys ? spells / ys : 0 };
  };
  const s = stats(sat), m = stats(mod);
  const sn = plan.seasons[0].def.name;
  return {
    rows: [
      { label: { en: "Rain per year", am: "ዓመታዊ ዝናብ" }, satellite: `${Math.round(s.total)} mm`, model: `${Math.round(m.total)} mm` },
      { label: { en: "Dry days (<1 mm) per year", am: "ደረቅ ቀናት (<1 ሚ.ሜ) በዓመት" }, satellite: `${Math.round(s.dry)}`, model: `${Math.round(m.dry)}` },
      { label: { en: `10-day dry spells in ${sn.en}`, am: `በ${sn.am} የ10 ቀን ደረቅ ጊዜያት` }, satellite: s.spells.toFixed(1), model: m.spells.toFixed(1) },
      { label: { en: "Heavy-rain days (≥20 mm) per year", am: "ከባድ ዝናብ ቀናት (≥20 ሚ.ሜ) በዓመት" }, satellite: s.heavy.toFixed(1), model: m.heavy.toFixed(1) },
    ],
    note: isET
      ? {
        en: "A weather model spreads rain thinly over many days, so it hides the dry spells that hurt crops. Zer uses the satellite record (NASA GPM IMERG, ~11 km) for rain and the model (NASA POWER, ~50 km) only for temperature. Neither replaces a rain gauge: Ethiopia's ENACTS station data would be the next check.",
        am: "የአየር ሁኔታ ሞዴል ዝናብን በብዙ ቀናት ላይ በቀጭኑ ስለሚያሰራጭ ሰብልን የሚጎዱ ደረቅ ጊዜያትን ይደብቃል። ዘር ለዝናብ የሳተላይቱን መረጃ (NASA GPM IMERG፣ ~11 ኪ.ሜ)፣ ለሙቀት ብቻ ሞዴሉን (NASA POWER፣ ~50 ኪ.ሜ) ይጠቀማል። ሁለቱም የዝናብ መለኪያን አይተኩም፤ ቀጣዩ ማረጋገጫ የኢትዮጵያ ENACTS የጣቢያ መረጃ ነው።",
      }
      : {
        en: "A weather model spreads rain thinly over many days, so it hides the dry spells that hurt crops. Zer uses the satellite record (NASA GPM IMERG, ~11 km) for rain and the model (NASA POWER, ~50 km) only for temperature. Neither replaces a local rain gauge.",
        am: "የአየር ሁኔታ ሞዴል ዝናብን በብዙ ቀናት ላይ በቀጭኑ ስለሚያሰራጭ ሰብልን የሚጎዱ ደረቅ ጊዜያትን ይደብቃል። ዘር ለዝናብ የሳተላይቱን መረጃ (NASA GPM IMERG፣ ~11 ኪ.ሜ)፣ ለሙቀት ብቻ ሞዴሉን (NASA POWER፣ ~50 ኪ.ሜ) ይጠቀማል። ሁለቱም የአካባቢ የዝናብ መለኪያን አይተኩም።",
      },
  };
}

// ---------------------------------------------------------------- features for the SI model
export type SeasonFeatures = { year: number; rain: number; onsetDoy: number | null; tmaxMean: number; longestDry: number; frostNights: number };

/** Main-season climate of every year: the inputs of the greenness model. */
export function seasonFeatures(p: Prepared, plan: Plan): SeasonFeatures[] {
  return plan.seasons[0].years.map((s) => {
    const from = s.onset ?? s.start;
    let tx = 0, k = 0;
    for (let i = s.start; i <= s.end; i++) { tx += p.tmax[i]; k++; }
    return {
      year: s.year, rain: s.rain, onsetDoy: s.onset === null ? null : doyIn(p, s.onset, s.year),
      tmaxMean: k ? tx / k : 0, longestDry: longestDry(p.rain, from, s.end),
      frostNights: countWhere(p.tmin, s.start, s.end, (t) => t <= FROST_NIGHT_C),
    };
  });
}
