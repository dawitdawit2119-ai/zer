// Crop timing, per-year crop outcomes and rotation scoring. Deterministic:
// every number comes from the NASA series and the crop table, so the AI layer
// can explain but never invent.
import type { FailReason, FieldSlope, Outcome, Priorities, Range, ScoreKey, SeasonOutcome, SoilType } from "./contracts.ts";
import type { L } from "./i18n.ts";
import { type Prepared, type Plan, storedWater, range, mean, AWC_PER_M, FROST_NIGHT_C, doyIn } from "./climate.ts";
import { type Crop, CROP, CROPS, localCrop } from "./crops.ts";

// ---------------------------------------------------------------- per-year crop model
export type YearEval = {
  year: number; outcome: Outcome; reason?: FailReason; wrsi: number;
  plantDoy: number | null; days: number; need: number; // crop water demand over the cycle, mm
};
export type CropEval = {
  crop: Crop;
  slot: string; slotName: L;
  years: YearEval[]; byYear: Map<number, YearEval>;
  good: number; weak: number; failed: number;
  fails: Record<FailReason, number>;
  medianWrsi: number;
  reliability: number; // 0–1: mean yield factor (good 1, weak 0.6, failed 0)
  activeMean: number | null; // mean temperature of active growing days
  suitable: boolean; why?: L; nearLimit: boolean;
  plantingDoy: number | null; cycleDays: number; need: number;
  waterloggingRisk: boolean;
};

export const OUTCOME_VALUE: Record<Outcome, number> = { good: 1, weak: 0.6, failed: 0 };
/** Nights ≤ 2 °C at flowering a crop tolerates, by frost-tolerance rating. */
const FROST_LIMIT = [1, 1, 2, 4, 8, Infinity];

type Run = {
  outcome: Outcome; reason?: FailReason; wrsi: number; days: number; need: number;
  act: number; actN: number;
} | null; // null = harvest falls beyond the data

/**
 * One crop, one sowing: thermal time drives development (degree-days above
 * tBase, capped at tOptHi and at a maximum daily rate so a cycle is never
 * shorter than 65% of the reference); a FAO/FEWS NET style water balance gives
 * WRSI; frost and heat are checked at flowering (50–75% of thermal time).
 */
