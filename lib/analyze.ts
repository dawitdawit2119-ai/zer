// The Zer engine: one pure function from (place, NASA data, farmer inputs) to
// everything the UI shows. Runs in the browser on every slider change, so the
// heavy parts are cached: the prepared series per (data, scenario), the season
// plan per country rule, crop outcomes per (soil, water). Changing priorities,
// slope, cover crop or the current rotation only re-scores ~500 rotations.
import type {
  Analysis, AnalysisInput, ClimateSummary, CropFitView, LocationData, Place, PlaceMetrics, Scenario, SIModel, SISeason, SoilType, Strategy,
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
import { SI } from "./si-model.ts";
import { evalEnsemble, explainEnsemble, sigmoid } from "./si-eval.ts";
import { SI_FEATURES, SI_KEYS, type SIRow, modelSeries, scenarioSoil, siRows } from "./si-features.ts";

// ---------------------------------------------------------------- caches
type Entry = {
  p: Prepared;
  plans: Map<string, Plan>;
  evals: Map<string, Record<string, CropEval>>;
  climate: Map<string, ClimateSummary>;
};
const cache = new WeakMap<LocationData, Map<string, Entry>>();
const NO_SCENARIO: Scenario = { rainFactor: 1, tempDelta: 0 };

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
// Gradient-boosted trees trained on NASA data from hundreds of cropland places
// (scripts/si/). Features come from lib/si-features.ts, always on NASA POWER
// weather, so the app describes a season exactly as the training did. Work that
// does not depend on the what-if scenario is cached per place.
const SI_NAME: L = { en: "Season-to-greenness model", am: "የወቅት–ልምላሜ ሞዴል" };
const SI_TARGET: L = {
  en: "how green the crops get at the season's peak (NASA MODIS NDVI), compared with normal for that place",
  am: "ሰብሎች በወቅቱ ጫፍ ምን ያህል እንደሚለመልሙ (NASA MODIS NDVI)፣ ከቦታው የተለመደ ሁኔታ ጋር ሲነጻጸር",
};
const SI_OK = SI.features.join() === SI_KEYS.join(); // the exported trees read features in this order
const FEATURE_DEF = new Map(SI_FEATURES.map((f) => [f.key, f]));
const STATIC_KEYS = ["aridity", "tSeason", "absLat"];

type SIPlace = { rows: SIRow[]; base: Prepared; soil?: number[]; plan: Plan; local: SISeason[]; recorded: number; inDomain: boolean; scen: Map<string, number> };
const siCache = new WeakMap<LocationData, Map<string, SIPlace>>();

const cleanSoil = (s?: (number | null)[]) => (s && s.length ? s.map((v) => (typeof v === "number" && Number.isFinite(v) ? v : NaN)) : undefined);
const r2d = (x: number) => Math.round(x * 100) / 100;

/** Observed greenness anomaly per "year|seasonKey": the training target for places in the training data, else this place's MODIS yearly peaks (main season). */
function actuals(place: Place, data: LocationData, rows: SIRow[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const [year, key, z] of SI.actuals[place.id] ?? []) out.set(`${year}|${key}`, z);
  if (out.size) return out;
  const peaks = (data.green?.peaks ?? []).filter((g): g is { year: number; peak: number } => g.peak !== null && Number.isFinite(g.peak));
  if (peaks.length < 5) return out;
  // same cleaning as the training target: remove the linear trend, divide by the spread
  const t = trend(peaks.map((g) => ({ x: g.year, y: g.peak })));
  const mx = mean(peaks.map((g) => g.year)), my = mean(peaks.map((g) => g.peak));
  const res = peaks.map((g) => g.peak - (my + t.slope * (g.year - mx)));
  const sd = Math.sqrt(res.reduce((a, r) => a + r * r, 0) / (res.length - 1));
  if (!(sd > 1e-9)) return out;
  const main = rows.find((r) => r.seasonIndex === 0)?.seasonKey;
  if (main) peaks.forEach((g, i) => out.set(`${g.year}|${main}`, Math.round((res[i] / sd) * 1000) / 1000));
  return out;
}

/** False when the place's climate lies outside the training data (static context, or many season values beyond the training range). */
function inDomainOf(rows: SIRow[]): boolean {
  let out = 0, tot = 0, staticOk = true;
  SI.features.forEach((k, j) => {
    const [lo, hi] = SI.ranges[k] ?? [-Infinity, Infinity];
    const isStatic = STATIC_KEYS.includes(k);
    const pad = isStatic ? 0.05 * (hi - lo) : 0;
    for (const r of rows) {
      const v = r.x[j];
      if (!Number.isFinite(v)) continue;
      const outside = v < lo - pad || v > hi + pad;
      if (isStatic) { if (outside) staticOk = false; } else { tot++; if (outside) out++; }
    }
  });
  return rows.length > 0 && staticOk && (tot ? out / tot : 0) < 0.1;
}

const pPoorOf = (x: number[]) => sigmoid(evalEnsemble(SI.classifier, x));

function siPlace(place: Place, data: LocationData): SIPlace {
  const k = place.countryCode === "ET" ? "ET" : "*";
  let byCc = siCache.get(data);
  if (!byCc) { byCc = new Map(); siCache.set(data, byCc); }
  const hit = byCc.get(k);
  if (hit) return hit;
  const plan = planOf(entry(data, NO_SCENARIO), place.countryCode); // the season windows the app shows
  const base = modelSeries(data);
  const soil = cleanSoil(data.soil);
  const rows = siRows(plan, base, base, soil, soil, data.lat);
  const act = actuals(place, data, rows);
  const nF = SI.features.length;
  let pSum = 0;
  const local: SISeason[] = rows.map((r) => {
    const e = explainEnsemble(SI.regressor, r.x, nF);
    const p = pPoorOf(r.x);
    pSum += p;
    const why = e.contrib
      .map((effect, j) => ({ key: SI.features[j], label: FEATURE_DEF.get(SI.features[j])!.label, effect: r2d(effect) }))
      .filter((w) => Math.abs(w.effect) >= 0.01)
      .sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect))
      .slice(0, 4);
    return { year: r.year, season: r.season, actual: act.get(`${r.year}|${r.seasonKey}`) ?? null, predicted: r2d(e.value), pPoor: r2d(p), why };
  });
  const sp: SIPlace = { rows, base, soil, plan, local, recorded: rows.length ? pSum / rows.length : 0, inDomain: inDomainOf(rows), scen: new Map() };
  byCc.set(k, sp);
  return sp;
}

