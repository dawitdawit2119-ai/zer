// Downloads NASA POWER daily data 2001-01-01..2025-12-31 (community AG) for every
// SI training point in scripts/si/training-points.json:
// PRECTOTCORR, T2M_MAX, T2M_MIN, GWETROOT, ALLSKY_SFC_SW_DWN, RH2M, WS2M.
// Writes the raw POWER JSON to <dataDir>/power/<id>.json.
//
// Usage:   node scripts/si/fetch-power-si.mjs [C:/Users/dawit/zer-data]
//          (ONLY=id,id limits the run; showcase points come first)
// Resume:  a point whose file exists and parses with all 7 parameters is
//          skipped; files are written atomically (.part then rename), so a
//          killed run never leaves a half file. Safe to re-run any time.
// Gentle:  at most 4 requests in flight, 180 s timeout, retries with backoff.
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

const dataDir = process.argv[2] ?? "C:/Users/dawit/zer-data";
const outDir = join(dataDir, "power");
await mkdir(outDir, { recursive: true });

const PARAMS = ["PRECTOTCORR", "T2M_MAX", "T2M_MIN", "GWETROOT", "ALLSKY_SFC_SW_DWN", "RH2M", "WS2M"];
const DAYS = 9131;
const CONC = 4;
const TRIES = 6;

const doc = JSON.parse(await readFile(new URL("./training-points.json", import.meta.url), "utf8"));
const only = process.env.ONLY?.split(",").map((s) => s.trim()).filter(Boolean);
const points = doc.points.filter((p) => !only || only.includes(p.id))
  .sort((a, b) => (b.showcase ? 1 : 0) - (a.showcase ? 1 : 0));

async function complete(file) {
  if (!existsSync(file)) return false;
  try {
    const j = JSON.parse(await readFile(file, "utf8"));
    const p = j.properties?.parameter;
    return PARAMS.every((k) => p?.[k] && Object.keys(p[k]).length >= DAYS);
  } catch { return false; }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ok = 0, cached = 0, failed = [];

async function one(p) {
  const file = join(outDir, `${p.id}.json`);
  if (await complete(file)) { cached++; return; }
  const url = `https://power.larc.nasa.gov/api/temporal/daily/point?parameters=${PARAMS.join(",")}` +
    `&community=AG&longitude=${p.lon}&latitude=${p.lat}&start=20010101&end=20251231&format=JSON`;
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(180_000) });
      if (!res.ok) {
        const t = (await res.text()).slice(0, 200);
        if (res.status >= 400 && res.status < 500 && res.status !== 429) throw Object.assign(new Error(`HTTP ${res.status}: ${t}`), { fatal: true });
        throw new Error(`HTTP ${res.status}: ${t}`);
      }
      const text = await res.text();
      const j = JSON.parse(text);
      const par = j.properties?.parameter;
      if (!PARAMS.every((k) => par?.[k] && Object.keys(par[k]).length >= DAYS)) throw new Error("incomplete response");
      await writeFile(file + ".part", text);
      await rename(file + ".part", file);
      ok++;
      console.log(`${p.id}: ok (${p.region})`);
      return;
    } catch (e) {
      console.log(`${p.id} attempt ${attempt} failed: ${e.message}`);
      if (e.fatal || attempt === TRIES) { failed.push(p.id); return; }
      await sleep(Math.min(120_000, 5_000 * 2 ** (attempt - 1)) + Math.random() * 2000);
    }
  }
}

let next = 0;
await Promise.all(Array.from({ length: CONC }, async () => {
  while (next < points.length) await one(points[next++]);
}));
console.log(`done: ${ok} downloaded, ${cached} cached, ${failed.length} failed${failed.length ? ": " + failed.join(",") : ""}`);
if (failed.length) process.exitCode = 1;
