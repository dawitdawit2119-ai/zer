// Crop fit and rotation scoring. Deterministic: every number here comes from
// the NASA series and the crop table, so the AI layer can explain but never invent.
import {
  type SiteSeries, type SoilType, SOIL_CAPACITY, FROST_NIGHT_C,
  dayIndex, dateOf, et0Series, bucketSeries, onset, wrsi,
} from "./climate.ts";
import { type Crop, type Family, CROP, CROPS } from "./crops.ts";

export type FailReason = "noOnset" | "water" | "frost" | "heat";

export type CropFit = {
  cropId: string;
  altitudeOk: boolean;
  years: number;
  goodYears: number; // no failure of any kind
  fails: Record<FailReason, number>;
  medianWrsi: number;
  waterloggingRisk: boolean; // black soil + sensitive crop in the field during Jul–Aug
  reliability: number; // goodYears / years, 0 when altitude is wrong
};

const FROST_LIMIT: Record<number, number> = { 1: 1, 2: 2, 3: 4, 4: 8, 5: Infinity };

export function cropFit(s: SiteSeries, soil: SoilType, elevation: number, crop: Crop): CropFit {
  const cap = SOIL_CAPACITY[soil];
  const et0 = et0Series(s);
  const bucket = bucketSeries(s, et0, cap);
  const first = dateOf(s.start, 0).getUTCFullYear();
  const last = dateOf(s.start, s.rain.length - 1).getUTCFullYear();
  const fails: Record<FailReason, number> = { noOnset: 0, water: 0, frost: 0, heat: 0 };
  const wr: number[] = [];
  let years = 0, good = 0;
  for (let y = first; y <= last; y++) {
    let plant: number | null;
    if (crop.waterSource === "residual") {
      plant = dayIndex(s.start, y, 9, 1); // sown as Kiremt ends, on stored soil water
    } else {
      plant = onset(s, dayIndex(s.start, y, 6, 1), dayIndex(s.start, y, 8, 31));
    }
    if (plant !== null && plant + crop.cycleDays >= s.rain.length) continue; // harvest past the data
    years++;
    if (plant === null) { fails.noOnset++; continue; }
    let failed = false;
    const w = wrsi(s, et0, bucket, cap, plant, crop.cycleDays);
    wr.push(w);
    if (w < 50) { fails.water++; failed = true; }
    const f0 = plant + Math.round(crop.cycleDays * 0.4);
    const f1 = plant + Math.round(crop.cycleDays * 0.7);
    let frost = 0, heat = 0;
    for (let i = f0; i <= f1; i++) {
      if (s.tmin[i] <= FROST_NIGHT_C) frost++;
      if (s.tmax[i] >= crop.heatMaxC) heat++;
    }
    if (frost >= FROST_LIMIT[crop.frostTolerance]) { fails.frost++; failed = true; }
    if (heat >= 3) { fails.heat++; failed = true; }
    if (!failed) good++;
  }
  wr.sort((a, b) => a - b);
  const altitudeOk = elevation >= crop.altitude[0] && elevation <= crop.altitude[1];
  return {
    cropId: crop.id,
    altitudeOk,
    years,
    goodYears: good,
    fails,
    medianWrsi: wr.length ? wr[Math.floor(wr.length / 2)] : 0,
    waterloggingRisk: soil === "black" && crop.waterSource === "rain" && crop.waterloggingTolerance <= 2,
    reliability: altitudeOk && years ? good / years : 0,
  };
}

export type Priorities = {
  food: number; income: number; soil: number; water: number; cost: number; forage: number; // 0–3
};
export const DEFAULT_PRIORITIES: Priorities = { food: 3, income: 2, soil: 2, water: 2, cost: 2, forage: 1 };

export type Scores = {
  reliability: number; // crops survive this place's rain, frost and heat
  soil: number; // nitrogen, diversity, roots, no repeats
  pestBreak: number; // share of seasons that change crop family
  fertilizerSaving: number; // cereals that follow a legume
  erosion: number; // ground cover
  food: number; income: number; forage: number;
  waterUse: number; // lower seasonal water need scores higher
};
export type Scored = { rotation: string[]; scores: Scores; overall: number; fits: CropFit[] };

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const pct = (x: number) => Math.round(Math.max(0, Math.min(100, x)));
const isCereal = (f: Family) => f !== "legume";
/** How strongly each cereal responds to nitrogen (legumes need none). */
const N_DEMAND: Record<string, number> = { wheat: 3, maize: 3, barley: 2, teff: 1, sorghum: 1 };

/** How much erosion protection should count, from the farmer's field slope. */
export type FieldSlope = "flat" | "gentle" | "steep";
export const SLOPE_EROSION_WEIGHT: Record<FieldSlope, number> = { flat: 0, gentle: 1, steep: 3 };

