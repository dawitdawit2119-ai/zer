// Climate analysis on daily NASA POWER series. Pure functions, no imports,
// so the build script (Node type stripping) and the browser share it.

export type SiteSeries = {
  start: string; // "2001-01-01", day index 0
  lat: number;
  rain: number[]; // mm/day (PRECTOTCORR)
  tmax: number[]; // °C
  tmin: number[]; // °C
};

export type Scenario = { rainFactor: number; tempDelta: number };
export const BASE_SCENARIO: Scenario = { rainFactor: 1, tempDelta: 0 };

/** Soil water the root zone can hold (mm). Black clay holds most. */
export const SOIL_CAPACITY = { black: 150, red: 100, light: 60 } as const;
export type SoilType = keyof typeof SOIL_CAPACITY;

export const FROST_NIGHT_C = 2; // 2 m air temp at/below this → ground frost likely
export const HOT_DAY_C = 30;
export const HEAVY_RAIN_MM = 20; // grid-average; local storms are stronger
export const DRY_DAY_MM = 1;

const DAY_MS = 86_400_000;

export function dayIndex(start: string, y: number, m: number, d: number): number {
  return Math.round((Date.UTC(y, m - 1, d) - Date.parse(start + "T00:00:00Z")) / DAY_MS);
}
export function dateOf(start: string, i: number): Date {
  return new Date(Date.parse(start + "T00:00:00Z") + i * DAY_MS);
}
export function dayOfYear(start: string, i: number): number {
  const dt = dateOf(start, i);
  return Math.round((dt.getTime() - Date.UTC(dt.getUTCFullYear(), 0, 1)) / DAY_MS) + 1;
}

/** Applies a what-if scenario once, so every analysis sees the same numbers. */
export function applyScenario(s: SiteSeries, sc: Scenario): SiteSeries {
  if (sc.rainFactor === 1 && sc.tempDelta === 0) return s;
  return {
    ...s,
    rain: s.rain.map((r) => r * sc.rainFactor),
    tmax: s.tmax.map((t) => t + sc.tempDelta),
    tmin: s.tmin.map((t) => t + sc.tempDelta),
  };
}

/** FAO-56 extraterrestrial radiation (MJ/m²/day). */
function ra(latDeg: number, doy: number): number {
  const phi = (latDeg * Math.PI) / 180;
  const dr = 1 + 0.033 * Math.cos((2 * Math.PI * doy) / 365);
  const delta = 0.409 * Math.sin((2 * Math.PI * doy) / 365 - 1.39);
  const ws = Math.acos(Math.max(-1, Math.min(1, -Math.tan(phi) * Math.tan(delta))));
  return ((24 * 60) / Math.PI) * 0.082 * dr *
    (ws * Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.sin(ws));
}

/** Reference evapotranspiration (mm/day), Hargreaves–Samani. */
export function et0Series(s: SiteSeries): number[] {
  return s.tmax.map((tx, i) => {
    const tn = s.tmin[i];
    const tm = (tx + tn) / 2;
    return 0.0023 * (tm + 17.8) * Math.sqrt(Math.max(0, tx - tn)) * ra(s.lat, dayOfYear(s.start, i)) * 0.408;
  });
}

/**
 * Daily soil-water bucket. Plants use water at the full ET0 rate while the
 * bucket is over half full and slow down below that (water stress).
 * Returns stored water at the end of each day.
 */
export function bucketSeries(s: SiteSeries, et0: number[], cap: number): number[] {
  const out = new Array<number>(s.rain.length);
  let w = 0;
  for (let i = 0; i < s.rain.length; i++) {
    const aet = et0[i] * Math.min(1, w / (0.5 * cap));
    w = Math.max(0, Math.min(cap, w + s.rain[i] - aet));
    out[i] = w;
  }
  return out;
}

/**
 * Rainy-season start: first day from `from` where 3-day rain ≥ 20 mm, the day
 * itself is wet, and no 7-day dry spell follows within 30 days (the rule used
 * in Ethiopian onset studies). Returns a day index, or null for a failed start.
 */
export function onset(s: SiteSeries, from: number, to: number): number | null {
  for (let d = from; d <= to - 2 && d + 32 < s.rain.length; d++) {
    if (s.rain[d] < DRY_DAY_MM) continue;
    if (s.rain[d] + s.rain[d + 1] + s.rain[d + 2] < 20) continue;
    let run = 0, falseStart = false;
    for (let k = d + 1; k <= d + 30; k++) {
      run = s.rain[k] < DRY_DAY_MM ? run + 1 : 0;
      if (run >= 7) { falseStart = true; break; }
    }
    if (!falseStart) return d;
  }
  return null;
}

function count(arr: number[], from: number, to: number, pred: (v: number) => boolean): number {
  let n = 0;
  for (let i = Math.max(0, from); i <= Math.min(arr.length - 1, to); i++) if (pred(arr[i])) n++;
  return n;
}
function sum(arr: number[], from: number, to: number): number {
  let t = 0;
  for (let i = Math.max(0, from); i <= Math.min(arr.length - 1, to); i++) t += arr[i];
  return t;
}
/** Number of dry runs ≥ minLen days inside [from, to]. */
export function drySpells(rain: number[], from: number, to: number, minLen = 10): number {
  let n = 0, run = 0;
  for (let i = from; i <= to; i++) {
    run = rain[i] < DRY_DAY_MM ? run + 1 : 0;
    if (run === minLen) n++;
  }
  return n;
}

