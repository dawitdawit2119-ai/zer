# Zer · ዘር: what should this field grow next?

**NASA Space Apps Challenge 2026 · Challenge: "Field Shift: Adapting Farms with NASA Data"**

> *Zer* (ዘር) means **seed** in Amharic.

Zer turns **25 years of NASA Earth observations** into a clear answer to one question a farmer asks every year: **"Should I keep growing what I grow now, or change?"**

- It works for **any farm on Earth**, and covers **Ethiopia in depth**.
- It compares the farmer's current crop rotation with **two better options**. For each one it shows **what you gain, what it costs, how risky it is, and how sure we are**.
- It speaks **English and Amharic (አማርኛ)**, uses the Ethiopian calendar in Amharic, and works **offline on a phone** once visited.

---

## 1. The problem

The climate is moving the farming calendar:

- Rains start later or end earlier.
- Frost-free seasons shift.
- Heavy storms wash away topsoil on steep fields.

A farmer who plants by habit, the way their parents did, now loses whole seasons.

The data to see this already exists. NASA has measured rain, temperature, soil moisture, terrain and crop greenness everywhere on Earth for 25 years. But it sits in scientific formats that a smallholder farmer, or the extension officer (in Ethiopia, the Development Agent) advising them, cannot use.

**Zer closes that gap.** It reads the NASA data for one field and turns it into a decision in plain words.

## 2. What the app does

The app is a short guided flow. Every screen works in English and Amharic, in light and dark mode, on a phone or a laptop.

| Step | What the farmer sees |
|---|---|
| **1. Place** | **A real satellite map of the Earth.**<br>• Zoomed out it shows NASA Blue Marble; zoomed in, the farmer's actual fields.<br>• **On a date** shows the real NASA **Landsat / Sentinel-2 (HLS, 30 m)** photo of any month since 2013. Zer searches nearby dates and picks the clearest, least cloudy pass itself.<br>• **Greenness** lays NASA MODIS NDVI (2001 to now) over the map.<br>• Choose one of 11 showcase farms, tap **any point on land** for live NASA data, or use **My location**. |
| **2. Your farm** | Soil type, slope, rain-fed or irrigated, cover crop, current rotation, and priorities (food, income, soil, water, fertilizer cost, animal feed). |
| **3. Climate** | • When the rains (or the frost-free season) really start each year, and how that changed between the early and the recent decade.<br>• Season rain, frost, heat and heavy-rain ranges.<br>• Honest trend strength ("no clear trend" when there is none).<br>• Erosion risk from the terrain.<br>• Satellite greenness, and **satellite vs weather-model rainfall** side by side. |
| **4. Field calendar** | When each crop is in the field and when the field lies bare, drawn over the real MODIS greenness curve. |
| **5. Compare** | • Current rotation vs **Option A** vs **Option B**.<br>• Scores with **uncertainty ranges** and a **confidence label with reasons**.<br>• Trade-offs (gains vs costs), evidence, risks, and what we don't know.<br>• **What-if sliders** for rain and temperature, with a **climate outlook**: how often seasons would fail. |
| **6. Season Replay** | *"If you had farmed this way since 2001…"*: every real season marked good, weak or failed, with the reason. |
| **7. The model** | The SI (machine-learning) model: where it learned, how accurate it is on places it never saw, what drives it, and its prediction for this farm, with a reason for each season. |
| **8. Ask Zer** | An AI that explains the results in the farmer's language, using **only the numbers Zer computed**. It never invents data. |
| **9. Data & sources** | Every dataset, with its link and its limits. |

### Showcase farms

**Ethiopia:** East Gojjam, North Shewa, South Wollo, South Tigray, Bale.

**World:** Nebraska (USA), Punjab (India), Western Kenya, Mato Grosso (Brazil), the Sahel (Niger), Castilla y León (Spain).

Beyond these 11 farms, any point on land works live.

