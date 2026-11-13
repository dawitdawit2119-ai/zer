# Zer · ዘር — crop rotations for a changing climate

**NASA Space Apps Challenge 2026 — "Field Shift: Adapting Farms with NASA Data"**

Zer turns 25 years of NASA Earth observations into crop-rotation choices for Ethiopian smallholder farmers and the Development Agents (የልማት ሠራተኛ) who advise them. It works in **Amharic and English**, runs **offline** on a cheap phone, and always compares the farmer's **current rotation** with two alternatives, explaining **why**, the **evidence**, the **benefits**, **what we don't know**, and the **risks to check locally**.

## What it does

1. **Your farm:** pick an area on the map of Ethiopia, your soil (ጥቁር / ቀይ አፈር), your field's slope, what you grow now, and what matters to you (food, income, soil, water, fertilizer cost, animal feed).
2. **Your climate:** when Belg and Kiremt really start each year (2001–2025), season rain, frost, heat, heavy rain, erosion risk from terrain, and satellite crop greenness. Includes a "satellite vs weather model" comparison.
3. **Field calendar:** Ethiopian months, when the field is busy or bare, and the MODIS greenness curve.
4. **Compare rotations:** the current rotation plus two suggestions, nine scores each, the five explanation sections, "what if" sliders for rain and temperature, and **Ask Zer**, an AI that explains the results in plain Amharic using only the computed numbers.

## NASA data used

| Dataset | Use |
|---|---|
| **GPM IMERG v07** daily (Final + Late run), 2001–2025, via Giovanni | Rainfall: season onset, dry spells, heavy storms |
| **NASA POWER** daily (AG community) | Temperature, frost, heat; reference evapotranspiration (Hargreaves) |
| **SRTM GL3** (~90 m), LP DAAC | True ground elevation and slope → erosion risk |
| **MODIS MOD13Q1 NDVI** (250 m, 16-day), ORNL DAAC, 2016–2025 | Field greenness, bare-field periods, weak seasons |

Other sources: geoBoundaries ETH ADM1 (CC BY 4.0) for the map; FAO-56 / FEWS NET WRSI method for crop water satisfaction; Ethiopian field studies for legume rotation effects (see the app's "Data & sources" page).

## How it works

- `lib/climate.ts`: season onset (20 mm in 3 days, no 7-day dry spell in the next 30), soil-water bucket per soil type, WRSI, frost/heat counts, trends.
- `lib/rotation.ts`: per-crop success across 25 seasons (water, frost, heat, altitude), then rotation scores and the two best alternatives. Rules: change crop family every season, never two legumes in a row, always keep a staple cereal.
- `lib/explain.ts`: why / evidence / benefits / gaps / risks, generated from the numbers in both languages.
- `app/api/ask/route.ts`: "Ask Zer" via OpenRouter. The model receives only the computed fact sheet (`lib/facts.ts`) and is told to explain, never invent numbers.
- `public/sw.js`: offline support. The app and all NASA data are saved on the device.

Zer **supports** the farmer's decision; it does not replace their judgment or their Development Agent's advice.

## Run it

```bash
npm install
cp .env.example .env.local   # add OPENROUTER_API_KEY for the AI chat (optional)
npm run dev                  # http://localhost:3000
```

### Rebuild the data (optional)

Needs a free NASA Earthdata account and a token saved in `~/.earthdata-token` (never commit it).

```bash
node scripts/fetch-power.mjs <rawPowerDir>
node scripts/fetch-imerg.mjs <rawImergDir>
PRODUCT=GPM_3IMERGDL_07 node scripts/fetch-imerg.mjs <rawLateDir> 2025-09-25 2025-12-31
node scripts/build-data.mjs <rawPowerDir> <rawImergDir> <rawLateDir>
node scripts/fetch-srtm.mjs <srtmCacheDir>
node scripts/fetch-ndvi.mjs <ndviCacheDir>
node scripts/build-map.mjs <geoBoundaries ETH ADM1 geojson>
node scripts/make-icons.mjs
```

## Known limits

- Weather grids are ~11 km (rain) to ~50 km (temperature); a hillside or valley can differ.
- Crop timings and needs are general Ethiopian values for common varieties. Local checking is needed.
- Market ratings are national, not local prices.
- NASA SMAP soil moisture and ENACTS station data are the next validation steps.