function runCrop(p: Prepared, b: number[], cap: number, c: Crop, plant: number, maxDays: number, irrigated: boolean, holdUntil = -1): Run {
  const G = c.cycleDays * (c.tRef - c.tBase);
  const maxRate = (c.tRef - c.tBase) / 0.65;
  let w = plant > 0 ? b[plant - 1] : 0;
  let gdd = 0, aetSum = 0, petSum = 0, frostN = 0, heatN = 0, severeN = 0, act = 0, actN = 0;
  let done = false, kill: FailReason | null = null, k = 0;
  for (; k < maxDays; k++) {
    const i = plant + k;
    if (i >= p.n) return null;
    const t = p.tmean[i];
    gdd += Math.max(0, Math.min(Math.min(t, c.tOptHi) - c.tBase, maxRate));
    // autumn-sown crops stay at the leafy stage until midwinter (vernalisation, short days)
    if (i < holdUntil) gdd = Math.min(gdd, 0.3 * G);
    const f = gdd / G;
    if (t > c.tBase) { act += t; actN++; }
    // crop coefficient by development stage (thermal time, not calendar): 0.4 early → 1.1 mid → 0.6 at harvest;
    // a dormant overwintering crop stays at the small early value
    const kc = i < holdUntil || f < 0.15 ? 0.4 : f < 0.4 ? 0.4 + (f - 0.15) * 2.8 : f < 0.8 ? 1.1 : Math.max(0.6, 1.1 - (f - 0.8) * 2.5);
    const pet = p.et0[i] * kc;
    const avail = w + p.rain[i];
    // full use while the root zone is over half full, proportionally less below
    const aet = Math.min(avail, pet * Math.min(1, avail / (0.5 * cap)));
    w = Math.max(0, Math.min(cap, avail - aet));
    aetSum += aet; petSum += pet;
    if (p.tmin[i] <= c.killC) {
      if (f >= 0.9) { done = true; break; } // nearly ripe: harvest early
      kill = f < 0.75 ? "frost" : "season"; // late frost before grain fill = season too short
      break;
    }
    if (f >= 0.5 && f <= 0.75) {
      // tender crops are hurt by ground frost (2 m air ≤ 2 °C); hardy ones only by air frost (≤ 0 °C)
      if (p.tmin[i] <= (c.frostTolerance <= 2 ? FROST_NIGHT_C : 0)) frostN++;
      if (p.tmax[i] >= c.heatMaxC) heatN++;
      if (p.tmax[i] >= c.heatMaxC + 3) severeN++;
    }
    if (f >= 1) { done = true; break; }
  }
  const wrsi = irrigated ? 100 : petSum ? (100 * aetSum) / petSum : 100;
  const days = k + 1;
  let outcome: Outcome = "good", reason: FailReason | undefined;
  const lim = FROST_LIMIT[c.frostTolerance];
  // a well-watered crop cools its leaves by transpiring, so flowering heat bites mainly when water is short
  const cooled = wrsi >= 80; // the same line FEWS NET uses for an unstressed season
  if (kill) { outcome = "failed"; reason = kill; }
  else if (!done) { outcome = "failed"; reason = "season"; }
  else if (severeN >= 5 && !cooled) { outcome = "failed"; reason = "heat"; } // ≥5 scorching days (threshold +3 °C) at flowering
  else if (frostN >= lim) { outcome = "failed"; reason = "frost"; }
  else if (!irrigated && wrsi < c.waterFail) { outcome = "failed"; reason = "water"; }
  else if (!irrigated && wrsi < c.waterGood) { outcome = "weak"; reason = "water"; }
  else if ((heatN >= 3 && !cooled) || severeN >= 5) { outcome = "weak"; reason = "heat"; }
  else if (Number.isFinite(lim) && frostN >= Math.max(1, lim / 2)) { outcome = "weak"; reason = "frost"; }
  return { outcome, reason, wrsi, days, need: petSum, act, actN };
}

type Slot = { key: string; name: L; plan: (y: number) => { plant: number | null; maxDays: number; hold?: number } | undefined };

const SLOT_NAMES = {
  residual: { en: "end of the rains (stored soil water)", am: "የዝናብ መጨረሻ (በአፈር የቀረ እርጥበት)" },
  spring: { en: "spring, after the last frost", am: "በጸደይ፣ ከመጨረሻው ውርጭ በኋላ" },
  autumn: { en: "autumn, overwintering", am: "በበልግ ተዘርቶ ክረምቱን የሚያሳልፍ" },
};