export type YearStats = {
  year: number;
  belgOnset: number | null; // day of year
  kiremtOnset: number | null;
  belgRain: number; // Feb–May mm
  kiremtRain: number; // Jun–Sep mm
  annualRain: number;
  kiremtDrySpells: number; // ≥10-day dry runs Jun–Sep after onset
  heavyRainDays: number; // ≥ HEAVY_RAIN_MM in the year
  frostNights: number; // Tmin ≤ FROST_NIGHT_C in the year
  hotDays: number; // Tmax ≥ HOT_DAY_C in the year
  mainSeasonDays: number | null; // Kiremt onset → soil runs dry (soil-specific)
};

export function yearlyStats(s: SiteSeries, soil: SoilType): YearStats[] {
  const et0 = et0Series(s);
  const bucket = bucketSeries(s, et0, SOIL_CAPACITY[soil]);
  const cap = SOIL_CAPACITY[soil];
  const first = dateOf(s.start, 0).getUTCFullYear();
  const last = dateOf(s.start, s.rain.length - 1).getUTCFullYear();
  const out: YearStats[] = [];
  for (let y = first; y <= last; y++) {
    const jan1 = dayIndex(s.start, y, 1, 1);
    const dec31 = dayIndex(s.start, y, 12, 31);
    const feb1 = dayIndex(s.start, y, 2, 1);
    const may31 = dayIndex(s.start, y, 5, 31);
    const jun1 = dayIndex(s.start, y, 6, 1);
    const sep30 = dayIndex(s.start, y, 9, 30);
    const bo = onset(s, feb1, dayIndex(s.start, y, 4, 30));
    const ko = onset(s, jun1, dayIndex(s.start, y, 8, 31));
    let seasonEnd: number | null = null;
    if (ko !== null) {
      // last day before year end when the root zone still holds ≥10% water
      for (let i = Math.min(dec31, s.rain.length - 1); i > ko; i--) {
        if (bucket[i] >= 0.1 * cap) { seasonEnd = i; break; }
      }
    }
    out.push({
      year: y,
      belgOnset: bo === null ? null : bo - jan1 + 1,
      kiremtOnset: ko === null ? null : ko - jan1 + 1,
      belgRain: sum(s.rain, feb1, may31),
      kiremtRain: sum(s.rain, jun1, sep30),
      annualRain: sum(s.rain, jan1, dec31),
      kiremtDrySpells: ko === null ? 0 : drySpells(s.rain, ko, sep30),
      heavyRainDays: count(s.rain, jan1, dec31, (r) => r >= HEAVY_RAIN_MM),
      frostNights: count(s.tmin, jan1, dec31, (t) => t <= FROST_NIGHT_C),
      hotDays: count(s.tmax, jan1, dec31, (t) => t >= HOT_DAY_C),
      mainSeasonDays: ko === null || seasonEnd === null ? null : seasonEnd - ko + 1,
    });
  }
  return out;
}

/** Mean rain (mm) and mean ET0 for each calendar month across all years. */
export function monthlyClimate(s: SiteSeries): { rain: number[]; et0: number[]; tmin: number[]; tmax: number[] } {
  const et0 = et0Series(s);
  const acc = Array.from({ length: 12 }, () => ({ r: 0, e: 0, tn: 0, tx: 0, days: 0 }));
  const years = new Set<number>();
  for (let i = 0; i < s.rain.length; i++) {
    const dt = dateOf(s.start, i);
    years.add(dt.getUTCFullYear());
    const a = acc[dt.getUTCMonth()];
    a.r += s.rain[i]; a.e += et0[i]; a.tn += s.tmin[i]; a.tx += s.tmax[i]; a.days++;
  }
  const ny = years.size;
  return {
    rain: acc.map((a) => a.r / ny),
    et0: acc.map((a) => a.e / ny),
    tmin: acc.map((a) => a.tn / a.days),
    tmax: acc.map((a) => a.tx / a.days),
  };
}

/** Least-squares slope (per year) and Pearson r, ignoring nulls. */
export function trend(points: { x: number; y: number | null }[]): { slope: number; r: number; n: number } {
  const p = points.filter((q): q is { x: number; y: number } => q.y !== null);
  const n = p.length;
  if (n < 3) return { slope: 0, r: 0, n };
  const mx = p.reduce((a, q) => a + q.x, 0) / n;
  const my = p.reduce((a, q) => a + q.y, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const q of p) { sxy += (q.x - mx) * (q.y - my); sxx += (q.x - mx) ** 2; syy += (q.y - my) ** 2; }
  return { slope: sxx ? sxy / sxx : 0, r: sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0, n };
}

/**
 * Water Requirement Satisfaction Index (the FAO/FEWS NET crop-water index):
 * 100 × actual crop water use ÷ crop water demand over the growing window,
 * starting from the soil water already stored on the planting day.
 * < 50 is treated as crop failure, 80+ as a good season.
 */
export function wrsi(
  s: SiteSeries, et0: number[], bucket: number[], cap: number, plant: number, days: number,
): number {
  let w = plant > 0 ? bucket[plant - 1] : 0;
  let aetSum = 0, petSum = 0;
  for (let k = 0; k < days; k++) {
    const i = plant + k;
    if (i >= s.rain.length) return NaN;
    // simple crop coefficient curve: 0.4 early → 1.1 mid → 0.6 late
    const f = k / days;
    const kc = f < 0.2 ? 0.4 : f < 0.4 ? 0.4 + (f - 0.2) * 3.5 : f < 0.8 ? 1.1 : 1.1 - (f - 0.8) * 2.5;
    const pet = et0[i] * kc;
    const avail = w + s.rain[i];
    // full use while the root zone is over half full, proportionally less below
    const aet = Math.min(avail, pet * Math.min(1, avail / (0.5 * cap)));
    w = Math.max(0, Math.min(cap, avail - aet));
    aetSum += aet; petSum += pet;
  }
  return petSum ? (100 * aetSum) / petSum : 100;
}
