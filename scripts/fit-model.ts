// Fits Zer's small "SI" model at build time and writes lib/si-model.json and
// lib/si-model.ts (the same data as an importable module for the browser).
//
// Question: does this year's main-season climate explain why fields are
// greener or browner than usual?  Target = yearly peak NDVI (NASA MODIS) minus
// that place's own average peak; predictors = the same year's season climate
// minus the place's own average (rain as % of normal, onset delay in days,
// mean Tmax, longest dry spell, frost nights). Using anomalies keeps the model
// honest: it cannot "explain" greenness by simply learning which place is
// greener. Ordinary least squares on standardised variables, solved by hand;
// leave-one-place-out r² shows whether it generalises.
//
// Run from the project folder:  node scripts/fit-model.ts
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import type { LocationData } from "../lib/contracts.ts";
import { prepare, detectPlan, seasonFeatures } from "../lib/climate.ts";

const root = new URL("../", import.meta.url);
const read = (rel: string) => JSON.parse(readFileSync(new URL(rel, root), "utf8"));
const ndviLegacy: Record<string, { peaks: { year: number; peak: number | null }[] }> =
  existsSync(new URL("lib/ndvi.json", root)) ? read("lib/ndvi.json").sites : {};
let places: { id: string; countryCode: string; name: { en: string } }[] = [];
try { places = (await import("../lib/places.ts")).PLACES; } catch { /* not available */ }
const ET_IDS = ["south-wollo", "north-shewa", "bale", "east-gojjam", "south-tigray"];

const FEATURES = [
  { key: "rain", label: { en: "Season rain (vs normal)", am: "የወቅቱ ዝናብ (ከተለመደው ጋር)" } },
  { key: "onsetDelay", label: { en: "Late season start", am: "የወቅቱ መዘግየት" } },
  { key: "tmax", label: { en: "Daytime heat (mean Tmax)", am: "የቀን ሙቀት (አማካይ ከፍተኛ)" } },
  { key: "dry", label: { en: "Longest dry spell", am: "ረጅሙ ደረቅ ጊዜ" } },
  { key: "frost", label: { en: "Frost nights", am: "የውርጭ ሌሊቶች" } },
] as const;
type Key = (typeof FEATURES)[number]["key"];
type Row = { site: string; label: string; year: number; y: number; x: Record<Key, number> };

const valid = (g?: { peaks: { year: number; peak: number | null }[] }) => g?.peaks.filter((p) => p.peak !== null).length ?? 0;
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
const sd = (a: number[]) => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / Math.max(1, a.length - 1)); };

// ---- collect site-seasons
const rows: Row[] = [];
const siteMean: Record<string, number> = {};
for (const f of readdirSync(new URL("public/data/", root)).filter((x) => x.endsWith(".json"))) {
  const id = f.replace(/\.json$/, "");
  const raw = read(`public/data/${f}`);
  const green = valid(raw.green) >= valid(ndviLegacy[id]) ? raw.green : ndviLegacy[id];
  if (valid(green) < 3) continue;
  const place = places.find((p) => p.id === id);
  const cc = place?.countryCode ?? (ET_IDS.includes(id) ? "ET" : "");
  const data = raw as LocationData;
  const p = prepare(data, { rainFactor: 1, tempDelta: 0 });
  const feats = seasonFeatures(p, detectPlan(p, cc));
  const byYear = new Map(feats.map((x) => [x.year, x]));
  const pts = green!.peaks
    .filter((g: { peak: number | null }) => g.peak !== null)
    .map((g: { year: number; peak: number }) => ({ g, s: byYear.get(g.year) }))
    .filter((q: { s?: { onsetDoy: number | null } }) => q.s && q.s.onsetDoy !== null); // a failed start has no onset delay: dropped
  if (pts.length < 3) continue;
  const mRain = mean(pts.map((q: any) => q.s.rain)), mOn = mean(pts.map((q: any) => q.s.onsetDoy));
  const mTx = mean(pts.map((q: any) => q.s.tmaxMean)), mDry = mean(pts.map((q: any) => q.s.longestDry));
  const mFr = mean(pts.map((q: any) => q.s.frostNights)), mY = mean(pts.map((q: any) => q.g.peak));
  siteMean[id] = mY;
  const nice = place?.name.en ?? id.replace(/(^|-)(\w)/g, (_m: string, d: string, c: string) => (d ? " " : "") + c.toUpperCase());
  for (const q of pts as any[]) {
    rows.push({
      site: id, label: `${nice} ${q.g.year}`, year: q.g.year, y: q.g.peak - mY,
      x: {
        rain: mRain ? ((q.s.rain - mRain) / mRain) * 100 : 0, onsetDelay: q.s.onsetDoy - mOn,
        tmax: q.s.tmaxMean - mTx, dry: q.s.longestDry - mDry, frost: q.s.frostNights - mFr,
      },
    });
  }
}

