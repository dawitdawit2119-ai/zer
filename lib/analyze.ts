// The Zer engine: one pure function from (place, NASA data, farmer inputs) to
// everything the UI shows. Runs in the browser on every slider change, so the
// heavy parts are cached: the prepared series per (data, scenario), the season
// plan per country rule, crop outcomes per (soil, water). Changing priorities,
// slope, cover crop or the current rotation only re-scores ~500 rotations.
import type {
  Analysis, AnalysisInput, ClimateSummary, CropFitView, LocationData, Place, PlaceMetrics, Scenario, SIModel, SoilType, Strategy,
} from "./contracts.ts";
import type { L } from "./i18n.ts";
import {
  type Prepared, type Plan, prepare, detectPlan, yearClimate, seasonSummaries, climateTrends, erosionOf,
  satelliteVsModel, range, mean, meanOrNull, trend, SOIL_CAPACITY,
} from "./climate.ts";
import { CROP, CROPS } from "./crops.ts";
import { type CropEval, evaluateAll, evaluateCrop, suggest, replay } from "./rotation.ts";
import { explain, tradeoff, confidence } from "./explain.ts";
import { buildFacts } from "./facts.ts";
import { SI_FIT } from "./si-model.ts";

// ---------------------------------------------------------------- caches
type Entry = {
  p: Prepared;
  plans: Map<string, Plan>;
  evals: Map<string, Record<string, CropEval>>;
  climate: Map<string, ClimateSummary>;
};
const cache = new WeakMap<LocationData, Map<string, Entry>>();

function entry(data: LocationData, sc: Scenario): Entry {
  let byScenario = cache.get(data);
  if (!byScenario) { byScenario = new Map(); cache.set(data, byScenario); }
  const key = `${sc.rainFactor}|${sc.tempDelta}`;
  let e = byScenario.get(key);
  if (!e) {
    if (byScenario.size >= 8) byScenario.delete(byScenario.keys().next().value as string); // keep memory bounded while sliding
    e = { p: prepare(data, sc), plans: new Map(), evals: new Map(), climate: new Map() };
    byScenario.set(key, e);
  }
  return e;
}
function planOf(e: Entry, cc: string): Plan {
  const k = cc === "ET" ? "ET" : "*";
  let pl = e.plans.get(k);
  if (!pl) { pl = detectPlan(e.p, cc); e.plans.set(k, pl); }
  return pl;
}
function evalsOf(e: Entry, plan: Plan, cc: string, soil: SoilType, irrigated: boolean) {
  const k = `${cc}|${soil}|${irrigated}`;
  let ev = e.evals.get(k);
  if (!ev) { ev = evaluateAll(e.p, plan, soil, irrigated, cc); e.evals.set(k, ev); }
  return ev;
}

// ---------------------------------------------------------------- climate summary
function climateOf(e: Entry, plan: Plan, data: LocationData, cc: string, soil: SoilType): ClimateSummary {
  const k = `${cc === "ET" ? "ET" : "*"}|${soil}`;
  const hit = e.climate.get(k);
  if (hit) return hit;
  const p = e.p;
  const yc = yearClimate(p, plan, SOIL_CAPACITY[soil]);
  const heavy = mean(yc.map((y) => y.heavyRainDays));
  const cs: ClimateSummary = {
    kind: plan.kind,
    seasons: seasonSummaries(p, plan),
    monthly: {
      rain: p.monthly.rain.map((x) => Math.round(x)),
      et0: p.monthly.et0.map((x) => Math.round(x)),
      tmin: p.monthly.tmin.map((x) => Math.round(x * 10) / 10),
      tmax: p.monthly.tmax.map((x) => Math.round(x * 10) / 10),
    },
    perYear: {
      frostNights: range(yc.map((y) => y.frostNights)),
      hotDays: range(yc.map((y) => y.hotDays)),
      heavyRainDays: range(yc.map((y) => y.heavyRainDays)),
      growingDays: range(yc.map((y) => y.growingDays)),
    },
    trends: climateTrends(p, plan, yc, cc === "ET"),
    erosion: erosionOf(data.terrain, heavy),
    satelliteVsModel: satelliteVsModel(data, plan, cc === "ET"),
  };
  e.climate.set(k, cs);
  return cs;
}

// ---------------------------------------------------------------- SI model
const SI_NAME: L = { en: "Season-to-greenness model", am: "የወቅት–ልምላሜ ሞዴል" };
const SI_TARGET: L = { en: "peak crop greenness (NASA MODIS NDVI) compared with the place's usual peak", am: "የሰብል ከፍተኛ ልምላሜ (NASA MODIS NDVI) ከቦታው የተለመደ ጫፍ ጋር ሲነጻጸር" };

