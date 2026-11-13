# Zer · ዘር — Developer Guide

For a developer joining the project. This describes the code **already pushed** to GitLab, branch **`zer-app`** (commit `ae3224e`, plus one local commit `fa4e90e` with MODIS data that will be pushed next). At the end there's a short note on what's being built now.

---

## 1. What Zer is

Our entry for **NASA Space Apps Challenge 2026**, challenge **"Field Shift: Adapting Farms with NASA Data"**: a decision-support tool that helps farmers explore crop rotations that protect soil and cope with changing weather and water.

Zer takes **25 years of NASA data (2001–2025)** for a place and:

1. shows how the rains, frost, heat and heavy storms have changed there;
2. tests every crop against every one of those 25 seasons (enough water? frost or heat at flowering?);
3. scores the farmer's **current rotation** and suggests **two better ones**, with plain explanations: *why, evidence, benefits, what we don't know, risks to check locally*;
4. answers questions in **Amharic or English** through an AI chat that may only use the computed numbers.

It works **offline** (installable web app) because farmers and Development Agents are often without signal. Right now it covers **5 Ethiopian areas**.

---

## 2. Repo and branch

- GitLab: `https://gitlab.com/biniambeza544/nasa-hackathon`
- Our code is on branch **`zer-app`**. `main` is protected and holds only GitLab's initial commit.
- To bring it into `main`: open a merge request from `zer-app` → `main` and merge it (Maintainer role needed).
- Commits are small and per feature: run `git log --oneline` to see the build-up.

---

## 3. Run it

Requirements: **Node 24**, npm.

```bash
git clone -b zer-app https://gitlab.com/biniambeza544/nasa-hackathon.git zer
cd zer
npm install
cp .env.example .env.local      # then put your OpenRouter key in it (only needed for the AI chat)
npm run dev                     # http://localhost:3000
```

`.env.local`:

```
OPENROUTER_API_KEY=...            # https://openrouter.ai/keys
OPENROUTER_MODEL=anthropic/claude-sonnet-5.5   # optional, any id from openrouter.ai/models
```

Without a key, everything works except "Ask Zer", which then shows a "not set up" message.

Production check: `npx next build && npx next start`. The service worker (offline mode) only registers in production builds.

> ⚠️ **Next.js 16.4.2** has changes from older versions. Before using an unfamiliar Next API, read its guide in `node_modules/next/dist/docs/` (see `AGENTS.md`).

---

## 4. Folder map

```
app/
  layout.tsx            root HTML, metadata, icons
  page.tsx              renders <ZerApp/>
  globals.css           colour tokens (light + dark), Ethiopic font stack
  manifest.ts           PWA manifest
  api/ask/route.ts      "Ask Zer" AI chat (OpenRouter, streaming)
components/
  zer-app.tsx           the whole app: 5 steps (Farm → Climate → Calendar → Compare → Sources)
  charts.tsx            hand-made SVG charts (onset dots, season rain, field calendar, greenness, score bars)
  ask.tsx               chat panel + "Listen" read-aloud button
  offline.tsx           service-worker registration + online/offline hook
lib/
  climate.ts            climate maths (pure functions)
  crops.ts              crop table (9 Ethiopian crops, EN + AM)
  sites.ts              the 5 example areas
  rotation.ts           crop fit over 25 seasons + rotation scoring + suggestions
  explain.ts            why / evidence / benefits / gaps / risks text (EN + AM)
  facts.ts              fact sheet sent to the AI
  i18n.ts               tr(lang, {en, am}), Ethiopian month/date helpers
  ethiopia-map.ts       generated SVG paths of Ethiopia's regions
  terrain.json          SRTM slope/elevation per area (generated)
  ndvi.json             MODIS greenness per area (generated)
public/
  data/<area>.json      daily NASA series per area (generated, ~180 KB each)
  sw.js                 service worker
  icon-*.png            app icons (generated)
scripts/                data download/build scripts (run by hand, see §5)
```

---

## 5. Data pipeline

All NASA data is **downloaded once and shipped inside the app** (`public/data`, `lib/*.json`), so the app needs no internet at runtime and the demo can't fail on bad wifi.

