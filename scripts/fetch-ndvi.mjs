// Downloads NASA MODIS MOD13Q1 (250 m, 16-day) NDVI around each site from the
// ORNL DAAC web service (no login), 2016–2025. Takes the median of a ~2 km
// square so one road or village pixel does not dominate. Writes lib/ndvi.json:
// a 23-step yearly greenness curve and each year's peak-season greenness.
// Usage: node scripts/fetch-ndvi.mjs <cacheDir>
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

const cacheDir = process.argv[2];
if (!cacheDir) throw new Error("cacheDir required");
await mkdir(cacheDir, { recursive: true });

const SITES = [
  { id: "south-wollo", lat: 11.13, lon: 39.63 },
  { id: "north-shewa", lat: 9.68, lon: 39.53 },
  { id: "bale", lat: 7.12, lon: 40.0 },
  { id: "east-gojjam", lat: 10.33, lon: 37.73 },
  { id: "south-tigray", lat: 12.78, lon: 39.53 },
];
const YEARS = [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025];
const WINDOWS = [[1, 145], [161, 305], [321, 366]]; // ≤10 composites per request

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

const out = { source: "NASA MODIS MOD13Q1 v061 NDVI, 250 m 16-day, via ORNL DAAC; median of ~2 km square", sites: {} };
for (const s of SITES) {
  const cacheFile = join(cacheDir, `${s.id}.json`);
  let points = existsSync(cacheFile) ? JSON.parse(await readFile(cacheFile, "utf8")) : [];
  const have = new Set(points.map((p) => p.date.slice(0, 4)));
  for (const y of YEARS) {
    if (have.has(String(y))) continue;
    for (const [a, b] of WINDOWS) {
      const url = `https://modis.ornl.gov/rst/api/v1/MOD13Q1/subset?latitude=${s.lat}&longitude=${s.lon}` +
        `&startDate=A${y}${String(a).padStart(3, "0")}&endDate=A${y}${String(b).padStart(3, "0")}` +
        `&kmAboveBelow=1&kmLeftRight=1&band=250m_16_days_NDVI`;
      for (let attempt = 1; ; attempt++) {
        try {
          const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(120_000) });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const j = await res.json();
          for (const sub of j.subset) {
            const vals = sub.data.filter((v) => v > -3000).map((v) => v * 0.0001); // -3000 = fill
            if (vals.length) points.push({ date: sub.calendar_date, ndvi: Math.round(median(vals) * 1000) / 1000 });
          }
          break;
        } catch (e) {
          if (attempt === 5) { console.log(`${s.id} ${y} ${a}: gave up (${e.message})`); break; }
        }
      }
    }
    await writeFile(cacheFile, JSON.stringify(points)); // resume-safe
    console.log(`${s.id} ${y}: ${points.length} composites so far`);
  }
  // 23-step climatology by day of year, and each year's Kiremt-season peak
  const doyOf = (d) => Math.round((Date.parse(d) - Date.UTC(+d.slice(0, 4), 0, 1)) / 86_400_000) + 1;
  const steps = Array.from({ length: 23 }, () => []);
  for (const p of points) steps[Math.min(22, Math.floor((doyOf(p.date) - 1) / 16))].push(p.ndvi);
  const peaks = YEARS.map((y) => {
    const v = points.filter((p) => p.date.startsWith(String(y)) && doyOf(p.date) >= 213 && doyOf(p.date) <= 305).map((p) => p.ndvi);
    return { year: y, peak: v.length ? Math.max(...v) : null };
  });
  out.sites[s.id] = {
    curve: steps.map((v) => (v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 1000) / 1000 : null)),
    peaks,
  };
}
await writeFile(join(import.meta.dirname, "..", "lib", "ndvi.json"), JSON.stringify(out, null, 1));
console.log("wrote lib/ndvi.json");