/** The sowing options open to a crop at this place. */
export function slotsFor(p: Prepared, plan: Plan, c: Crop, irrigated: boolean): Slot[] {
  const out: Slot[] = [];
  const longMax = Math.round(c.cycleDays * 1.7);
  if (plan.rainLimited) {
    const main = plan.seasons[0];
    if (c.waterSource === "rain") {
      for (const s of plan.seasons) {
        const by = new Map(s.years.map((x) => [x.year, x]));
        out.push({
          key: s.def.key, name: { en: `${s.def.name.en} (at the rain onset)`, am: `${s.def.name.am} (ዝናቡ ሲጀምር)` },
          plan: (y) => {
            const sy = by.get(y);
            if (!sy) return undefined;
            // with irrigation the farmer can sow on time even when the rains fail
            const plant = sy.onset ?? (irrigated ? p.jan1(y) + s.def.searchFrom + 14 : null);
            return { plant, maxDays: longMax };
          },
        });
      }
    } else {
      // residual-moisture crops: sown ~30 days before the main season ends (Ethiopia: 1 September)
      const by = new Map(main.years.map((x) => [x.year, x]));
      out.push({
        key: "residual", name: SLOT_NAMES.residual,
        plan: (y) => (by.has(y) ? { plant: p.jan1(y) + main.def.endDoy - 30, maxDays: longMax } : undefined),
      });
    }
  }
  if (plan.temperate) {
    const sensitive = c.killC > -5;
    out.push({
      key: "spring", name: SLOT_NAMES.spring,
      plan: (y) => {
        const f = plan.frost.get(y);
        if (!f) return undefined;
        // sow when the week is warm enough for this crop and (for tender crops) the last frost is past
        for (let i = f.springFrom; i <= f.springTo; i++) {
          if (sensitive && f.lastSpringFrost !== null && i <= f.lastSpringFrost) continue;
          if (p.run7[i] >= (sensitive ? c.tBase + 4 : Math.max(c.tBase + 5, 7))) return { plant: i, maxDays: longMax };
        }
        return { plant: null, maxDays: longMax };
      },
    });
    if (c.winterHardy) {
      out.push({
        key: "autumn", name: SLOT_NAMES.autumn,
        plan: (y) => {
          const f = plan.frost.get(y);
          if (!f) return undefined;
          // sow as the autumn cools (to 15 °C, or 6 °C above the coldest month where winters are mild); the crop
          // overwinters and resumes development once the spring week reaches 10 °C (vernalisation + day length)
          let hold = f.autumnTo;
          while (hold < Math.min(p.n - 1, f.autumnTo + 150) && p.run7[hold] < 10) hold++;
          for (let i = f.springTo; i <= f.autumnTo; i++) if (p.run7[i] <= plan.autumnSowC) return { plant: i, maxDays: 330, hold };
          return undefined; // never cools: no autumn sowing here
        },
      });
    }
  }
  return out;
}

export function evalSlot(p: Prepared, b: number[], cap: number, c: Crop, slot: Slot, irrigated: boolean) {
  const years: YearEval[] = [];
  let act = 0, actN = 0;
  for (let y = p.firstYear; y <= p.lastYear; y++) {
    const pl = slot.plan(y);
    if (!pl) continue;
    if (pl.plant === null) {
      const noStart = slot.key !== "spring";
      years.push({ year: y, outcome: "failed", reason: noStart ? "noRain" : "season", wrsi: 0, plantDoy: null, days: 0, need: 0 });
      continue;
    }
    if (pl.plant < 0) continue;
    const r = runCrop(p, b, cap, c, pl.plant, pl.maxDays, irrigated, pl.hold);
    if (!r) continue;
    act += r.act; actN += r.actN;
    years.push({ year: y, outcome: r.outcome, reason: r.reason, wrsi: r.wrsi, plantDoy: doyIn(p, pl.plant, y), days: r.days, need: r.need });
  }
  const score = years.length ? mean(years.map((e) => OUTCOME_VALUE[e.outcome])) : 0;
  return { years, score, activeMean: actN ? act / actN : null };
}