| Source | What | Script | Login |
|---|---|---|---|
| **NASA POWER** daily point API | temperature max/min (+ model rain, kept for comparison) | `scripts/fetch-power.mjs` | none |
| **GPM IMERG v07** via Giovanni time-series API | **daily satellite rainfall**: Final run to 2025-09-30, Late run for Oct–Dec 2025 | `scripts/fetch-imerg.mjs` (`PRODUCT=GPM_3IMERGDL_07` for Late) | Earthdata token |
| **SRTM GL3** (~90 m), LP DAAC | ground elevation + slope shares in an ~11 km box | `scripts/fetch-srtm.mjs` | Earthdata token |
| **MODIS MOD13Q1 NDVI**, ORNL DAAC REST | greenness every 16 days, 2016–2025, median of a ~2 km square | `scripts/fetch-ndvi.mjs` | none |
| geoBoundaries ETH ADM1 (CC BY 4.0) | region borders for the map | `scripts/build-map.mjs` | none |

`scripts/build-data.mjs <powerDir> <imergFinalDir> <imergLateDir>` merges POWER + IMERG into `public/data/<area>.json`:

```jsonc
{ "start": "2001-01-01", "lat": .., "lon": .., "elevation": ..,
  "rain": [...],        // mm/day, IMERG (index 0 = start date)
  "rainModel": [...],   // mm/day, NASA POWER model rain (comparison only)
  "tmax": [...], "tmin": [...], "soilWet": [...],
  "rainSource": "...", "source": "..." }
```

**Earthdata token:** create a free account at urs.earthdata.nasa.gov, authorise "NASA GESDISC DATA ARCHIVE" under Applications, generate a token, and save it **only** in `~/.earthdata-token`. Scripts read it from there. **Never commit it, print it or paste it anywhere.**

**Why IMERG and not POWER for rain:** we tested both. POWER's rain comes from a weather model (MERRA-2) that drizzles nearly every day. It hid dry spells and showed Belg rain *rising* everywhere, which contradicts Ethiopian studies. IMERG (satellite, ~11 km) gives real dry days and realistic totals (East Gojjam: 1,184 mm/yr vs POWER's 1,784). The app shows this comparison on the Climate screen. That's our answer to the challenge's "satellite vs ground measurements" question.

The network here drops often, so every script is **resume-safe**: it skips what's already downloaded. Re-run it until it completes.

---

## 6. The engine (lib/)

Everything is **deterministic**. The AI never produces numbers.

**`climate.ts`**
- **Season start (onset):** first day with ≥ 20 mm in 3 days, the day itself wet, and no 7-day dry spell in the next 30 days (the rule used in Ethiopian onset studies). Belg searched Feb 1–Apr 30, Kiremt Jun 1–Aug 31.
- **Reference evapotranspiration:** Hargreaves–Samani (FAO-56 radiation formula).
- **Soil-water bucket:** capacity by soil (black clay 150 mm, red 100, light 60). Plants use full ET0 while the bucket is over half full, less below that.
- **WRSI** (FAO / FEWS NET water satisfaction index) over a crop's cycle with a simple crop-coefficient curve. **< 50 = failed**, ≥ 80 = good.
- Yearly stats: onsets, season rain, dry spells, heavy-rain days (≥ 20 mm), frost nights (Tmin ≤ 2 °C), hot days (Tmax ≥ 30 °C), growing-season length. Trends use least squares + Pearson r.
- `applyScenario()` applies the "what if" sliders (rain %, +°C) to every day before any analysis.

**`crops.ts`:** 9 crops (teff, wheat, barley, maize, sorghum, chickpea, faba bean, field pea, lentil) with cycle length, water need, altitude range, frost/heat/waterlogging tolerance, N-fixing, roots, soil cover, food/market/forage ratings, and notes in EN + AM. **These are general Ethiopian values that should be checked with local experts (EIAR / DA).**

**`rotation.ts`**
- `cropFit()`: for each year, sow at the Kiremt onset (residual-moisture crops like chickpea/lentil on Sep 1), then count failures: no onset, water (WRSI < 50), frost at flowering, heat at flowering. Altitude outside range = unsuitable.
- `scoreRotation()`: 9 scores (survives climate, soil health, fertilizer saving, pest/disease break, water saving, food, income, animal feed, erosion protection), combined with the farmer's priority weights. Steep fields weight erosion more.
- `suggest()`: tries every 3-year rotation of suitable crops and keeps the two best **clearly different** ones. Agronomy rules: change crop family every year, never two legumes in a row (shared root diseases), always keep a staple cereal, and a legume should come before a nitrogen-hungry cereal (wheat/maize).