## 3. How it works

```
NASA data ──► climate engine ──► crop engine ──► rotation engine ──► SI model ──► screens + Ask Zer
(rain, temp,    (season start,    (19 crops,      (all 3-year         (trees trained
 soil, slope,    water balance,    good/weak/      rotations,          on 327 places
 greenness)      frost, heat)      failed / year)  best 2 + current)   worldwide)
```

1. **Climate engine.**
   - Finds when the growing season really starts and ends each year. That means rain onset where water limits growth, and the last and first frost where cold does.
   - Runs a daily **soil-water balance** with the FAO-56 / FEWS NET **WRSI** method.
2. **Crop engine.**
   - Covers **19 crops**: teff, wheat, barley, maize, sorghum, millet, rice, soybean, chickpea, faba bean, field pea, lentil, common bean, cowpea, groundnut, sunflower, potato, cassava and clover.
   - Each crop has temperature, frost, heat and water limits.
   - Every crop is "planted" at its best date in every real year since 2001 and marked **good / weak / failed**, with the reason.
3. **Rotation engine.**
   - Searches every suitable 3-year rotation.
   - Applies agronomy rules: legumes fix nitrogen, avoid repeating cereals, use cover crops on bare fields.
   - Keeps the farmer's current rotation plus the two best clearly different options.
   - Scores each one with 10th / 50th / 90th-percentile ranges over the 25 years.
4. **SI model** (section 4).
5. **Ask Zer.**
   - Zer computes a fact sheet from steps 1–4 and sends it to the AI (via OpenRouter).
   - The AI explains it in English or Amharic. **The numbers always come from Zer, never from the AI.**

Everything except the AI runs **inside the browser**: the engines and the trained model are TypeScript, so the app works offline.

## 4. The SI model (machine learning on NASA data)

**Question:** given a season's weather, will the crop be poorer than usual?

