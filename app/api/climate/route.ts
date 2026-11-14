// GET /api/climate?lat=&lon= → LocationData (lib/contracts.ts) for any point on
// Earth, from the NASA POWER daily point API (community AG, 2001–2025).
// Showcase places ship precomputed data in /data/<id>.json; this route covers
// everywhere else. Responses are cached in memory and on disk under
// .cache/power/, keyed by the POWER grid cell (MERRA-2: 0.5° lat × 0.625° lon),
// because every point inside one cell gets the same NASA numbers.
// `soil` (GWETROOT) was added later: cache files written before it simply lack
// `soil` and are still served as they are (the field is optional).
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { LocationData } from "../../../lib/contracts.ts";

export const maxDuration = 300; // POWER can take 30 s to 3 min from here

const POWER = "https://power.larc.nasa.gov/api/temporal/daily/point";
const START = "20010101";
const END = "20251231";
const DAYS = 9131; // 2001-01-01 … 2025-12-31
const CACHE_DIR = join(process.cwd(), ".cache", "power");
const ATTEMPT_MS = 180_000;
const BUDGET_MS = 280_000; // stay under maxDuration across retries

/** Everything except the requested point's own lat/lon. */
type CellData = Omit<LocationData, "lat" | "lon"> & { cell: { lat: number; lon: number } };

const memory = new Map<string, CellData>();
const inFlight = new Map<string, Promise<CellData>>();

class UpstreamError extends Error {
  readonly status: 502 | 504;
  constructor(message: string, status: 502 | 504) { super(message); this.status = status; }
}

function cellOf(lat: number, lon: number) {
  const i = Math.round(lat / 0.5);
  let j = Math.round(lon / 0.625);
  if (j * 0.625 > 180) j -= 576; // wrap so 180°E and 180°W share a cell
  const cLat = Math.max(-90, Math.min(90, i * 0.5));
  const cLon = j * 0.625;
  return { key: `${i}_${j}`, lat: cLat, lon: cLon };
}

const r1 = (v: number) => Math.round(v * 10) / 10;

async function fetchPower(lat: number, lon: number): Promise<CellData> {
  const url = `${POWER}?` + new URLSearchParams({
    parameters: "PRECTOTCORR,T2M_MAX,T2M_MIN,GWETROOT",
    community: "AG",
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    start: START,
    end: END,
    format: "JSON",
  });
  const deadline = Date.now() + BUDGET_MS;
  let last: UpstreamError = new UpstreamError("NASA POWER did not answer", 504);
  for (let attempt = 1; attempt <= 3; attempt++) { // first try + 2 retries
    const left = deadline - Date.now();
    if (left < 5_000) break;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(Math.min(ATTEMPT_MS, left)) });
      if (!res.ok) {
        const text = (await res.text()).slice(0, 300);
        last = new UpstreamError(`NASA POWER answered HTTP ${res.status}: ${text}`, 502);
        if (res.status >= 400 && res.status < 500 && res.status !== 429) break; // our request is wrong; retrying won't help
        continue;
      }
      const json = await res.json();
      return toCellData(json);
    } catch (e) {
      const err = e as Error;
      last = err instanceof UpstreamError ? err
        : err.name === "TimeoutError" || err.name === "AbortError"
          ? new UpstreamError("NASA POWER took too long to answer", 504)
          : new UpstreamError(`Could not reach NASA POWER (${err.message})`, 502);
    }
  }
  throw last;
}

type PowerJson = {
  geometry?: { coordinates?: number[] };
  header?: { fill_value?: number };
  properties?: { parameter?: Record<string, Record<string, number>> };
};