export function siModel(place: Place): SIModel {
  const f = SI_FIT;
  if (!f || f.n < 15) {
    return {
      name: SI_NAME, target: SI_TARGET,
      method: { en: "Linear regression (not fitted: too little satellite greenness data yet)", am: "መስመራዊ ሪግሬሽን (አልተሰላም፡ በቂ የሳተላይት ልምላሜ መረጃ የለም)" },
      r2: 0, n: f?.n ?? 0, rmse: 0, drivers: [], points: [],
      note: { en: "Too few site-seasons with MODIS greenness to fit an honest model; no prediction is shown.", am: "ታማኝ ሞዴል ለመገንባት በቂ የMODIS ልምላሜ ያላቸው ወቅቶች የሉም፤ ምንም ትንበያ አይታይም።" },
    };
  }
  const inTraining = f.sites.includes(place.id);
  const loo = f.looR2 === null ? null : Math.round(f.looR2 * 100) / 100;
  const strength: L = f.r2 < 0.2
    ? { en: "weak", am: "ደካማ" } : f.r2 < 0.5 ? { en: "modest", am: "መጠነኛ" } : { en: "fairly strong", am: "በአንጻራዊ ጠንካራ" };
  const looText: L = loo === null
    ? { en: "", am: "" }
    : loo <= 0
      ? { en: ` Tested on a place it had not seen (leave-one-place-out), it predicts no better than the average (r² = ${loo}), so treat it as a description of the past, not a forecast.`, am: ` ያላየውን ቦታ ሲሞከር (አንዱን ቦታ ትቶ) ከአማካይ የተሻለ አይተነብይም (r² = ${loo})፤ ስለዚህ ያለፈውን እንደሚገልጽ እንጂ እንደ ትንበያ አይውሰዱት።` }
      : { en: ` Tested on a place it had not seen (leave-one-place-out) it keeps r² = ${loo}.`, am: ` ያላየውን ቦታ ሲሞከር (አንዱን ቦታ ትቶ) r² = ${loo} ይይዛል።` };
  const where: L = inTraining
    ? { en: "This place is part of the training data.", am: "ይህ ቦታ በስልጠናው መረጃ ውስጥ አለ።" }
    : { en: "This place is not in the training data, so the model may not apply here.", am: "ይህ ቦታ በስልጠናው መረጃ ውስጥ የለም፤ ስለዚህ ሞዴሉ እዚህ ላይሠራ ይችላል።" };
  return {
    name: SI_NAME, target: SI_TARGET,
    method: {
      en: `Linear regression (ordinary least squares, standardised) on ${f.n} site-seasons from ${f.sites.length} places: each year's main-season climate vs that place's own average`,
      am: `መስመራዊ ሪግሬሽን (ordinary least squares፣ ደረጃውን የጠበቀ) በ${f.sites.length} ቦታዎች ${f.n} ወቅቶች ላይ፡ የእያንዳንዱ ዓመት ዋና ወቅት የአየር ሁኔታ ከቦታው አማካይ ጋር`,
    },
    r2: f.r2, n: f.n, rmse: f.rmse,
    drivers: f.features.map((x, i) => ({ label: x.label, weight: Math.round(f.coef[i] * 100) / 100 })),
    points: f.points.map((q) => ({ label: q.label, actual: q.actual, predicted: q.predicted, local: q.site === place.id })),
    note: {
      en: `A small, ${strength.en} model (r² = ${f.r2}): season climate explains only part of why fields are greener in some years — seeds, fertilizer, pests and the mix of crops in a 250 m pixel matter too.${looText.en} ${where.en}`,
      am: `ትንሽና ${strength.am} ሞዴል (r² = ${f.r2})፡ የወቅቱ የአየር ሁኔታ ማሳዎች በአንዳንድ ዓመታት ለምን የበለጠ እንደሚለመልሙ በከፊል ብቻ ያብራራል — ዘር፣ ማዳበሪያ፣ ተባይና በ250 ሜ ፒክሰል ውስጥ ያሉ የሰብሎች ድብልቅም ይወስናሉ።${looText.am} ${where.am}`,
    },
  };
}

// ---------------------------------------------------------------- analyze
const TITLES: Record<Strategy["id"], L> = {
  current: { en: "What you grow now", am: "አሁን የሚዘሩት" },
  a: { en: "Option A", am: "አማራጭ ሀ" },
  b: { en: "Option B", am: "አማራጭ ለ" },
};

function cleanRotation(ids: string[], fallback: string[]): string[] {
  const ok = ids.filter((id) => CROP[id]);
  if (ok.length) return ok;
  const fb = fallback.filter((id) => CROP[id]);
  return fb.length ? fb : ["maize"];
}

