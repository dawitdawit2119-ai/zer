// Engine check: runs analyze() on every public/data/*.json plus synthetic
// temperate (lat 41, cold winters) and southern-hemisphere places.
// Run from the project folder:  node scripts/check-engine.ts
import { readFileSync, readdirSync, existsSync } from "node:fs";
import type { AnalysisInput, LocationData, Place, SoilType } from "../lib/contracts.ts";
import { analyze, placeMetrics } from "../lib/analyze.ts";
import { CROP } from "../lib/crops.ts";
import { doyLabel } from "../lib/i18n.ts";
import { SI } from "../lib/si-model.ts";

const root = new URL("../", import.meta.url);
const read = (rel: string) => JSON.parse(readFileSync(new URL(rel, root), "utf8"));
const terrain = existsSync(new URL("lib/terrain.json", root)) ? read("lib/terrain.json").sites : {};
const ndvi = existsSync(new URL("lib/ndvi.json", root)) ? read("lib/ndvi.json").sites : {};
let PLACES: Place[] = [];
try { PLACES = (await import("../lib/places.ts")).PLACES; } catch { /* data agent's file not ready */ }

const ET_IDS = ["south-wollo", "north-shewa", "bale", "east-gojjam", "south-tigray"];
const ET_ROT: Record<string, string[]> = {
  "south-wollo": ["teff", "teff", "wheat"], "north-shewa": ["barley", "barley", "wheat"], bale: ["wheat", "wheat", "barley"],
  "east-gojjam": ["teff", "teff", "wheat"], "south-tigray": ["teff", "barley", "teff"],
};
function placeFor(id: string, d: LocationData): Place {
  const known = PLACES.find((p) => p.id === id);
  if (known) return known;
  const et = ET_IDS.includes(id);
  return {
    id, name: { en: id, am: id }, subtitle: { en: "", am: "" }, country: et ? "Ethiopia" : "?", countryCode: et ? "ET" : "",
    lat: d.lat, lon: d.lon, showcase: true, exampleRotation: ET_ROT[id] ?? ["maize", "bean", "maize"], exampleSoil: "loam",
  };
}

// ---- synthetic places (seeded random rain, sinusoidal temperature)
function rng(seed: number) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
function synth(opts: { lat: number; tMean: number; tAmp: number; warmDoy: number; rainPeak: number; rainDoy: number; rainWidth: number; base: number; seed: number }): LocationData {
  const r = rng(opts.seed);
  const n = 9131, rain: number[] = [], tmax: number[] = [], tmin: number[] = [];
  for (let i = 0; i < n; i++) {
    const dt = new Date(Date.UTC(2001, 0, 1) + i * 864e5);
    const doy = (dt.getTime() - Date.UTC(dt.getUTCFullYear(), 0, 1)) / 864e5 + 1;
    const seas = Math.cos((2 * Math.PI * (doy - opts.warmDoy)) / 365);
    const noise = (r() - 0.5) * 8;
    const t = opts.tMean + opts.tAmp * seas + noise;
    tmax.push(t + 6); tmin.push(t - 6);
    const dd = Math.min(Math.abs(doy - opts.rainDoy), 365 - Math.abs(doy - opts.rainDoy));
    const pWet = opts.base + opts.rainPeak * Math.exp(-((dd / opts.rainWidth) ** 2));
    rain.push(r() < pWet ? -Math.log(1 - r()) * 9 : 0);
  }
  return { start: "2001-01-01", lat: opts.lat, lon: 0, elevation: 400, rain, tmax, tmin, rainSource: "synthetic (NASA POWER-like)", tempSource: "synthetic" };
}
const synthPlaces: { place: Place; data: LocationData; soil: SoilType }[] = [
  {
    place: { id: "synthetic-temperate", name: { en: "Synthetic Corn Belt (lat 41)", am: "ሙከራ" }, subtitle: { en: "", am: "" }, country: "Test", countryCode: "US", lat: 41, lon: -98, showcase: false, exampleRotation: ["maize", "soybean", "maize"], exampleSoil: "loam" },
    data: synth({ lat: 41, tMean: 10.5, tAmp: 14, warmDoy: 200, rainPeak: 0.25, rainDoy: 160, rainWidth: 70, base: 0.12, seed: 7 }), soil: "loam",
  },
  {
    place: { id: "synthetic-south", name: { en: "Synthetic southern savanna (lat −15)", am: "ሙከራ" }, subtitle: { en: "", am: "" }, country: "Test", countryCode: "ZM", lat: -15, lon: 28, showcase: false, exampleRotation: ["maize", "groundnut", "maize"], exampleSoil: "loam" },
    data: synth({ lat: -15, tMean: 22, tAmp: 4, warmDoy: 300, rainPeak: 0.6, rainDoy: 20, rainWidth: 55, base: 0.01, seed: 11 }), soil: "loam",
  },
];