| | |
|---|---|
| **Training data** | **327 cropland places in 14 world regions**, 25 years each: **8,314 growing seasons**. |
| **Target** | MODIS satellite greenness (NDVI) at the peak of each season, compared with that place's own normal. |
| **Inputs** | 19 season features from NASA POWER: rain (total, early, late, before planting), heavy-rain days, dry spells, rain onset delay, soil moisture (start, lowest, mean), water stress, frost nights, hot days above 32 °C and 35 °C, temperature, aridity, latitude. |
| **Model** | Gradient-boosted decision trees (scikit-learn, 150 + 150 trees), exported to JSON and **run in the browser**. Every prediction comes with its reasons (each feature's contribution). |
| **Size / speed** | 137 KB; about 0.03 ms per prediction. The browser version matches Python to 0.00000003. |

### How we tested it: honestly

The model is always scored on data it **did not learn from**:

| Test | AUC (spotting poor seasons) | R² (year-to-year change) | Beats simpler models? |
|---|---|---|---|
| **A whole world region left out** | **0.61** | 0.041 | Yes |
| A single place left out | 0.63 | 0.053 | Yes |
| Future years (train 2001–2018, test 2019–2025) | 0.60 | 0.058 | R² yes, AUC no |

- **AUC:** 0.50 is a coin flip, 1.00 is perfect.
- **R²:** the share of year-to-year change the model explains.
- **Simpler models:** ridge regression on the same features, and the old 5-feature linear model.

**What the numbers mean:**
- **Its risk numbers can be trusted.** When it says "20% chance of a poor season", about 20% of those seasons really were poor.
- **What drives it most:** total rain, water stress, soil moisture, heavy-rain days, frost, and early rain.
- **Where it is strongest:** Russia & Central Asia (AUC 0.72), Australia (0.69) and North America (0.67).
- **Where it is weakest:** Southeast Asia (0.52), East Africa (0.55), the Sahel (0.55) and the Ethiopian highlands (0.57).
- **The honest limit:** weather explains only about **5%** of why a field is greener or browner from one year to the next. The rest comes from seed, fertilizer, pests, irrigation and markets, which no satellite weather record can see. Zer therefore uses the model for **risk** ("how likely is a poor season"), not for exact harvest forecasts, and the Model screen says this in plain words.

## 5. NASA data used

All NASA data is free. The app itself needs **no NASA login**: data that needed a login was downloaded once and ships in the repo.

| Dataset | Access | Used for |
|---|---|---|
| **NASA POWER** daily (AG community): rain, max/min temperature, **root-zone soil moisture (GWETROOT)**, sunshine, humidity, wind | `power.larc.nasa.gov` API, no login | Live points anywhere on Earth; all SI model training features |
| **GPM IMERG v07** daily rain (Final + Late), 2001–2025 | Giovanni API, Earthdata login | Rain onset, dry spells, storms for the showcase farms |
| **SRTM GL3** elevation (~90 m) | LP DAAC, Earthdata login | Slope and erosion risk |
| **MODIS MOD13Q1 NDVI** (250 m) | ORNL DAAC REST API, no login | Greenness curves of the showcase farms |
| **MODIS MOD13A3 monthly NDVI** (~1 km) | NASA GIBS WMS, no login | SI model target: 97,500 monthly values for 327 places |
| **NASA GIBS imagery**: Blue Marble, MODIS true colour, **HLS Landsat/Sentinel-2 (30 m)**, MODIS NDVI, MODIS land cover | GIBS WMTS tiles, no login | The live satellite map |

**Other sources:**
- Esri World Imagery: sharp close-up photos and place names.
- geoBoundaries: Ethiopian regions.
- The FAO-56 crop water method and FEWS NET WRSI.
- Published Ethiopian field studies on legume rotations.

## 6. Run it

```bash
npm install
cp .env.example .env.local   # optional: add OPENROUTER_API_KEY=... for Ask Zer
npm run dev                  # open http://localhost:3000
```

- **Production:** `npm run build && npm start`.
- **No internet is needed to build or run.** Fonts and showcase data are in the repo. Only the satellite imagery, live map points and Ask Zer use the network.
- **Without an OpenRouter key** everything works except Ask Zer, which says it is not set up.
- **Checks:**
  - `node scripts/check-engine.ts`: runs the whole engine on every farm.
  - `node scripts/si/check-parity.ts`: the browser model matches Python.
  - `npx tsc --noEmit`: type check.

To rebuild the training data or retrain the model, see `scripts/si/` and **[docs/DEVELOPER-GUIDE.md](docs/DEVELOPER-GUIDE.md)**.

## 7. Built with

- **App:** Next.js 16, React 19, Tailwind CSS 4, TypeScript.
- **Charts and map:** hand-made SVG charts and a hand-written satellite map. No map or chart libraries, so the app stays small and works offline as a PWA.
- **Model training:** Python + scikit-learn.

## 8. Honest limits

- **Weather grids are coarse:** ~11 km (IMERG rain) and ~50 km (POWER). Rain at live points comes from a weather model, so Zer gives those points lower confidence and says so.
- **One main crop per year.** Real double cropping, such as Punjab rice + wheat, is simplified.
- **Crop settings are general,** not set for local varieties.
- **The SI model predicts risk, not yield.** See section 4.
- **Satellite photos need internet;** they are not saved for offline use.
- **Amharic wording** still needs a native speaker's review.

Zer **supports** the farmer's decision. It does not replace their judgment or the advice of their local extension officer / Development Agent.

## 9. What's next

- **NASA SMAP** soil moisture at 9 km.
- **ENACTS** station rainfall to check the satellite data on the ground in Ethiopia.
- **Variety-level crop settings** with the Ethiopian Institute of Agricultural Research.
- **SMS / voice** version for farmers without smartphones.
- **More languages:** Afaan Oromo, Tigrinya, Swahili, Hindi.