function toCellData(json: PowerJson): CellData {
  const p = json.properties?.parameter;
  const coords = json.geometry?.coordinates;
  if (!p?.PRECTOTCORR || !p.T2M_MAX || !p.T2M_MIN || !coords) {
    throw new UpstreamError("NASA POWER sent an unexpected response", 502);
  }
  const fill = json.header?.fill_value ?? -999;
  const days: string[] = [];
  for (let t = Date.UTC(2001, 0, 1), i = 0; i < DAYS; i++, t += 86_400_000) {
    days.push(new Date(t).toISOString().slice(0, 10).replaceAll("-", ""));
  }
  let gaps = 0;
  const series = (key: string, min = -Infinity) => {
    let prev: number | null = null;
    return days.map((d) => {
      const v = p[key][d];
      if (v === undefined || v === null || v === fill || !Number.isFinite(v)) { gaps++; return prev ?? 0; }
      prev = Math.max(min, r1(v));
      return prev;
    });
  };
  const rain = series("PRECTOTCORR", 0);
  const tmax = series("T2M_MAX");
  const tmin = series("T2M_MIN").map((v, i) => Math.min(v, tmax[i]));
  if (gaps > DAYS) throw new UpstreamError("NASA POWER has no data for this point", 502);
  // Root-zone soil wetness (0–1). Optional: a cell without it still serves rain/temperature.
  let soil: number[] | undefined;
  if (p.GWETROOT) {
    let prev: number | null = null, soilGaps = 0;
    soil = days.map((d) => {
      const v = p.GWETROOT[d];
      if (v === undefined || v === null || v === fill || !Number.isFinite(v)) { soilGaps++; return prev ?? 0; }
      prev = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
      return prev;
    });
    if (soilGaps > DAYS / 2) soil = undefined;
  }
  return {
    start: "2001-01-01",
    elevation: Math.round(coords[2] ?? 0),
    rain, tmax, tmin,
    ...(soil ? { soil } : {}),
    rainSource: "NASA POWER PRECTOTCORR (MERRA-2 model) — satellite rainfall not loaded for this point",
    tempSource: "NASA POWER",
    cell: { lat: coords[1], lon: coords[0] },
  };
}

async function load(lat: number, lon: number): Promise<{ data: CellData; from: string }> {
  const cell = cellOf(lat, lon);
  const hit = memory.get(cell.key);
  if (hit) return { data: hit, from: "memory" };
  const file = join(CACHE_DIR, `${cell.key}.json`);
  try {
    const data = JSON.parse(await readFile(file, "utf8")) as CellData;
    if (data.rain?.length === DAYS) { memory.set(cell.key, data); return { data, from: "disk" }; }
  } catch { /* not cached yet */ }

  let pending = inFlight.get(cell.key);
  if (!pending) {
    // Ask POWER for the cell centre so every point in the cell shares one answer.
    pending = fetchPower(cell.lat, cell.lon).then(async (data) => {
      memory.set(cell.key, data);
      try {
        await mkdir(CACHE_DIR, { recursive: true });
        const tmp = `${file}.${process.pid}.tmp`;
        await writeFile(tmp, JSON.stringify(data));
        await rename(tmp, file);
      } catch { /* a read-only disk only loses the cache */ }
      return data;
    }).finally(() => inFlight.delete(cell.key));
    inFlight.set(cell.key, pending);
  }
  return { data: await pending, from: "nasa-power" };
}

function bad(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const latS = params.get("lat"), lonS = params.get("lon");
  if (latS === null || lonS === null || latS.trim() === "" || lonS.trim() === "") return bad("lat and lon are required, e.g. ?lat=9.03&lon=38.74", 400);
  const lat = Number(latS), lon = Number(lonS);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) return bad("lat must be a number from -90 to 90", 400);
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) return bad("lon must be a number from -180 to 180", 400);

  try {
    const { data, from } = await load(lat, lon);
    const { cell: _cell, ...rest } = data;
    void _cell;
    const body: LocationData = { ...rest, lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 };
    return Response.json(body, {
      headers: { "Cache-Control": "public, max-age=604800", "X-Zer-Source": from },
    });
  } catch (e) {
    const err = e instanceof UpstreamError ? e : new UpstreamError(`Unexpected error: ${(e as Error).message}`, 502);
    return bad(`${err.message}. Try again in a minute; the 11 showcase places work without the internet.`, err.status);
  }
}