function corr(x: number[], y: number[]) {
  const mx = x.reduce((a, b) => a + b, 0) / x.length, my = y.reduce((a, b) => a + b, 0) / y.length;
  let sxy = 0, sxx = 0, syy = 0;
  x.forEach((v, i) => { sxy += (v - mx) * (y[i] - my); sxx += (v - mx) ** 2; syy += (y[i] - my) ** 2; });
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0;
}
const nm = (ids: string[]) => ids.map((id) => CROP[id].name.en).join(" → ");
const day = (d: number | null) => (d === null ? "—" : doyLabel(((Math.round(d) - 1) % 365) + 1));

function run(place: Place, data: LocationData, soil: SoilType, water: "rainfed" | "irrigated" = "rainfed") {
  const input: AnalysisInput = {
    place, data, soil, slope: "gentle", water, current: place.exampleRotation,
    priorities: { food: 3, income: 2, soil: 2, water: 2, cost: 2, forage: 1 }, scenario: { rainFactor: 1, tempDelta: 0 }, coverCrop: false,
  };
  const t0 = performance.now();
  const a = analyze(input);
  const tCold = performance.now() - t0;
  // warm runs: what a priority slider / scenario slider costs
  const t1 = performance.now();
  analyze({ ...input, priorities: { ...input.priorities, income: 3 }, coverCrop: true });
  const tWarm = performance.now() - t1;
  const t2 = performance.now();
  const aScen = analyze({ ...input, scenario: { rainFactor: 0.8, tempDelta: 1.5 } });
  const tScen = performance.now() - t2;
  const m = placeMetrics(place, data);

  console.log(`\n=== ${place.name.en} [${place.countryCode}] lat ${data.lat} — kind: ${a.climate.kind}`);
  for (const s of a.climate.seasons) {
    const fails = s.onsetByYear.filter((o) => o.doy === null).length;
    const rain = Math.round(s.rainByYear.reduce((t, r) => t + r.mm, 0) / Math.max(1, s.rainByYear.length));
    console.log(`  season ${s.name.en}/${s.name.am}: window ${day(s.window[0])}–${day(s.window[1])}; onset 2001-10 ${day(s.earlyAvg)} vs 2016-25 ${day(s.lateAvg)}; failed ${fails}/${s.onsetByYear.length}; rain ${rain} mm`);
  }
  const py = a.climate.perYear;
  console.log(`  perYear: frost ${JSON.stringify(py.frostNights)} hot ${JSON.stringify(py.hotDays)} heavy ${JSON.stringify(py.heavyRainDays)} growing ${JSON.stringify(py.growingDays)}`);
  for (const t of a.climate.trends) console.log(`  trend: ${t.text.en}`);
  if (a.climate.erosion) console.log(`  erosion: ${a.climate.erosion.text.en}`);
  if (a.climate.satelliteVsModel) console.log(`  sat vs model: ${a.climate.satelliteVsModel.rows.map((r) => `${r.label.en} ${r.satellite}/${r.model}`).join("; ")}`);
  console.log(`  suitable: ${a.crops.filter((c) => c.suitable).map((c) => `${c.cropId}(${c.goodYears}/${c.years}, sow ${day(c.plantingDoy)}, ${c.cycleDays}d)`).join(" ")}`);
  console.log(`  not: ${a.crops.filter((c) => !c.suitable).map((c) => `${c.cropId}: ${c.why?.en}`).join(" | ")}`);
  for (const s of a.strategies) {
    const rs = s.replaySummary;
    console.log(`  ${s.id.padEnd(7)} ${nm(s.rotation).padEnd(40)} overall ${s.overall}  rel ${s.scores.reliability} food ${s.scores.food} inc ${s.scores.income} soil ${s.scores.soil} water ${s.scores.water}  replay ${rs.good}g/${rs.weak}w/${rs.failed}f worstRun ${rs.worstRun}  conf ${s.confidence.level}`);
    if (s.ranges.food) console.log(`          food range ${JSON.stringify(s.ranges.food)}; gains: ${s.tradeoff.gains.map((g) => g.text.en).join(", ")}; costs: ${s.tradeoff.costs.map((g) => g.text.en).join(", ")}`);
  }
  console.log(`  metrics: ${JSON.stringify(m)}`);
  if (a.model) {
    const md = a.model, loc = md.local, seen = loc.filter((q) => q.actual !== null);
    const r = seen.length > 2 ? corr(seen.map((q) => q.predicted), seen.map((q) => q.actual!)) : null;
    console.log(`  model: ${loc.length} seasons, ${seen.length} with satellite greenness${r === null ? "" : ` (predicted vs seen r = ${r.toFixed(2)})`}; inDomain ${md.inDomain}; poor-season outlook ${Math.round(md.outlook.recorded * 100)}% as recorded → ${Math.round((aScen.model?.outlook.scenario ?? NaN) * 100)}% with rain −20%, +1.5 °C`);
    const last = loc[loc.length - 1];
    if (last) console.log(`         ${last.year} ${last.season.en}: predicted ${last.predicted}, seen ${last.actual}, pPoor ${last.pPoor}; why: ${last.why.map((w) => `${w.key} ${w.effect}`).join(", ")}`);
  } else console.log("  model: none");
  console.log(`  timing: first ${tCold.toFixed(0)} ms, priorities+cover ${tWarm.toFixed(1)} ms, new scenario ${tScen.toFixed(0)} ms; facts ${a.factsForAI.length} chars`);
  return a;
}