// ---- OLS on standardised anomalies (small ridge only for numerical safety)
function solve(A: number[][], b: number[]): number[] {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c || !M[c][c]) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => (r[i] ? r[n] / r[i] : 0));
}
function fit(train: Row[], keys: Key[], xs: Record<Key, number>, ys: number) {
  const X = train.map((r) => keys.map((k) => r.x[k] / xs[k]));
  const y = train.map((r) => r.y / ys);
  const p = keys.length;
  const XtX = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => X.reduce((s, row) => s + row[i] * row[j], 0) + (i === j ? 1e-6 : 0)));
  const Xty = Array.from({ length: p }, (_, i) => X.reduce((s, row, n) => s + row[i] * y[n], 0));
  return solve(XtX, Xty); // anomalies are zero-mean per place, so no intercept is needed
}
const predict = (beta: number[], r: Row, keys: Key[], xs: Record<Key, number>, ys: number) =>
  keys.reduce((s, k, i) => s + beta[i] * (r.x[k] / xs[k]), 0) * ys;

const sites = [...new Set(rows.map((r) => r.site))];
let out: Record<string, unknown> | null = null;
if (rows.length >= 15 && sites.length >= 2) {
  // drop predictors that never vary (e.g. no frost in the season anywhere)
  const keys = FEATURES.map((f) => f.key).filter((k) => sd(rows.map((r) => r.x[k])) > 1e-6) as Key[];
  const xs = Object.fromEntries(keys.map((k) => [k, sd(rows.map((r) => r.x[k]))])) as Record<Key, number>;
  const ys = sd(rows.map((r) => r.y));
  const beta = fit(rows, keys, xs, ys);
  const pred = rows.map((r) => predict(beta, r, keys, xs, ys));
  const ssTot = rows.reduce((s, r) => s + r.y ** 2, 0);
  const ssRes = rows.reduce((s, r, i) => s + (r.y - pred[i]) ** 2, 0);
  const r2 = ssTot ? 1 - ssRes / ssTot : 0;
  const rmse = Math.sqrt(ssRes / rows.length);
  // leave one place out: fit on the others, predict the held-out place's anomalies
  let looRes = 0;
  for (const s of sites) {
    const train = rows.filter((r) => r.site !== s);
    if (train.length < keys.length + 3) { looRes = NaN; break; }
    const b = fit(train, keys, xs, ys);
    for (const r of rows.filter((q) => q.site === s)) looRes += (r.y - predict(b, r, keys, xs, ys)) ** 2;
  }
  const looR2 = Number.isFinite(looRes) && ssTot ? 1 - looRes / ssTot : null;
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  out = {
    generated: new Date().toISOString().slice(0, 10),
    method: "OLS on standardised within-place anomalies (no packages); leave-one-place-out cross-validation",
    features: keys.map((k) => ({ key: k, label: FEATURES.find((f) => f.key === k)!.label, sd: r3(xs[k]) })),
    coef: beta.map(r3), intercept: 0, ySd: r3(ys),
    r2: Math.round(r2 * 100) / 100, rmse: r3(rmse), n: rows.length, sites, looR2: looR2 === null ? null : Math.round(looR2 * 100) / 100,
    points: rows.map((r, i) => ({ site: r.site, label: r.label, year: r.year, actual: r3(r.y + siteMean[r.site]), predicted: r3(pred[i] + siteMean[r.site]) })),
    note: `n=${rows.length} site-seasons from ${sites.length} places; predictors ${keys.join(", ")}.`,
  };
}
const json = JSON.stringify(out, null, 1);
writeFileSync(new URL("lib/si-model.json", root), json + "\n");
const ts = readFileSync(new URL("lib/si-model.ts", root), "utf8").replace(/export const SI_FIT: SIFit \| null = [\s\S]*$/, `export const SI_FIT: SIFit | null = ${json};\n`);
writeFileSync(new URL("lib/si-model.ts", root), ts);
if (out) {
  const o = out as any;
  console.log(`SI model: n=${o.n} places=${o.sites.length} (${o.sites.join(", ")}) r2=${o.r2} looR2=${o.looR2} rmse=${o.rmse} NDVI`);
  o.features.forEach((f: any, i: number) => console.log(`  ${f.label.en.padEnd(30)} ${o.coef[i]}`));
} else console.log(`SI model: too little data (${rows.length} site-seasons, ${sites.length} places) — wrote null`);