export function analyze(input: AnalysisInput): Analysis {
  const { place, data, soil, slope, water, priorities, scenario, coverCrop } = input;
  const cc = place.countryCode;
  const isET = cc === "ET";
  const irrigated = water === "irrigated";
  const e = entry(data, scenario);
  const p = e.p;
  const plan = planOf(e, cc);
  const evals = evalsOf(e, plan, cc, soil, irrigated);
  const climate = climateOf(e, plan, data, cc, soil);

  const crops: CropFitView[] = CROPS.map((c) => {
    const ev = evals[c.id];
    return {
      cropId: c.id, name: c.name, suitable: ev.suitable, ...(ev.why ? { why: ev.why } : {}),
      goodYears: ev.good, years: ev.years.length, plantingDoy: ev.plantingDoy, cycleDays: ev.cycleDays, fixesNitrogen: c.fixesNitrogen,
    };
  });

  const current = cleanRotation(input.current, place.exampleRotation);
  const res = suggest(current, evals, priorities, slope, coverCrop);
  // model-only rain = no IMERG copy kept and the source names NASA POWER
  const satellite = !(!data.rainModel && /POWER/i.test(data.rainSource ?? ""));
  const scenarioOn = scenario.rainFactor !== 1 || scenario.tempDelta !== 0;
  const nYears = plan.seasons[0]?.years.length ?? 0;
  const ctxBase = {
    soil, slope, isET, cover: coverCrop, irrigated, firstYear: p.firstYear,
    lastYear: Math.max(p.firstYear, ...Object.values(evals).flatMap((x) => x.years.slice(-1).map((y) => y.year))),
    satellite, showcase: place.showcase, seasonName: plan.seasons[0]?.def.name ?? { en: "season", am: "ወቅት" },
  };
  const scoredList = [res.current, ...res.options];
  const strategies: Strategy[] = scoredList.map((s, i) => {
    const id = (["current", "a", "b"] as const)[i];
    const isCurrent = i === 0;
    const rp = replay(s.rotation, evals, p.firstYear, p.lastYear);
    return {
      id, title: TITLES[id], rotation: s.rotation, overall: s.overall, scores: s.scores, ranges: s.ranges,
      confidence: confidence(s, { satellite, showcase: place.showcase, years: nYears, scenario: scenarioOn }),
      replay: rp.replay, replaySummary: rp.replaySummary,
      tradeoff: isCurrent ? { gains: [], costs: [] } : tradeoff(s, res.current),
      explanation: explain(s, res.current, { ...ctxBase, isCurrent }),
    };
  });

  const partial = { climate, crops, strategies, model: siModel(place) };
  return { ...partial, factsForAI: buildFacts({ ...input, current }, partial) };
}

// ---------------------------------------------------------------- map colouring
const NO_SCENARIO: Scenario = { rainFactor: 1, tempDelta: 0 };

export function placeMetrics(place: Place, data: LocationData): PlaceMetrics {
  const e = entry(data, NO_SCENARIO);
  const p = e.p;
  const plan = planOf(e, place.countryCode);
  const main = plan.seasons[0];
  const sums = seasonSummaries(p, plan)[0];
  const shift = sums && sums.earlyAvg !== null && sums.lateAvg !== null ? sums.lateAvg - sums.earlyAvg : null;
  // a year counts as failed when the main season did not start or the example rotation's crop failed
  const rot = place.exampleRotation.filter((id) => CROP[id]);
  const ev = Object.fromEntries(rot.map((id) => [id, evaluateCrop(p, plan, place.exampleSoil, false, CROP[id])]));
  let bad = 0, tot = 0;
  for (const s of main?.years ?? []) {
    tot++;
    const id = rot.length ? rot[(s.year - p.firstYear) % rot.length] : null;
    const o = id ? ev[id].byYear.get(s.year) : undefined;
    if ((main.def.limit === "rain" && s.onset === null) || o?.outcome === "failed") bad++;
  }
  const yc = yearClimate(p, plan, SOIL_CAPACITY[place.exampleSoil]);
  const rains = (main?.years ?? []).map((s) => ({ x: s.year, y: s.rain }));
  const avg = meanOrNull(rains.map((r) => r.y)) ?? 0;
  const t = trend(rains);
  return {
    seasonShiftDays: shift,
    failRate: tot ? Math.round((bad / tot) * 100) / 100 : 0,
    frostNights: Math.round(mean(yc.map((y) => y.frostNights))),
    rainTrendPctPerDecade: avg ? Math.round(((t.slope * 10) / avg) * 1000) / 10 : 0,
    erosion: erosionOf(data.terrain, mean(yc.map((y) => y.heavyRainDays)))?.level ?? null,
  };
}
