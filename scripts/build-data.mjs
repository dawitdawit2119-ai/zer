// Converts raw NASA POWER downloads into compact per-site files the app ships
// with (so it works offline and the demo never depends on event wifi).
// Rainfall comes from GPM IMERG (satellite) when available; NASA POWER's
// model rainfall is kept as `rainModel` so the app can compare the two.
// Usage: node scripts/build-data.mjs <powerDir> [imergDir]
import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

// Usage: node scripts/build-data.mjs <powerDir> [imergFinalDir] [imergLateDir]
const [rawDir, imergDir, lateDir] = process.argv.slice(2);
if (!rawDir) throw new Error("powerDir required");

/** Final-run IMERG, with Late-run IMERG filling the most recent months. */
async function readImerg(id) {
  const fin = await readImergCsv(imergDir, id);
  if (!fin) return null;
  const late = await readImergCsv(lateDir, id);
  let fromLate = 0;
  if (late) for (const [d, v] of late) if (!fin.has(d)) { fin.set(d, v); fromLate++; }
  if (fromLate) console.log(`  ${id}: ${fromLate} recent days from IMERG Late run`);
  return fin;
}

/** Giovanni CSV → Map("YYYYMMDD" → mm/day). */
async function readImergCsv(dir, id) {
  const file = dir && join(dir, `${id}.csv`);
  if (!file || !existsSync(file)) return null;
  const lines = (await readFile(file, "utf8")).split(/\r?\n/);
  const undef = Number(lines.find((l) => l.startsWith("undef,"))?.split(",")[1] ?? -9999.9);
  const start = lines.findIndex((l) => l.startsWith("Timestamp"));
  const m = new Map();
  for (const l of lines.slice(start + 1)) {
    const [ts, v] = l.split(",");
    if (!ts || v === undefined) continue;
    const n = Number(v);
    if (Number.isFinite(n) && n !== undef) m.set(ts.slice(0, 10).replaceAll("-", ""), n);
  }
  return m;
}
const outDir = join(import.meta.dirname, "..", "public", "data");
await mkdir(outDir, { recursive: true });

const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;

for (const file of (await readdir(rawDir)).filter((f) => f.endsWith(".json"))) {
  const raw = JSON.parse(await readFile(join(rawDir, file), "utf8"));
  const p = raw.properties.parameter;
  const fill = raw.header.fill_value;
  const days = Object.keys(p.PRECTOTCORR).sort();
  const series = (key, round) => {
    let prev = null;
    let gaps = 0;
    const out = days.map((d) => {
      const v = p[key][d];
      if (v === undefined || v === fill) { gaps++; return prev ?? 0; } // carry last value over gaps
      prev = round(v);
      return prev;
    });
    if (gaps) console.log(`  ${file} ${key}: filled ${gaps} missing days`);
    return out;
  };
  const [lon, lat, elevation] = raw.geometry.coordinates;
  const start = `${days[0].slice(0, 4)}-${days[0].slice(4, 6)}-${days[0].slice(6, 8)}`;
  const id = file.replace(/\.json$/, "");
  const imerg = await readImerg(id);
  const rainModel = series("PRECTOTCORR", r1);
  let rain = rainModel, rainSource = "NASA POWER PRECTOTCORR (MERRA-2 model)";
  if (imerg) {
    let missing = 0;
    rain = days.map((d, i) => {
      const v = imerg.get(d);
      if (v === undefined) { missing++; return rainModel[i]; } // fall back for the odd missing day
      return r1(v);
    });
    rainSource = "NASA GPM IMERG daily v07 — Final run (GPM_3IMERGDF), Late run (GPM_3IMERGDL) for the latest months — via Giovanni";
    console.log(`  ${id}: IMERG rain, ${missing} days filled from POWER`);
  }
  const out = {
    source: "NASA POWER daily point API v2 (community AG) for temperature; rain as noted",
    rainSource,
    lat, lon, elevation: Math.round(elevation), start,
    rain,
    rainModel,
    tmax: series("T2M_MAX", r1),
    tmin: series("T2M_MIN", r1),
    soilWet: series("GWETROOT", r2),
  };
  await writeFile(join(outDir, file), JSON.stringify(out));
  console.log(`${file}: ${days.length} days from ${start}, ${Math.round(JSON.stringify(out).length / 1024)} KB`);
}
