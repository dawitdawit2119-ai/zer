// Downloads NASA SRTM GL3 (3 arc-second, ~90 m) tiles from LP DAAC and computes,
// for a ~5 km window around each site: elevation and the share of land on
// gentle / moderate / steep slopes. Writes lib/terrain.json.
// Needs ~/.earthdata-token. Usage: node scripts/fetch-srtm.mjs <cacheDir>   (SITE=id,id to limit)
// SRTM covers 60°N–56°S. If Node's fetch cannot connect, pre-download
// <tile>.SRTMGL3.hgt.zip into <cacheDir> with curl; the script reads the zip.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";

const cacheDir = process.argv[2];
if (!cacheDir) throw new Error("cacheDir required");
await mkdir(cacheDir, { recursive: true });
const token = (await readFile(join(homedir(), ".earthdata-token"), "utf8")).trim();

import { SITES } from "./places.mjs";
const HALF = 0.05; // degrees each side (~5.5 km)
const N = 1201; // samples per tile side for 3 arc-second data

const tileName = (lat, lon) =>
  `${lat >= 0 ? "N" : "S"}${String(Math.abs(Math.floor(lat))).padStart(2, "0")}` +
  `${lon >= 0 ? "E" : "W"}${String(Math.abs(Math.floor(lon))).padStart(3, "0")}`;

async function getTile(name) {
  const hgt = join(cacheDir, `${name}.hgt`);
  const zip = join(cacheDir, `${name}.SRTMGL3.hgt.zip`); // may be pre-downloaded with curl on slow links
  if (!existsSync(hgt)) {
    const url = `https://data.lpdaac.earthdatacloud.nasa.gov/lp-prod-protected/SRTMGL3.003/${name}.SRTMGL3.hgt/${name}.SRTMGL3.hgt.zip`;
    let buf = existsSync(zip) ? await readFile(zip) : undefined;
    for (let attempt = 1; !buf; attempt++) {
      try {
        const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(300_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
        buf = Buffer.from(await res.arrayBuffer());
        break;
      } catch (e) {
        console.log(`${name} attempt ${attempt}: ${e.message}`);
        if (attempt === 4) throw e;
      }
    }
    // minimal zip reader: first local file entry
    if (buf.readUInt32LE(0) !== 0x04034b50) throw new Error(`${name}: not a zip`);
    const method = buf.readUInt16LE(8);
    const size = buf.readUInt32LE(18);
    const start = 30 + buf.readUInt16LE(26) + buf.readUInt16LE(28);
    const data = buf.subarray(start, start + size);
    await writeFile(hgt, method === 8 ? inflateRawSync(data) : data);
  }
  const raw = await readFile(hgt);
  if (raw.length !== N * N * 2) throw new Error(`${name}: unexpected size ${raw.length}`);
  return raw;
}

const tiles = new Map();
async function elev(lat, lon) {
  const name = tileName(lat, lon);
  if (!tiles.has(name)) tiles.set(name, getTile(name)); // store the promise so parallel calls share one download
  const t = await tiles.get(name);
  const row = Math.round((Math.floor(lat) + 1 - lat) * (N - 1));
  const col = Math.round((lon - Math.floor(lon)) * (N - 1));
  const v = t.readInt16BE((row * N + col) * 2);
  return v === -32768 ? null : v; // void
}

const termFile = join(import.meta.dirname, "..", "lib", "terrain.json");
const out = existsSync(termFile) ? JSON.parse(await readFile(termFile, "utf8")).sites : {};
let failed = 0;
for (const s of SITES) {
 try {
  const step = 3 / 3600;
  const dy = step * 111_320;
  const dx = step * 111_320 * Math.cos((s.lat * Math.PI) / 180);
  const slopes = [];
  for (let lat = s.lat - HALF; lat <= s.lat + HALF; lat += step) {
    for (let lon = s.lon - HALF; lon <= s.lon + HALF; lon += step) {
      const [c, e, w, n, so] = await Promise.all([
        elev(lat, lon), elev(lat, lon + step), elev(lat, lon - step), elev(lat + step, lon), elev(lat - step, lon),
      ]);
      if ([c, e, w, n, so].some((v) => v === null)) continue;
      const gx = (e - w) / (2 * dx), gy = (n - so) / (2 * dy);
      slopes.push(Math.hypot(gx, gy) * 100); // percent
    }
  }
  slopes.sort((a, b) => a - b);
  const share = (lo, hi) => Math.round((slopes.filter((p) => p >= lo && p < hi).length / slopes.length) * 100);
  out[s.id] = {
    elevation: await elev(s.lat, s.lon),
    windowKm: Math.round(HALF * 2 * 111),
    medianSlopePct: Math.round(slopes[Math.floor(slopes.length / 2)]),
    flat: share(0, 3), gentle: share(3, 8), moderate: share(8, 15), steep: share(15, 30), verySteep: share(30, Infinity),
  };
  console.log(s.id, JSON.stringify(out[s.id]));
 } catch (e) {
  failed++;
  console.log(`${s.id}: no terrain (${e.message}) — download the tile zips with curl into the cache and run again`);
 }
}
if (failed) process.exitCode = 1;
await writeFile(termFile,
  JSON.stringify({ source: "NASA SRTM GL3 v003 (LP DAAC), ~90 m; slope share within the window", sites: out }, null, 2));