/** Share of seasons the model expects to be poor (mean probability) with the what-if scenario applied. */
function scenarioOutlook(sp: SIPlace, data: LocationData, sc: Scenario): number {
  if (sc.rainFactor === 1 && sc.tempDelta === 0) return sp.recorded;
  const key = `${sc.rainFactor}|${sc.tempDelta}`;
  const hit = sp.scen.get(key);
  if (hit !== undefined) return hit;
  const cur = modelSeries(data, sc);
  const soil = sp.soil ? scenarioSoil(sp.soil, sp.base, cur) : undefined;
  const rows = siRows(sp.plan, sp.base, cur, soil, sp.soil, data.lat);
  const v = rows.length ? rows.reduce((a, r) => a + pPoorOf(r.x), 0) / rows.length : 0;
  if (sp.scen.size >= 16) sp.scen.delete(sp.scen.keys().next().value as string);
  sp.scen.set(key, v);
  return v;
}

const pct = (x: number) => Math.round(x * 100);

function siNote(inDomain: boolean, inTraining: boolean): L {
  const s = SI.skill.region;
  const r2 = s.hgb.r2, auc = s.hgb.auc.toFixed(2);
  const share: L = r2 < 0.1 ? { en: "a small part", am: "ትንሽ ክፍል" } : r2 < 0.3 ? { en: "part", am: "የተወሰነ ክፍል" } : { en: "a good part", am: "ጥሩ ክፍል" };
  const head: L = r2 <= 0
    ? {
      en: `Tested on world regions it never saw, the model does no better than guessing "a normal season" (r² ${r2.toFixed(2)}). Read its numbers as a description of the past, not a forecast.`,
      am: `ያላያቸው የዓለም ክልሎች ላይ ሲሞከር ሞዴሉ "የተለመደ ወቅት" ብሎ ከመገመት አይበልጥም (r² ${r2.toFixed(2)})። ቁጥሮቹን ያለፈውን እንደሚገልጹ እንጂ እንደ ትንበያ አይውሰዷቸው።`,
    }
    : {
      en: `Tested on whole world regions it never saw, the model explains ${share.en} (about ${pct(r2)}%) of why crops are greener in some seasons than in others, against ${Math.max(0, pct(s.old.r2))}% for a simple straight-line model. It spots poor seasons better than chance (AUC ${auc}: 0.5 is guessing, 1 is perfect).`,
      am: `ያላያቸው ሙሉ የዓለም ክልሎች ላይ ሲሞከር ሞዴሉ ሰብሎች በአንዳንድ ወቅቶች ከሌሎች ይልቅ ለምን እንደሚለመልሙ ${share.am} (ወደ ${pct(r2)}%) ያብራራል፤ ቀላል ቀጥተኛ-መስመር ሞዴል ${Math.max(0, pct(s.old.r2))}% ብቻ ያብራራል። ደካማ ወቅቶችን ከዕድል በተሻለ ይለያል (AUC ${auc}፦ 0.5 መገመት ነው፣ 1 ፍጹም ነው)።`,
    };
  const rest: L = {
    en: " Weather is only part of the story: seeds, fertilizer, pests and which crops fill each 1 km satellite square matter too. Use it to see which weather hurts crops here, not as a harvest forecast.",
    am: " የአየር ሁኔታ የታሪኩ አንድ ክፍል ብቻ ነው፦ ዘር፣ ማዳበሪያ፣ ተባይና በእያንዳንዱ 1 ኪ.ሜ የሳተላይት ካሬ ውስጥ ያሉ ሰብሎችም ይወስናሉ። የትኛው የአየር ሁኔታ እዚህ ሰብልን እንደሚጎዳ ለማየት ይጠቀሙበት እንጂ እንደ ምርት ትንበያ አይውሰዱት።",
  };
  const where: L = !inDomain
    ? { en: " This place's climate is outside what the model learned from, so trust its numbers here less.", am: " የዚህ ቦታ የአየር ንብረት ሞዴሉ ከተማረበት ውጭ ነው፤ ስለዚህ እዚህ ቁጥሮቹን ያነሰ ይመኑ።" }
    : inTraining
      ? { en: " This place is one of the training places.", am: " ይህ ቦታ ከስልጠና ቦታዎቹ አንዱ ነው።" }
      : { en: "", am: "" };
  return { en: head.en + rest.en + where.en, am: head.am + rest.am + where.am };
}

