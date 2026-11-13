// Downloads NASA GPM IMERG Final daily rainfall (GPM_3IMERGDF v07) for each
// site through the Giovanni time-series API. Needs an Earthdata Login token
// in ~/.earthdata-token (never printed, never committed).
// Usage: node scripts/fetch-imerg.mjs <outDir> [start] [end]
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const [outDir, start = "2001-01-01", end = "2025-12-31"] = process.argv.slice(2);
if (!outDir) throw new Error("outDir required");
await mkdir(outDir, { recursive: true });
const token = (await readFile(join(homedir(), ".earthdata-token"), "utf8")).trim();

const SITES = [
  { id: "south-wollo", lat: 11.13, lon: 39.63 },
  { id: "north-shewa", lat: 9.68, lon: 39.53 },
  { id: "bale", lat: 7.12, lon: 40.0 },
  { id: "east-gojjam", lat: 10.33, lon: 37.73 },
  { id: "south-tigray", lat: 12.78, lon: 39.53 },
];
const only = process.env.SITE;

for (const s of SITES) {
  if (only && s.id !== only) continue;
  const file = join(outDir, `${s.id}.csv`);
  if (existsSync(file)) { console.log(`${s.id}: cached`); continue; }
  const url = "https://api.giovanni.earthdata.nasa.gov/timeseries?" + new URLSearchParams({
    // Final run by default; PRODUCT=GPM_3IMERGDL_07 (Late run) covers the most recent months
    data: `${process.env.PRODUCT ?? "GPM_3IMERGDF_07"}_precipitation`,
    location: `[${s.lat},${s.lon}]`,
    time: `${start}T00:00:00/${end}T23:59:59`,
  });
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(600_000),
      });
      const body = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${body.slice(0, 300)}`);
      await writeFile(file, body);
      const lines = body.trim().split("\n");
      console.log(`${s.id}: ${lines.length} lines; head: ${lines.slice(0, 3).join(" | ").slice(0, 300)}`);
      break;
    } catch (e) {
      console.log(`${s.id} attempt ${attempt}: ${e.message}`);
      if (attempt === 3) process.exitCode = 1;
    }
  }
}
