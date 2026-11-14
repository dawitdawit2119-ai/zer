// Shared contract between the engine (lib/analyze.ts), the data layer
// (lib/places.ts, app/api/climate) and the UI (components/).
// Change it only by agreement: every side builds against these types.
import type { L } from "./i18n.ts";

// ---------- farmer inputs
export type SoilType = "clay" | "loam" | "sandy"; // shown in Ethiopia as ጥቁር / ቀይ / አሸዋማ አፈር
export type FieldSlope = "flat" | "gentle" | "steep";
export type WaterAccess = "rainfed" | "irrigated";
export type Priorities = { food: number; income: number; soil: number; water: number; cost: number; forage: number }; // each 0–3
export type Scenario = { rainFactor: number; tempDelta: number }; // what-if applied to every day

// ---------- places and data
export type Place = {
  id: string; // stable slug; live points use "pt_<lat>_<lon>"
  name: L;
  subtitle: L; // e.g. "near Dessie · Amhara" / "Corn Belt"
  country: string; // English country name
  countryCode: string; // ISO 3166-1 alpha-2, "ET"
  lat: number;
  lon: number;
  showcase: boolean; // true = precomputed full data (IMERG + SRTM + MODIS) in /data/<id>.json
  exampleRotation: string[]; // typical local rotation, crop ids from the engine's crop table
  exampleSoil: SoilType;
  exampleWater?: WaterAccess; // default "rainfed"; e.g. Punjab is irrigated
  blurb?: L; // one line on why this place is interesting
};

export type Terrain = { elevation: number | null; medianSlopePct: number; flat: number; gentle: number; moderate: number; steep: number; verySteep: number };
export type Greenness = { curve: (number | null)[]; peaks: { year: number; peak: number | null }[] }; // 23 × 16-day NDVI steps; yearly peak

/** Shape of /data/<id>.json and of GET /api/climate?lat=&lon= */
export type LocationData = {
  start: string; // "2001-01-01" = index 0
  lat: number;
  lon: number;
  elevation: number; // metres (SRTM when available, else NASA POWER grid)
  rain: number[]; // mm/day
  tmax: number[]; // °C
  tmin: number[]; // °C
  rainModel?: number[]; // NASA POWER model rain kept for comparison when `rain` is satellite (IMERG)
  soil?: number[]; // NASA POWER GWETROOT root-zone soil wetness, 0–1, daily (same length as rain)
  rainSource: string;
  tempSource: string;
  terrain?: Terrain;
  green?: Greenness;
};

// ---------- engine output
export type ScoreKey = "reliability" | "soil" | "fertilizer" | "pests" | "water" | "food" | "income" | "forage" | "erosion";
export type Range = { low: number; mid: number; high: number }; // 10th / 50th / 90th percentile across the 25 years
export type Outcome = "good" | "weak" | "failed";
export type FailReason = "noRain" | "water" | "frost" | "heat" | "season";
export type SeasonOutcome = { year: number; cropId: string; outcome: Outcome; reason?: FailReason; wrsi: number };
export type Confidence = { level: "high" | "medium" | "low"; reasons: L[] };

export type Strategy = {
  id: "current" | "a" | "b";
  title: L;
  rotation: string[]; // crop ids, one main crop per year, repeating
  overall: number; // 0–100 fit to the farmer's priorities
  scores: Record<ScoreKey, number>; // 0–100
  ranges: Partial<Record<ScoreKey, Range>>; // how a score swings between bad and good years
  confidence: Confidence;
  replay: SeasonOutcome[]; // every year of the record: crop = rotation[(year - firstYear) % n]
  replaySummary: { good: number; weak: number; failed: number; worstRun: number }; // worstRun = longest run of weak/failed years
  tradeoff: { gains: { key: ScoreKey; delta: number; text: L }[]; costs: { key: ScoreKey; delta: number; text: L }[] }; // vs current; empty for current
  explanation: { why: L[]; evidence: L[]; benefits: L[]; gaps: L[]; risks: L[] };
};

export type SeasonSummary = {
  name: L; // "Belg" / "Kiremt" in Ethiopia; "Main season" / "Second season" elsewhere
  window: [number, number]; // typical day-of-year range
  onsetByYear: { year: number; doy: number | null }[]; // null = season failed to start
  earlyAvg: number | null; // mean onset 2001–2010
  lateAvg: number | null; // mean onset 2016–2025
  failedEarly: number; failedLate: number; // count of failed starts in each decade
  rainByYear: { year: number; mm: number }[];
};