{
  const k = SI.skill;
  const row = (n: string, s: typeof k.region) => `  ${n.padEnd(22)} trees r2 ${s.hgb.r2.toFixed(3)} AUC ${s.hgb.auc.toFixed(3)} | ridge r2 ${s.ridge.r2.toFixed(3)} | old linear r2 ${s.old.r2.toFixed(3)} AUC ${s.old.auc.toFixed(3)} | n ${s.n}`;
  console.log(`SI model (${SI.generated}): ${SI.data.places} places, ${SI.data.regions} regions, ${SI.data.seasons} seasons; ${SI.regressor.trees.length}+${SI.classifier.trees.length} trees`);
  console.log(row("region held out", k.region)); console.log(row("place held out", k.place)); console.log(row("2019-2025 held out", k.time));
}
const files = readdirSync(new URL("public/data/", root)).filter((f) => f.endsWith(".json"));
const only = process.env.SITE?.split(",");
for (const f of files) {
  const id = f.replace(/\.json$/, "");
  if (only && !only.includes(id)) continue;
  const raw = read(`public/data/${f}`);
  const data: LocationData = {
    start: raw.start, lat: raw.lat, lon: raw.lon, elevation: raw.elevation, rain: raw.rain, tmax: raw.tmax, tmin: raw.tmin,
    rainModel: raw.rainModel, soil: raw.soil, rainSource: raw.rainSource ?? "", tempSource: raw.tempSource ?? "NASA POWER",
    terrain: raw.terrain ?? terrain[id], green: raw.green ?? ndvi[id],
  };
  const place = placeFor(id, data);
  run(place, data, place.exampleSoil);
  if (id === "punjab") run(place, data, place.exampleSoil, "irrigated"); // rice–wheat country is irrigated
}
for (const s of synthPlaces) {
  if (only && !only.includes(s.place.id)) continue;
  const a = run(s.place, s.data, s.soil);
  if (s.place.id === "synthetic-temperate") {
    const teff = a.crops.find((c) => c.cropId === "teff")!;
    console.log(`  CHECK teff in temperate: suitable=${teff.suitable}, sown ${day(teff.plantingDoy)} (must not be autumn/winter)`);
    const wheat = a.crops.find((c) => c.cropId === "wheat")!;
    console.log(`  CHECK wheat: sown ${day(wheat.plantingDoy)}, cycle ${wheat.cycleDays} d`);
  }
}
if (process.env.FACTS) console.log("\n" + analyze({
  place: placeFor("south-wollo", read("public/data/south-wollo.json")), data: read("public/data/south-wollo.json"), soil: "loam", slope: "steep", water: "rainfed",
  current: ["teff", "teff", "wheat"], priorities: { food: 3, income: 2, soil: 2, water: 2, cost: 2, forage: 1 }, scenario: { rainFactor: 1, tempDelta: 0 }, coverCrop: false,
}).factsForAI);