const median = (xs: number[]) => {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

export function evaluateCrop(p: Prepared, plan: Plan, soil: SoilType, irrigated: boolean, c: Crop): CropEval {
  // plant-available water = soil water per metre × this crop's rooting depth
  const cap = Math.round(AWC_PER_M[soil] * c.rootDepth);
  const b = storedWater(p, cap);
  const slots = slotsFor(p, plan, c, irrigated);
  let best: (ReturnType<typeof evalSlot> & { slot: Slot }) | null = null;
  for (const s of slots) {
    const r = { ...evalSlot(p, b, cap, c, s, irrigated), slot: s };
    // farmers keep the main rainy season unless another sowing time is clearly better
    // when outcomes tie (e.g. both fail without irrigation), prefer the sowing time whose temperatures suit the crop
    const fits = (x: { activeMean: number | null }) => (x.activeMean !== null && x.activeMean >= c.coolC && x.activeMean <= c.hotC ? 0.05 : 0);
    const margin = plan.rainLimited && best?.slot === slots[0] ? 0.1 : 0.001;
    if (!best || r.score + fits(r) > best.score + fits(best) + margin || (best.years.length === 0 && r.years.length)) best = r;
  }
  const years = best?.years ?? [];
  const fails: Record<FailReason, number> = { noRain: 0, water: 0, frost: 0, heat: 0, season: 0 };
  let good = 0, weak = 0, failed = 0;
  for (const e of years) {
    if (e.outcome === "good") good++;
    else if (e.outcome === "weak") weak++;
    else { failed++; if (e.reason) fails[e.reason]++; }
  }
  const reliability = years.length ? (good + 0.6 * weak) / years.length : 0;
  const planted = years.filter((e) => e.plantDoy !== null);
  const activeMean = best?.activeMean ?? null;
  const medianWrsi = median(planted.map((e) => e.wrsi));
  const N = years.length;
  // ---- why a crop does not fit here (in order of what matters most)
  let why: L | undefined;
  const t1 = activeMean === null ? "–" : activeMean.toFixed(1);
  if (activeMean !== null && activeMean < c.coolC)
    why = { en: `Too cold: growing days here average ${t1} °C; ${c.name.en} needs about ${c.coolC} °C or more.`, am: `በጣም ቀዝቃዛ፡ እዚህ የእድገት ቀናት አማካይ ${t1} °ሴ ነው፤ ${c.name.am} ቢያንስ ${c.coolC} °ሴ ገደማ ይፈልጋል።` };
  else if (activeMean !== null && activeMean > c.hotC)
    why = { en: `Too hot: growing days here average ${t1} °C; ${c.name.en} does best below ${c.hotC} °C.`, am: `በጣም ሞቃት፡ እዚህ የእድገት ቀናት አማካይ ${t1} °ሴ ነው፤ ${c.name.am} ከ${c.hotC} °ሴ በታች ይሻለዋል።` };
  else if (c.needsFlooding && !irrigated && medianWrsi < c.waterGood)
    why = { en: `${c.name.en} needs flooded fields or irrigation; the rain here is not enough on its own.`, am: `${c.name.am} የሚጥለቀለቅ ማሳ ወይም መስኖ ይፈልጋል፤ የዚህ አካባቢ ዝናብ ብቻውን አይበቃም።` };
  else if (reliability < 0.5 || good < 0.25 * N || !N) { // must be good in at least a quarter of years, not just survive
    const top = (Object.entries(fails) as [FailReason, number][]).sort((a, b) => b[1] - a[1])[0];
    const R: Record<FailReason, L> = {
      noRain: { en: "the rains did not start", am: "ዝናቡ አልጀመረም" },
      water: { en: "not enough water", am: "በቂ ውሃ አልነበረም" },
      frost: { en: "frost", am: "ውርጭ" },
      heat: { en: "heat at flowering", am: "በአበባ ጊዜ ሙቀት" },
      season: { en: "the season was too short or too cold to ripen", am: "ወቅቱ ለመድረስ በጣም አጭር ወይም ቀዝቃዛ ነበር" },
    };
    why = N
      ? { en: `Failed or weak too often: did well in ${good} of ${N} years; main problem: ${R[top[0]].en}.`, am: `በተደጋጋሚ ወድቋል ወይም ደክሟል፡ ከ${N} ዓመታት በ${good}ዱ ብቻ ጥሩ ነበር፤ ዋናው ችግር፡ ${R[top[0]].am}።` }
      : { en: "No sowing time fits this place's seasons.", am: "ከዚህ አካባቢ ወቅቶች ጋር የሚስማማ የመዝሪያ ጊዜ የለም።" };
  }
  const nearLimit = activeMean !== null && (activeMean - c.coolC < 1.5 || c.hotC - activeMean < 1.5);
  return {
    crop: c, slot: best?.slot.key ?? "none", slotName: best?.slot.name ?? { en: "none", am: "የለም" },
    years, byYear: new Map(years.map((e) => [e.year, e])),
    good, weak, failed, fails, medianWrsi, reliability, activeMean,
    suitable: !why, why, nearLimit,
    plantingDoy: planted.length ? Math.round(median(planted.map((e) => e.plantDoy as number))) : null,
    cycleDays: Math.round(median(planted.map((e) => e.days))) || c.cycleDays,
    need: median(planted.map((e) => e.need)) || (c.waterNeedMm[0] + c.waterNeedMm[1]) / 2,
    waterloggingRisk: soil === "clay" && c.waterSource === "rain" && c.waterloggingTolerance <= 2,
  };
}

export function evaluateAll(p: Prepared, plan: Plan, soil: SoilType, irrigated: boolean, countryCode = ""): Record<string, CropEval> {
  return Object.fromEntries(CROPS.map((c) => [c.id, evaluateCrop(p, plan, soil, irrigated, localCrop(c, countryCode))]));
}

// ---------------------------------------------------------------- rotation scores
export type Scores = Record<ScoreKey, number>;
export type Scored = {
  rotation: string[]; scores: Scores; overall: number; ranges: Partial<Record<ScoreKey, Range>>;
  evals: CropEval[];
};

export const SLOPE_EROSION_WEIGHT: Record<FieldSlope, number> = { flat: 0, gentle: 1, steep: 3 };
const pct = (x: number) => Math.round(Math.max(0, Math.min(100, x)));
const waterScore = (need: number) => 100 - (need - 250) / 6; // ~250 mm → 100, ~850 mm → 0

export function scoreRotation(
  rotation: string[], evals: Record<string, CropEval>, pri: Priorities, slope: FieldSlope, cover: boolean,
): Scored {
  const es = rotation.map((id) => evals[id]);
  const crops = es.map((e) => e.crop); // with local food/market ratings
  const n = crops.length;
  const rel = es.map((e) => e.reliability);
  // each season follows the previous one, wrapping the last year to the first because rotations repeat
  const prev = (i: number) => crops[(i - 1 + n) % n];
  let familyChanges = 0, nSaved = 0, nDemand = 0, repeats = 0;
  for (let i = 0; i < n; i++) {
    if (n > 1 && prev(i).family !== crops[i].family) familyChanges++;
    else if (n > 1) repeats++;
    nDemand += crops[i].nDemand;
    // nitrogen saved counts most where a hungry cereal (wheat, maize) follows a legume
    if (n > 1 && prev(i).fixesNitrogen) nSaved += crops[i].nDemand;
  }
  if (n === 1) repeats = 1;
  const legumeShare = crops.filter((c) => c.fixesNitrogen).length / n;
  const families = new Set(crops.map((c) => c.family)).size;
  const deep = crops.some((c) => c.deepRoots) ? 1 : 0;
  const coverOn = cover ? 1 : 0;

  const scores: Scores = {
    reliability: pct(mean(rel) * 100),
    soil: pct(25 + 45 * legumeShare + (n > 1 ? 15 * ((families - 1) / (n - 1)) : 0) + 10 * deep - 12 * repeats + 10 * coverOn),
    pests: pct((n > 1 ? (familyChanges / n) * 100 : 0) + 8 * coverOn),
    fertilizer: nDemand ? pct((nSaved / nDemand) * 100 + 5 * coverOn) : 100,
    erosion: pct(mean(crops.map((c) => c.soilCover)) * 20 + 15 * coverOn),
    // a crop that fails gives no food, money or feed that season
    food: pct(mean(crops.map((c, i) => c.food * 20 * rel[i]))),
    income: pct(mean(crops.map((c, i) => c.market * 20 * rel[i]))),
    forage: pct(mean(crops.map((c, i) => c.forage * 20 * rel[i])) + 5 * coverOn),
    // irrigated or not, a thirsty rotation costs water; a cover crop uses some soil water too
    water: pct(waterScore(mean(es.map((e) => e.need))) - 8 * coverOn),
  };

  // ---- how the scores swing between bad and good years (same weather year hits every crop)
  const yrs = es[0].years.map((e) => e.year).filter((y) => es.every((e) => e.byYear.has(y)));
  const perYear = { reliability: [] as number[], food: [] as number[], income: [] as number[], water: [] as number[], forage: [] as number[] };
  for (const y of yrs) {
    const v = es.map((e) => OUTCOME_VALUE[e.byYear.get(y)!.outcome]);
    perYear.reliability.push(mean(v) * 100);
    perYear.food.push(mean(crops.map((c, i) => c.food * 20 * v[i])));
    perYear.income.push(mean(crops.map((c, i) => c.market * 20 * v[i])));
    perYear.forage.push(mean(crops.map((c, i) => c.forage * 20 * v[i])));
    perYear.water.push(Math.max(0, Math.min(100, waterScore(mean(es.map((e) => e.byYear.get(y)!.need || e.need))) - 8 * coverOn)));
  }
  const ranges: Partial<Record<ScoreKey, Range>> = {};
  if (yrs.length) for (const k of Object.keys(perYear) as (keyof typeof perYear)[]) ranges[k] = range(perYear[k]);

  const weights: [number, number][] = [
    [scores.reliability, 3], // always matters: a failed crop helps nobody
    [scores.food, pri.food],
    [scores.income, pri.income],
    [(scores.soil + scores.pests + scores.erosion) / 3, pri.soil],
    [scores.water, pri.water],
    [scores.fertilizer, pri.cost],
    [scores.forage, pri.forage],
    [scores.erosion, SLOPE_EROSION_WEIGHT[slope]], // on a steep field, keeping soil in place matters a lot
  ];
  const wsum = weights.reduce((a, [, w]) => a + w, 0);
  const overall = pct(weights.reduce((a, [v, w]) => a + v * w, 0) / Math.max(1, wsum));
  return { rotation, scores, overall, ranges, evals: es };
}

/** Same rotation if one is a cyclic shift of the other (teff-wheat-faba ≡ wheat-faba-teff). */
export function sameRotation(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.some((_, k) => a.every((_, i) => a[(i + k) % a.length] === b[i]));
}
function overlap(a: string[], b: string[]): number {
  const left = [...b];
  let n = 0;
  for (const x of a) { const k = left.indexOf(x); if (k >= 0) { n++; left.splice(k, 1); } }
  return n;
}
const changesFamilyEverySeason = (r: string[]) => r.every((id, i) => CROP[id].family !== CROP[r[(i + 1) % r.length]].family);
/** Relaxed rule: no crop twice in a row, and never a legume after a legume (shared root rots, blights). */
const changesCropEverySeason = (r: string[]) => r.every((id, i) => {
  const next = r[(i + 1) % r.length];
  return id !== next && !(CROP[id].fixesNitrogen && CROP[next].fixesNitrogen);
});

/** Show a rotation starting from its legume ("faba → wheat → teff"): the order farmers read it in. */
function legumeFirst(r: string[]): string[] {
  const k = r.findIndex((id, i) => CROP[id].fixesNitrogen && !CROP[r[(i - 1 + r.length) % r.length]].fixesNitrogen);
  return k <= 0 ? r : [...r.slice(k), ...r.slice(0, k)];
}

/** Pick the ~8 most promising crops before enumerating triples (8³ = 512 instead of 19³ ≈ 6,900). */
export function shortlist(evals: Record<string, CropEval>, pri: Priorities, onlySuitable: boolean): string[] {
  const pool = CROPS.map((c) => evals[c.id].crop).filter((c) => !onlySuitable || evals[c.id].suitable);
  const value = (c: Crop) => {
    const r = evals[c.id].reliability;
    return 3 * r + r * (pri.food * c.food + pri.income * c.market + pri.forage * c.forage) / 5
      + (c.fixesNitrogen ? (pri.soil + pri.cost) / 2 : 0) + pri.water * (1 - evals[c.id].need / 1000);
  };
  const ranked = pool.sort((a, b) => value(b) - value(a));
  // keep room for rotations: the best 3 staples and best 3 legumes (when they fit here), then the next best of anything
  const pick: Crop[] = [
    ...ranked.filter((c) => c.staple).slice(0, 3),
    ...ranked.filter((c) => c.fixesNitrogen).slice(0, 3),
  ];
  for (const c of ranked) if (pick.length < 8 && !pick.includes(c)) pick.push(c);
  return pick.map((c) => c.id);
}

/** Current rotation plus the two best clearly different alternatives. */
export function suggest(
  current: string[], evals: Record<string, CropEval>, pri: Priorities, slope: FieldSlope, cover: boolean,
): { current: Scored; options: Scored[] } {
  const build = (usable: string[], strict: boolean, needStaple: boolean) => {
    const out: Scored[] = [];
    for (const a of usable) for (const b of usable) for (const c of usable) {
      const r = [a, b, c];
      // good practice: never the same crop family two seasons in a row (incl. year 3 → year 1),
      // and at least one staple cereal or tuber so the family still harvests food
      if (strict ? !changesFamilyEverySeason(r) : !changesCropEverySeason(r)) continue;
      if (needStaple && !r.some((id) => CROP[id].staple)) continue;
      if (out.some((x) => sameRotation(x.rotation, r))) continue;
      out.push(scoreRotation(legumeFirst(r), evals, pri, slope, cover));
    }
    return out;
  };
  let all: Scored[] = [];
  for (const [onlySuitable, strict, needStaple] of [[true, true, true], [true, false, true], [false, true, true], [false, false, false]] as const) {
    all = build(shortlist(evals, pri, onlySuitable), strict, needStaple);
    // very few crops fit here: relax the family rule, then the suitability filter
    if (all.filter((s) => !sameRotation(s.rotation, current)).length >= 2) break;
  }
  all.sort((x, y) => y.overall - x.overall);
  const options: Scored[] = [];
  // the second option should differ from the first in at least two crops; where few crops fit,
  // accept more shared crops step by step (never the same rotation twice)
  for (const maxShared of [1, 2, 3]) {
    for (const cand of all) {
      if (options.length >= 2) break;
      if (sameRotation(cand.rotation, current) || options.some((o) => sameRotation(o.rotation, cand.rotation))) continue;
      if (options.some((o) => overlap(o.rotation, cand.rotation) > maxShared)) continue;
      options.push(cand);
    }
  }
  return { current: scoreRotation(current, evals, pri, slope, cover), options };
}

// ---------------------------------------------------------------- season replay
export function replay(rotation: string[], evals: Record<string, CropEval>, firstYear: number, lastYear: number) {
  const out: SeasonOutcome[] = [];
  for (let y = firstYear; y <= lastYear; y++) {
    const id = rotation[(((y - firstYear) % rotation.length) + rotation.length) % rotation.length];
    const e = evals[id]?.byYear.get(y);
    if (!e) continue;
    out.push({ year: y, cropId: id, outcome: e.outcome, ...(e.reason && e.outcome !== "good" ? { reason: e.reason } : {}), wrsi: Math.round(e.wrsi) });
  }
  let good = 0, weak = 0, failed = 0, run = 0, worstRun = 0;
  for (const o of out) {
    if (o.outcome === "good") { good++; run = 0; }
    else { if (o.outcome === "weak") weak++; else failed++; run++; worstRun = Math.max(worstRun, run); }
  }
  return { replay: out, replaySummary: { good, weak, failed, worstRun } };
}
