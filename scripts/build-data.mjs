// Converts the raw NASA downloads into one compact LocationData file per
// showcase place (lib/contracts.ts), shipped in public/data/<id>.json so the
// app works offline and the demo never depends on event wifi.
//   rain       GPM IMERG daily v07 (Final run; Late run for the months Final
//              has not reached) when downloaded, else NASA POWER PRECTOTCORR
//   rainModel  NASA POWER PRECTOTCORR, kept for the satellite-vs-model view
//   tmax/tmin  NASA POWER
//   elevation  SRTM (lib/terrain.json) when available, else the POWER grid
//   terrain    lib/terrain.json (scripts/fetch-srtm.mjs)
//   green      lib/ndvi.json (scripts/fetch-ndvi.mjs)
// Usage: node scripts/build-data.mjs <powerDir> [imergFinalDir] [imergLateDir]   (SITE=id,id to limit)
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { SITES } from "./places.mjs";

const [rawDir, imergDir, lateDir] = process.argv.slice(2);
if (!rawDir) throw new Error("powerDir required");

const root = join(import.meta.dirname, "..");
const readJson = async (f) => (existsSync(f) ? JSON.parse(await readFile(f, "utf8")) : null);
const terrainAll = (await readJson(join(root, "lib", "terrain.json")))?.sites ?? {};
const ndviAll = (await readJson(join(root, "lib", "ndvi.json")))?.sites ?? {};

/** Giovanni CSV → Map("YYYYMMDD" → mm/day). */
async function readImergCsv(dir, id) {
  const file = dir && join(dir, `${id}.csv`);
  if (!file || !existsSync(file)) return null;
  const lines = (await readFile(file, "utf8")).split(/\r?\n/);
  const undef = Number(lines.find((l) => l.startsWith("undef,"))?.split(",")[1] ?? -9999.9);
  const start = lines.findIndex((l) => l.startsWith("Timestamp"));
  if (start < 0) return null;
  const m = new Map();
  for (const l of lines.slice(start + 1)) {
    const [ts, v] = l.split(",");
    if (!ts || v === undefined) continue;
    const n = Number(v);
    if (Number.isFinite(n) && n !== undef && n >= 0) m.set(ts.slice(0, 10).replaceAll("-", ""), n);
  }
  return m;
}

const r1 = (v) => Math.round(v * 10) / 10;
const outDir = join(root, "public", "data");
await mkdir(outDir, { recursive: true });

// The full daily calendar 2001-01-01 … 2025-12-31 (9131 days).
const DAYS = [];
for (let t = Date.UTC(2001, 0, 1); t <= Date.UTC(2025, 11, 31); t += 86_400_000) {
  DAYS.push(new Date(t).toISOString().slice(0, 10).replaceAll("-", ""));
}

const missingNotes = [];
for (const s of SITES) {
  const raw = await readJson(join(rawDir, `${s.id}.json`));
  if (!raw) { console.log(`${s.id}: NO NASA POWER download yet — skipped`); missingNotes.push(`${s.id}: power`); continue; }
  const p = raw.properties.parameter;
  const fill = raw.header?.fill_value ?? -999;
  const series = (key) => {
    let prev = null, gaps = 0;
    const out = DAYS.map((d) => {
      const v = p[key]?.[d];
      if (v === undefined || v === null || v === fill) { gaps++; return prev ?? 0; } // carry last value over gaps
      prev = r1(v);
      return prev;
    });
    if (gaps) console.log(`  ${s.id} ${key}: filled ${gaps} missing days`);
    return out;
  };
  const rainModel = series("PRECTOTCORR").map((v) => Math.max(0, v));
  const tmax = series("T2M_MAX");
  const tmin = series("T2M_MIN").map((v, i) => Math.min(v, tmax[i]));
  // Root-zone soil wetness (GWETROOT, 0–1, 2 decimals); fetch-power.mjs already requests it.
  let soilPrev = 0;
  const soil = p.GWETROOT ? DAYS.map((d) => {
    const v = p.GWETROOT[d];
    if (v !== undefined && v !== null && v !== fill) soilPrev = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
    return soilPrev; // carry the last value over gaps
  }) : undefined;

  // IMERG Final, with Late filling the most recent months
  const fin = await readImergCsv(imergDir, s.id);
  const late = await readImergCsv(lateDir, s.id);
  let rain = rainModel, rainSource, imergNote = "no";
  if (fin || late) {
    const m = fin ? new Map(fin) : new Map();
    let fromLate = 0;
    if (late) for (const [d, v] of late) if (!m.has(d)) { m.set(d, v); fromLate++; }
    let missing = 0;
    rain = DAYS.map((d, i) => {
      const v = m.get(d);
      if (v === undefined) { missing++; return rainModel[i]; } // fall back for days IMERG lacks
      return r1(v);
    });
    const runs = [fin && "Final run (GPM_3IMERGDF)", late && "Late run (GPM_3IMERGDL) for the latest months"].filter(Boolean).join(", ");
    rainSource = `NASA GPM IMERG daily v07 — ${runs} — via Giovanni` + (missing > 60 ? `; ${missing} days without IMERG use NASA POWER` : "");
    imergNote = `yes (final ${fin ? fin.size : 0} d, late-only ${fromLate} d, ${missing} d from POWER)`;
    if (missing > 60) missingNotes.push(`${s.id}: imerg partial (${missing} days missing)`);
  } else {
    rainSource = "NASA POWER PRECTOTCORR (MERRA-2 model) — satellite rainfall (GPM IMERG) not yet downloaded for this place";
    missingNotes.push(`${s.id}: imerg`);
  }

  const t = terrainAll[s.id];
  const terrain = t ? {
    elevation: t.elevation ?? null, medianSlopePct: t.medianSlopePct,
    flat: t.flat, gentle: t.gentle, moderate: t.moderate, steep: t.steep, verySteep: t.verySteep,
  } : undefined;
  if (!t) missingNotes.push(`${s.id}: srtm`);
  const g = ndviAll[s.id];
  const green = g ? { curve: g.curve, peaks: g.peaks } : undefined;
  if (!g) missingNotes.push(`${s.id}: modis`);

  const out = {
    start: "2001-01-01",
    lat: s.lat, lon: s.lon,
    elevation: Math.round(t?.elevation ?? raw.geometry.coordinates[2]),
    rain,
    tmax, tmin,
    ...(fin || late ? { rainModel } : {}),
    ...(soil ? { soil } : {}),
    rainSource,
    tempSource: "NASA POWER daily point API v2 (community AG), T2M_MAX / T2M_MIN (MERRA-2, ~0.5° grid)",
    ...(terrain ? { terrain } : {}),
    ...(green ? { green } : {}),
  };
  await writeFile(join(outDir, `${s.id}.json`), JSON.stringify(out));
  console.log(`${s.id}: ${DAYS.length} days, IMERG ${imergNote}, terrain ${t ? "yes" : "no"}, green ${g ? "yes" : "no"}, ${Math.round(JSON.stringify(out).length / 1024)} KB`);
}
if (missingNotes.length) console.log(`still missing: ${missingNotes.join("; ")}`);