export type Trend = { key: string; label: L; perDecade: number; unit: string; r: number; text: L };

export type ClimateSummary = {
  kind: "tropical-rain" | "temperate-frost" | "dry" | "mixed"; // what limits the growing season here
  seasons: SeasonSummary[];
  monthly: { rain: number[]; et0: number[]; tmin: number[]; tmax: number[] }; // 12 values each
  perYear: { frostNights: Range; hotDays: Range; heavyRainDays: Range; growingDays: Range };
  trends: Trend[];
  erosion?: { level: 0 | 1 | 2; slopedSharePct: number; heavyRainDays: number; text: L };
  satelliteVsModel?: { rows: { label: L; satellite: string; model: string }[]; note: L };
};

export type CropFitView = {
  cropId: string; name: L; suitable: boolean; why?: L; // why unsuitable (too cold, too short a season…)
  goodYears: number; years: number; plantingDoy: number | null; cycleDays: number; fixesNitrogen: boolean;
};

/** One season as the SI model sees it at this place. */
export type SISeason = {
  year: number;
  season: L; // "Kiremt", "Main season"…
  actual: number | null; // observed peak greenness anomaly (z-score within this place); null = no MODIS for that season
  predicted: number; // model's predicted anomaly (z-score)
  pPoor: number; // model probability (0–1) that the season is poor (bottom fifth for this place)
  why: { key: string; label: L; effect: number }[]; // top contributions to `predicted`, largest |effect| first (z units)
};

/** The SI model: gradient-boosted trees trained on NASA data from hundreds of cropland places. */
export type SIModel = {
  name: L; method: L;
  target: L; // what it predicts, e.g. "how green the crops get at the season's peak (MODIS NDVI), compared with normal for that place"
  n: number; // training seasons
  places: number; // training places
  regions: number; // world regions in the training data
  skill: {
    r2: number; // cross-validated on regions left out of training
    auc: number; // poor-season classifier, same validation
    brier: number;
    baselineR2: number; // simple linear model, same validation, for comparison
    baselineAuc: number;
    validation: L; // plain description of how skill was tested
  };
  drivers: { key: string; label: L; importance: number; direction: 1 | -1 | 0 }[]; // importance 0–1 (sums to 1); direction = higher value → greener (1) / browner (-1)
  curves: { key: string; label: L; unit: string; x: number[]; y: number[] }[]; // partial dependence of predicted anomaly on the top drivers
  trainingSites: { lat: number; lon: number; region: string }[];
  local: SISeason[]; // this place, every season with data, oldest first
  outlook: { recorded: number; scenario: number }; // share of seasons predicted poor (0–1) with the climate as recorded vs under the what-if scenario
  inDomain: boolean; // false when this place's climate lies outside what the model was trained on
  note: L; // honest caveat
} | null;

export type Analysis = {
  climate: ClimateSummary;
  crops: CropFitView[];
  strategies: Strategy[]; // [current, a, b]
  model: SIModel;
  factsForAI: string; // compact fact sheet for "Ask Zer"
};

export type AnalysisInput = {
  place: Place;
  data: LocationData;
  soil: SoilType;
  slope: FieldSlope;
  water: WaterAccess;
  current: string[];
  priorities: Priorities;
  scenario: Scenario;
  coverCrop: boolean; // sow a cover crop in the bare period between main crops
};

/** Cheap per-place numbers for colouring the world map (no farmer inputs needed). */
export type PlaceMetrics = {
  seasonShiftDays: number | null; // main-season start, 2016–2025 minus 2001–2010 (+ = later)
  failRate: number; // share of years 0–1 the main season failed or crops of the example rotation failed
  frostNights: number; // per year
  rainTrendPctPerDecade: number; // main-season rain trend as % of the mean
  erosion: number | null; // 0 low, 1 medium, 2 high (needs terrain)
};

// Implemented in lib/analyze.ts:  export function analyze(input: AnalysisInput): Analysis
//                                 export function placeMetrics(place: Place, data: LocationData): PlaceMetrics
// Crop table in lib/crops.ts:      export const CROPS: Crop[]; export const CROP: Record<string, Crop>  (Crop has at least id, name: L, fixesNitrogen, family)
// Places in lib/places.ts:         export const PLACES: Place[]; export function livePlace(lat, lon, country?): Place