export function scoreRotation(rotation: string[], fits: Record<string, CropFit>, pri: Priorities, slope: FieldSlope = "flat"): Scored {
  const crops = rotation.map((id) => CROP[id]);
  const fs = rotation.map((id) => fits[id]);
  const n = crops.length;
  const rel = fs.map((f) => f.reliability);
  // a season "follows" the previous one, wrapping year 3 → year 1 because rotations repeat
  const prev = (i: number) => crops[(i - 1 + n) % n];
  // nitrogen saved counts most where a hungry cereal (wheat, maize) follows a legume
  let familyChanges = 0, nSaved = 0, nDemand = 0, repeats = 0;
  for (let i = 0; i < n; i++) {
    if (prev(i).family !== crops[i].family) familyChanges++; else repeats++;
    const demand = N_DEMAND[crops[i].id] ?? 0;
    nDemand += demand;
    if (prev(i).fixesNitrogen) nSaved += demand;
  }
  const legumeShare = crops.filter((c) => c.fixesNitrogen).length / n;
  const families = new Set(crops.map((c) => c.family)).size;
  const deep = crops.some((c) => c.deepRoots) ? 1 : 0;

  const scores: Scores = {
    reliability: pct(avg(rel) * 100),
    soil: pct(25 + 45 * legumeShare + 15 * ((families - 1) / (n - 1)) + 10 * deep - 12 * repeats),
    pestBreak: pct((familyChanges / n) * 100),
    fertilizerSaving: nDemand ? pct((nSaved / nDemand) * 100) : 100,
    erosion: pct(avg(crops.map((c) => c.soilCover)) * 20),
    // a crop that fails in a season gives no food, money or feed that season
    food: pct(avg(crops.map((c, i) => c.food * 20 * rel[i]))),
    income: pct(avg(crops.map((c, i) => c.market * 20 * rel[i]))),
    forage: pct(avg(crops.map((c, i) => c.forage * 20 * rel[i]))),
    waterUse: pct(100 - (avg(crops.map((c) => (c.waterNeedMm[0] + c.waterNeedMm[1]) / 2)) - 250) / 5),
  };
  const weights: [number, number][] = [
    [scores.reliability, 3], // always matters: a failed crop helps nobody
    [scores.food, pri.food],
    [scores.income, pri.income],
    [(scores.soil + scores.pestBreak + scores.erosion) / 3, pri.soil],
    [scores.waterUse, pri.water],
    [scores.fertilizerSaving, pri.cost],
    [scores.forage, pri.forage],
    [scores.erosion, SLOPE_EROSION_WEIGHT[slope]], // on a steep field, keeping soil in place matters a lot
  ];
  const wsum = weights.reduce((a, [, w]) => a + w, 0);
  const overall = pct(weights.reduce((a, [v, w]) => a + v * w, 0) / Math.max(1, wsum));
  return { rotation, scores, overall, fits: fs };
}

/** Same rotation if one is a cyclic shift of the other (teff-wheat-faba ≡ wheat-faba-teff). */
export function sameRotation(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.some((_, k) => a.every((_, i) => a[(i + k) % a.length] === b[i]));
}

/** Current rotation plus the two best clearly different alternatives. */
export function suggest(
  current: string[], fits: Record<string, CropFit>, pri: Priorities, slope: FieldSlope = "flat",
): { current: Scored; options: Scored[] } {
  const usable = CROPS.filter((c) => fits[c.id]?.altitudeOk && fits[c.id].reliability >= 0.5).map((c) => c.id);
  const build = (strict: boolean) => {
    const out: Scored[] = [];
    for (const a of usable) for (const b of usable) for (const c of usable) {
      const r = [a, b, c];
      // good practice: never the same crop family two seasons in a row (incl. year 3 → year 1),
      // and at least one cereal so the family still harvests a staple
      if (strict ? !changesFamilyEverySeason(r) : !changesCropEverySeason(r)) continue;
      if (!r.some((id) => isCereal(CROP[id].family))) continue;
      if (out.some((x) => sameRotation(x.rotation, r))) continue;
      out.push(scoreRotation(r, fits, pri, slope));
    }
    return out;
  };
  let all = build(true);
  if (all.length < 3) all = build(false); // very few crops fit here: relax the family rule
  all.sort((x, y) => y.overall - x.overall);
  const options: Scored[] = [];
  for (const cand of all) {
    if (sameRotation(cand.rotation, current)) continue;
    // the second option must differ from the first in at least two crops
    if (options.some((o) => overlap(o.rotation, cand.rotation) > 1)) continue;
    options.push(cand);
    if (options.length === 2) break;
  }
  // few crops grow here (e.g. high Bale): accept a second option that shares more crops
  for (const cand of all) {
    if (options.length >= 2) break;
    if (sameRotation(cand.rotation, current) || options.some((o) => sameRotation(o.rotation, cand.rotation))) continue;
    options.push(cand);
  }
  return { current: scoreRotation(current, fits, pri, slope), options };
}

function changesFamilyEverySeason(r: string[]): boolean {
  return r.every((id, i) => CROP[id].family !== CROP[r[(i + 1) % r.length]].family);
}

/** Relaxed rule: no crop twice in a row, and no legume after a legume
 *  (faba bean and field pea share root rots and ascochyta blight). */
function changesCropEverySeason(r: string[]): boolean {
  return r.every((id, i) => {
    const next = r[(i + 1) % r.length];
    return id !== next && !(CROP[id].fixesNitrogen && CROP[next].fixesNitrogen);
  });
}

function overlap(a: string[], b: string[]): number {
  const left = [...b];
  let n = 0;
  for (const x of a) { const k = left.indexOf(x); if (k >= 0) { n++; left.splice(k, 1); } }
  return n;
}