**`explain.ts`:** the five sections NASA asks for, generated from the numbers, in both languages, with Ethiopian study citations (faba bean → wheat +2,196 kg/ha, PMC10245104; teff–legume soil carbon, Univ. Bern; teff monocropping, FAO AGRIS).

---

## 7. The UI (components/)

One client component, `zer-app.tsx`, with 5 steps:

1. **Your farm:** map (5 areas), soil, field slope (pre-set from SRTM), current 3-year rotation, priority sliders.
2. **Your climate:** season-start dots + trend lines, season rain bars, risk numbers, erosion card, MODIS greenness card, satellite-vs-model table.
3. **Field calendar:** Ethiopian months, when each crop is in the field and when it's bare, plus the MODIS greenness curve.
4. **Compare rotations:** current vs Option A vs Option B, score bars, the five sections, "what if" sliders, and the **Ask Zer** chat.
5. **Data & sources.**

Analysis runs in the browser with `useMemo` on every input change. Charts are plain SVG, so there are no chart libraries.

---

## 8. AI chat (`app/api/ask/route.ts`)

- Calls **OpenRouter** (`/api/v1/chat/completions`, streamed) with the model from `OPENROUTER_MODEL`.
- The client sends `{ lang, question, facts, history }`. `facts` is the fact sheet from `lib/facts.ts`.
- The system prompt makes the model use **only those facts**, keep answers short and simple, never promise yields or prices, and send people to their Development Agent for anything not covered.
- Clear messages for missing key (503), bad key (401), no credit (402), rate limit (429), bad model (400/404), and no internet.

---

## 9. Offline / PWA

- `public/sw.js` precaches the page, icons and all `public/data` files. Navigations are network-first with a cached fallback; assets and data are cache-first. `/api/*` is never cached.
- On first load the page sends the URLs of the JS/CSS it already loaded to the service worker, so **one visit is enough** to work offline afterwards.
- `next.config.ts` serves `sw.js` with `no-cache` so phones always get the newest worker. **Bump `VERSION` in `sw.js` whenever cached files change.**

---

## 10. Conventions and gotchas

- **Bilingual everywhere:** every visible string is `{ en, am }` passed through `tr(lang, …)` / `t(…)`. English is the default and the toggle is in the header. In Amharic, dates use the Ethiopian calendar.
- **Imports in `lib/` keep the `.ts` extension** (`allowImportingTsExtensions`), so the engine also runs under plain `node` for quick checks: `node some-check.ts`.
- **Windows + PowerShell 5.1 corrupts UTF-8** (Amharic) when reading or writing with `Get-Content` / `Set-Content`. Edit those files in your editor or with Node.
- **No secrets in git:** `.env*` is ignored except `.env.example`. The Earthdata token lives in your home folder only.
- **Colours** are CSS variables in `globals.css` with a dark-mode variant. Don't hard-code hex values in components.

---

## 11. Known limits

- Weather grids: ~11 km for rain, ~50 km for temperature. A hillside or valley can differ.
- Crop values are general. Local varieties differ.
- Market ratings are national, not local prices.
- MODIS for Southern Tigray is missing some years (download kept failing). Re-run `fetch-ndvi.mjs`.
- Not yet used: NASA SMAP soil moisture; Ethiopian ENACTS station rainfall (needs an IRI account) for ground validation.

---

## 12. In progress (not pushed yet)

The next version is being built now on the same branch:

- **Global:** any point on Earth (live NASA POWER through a new `/api/climate` route), a world map, ~6 showcase farms on other continents (Nebraska, Punjab, Western Kenya, Mato Grosso, Sahel, Castilla), and a global crop table.
- **Season Replay:** "if you had farmed this way since 2001…", year by year.
- **Uncertainty ranges, confidence labels and trade-off views.**
- A small **SI model** (season climate → crop greenness) with honest accuracy figures.
- A full **premium redesign**.

The shared types for that work are in `lib/contracts.ts`. When it lands, this guide will be updated.
