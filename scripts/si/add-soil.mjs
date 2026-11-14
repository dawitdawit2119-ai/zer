// Adds `soil` (NASA POWER GWETROOT root-zone soil wetness, 0-1, 2 decimals,
// daily 2001-01-01..2025-12-31) to each showcase file public/data/<id>.json,
// taken from the raw POWER downloads <dataDir>/power/<id>.json (fetch-power-si.mjs).
// Every other field is left exactly as it is (rain stays IMERG); `soil` is
// placed right before `rainSource`. Checks that nothing else changed.
//
// Usage:   node scripts/si/add-soil.mjs [C:/Users/dawit/zer-data]
// Re-run:  idempotent; an existing `soil` is replaced with the same values.
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

const dataDir = process.argv[2] ?? "C:/Users/dawit/zer-data";
const root = join(import.meta.dirname, "..", "..");
const { PLACES } = await import(new URL("../../lib/places.ts", import.meta.url).href);

const DAYS = [];
for (let t = Date.UTC(2001, 0, 1); t <= Date.UTC(2025, 11, 31); t += 86_400_000) {
  DAYS.push(new Date(t).toISOString().slice(0, 10).replaceAll("-", ""));
}

for (const p of PLACES.filter((x) => x.showcase)) {
  const rawFile = join(dataDir, "power", `${p.id}.json`);
  if (!existsSync(rawFile)) { console.log(`${p.id}: no POWER download yet — skipped`); process.exitCode = 1; continue; }
  const raw = JSON.parse(await readFile(rawFile, "utf8"));
  const g = raw.properties.parameter.GWETROOT;
  const fill = raw.header?.fill_value ?? -999;
  let prev = null, gaps = 0;
  const soil = DAYS.map((d) => {
    const v = g?.[d];
    if (v === undefined || v === null || v === fill || !Number.isFinite(v)) { gaps++; return prev ?? 0; }
    prev = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
    return prev;
  });
  const file = join(root, "public", "data", `${p.id}.json`);
  const text = await readFile(file, "utf8");
  const old = JSON.parse(text);
  if (old.rain.length !== soil.length) throw new Error(`${p.id}: rain has ${old.rain.length} days, soil ${soil.length}`);
  const out = {};
  for (const [k, v] of Object.entries(old)) {
    if (k === "soil") continue;
    if (k === "rainSource") out.soil = soil;
    out[k] = v;
  }
  if (!("soil" in out)) out.soil = soil;
  const { soil: _s, ...restNew } = out; const { soil: _o, ...restOld } = old;
  if (!isDeepStrictEqual(restNew, restOld)) throw new Error(`${p.id}: other fields changed`);
  await writeFile(file, JSON.stringify(out));
  console.log(`${p.id}: soil ${soil.length} days (${gaps} filled), mean ${(soil.reduce((a, b) => a + b, 0) / soil.length).toFixed(2)}`);
}