export function siModel(place: Place, data: LocationData, scenario: Scenario): SIModel {
  if (!SI_OK || !SI.regressor.trees.length) return null;
  const sp = siPlace(place, data);
  if (!sp.rows.length) return null;
  const s = SI.skill.region, d = SI.data;
  const pos = SI.features.filter((k) => (SI.importance[k] ?? 0) > 0);
  const tot = pos.reduce((a, k) => a + SI.importance[k], 0) || 1;
  const drivers = pos
    .map((k) => ({ key: k, label: FEATURE_DEF.get(k)!.label, importance: Math.round((SI.importance[k] / tot) * 1000) / 1000, direction: Math.sign(SI.direction[k] ?? 0) as 1 | -1 | 0 }))
    .sort((a, b) => b.importance - a.importance);
  const nTrees = SI.regressor.trees.length + SI.classifier.trees.length;
  const pl = SI.skill.place.hgb.r2.toFixed(2), tm = SI.skill.time.hgb.r2.toFixed(2);
  return {
    name: SI_NAME, target: SI_TARGET,
    method: {
      en: `Gradient-boosted decision trees (${nTrees} small trees, scikit-learn) learned from ${d.seasons} seasons at ${d.places} cropland places in ${d.regions} world regions, 2001–2025. Inputs: each season's NASA POWER rain, heat and root-zone soil wetness, compared with the place's normal. Target: the season's peak greenness seen by NASA MODIS (~1 km), compared with the place's normal after removing its slow greening trend.`,
      am: `የተጠናከሩ የውሳኔ ዛፎች (${nTrees} ትናንሽ ዛፎች፣ scikit-learn)፣ ከ${d.regions} የዓለም ክልሎች ከ${d.places} የእርሻ ቦታዎች በ${d.seasons} ወቅቶች (2001–2025) የተማሩ። ግብዓቶች፦ የእያንዳንዱ ወቅት የNASA POWER ዝናብ፣ ሙቀትና የሥር-ዞን የአፈር እርጥበት ከቦታው የተለመደ ሁኔታ ጋር ሲነጻጸር። ዒላማ፦ NASA MODIS (~1 ኪ.ሜ) ያየው የወቅቱ ከፍተኛ ልምላሜ፣ የቦታውን ቀስ ያለ የልምላሜ ጭማሪ ካስወገድን በኋላ ከተለመደው ጋር ሲነጻጸር።`,
    },
    n: d.seasons, places: d.places, regions: d.regions,
    skill: {
      r2: s.hgb.r2, auc: s.hgb.auc, brier: s.hgb.brier, baselineR2: s.old.r2, baselineAuc: s.old.auc,
      validation: {
        en: `Each world region was predicted by a model that never saw any place in it (leave-one-region-out, ${s.n} seasons). Leaving out one place at a time gives r² ${pl}; training on 2001–2018 and testing on 2019–2025 gives r² ${tm}.`,
        am: `እያንዳንዱ የዓለም ክልል በውስጡ ያለ ማንኛውንም ቦታ ባላየ ሞዴል ተገምቷል (አንድ ክልል ትቶ፣ ${s.n} ወቅቶች)። አንድ ቦታ በአንድ ጊዜ ትቶ r² ${pl}፤ በ2001–2018 ተምሮ 2019–2025ን ሲገምት r² ${tm}።`,
      },
    },
    drivers,
    curves: SI.curves.map((c) => ({ key: c.key, label: FEATURE_DEF.get(c.key)!.label, unit: FEATURE_DEF.get(c.key)!.unit, x: c.x, y: c.y })),
    trainingSites: SI.sites.map(([lat, lon, region]) => ({ lat, lon, region })),
    local: sp.local,
    outlook: { recorded: r2d(sp.recorded), scenario: r2d(scenarioOutlook(sp, data, scenario)) },
    inDomain: sp.inDomain,
    note: siNote(sp.inDomain, place.id in SI.actuals),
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

  const partial = { climate, crops, strategies, model: siModel(place, data, scenario) };
  return { ...partial, factsForAI: buildFacts({ ...input, current }, partial) };
}

// ---------------------------------------------------------------- map colouring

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
