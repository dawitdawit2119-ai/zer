// Downloads 2001-2025 daily NASA POWER data for each pilot site.
// Usage: node fetch-power.mjs <outDir>
import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

const outDir = process.argv[2];
if (!outDir) throw new Error("outDir required");
await mkdir(outDir, { recursive: true });

const SITES = [
  { id: "south-wollo", lat: 11.13, lon: 39.63 },
  { id: "north-shewa", lat: 9.68, lon: 39.53 },
  { id: "bale", lat: 7.12, lon: 40.0 },
  { id: "east-gojjam", lat: 10.33, lon: 37.73 },
  { id: "south-tigray", lat: 12.78, lon: 39.53 },
];
// PRECTOTCORR rain mm/day; T2M_MAX/T2M_MIN °C; RH2M %; ALLSKY_SFC_SW_DWN MJ/m2/day;
// WS2M m/s; GWETROOT root-zone soil wetness (0-1).
const PARAMS = "PRECTOTCORR,T2M_MAX,T2M_MIN,RH2M,ALLSKY_SFC_SW_DWN,WS2M,GWETROOT";

import { existsSync } from "node:fs";
for (const s of SITES) {
  if (existsSync(join(outDir, `${s.id}.json`))) { console.log(`${s.id}: cached`); continue; }
  const url = `https://power.larc.nasa.gov/api/temporal/daily/point?parameters=${PARAMS}&community=AG&longitude=${s.lon}&latitude=${s.lat}&start=20010101&end=20251231&format=JSON`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(180_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const json = await res.json();
      await writeFile(join(outDir, `${s.id}.json`), JSON.stringify(json));
      const days = Object.keys(json.properties.parameter.PRECTOTCORR).length;
      console.log(`${s.id}: ${days} days, elevation ${json.geometry.coordinates[2]} m`);
      break;
    } catch (e) {
      console.log(`${s.id} attempt ${attempt} failed: ${e.message}`);
      if (attempt === 3) process.exitCode = 1;
    }
  }
}
