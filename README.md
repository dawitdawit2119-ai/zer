# Zer · ዘር — what should this field grow next?

**NASA Space Apps Challenge 2026 — "Field Shift: Adapting Farms with NASA Data"**

Zer turns 25 years of NASA Earth observations into crop-rotation choices for **any farm on Earth**, with **Ethiopia in depth**. It compares the rotation a farmer grows now with two alternatives and shows **what you gain, what it costs, how risky it is, and how sure we are**. It works in **English and Amharic (አማርኛ)** and **offline** on a phone.

## What you can do

1. **Place:** a real satellite map of the Earth. NASA Blue Marble zoomed out; zoomed in you see the actual fields. **On a date** shows the real NASA Landsat / Sentinel-2 photo (30 m, from 2013) for any month, with Zer picking the clearest pass itself; **Greenness** lays NASA MODIS NDVI (2001 → now) over it. Pick one of 11 showcase farms (5 Ethiopian areas + Nebraska, Punjab, Western Kenya, Mato Grosso, the Sahel, Castilla y León), tap **any point on land** for live NASA data, or use your location. Map layers colour farms by season-start shift, failed seasons, frost, rain trend or erosion.
2. **Your farm:** soil, slope, rain-fed or irrigated, cover crop, current rotation, and priorities (food, income, soil, water, fertilizer cost, animal feed).
3. **Climate:** when the rains (or the frost-free season) really start each year, early vs recent decade, season rain, ranges for frost/heat/heavy rain, honest trend strength, erosion risk, satellite greenness, and **satellite vs weather model** rainfall.
4. **Field calendar:** when each crop occupies the field and when it lies bare, with the MODIS greenness curve.
5. **Compare:** current rotation vs Option A vs Option B. Nine scores **with uncertainty ranges**, a **confidence** label with reasons, **trade-offs** (gains vs costs), why / evidence / benefits / what we don't know / risks, and **what-if** sliders for rain and temperature.
6. **Season Replay:** "If you had farmed this way since 2001…", every real season, good / weak / failed, and why.
7. **The model:** a small, honest statistical model of how season climate drives crop greenness, with its accuracy and limits.
8. **Ask Zer:** an AI that explains the results in plain language, using only the computed numbers.
9. **Data & sources.**

## NASA data

| Dataset | Use |
|---|---|
| **GPM IMERG v07** daily (Final + Late run), 2001–2025, via Giovanni | Rainfall: season onset, dry spells, heavy storms (showcase farms) |
| **NASA POWER** daily (AG community) | Temperature, frost, heat, evapotranspiration; rain for live points |
| **SRTM GL3** (~90 m), LP DAAC | Ground elevation and slope → erosion risk |
| **MODIS MOD13Q1 NDVI** (250 m), ORNL DAAC, 2016–2025 | Crop greenness, bare-field periods, weak seasons, SI model target |
| **NASA GIBS** imagery: Blue Marble, MODIS Terra true colour, **HLS** (Harmonized Landsat Sentinel-2, 30 m), MODIS 16-day NDVI | The satellite map: the real land on any date |

Also: Esri World Imagery (sharp close-up photos and place names on the map), geoBoundaries (Ethiopia regions), FAO-56 / FEWS NET WRSI method, Ethiopian field studies on legume rotations.

## Run it

```bash
npm install
cp .env.example .env.local   # add OPENROUTER_API_KEY for the AI chat (optional)
npm run dev                  # http://localhost:3000
```

Fonts and all showcase data ship inside the repo, so **building and running need no internet**. Only the satellite imagery, live map points and Ask Zer do.

See **[docs/DEVELOPER-GUIDE.md](docs/DEVELOPER-GUIDE.md)** for architecture, the data pipeline and conventions.

## Honest limits

- Weather grids are ~11 km (IMERG rain) and ~50 km (POWER temperature; POWER rain for live points, which is less reliable).
- One main crop per year: real double cropping (e.g. Punjab rice + wheat) is simplified.
- Crop parameters are general values. Local varieties and advice from extension officers come first.
- The SI model is deliberately small and its fit is weak. The app says so.

Zer **supports** the farmer's decision; it does not replace their judgment or their local extension officer / Development Agent.
