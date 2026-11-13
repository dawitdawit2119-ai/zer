// Downloads NASA MODIS MOD13Q1 (250 m, 16-day) NDVI around each showcase place
// from the ORNL DAAC web service (no login), 2016–2025. Takes the median of a
// ~2 km square so one road or village pixel does not dominate. Writes
// lib/ndvi.json: a 23-step yearly greenness curve and each year's peak
// greenness inside the place's main growing season.
// Resume-safe: every finished request window is cached, so a dropped
// connection only costs the window in flight.
// Usage: node scripts/fetch-ndvi.mjs <cacheDir>      (SITE=id,id to limit)
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { SITES } from "./places.mjs";

const cacheDir = process.argv[2];
if (!cacheDir) throw new Error("cacheDir required");
await mkdir(cacheDir, { recursive: true });

const YEARS = [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025];
const WINDOWS = [[1, 145], [161, 305], [321, 366]]; // ≤10 composites per request

/** Day-of-year window where the main crop's greenness peaks (null = whole year). */
const PEAK = {
  "south-wollo": [213, 305], "north-shewa": [213, 305], bale: [213, 305], "east-gojjam": [213, 305], "south-tigray": [213, 305], // Kiremt
  nebraska: [182, 258], // July–mid September, summer crops
  punjab: [213, 290], // monsoon (kharif) rice
  "western-kenya": [120, 210], // long-rains maize
  "mato-grosso": null, // soy peaks around the turn of the year: take the year's maximum
  "sahel-niger": [213, 280], // millet in August–early October
  "castilla-leon": [90, 160], // winter cereals green up April–May
};

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const doyOf = (d) => Math.round((Date.parse(d) - Date.UTC(+d.slice(0, 4), 0, 1)) / 86_400_000) + 1;

const outFile = join(import.meta.dirname, "..", "lib", "ndvi.json");
const out = existsSync(outFile) ? JSON.parse(await readFile(outFile, "utf8")) : { sites: {} };
out.source = "NASA MODIS MOD13Q1 v061 NDVI, 250 m 16-day, via ORNL DAAC; median of ~2 km square";
let incomplete = 0;

for (const s of SITES) {
  const cacheFile = join(cacheDir, `${s.id}.json`);
  const doneFile = join(cacheDir, `${s.id}.done.json`);
  const points = existsSync(cacheFile) ? JSON.parse(await readFile(cacheFile, "utf8")) : [];
  // Windows already fetched: from the done-list, or (older caches) any point inside the window.
  const done = new Set(existsSync(doneFile) ? JSON.parse(await readFile(doneFile, "utf8")) : []);
  for (const p of points) {
    const doy = doyOf(p.date);
    const w = WINDOWS.find(([a, b]) => doy >= a && doy <= b);
    if (w) done.add(`${p.date.slice(0, 4)}-${w[0]}`);
  }
  for (const y of YEARS) {
    let fetched = false;
    for (const [a, b] of WINDOWS) {
      const key = `${y}-${a}`;
      if (done.has(key)) continue;
      if (Date.UTC(y, 0, a) > Date.now() - 20 * 86_400_000) continue; // not published yet
      const url = `https://modis.ornl.gov/rst/api/v1/MOD13Q1/subset?latitude=${s.lat}&longitude=${s.lon}` +
        `&startDate=A${y}${String(a).padStart(3, "0")}&endDate=A${y}${String(b).padStart(3, "0")}` +
        `&kmAboveBelow=1&kmLeftRight=1&band=250m_16_days_NDVI`;
      for (let attempt = 1; ; attempt++) {
        try {
          const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(120_000) });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const j = await res.json();
          const seen = new Set(points.map((p) => p.date));
          for (const sub of j.subset) {
            const vals = sub.data.filter((v) => v > -3000).map((v) => v * 0.0001); // -3000 = fill
            if (vals.length && !seen.has(sub.calendar_date)) points.push({ date: sub.calendar_date, ndvi: Math.round(median(vals) * 1000) / 1000 });
          }
          done.add(key);
          fetched = true;
          break;
        } catch (e) {
          if (attempt === 5) { console.log(`${s.id} ${y} ${a}: gave up (${e.message})`); incomplete++; break; }
          await new Promise((r) => setTimeout(r, 3000 * attempt));
        }
      }
      points.sort((p, q) => p.date.localeCompare(q.date));
      await writeFile(cacheFile, JSON.stringify(points)); // resume-safe
      await writeFile(doneFile, JSON.stringify([...done]));
    }
    if (fetched) console.log(`${s.id} ${y}: ${points.length} composites so far`);
  }
  // 23-step climatology by day of year, and each year's main-season peak
  const steps = Array.from({ length: 23 }, () => []);
  for (const p of points) steps[Math.min(22, Math.floor((doyOf(p.date) - 1) / 16))].push(p.ndvi);
  const win = PEAK[s.id] ?? null;
  const peaks = YEARS.map((y) => {
    const v = points
      .filter((p) => p.date.startsWith(String(y)) && (!win || (doyOf(p.date) >= win[0] && doyOf(p.date) <= win[1])))
      .map((p) => p.ndvi);
    return { year: y, peak: v.length ? Math.max(...v) : null };
  });
  out.sites[s.id] = {
    curve: steps.map((v) => (v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 1000) / 1000 : null)),
    peaks,
  };
  const perYear = YEARS.map((y) => points.filter((p) => p.date.startsWith(String(y))).length);
  console.log(`${s.id}: composites per year ${perYear.join(",")}`);
}
await writeFile(outFile, JSON.stringify(out, null, 1));
console.log(`wrote lib/ndvi.json${incomplete ? ` — ${incomplete} windows failed, run again to fill them` : ""}`);
if (incomplete) process.exitCode = 1;
