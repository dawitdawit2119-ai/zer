// Crop knowledge base for a global engine. Temperature envelopes replace the
// old Ethiopian altitude limits, so the same table works anywhere on Earth:
//  - tBase / tRef / tOptHi drive thermal time (growing degree days): the crop
//    needs cycleDays × (tRef − tBase) degree-days, so it matures faster in warm
//    places and slower in cold highlands.
//  - coolC / hotC: mean temperature of the active growing days must sit inside
//    this band, otherwise the crop is "too cold" / "too hot" here.
//  - killC: a night at or below this (2 m air, °C) kills the plant at any stage
//    (hardened winter cereals survive far lower air temperatures than tender crops).
//  - heatMaxC: Tmax at/above this during flowering hurts grain set.
//  - rootDepth × the soil's available water per metre = the crop's water store.
// Values are general agronomy ranges for common varieties — a starting point
// that a local extension officer / Development Agent should confirm.
// Ratings are 0 (none) – 5 (high).
import type { L } from "./i18n.ts";

export type Family =
  | "teff" | "temperate-cereal" | "maize" | "sorghum" | "rice"
  | "legume" | "oilseed" | "potato" | "cassava";
export type Kind = "cereal" | "tuber" | "legume" | "oilseed" | "forage";
export type Level = 0 | 1 | 2 | 3 | 4 | 5;

export type Crop = {
  id: string;
  name: L;
  family: Family; // rotation rule: never the same family two seasons in a row
  kind: Kind;
  staple: boolean; // cereal or tuber that feeds the family
  fixesNitrogen: boolean;
  cycleDays: number; // planting → harvest at tRef
  tBase: number; tRef: number; tOptHi: number; // °C, thermal-time response
  coolC: number; hotC: number; // envelope of mean active-day temperature
  killC: number; // lethal night temperature
  frostTolerance: Level; // nights ≤ 2 °C tolerated at flowering (1 = none)
  heatMaxC: number;
  /** "rain": sown at a rainy-season start (or spring/autumn where temperature
   *  limits). "residual": sown as the rains end, grown on stored soil water. */
  waterSource: "rain" | "residual";
  winterHardy: boolean; // can be sown in autumn and overwinter
  waterNeedMm: [number, number]; // typical seasonal crop water use (reference)
  waterFail: number; waterGood: number; // WRSI thresholds (default 50 / 80)
  needsFlooding: boolean; // rice: rainfed only where it is very wet
  waterloggingTolerance: Level;
  deepRoots: boolean;
  rootDepth: number; // effective rooting depth, m (sets how much soil water the crop can reach)
  soilCover: Level; // erosion protection
  nDemand: number; // how strongly yield responds to nitrogen (0–3)
  food: Level; market: Level; forage: Level;
  notes: L;
};

type Base = Omit<Crop, "waterFail" | "waterGood" | "needsFlooding" | "winterHardy" | "nDemand"> &
  Partial<Pick<Crop, "waterFail" | "waterGood" | "needsFlooding" | "winterHardy" | "nDemand">>;
const crop = (c: Base): Crop => ({ waterFail: 50, waterGood: 80, needsFlooding: false, winterHardy: false, nDemand: 0, ...c });

export const CROPS: Crop[] = [
  crop({
    id: "teff", name: { en: "Teff", am: "ጤፍ" }, family: "teff", kind: "cereal", staple: true, fixesNitrogen: false,
    cycleDays: 110, tBase: 9, tRef: 15, tOptHi: 30, coolC: 13, hotC: 30, killC: -2, frostTolerance: 2, heatMaxC: 35,
    waterSource: "rain", waterNeedMm: [300, 500], waterloggingTolerance: 4, rootDepth: 0.6, deepRoots: false, soilCover: 1, nDemand: 1,
    food: 5, market: 5, forage: 5,
    notes: {
      en: "Staple and best-paid grain in Ethiopia; its straw is prized cattle feed. Needs many ploughings, which leaves soil open to erosion.",
      am: "ዋና ምግብና ከፍተኛ ዋጋ ያለው እህል፤ ጭዱ ለከብት ምርጥ መኖ ነው። ብዙ ጊዜ ማረስ ስለሚፈልግ አፈሩ ለመሸርሸር ይጋለጣል።",
    },
  }),
  crop({
    id: "wheat", name: { en: "Wheat", am: "ስንዴ" }, family: "temperate-cereal", kind: "cereal", staple: true, fixesNitrogen: false,
    cycleDays: 130, tBase: 0, tRef: 15, tOptHi: 25, coolC: 8, hotC: 22, killC: -25, frostTolerance: 3, heatMaxC: 31,
    waterSource: "rain", winterHardy: true, waterNeedMm: [450, 650], waterloggingTolerance: 2, rootDepth: 1.5, deepRoots: false, soilCover: 3, nDemand: 3,
    food: 5, market: 4, forage: 3,
    notes: {
      en: "Responds strongly to nitrogen — gains most when it follows a legume. Rust and root diseases build up when wheat follows wheat or barley.",
      am: "ለናይትሮጅን በጣም ምላሽ ይሰጣል — ከጥራጥሬ በኋላ ሲዘራ በብዛት ይጠቀማል። ስንዴ ከስንዴ ወይም ከገብስ በኋላ ሲደጋገም የዋግ በሽታ ይበዛል።",
    },
  }),
  crop({
    id: "barley", name: { en: "Barley", am: "ገብስ" }, family: "temperate-cereal", kind: "cereal", staple: true, fixesNitrogen: false,
    cycleDays: 110, tBase: 0, tRef: 15, tOptHi: 25, coolC: 6, hotC: 22, killC: -15, frostTolerance: 5, heatMaxC: 30,
    waterSource: "rain", winterHardy: true, waterNeedMm: [400, 500], waterloggingTolerance: 2, rootDepth: 1.3, deepRoots: false, soilCover: 3, nDemand: 2,
    food: 4, market: 3, forage: 4,
    notes: {
      en: "Hardiest cereal for cold highlands and frost. Malt barley can bring cash income.",
      am: "ለቀዝቃዛ ደጋና ለውርጭ በጣም ጠንካራ እህል። የቢራ ገብስ ጥሬ ገንዘብ ሊያስገኝ ይችላል።",
    },
  }),
  crop({
    id: "maize", name: { en: "Maize", am: "በቆሎ" }, family: "maize", kind: "cereal", staple: true, fixesNitrogen: false,
    cycleDays: 150, tBase: 8, tRef: 17, tOptHi: 30, coolC: 15.5, hotC: 32, killC: 0, frostTolerance: 1, heatMaxC: 35,
    waterSource: "rain", waterNeedMm: [500, 800], waterloggingTolerance: 2, rootDepth: 1.5, deepRoots: true, soilCover: 2, nDemand: 3,
    food: 5, market: 3, forage: 3,
    notes: {
      en: "High yield but thirsty and long; needs a long, reliable season and plenty of nitrogen.",
      am: "ምርቱ ከፍተኛ ቢሆንም ብዙ ውሃና ረጅም ወቅት ይፈልጋል።",
    },
  }),
  crop({
    id: "sorghum", name: { en: "Sorghum", am: "ማሽላ" }, family: "sorghum", kind: "cereal", staple: true, fixesNitrogen: false,
    cycleDays: 140, tBase: 10, tRef: 20, tOptHi: 32, coolC: 16, hotC: 34, killC: 0, frostTolerance: 1, heatMaxC: 38,
    waterSource: "rain", waterNeedMm: [450, 650], waterFail: 45, waterGood: 75, waterloggingTolerance: 3, rootDepth: 1.5, deepRoots: true, soilCover: 3, nDemand: 1,
    food: 4, market: 2, forage: 4,
    notes: {
      en: "Most drought-tolerant big cereal; deep roots. Stalks feed livestock and build fences.",
      am: "ድርቅን በጣም የሚቋቋም እህል፤ ሥሩ ጥልቅ ነው። አገዳው ለከብት መኖና ለአጥር ይጠቅማል።",
    },
  }),
  crop({
    id: "millet", name: { en: "Millet", am: "ዳጉሣ" }, family: "sorghum", kind: "cereal", staple: true, fixesNitrogen: false,
    cycleDays: 110, tBase: 10, tRef: 22, tOptHi: 33, coolC: 15, hotC: 35, killC: 0, frostTolerance: 1, heatMaxC: 40,
    waterSource: "rain", waterNeedMm: [300, 450], waterFail: 45, waterGood: 75, waterloggingTolerance: 2, rootDepth: 1.3, deepRoots: true, soilCover: 3, nDemand: 1,
    food: 4, market: 2, forage: 3,
    notes: {
      en: "Survives short, hot, erratic rains on poor sandy soil better than any other cereal; stores for years.",
      am: "አጭርና ያልተረጋጋ ዝናብን በደካማ አሸዋማ አፈር ላይ ከሌሎች እህሎች በተሻለ ይቋቋማል፤ ለዓመታት ይቀመጣል።",
    },
  }),
  crop({
    id: "rice", name: { en: "Rice", am: "ሩዝ" }, family: "rice", kind: "cereal", staple: true, fixesNitrogen: false,
    cycleDays: 120, tBase: 10, tRef: 28, tOptHi: 32, coolC: 18, hotC: 34, killC: 2, frostTolerance: 1, heatMaxC: 36, // paddy water cools the canopy
    waterSource: "rain", waterNeedMm: [700, 1200], waterFail: 80, waterGood: 95, needsFlooding: true,
    waterloggingTolerance: 5, rootDepth: 0.5, deepRoots: false, soilCover: 3, nDemand: 2, food: 5, market: 4, forage: 2,
    notes: {
      en: "Needs flooded paddies or irrigation; rainfed only where the season is very wet. Heavy clay soils hold the water best.",
      am: "የሚጥለቀለቅ ማሳ ወይም መስኖ ይፈልጋል፤ ያለ መስኖ የሚሆነው በጣም ዝናባማ ወቅት ባለበት ብቻ ነው። ከባድ የሸክላ አፈር ውሃውን በደንብ ይይዛል።",
    },
  }),
  crop({
    id: "soybean", name: { en: "Soybean", am: "አኩሪ አተር" }, family: "legume", kind: "legume", staple: false, fixesNitrogen: true,
    cycleDays: 115, tBase: 8, tRef: 22, tOptHi: 30, coolC: 16, hotC: 31, killC: 0, frostTolerance: 1, heatMaxC: 35,
    waterSource: "rain", waterNeedMm: [450, 700], waterloggingTolerance: 3, rootDepth: 1.3, deepRoots: false, soilCover: 3,
    food: 3, market: 5, forage: 2,
    notes: {
      en: "Cash legume for oil and feed; fixes its own nitrogen and leaves some for the next cereal. Needs the right rhizobium inoculant where it is new.",
      am: "ለዘይትና ለመኖ የሚሸጥ ጥራጥሬ፤ የራሱን ናይትሮጅን ያመርታል ለቀጣዩ እህልም ይተዋል። አዲስ በሆነበት ቦታ ተገቢው የራይዞቢየም ማዳበሪያ ያስፈልገዋል።",
    },
  }),
  crop({
    id: "chickpea", name: { en: "Chickpea", am: "ሽንብራ" }, family: "legume", kind: "legume", staple: false, fixesNitrogen: true,
    cycleDays: 110, tBase: 3, tRef: 16, tOptHi: 28, coolC: 10, hotC: 28, killC: -8, frostTolerance: 2, heatMaxC: 35,
    waterSource: "residual", winterHardy: true, waterNeedMm: [250, 400], waterloggingTolerance: 1, rootDepth: 1.0, deepRoots: true, soilCover: 2,
    food: 4, market: 5, forage: 3,
    notes: {
      en: "Sown as the rains end on moisture left in the soil — uses a field that would otherwise lie bare. Adds nitrogen and sells well.",
      am: "በክረምት መጨረሻ በአፈር ውስጥ በቀረው እርጥበት ይዘራል — ባዶ የሚቀርን ማሳ ይጠቀማል። ናይትሮጅን ይጨምራል። ወደ ውጭ ስለሚላክ ገበያው ጥሩ ነው።",
    },
  }),
  crop({
    id: "faba", name: { en: "Faba bean", am: "ባቄላ" }, family: "legume", kind: "legume", staple: false, fixesNitrogen: true,
    cycleDays: 130, tBase: 0, tRef: 15, tOptHi: 24, coolC: 7, hotC: 23, killC: -10, frostTolerance: 4, heatMaxC: 28,
    waterSource: "rain", winterHardy: true, waterNeedMm: [350, 500], waterloggingTolerance: 2, rootDepth: 0.9, deepRoots: false, soilCover: 3,
    food: 4, market: 4, forage: 3,
    notes: {
      en: "Cool-season legume. In northern Ethiopian trials wheat after faba bean yielded about 2,196 kg/ha more than wheat after wheat. Watch for chocolate spot in wet years.",
      am: "የደጋ ጥራጥሬ። በሰሜን ኢትዮጵያ ሙከራ ከባቄላ በኋላ የተዘራ ስንዴ ከስንዴ በኋላ ከተዘራው በሄክታር 2,196 ኪ.ግ ገደማ በልጧል። በዝናባማ ዓመት ቸኮሌት ስፖት በሽታን ይጠንቀቁ።",
    },
  }),
  crop({
    id: "fieldpea", name: { en: "Field pea", am: "አተር" }, family: "legume", kind: "legume", staple: false, fixesNitrogen: true,
    cycleDays: 115, tBase: 2, tRef: 15, tOptHi: 24, coolC: 6, hotC: 23, killC: -12, frostTolerance: 3, heatMaxC: 28,
    waterSource: "rain", winterHardy: true, waterNeedMm: [350, 500], waterloggingTolerance: 2, rootDepth: 0.9, deepRoots: false, soilCover: 3,
    food: 4, market: 3, forage: 4,
    notes: {
      en: "Cool-season legume; a good break crop before wheat or barley.",
      am: "የቀዝቃዛ ደጋ ጥራጥሬ፤ ከስንዴ ወይም ከገብስ በፊት ለፈረቃ ጥሩ ነው።",
    },
  }),
  crop({
    id: "lentil", name: { en: "Lentil", am: "ምስር" }, family: "legume", kind: "legume", staple: false, fixesNitrogen: true,
    cycleDays: 100, tBase: 2, tRef: 15, tOptHi: 26, coolC: 8, hotC: 25, killC: -15, frostTolerance: 3, heatMaxC: 32,
    waterSource: "residual", winterHardy: true, waterNeedMm: [250, 350], waterloggingTolerance: 1, rootDepth: 0.8, deepRoots: false, soilCover: 2,
    food: 4, market: 5, forage: 3,
    notes: {
      en: "Short, low-water legume with a strong market price. Sensitive to waterlogging.",
      am: "አጭር ጊዜና ትንሽ ውሃ የሚፈልግ፣ ገበያው ጠንካራ የሆነ ጥራጥሬ። ውሃ መቋጠርን አይወድም።",
    },
  }),
  crop({
    id: "bean", name: { en: "Common bean", am: "ቦሎቄ" }, family: "legume", kind: "legume", staple: false, fixesNitrogen: true,
    cycleDays: 95, tBase: 8, tRef: 20, tOptHi: 28, coolC: 14, hotC: 28, killC: 0, frostTolerance: 1, heatMaxC: 30,
    waterSource: "rain", waterNeedMm: [300, 500], waterloggingTolerance: 1, rootDepth: 0.8, deepRoots: false, soilCover: 2,
    food: 4, market: 4, forage: 2,
    notes: {
      en: "Quick protein and cash crop (haricot bean). Flowers drop in hot spells; a weaker nitrogen fixer than faba bean or soybean.",
      am: "በፍጥነት የሚደርስ የፕሮቲንና የገበያ ሰብል። በሙቀት ጊዜ አበባው ይረግፋል፤ ናይትሮጅን የማምረት አቅሙ ከባቄላ ያነሰ ነው።",
    },
  }),
  crop({
    id: "cowpea", name: { en: "Cowpea", am: "አደንጓሬ" }, family: "legume", kind: "legume", staple: false, fixesNitrogen: true,
    cycleDays: 90, tBase: 10, tRef: 25, tOptHi: 33, coolC: 18, hotC: 35, killC: 0, frostTolerance: 1, heatMaxC: 38,
    waterSource: "rain", waterNeedMm: [300, 450], waterFail: 45, waterGood: 75, waterloggingTolerance: 2, rootDepth: 1.2, deepRoots: true, soilCover: 4,
    food: 4, market: 3, forage: 4,
    notes: {
      en: "Drought- and heat-tolerant legume for hot, dry lowlands; grain for people, leaves and haulm for animals.",
      am: "ድርቅንና ሙቀትን የሚቋቋም የቆላ ጥራጥሬ፤ ፍሬው ለምግብ፣ ቅጠሉና ገለባው ለከብት።",
    },
  }),
  crop({
    id: "groundnut", name: { en: "Groundnut", am: "ኦቾሎኒ" }, family: "legume", kind: "legume", staple: false, fixesNitrogen: true,
    cycleDays: 120, tBase: 11, tRef: 25, tOptHi: 32, coolC: 18, hotC: 33, killC: 0, frostTolerance: 1, heatMaxC: 36,
    waterSource: "rain", waterNeedMm: [450, 650], waterloggingTolerance: 1, rootDepth: 0.8, deepRoots: false, soilCover: 3,
    food: 3, market: 5, forage: 4,
    notes: {
      en: "Cash legume for warm, light soils; the haulm is good feed. Lifting the pods at harvest disturbs the soil.",
      am: "ለሞቃታማና ቀላል አፈር የሚሆን የገበያ ጥራጥሬ፤ ገለባው ጥሩ መኖ ነው። በምርት ጊዜ ፍሬውን መንቀል አፈሩን ይረብሻል።",
    },
  }),
  crop({
    id: "sunflower", name: { en: "Sunflower", am: "የሱፍ አበባ" }, family: "oilseed", kind: "oilseed", staple: false, fixesNitrogen: false,
    cycleDays: 115, tBase: 6, tRef: 21, tOptHi: 30, coolC: 13, hotC: 32, killC: -3, frostTolerance: 2, heatMaxC: 36,
    waterSource: "rain", waterNeedMm: [400, 600], waterFail: 45, waterGood: 75, waterloggingTolerance: 2, rootDepth: 1.5, deepRoots: true, soilCover: 2, nDemand: 1,
    food: 2, market: 4, forage: 2,
    notes: {
      en: "Deep-rooted oilseed that uses water other crops cannot reach; a family break between cereals.",
      am: "ሌሎች ሰብሎች የማይደርሱበትን ጥልቅ ውሃ የሚጠቀም የቅባት ሰብል፤ በእህሎች መካከል የቤተሰብ ፈረቃ ይሰጣል።",
    },
  }),
  crop({
    id: "potato", name: { en: "Potato", am: "ድንች" }, family: "potato", kind: "tuber", staple: true, fixesNitrogen: false,
    cycleDays: 110, tBase: 4, tRef: 16, tOptHi: 24, coolC: 7, hotC: 22, killC: -1, frostTolerance: 1, heatMaxC: 29,
    waterSource: "rain", waterNeedMm: [450, 650], waterloggingTolerance: 1, rootDepth: 0.6, deepRoots: false, soilCover: 2, nDemand: 2,
    food: 5, market: 4, forage: 1,
    notes: {
      en: "High food per hectare in cool places; late blight in wet weather and soil-borne diseases if grown too often.",
      am: "በቀዝቃዛ አካባቢ በሄክታር ብዙ ምግብ ይሰጣል፤ በዝናባማ ወቅት የድንች ዋግ፣ በተደጋጋሚ ሲዘራ የአፈር በሽታዎች ያጠቁታል።",
    },
  }),
  crop({
    id: "cassava", name: { en: "Cassava", am: "ካሳቫ" }, family: "cassava", kind: "tuber", staple: true, fixesNitrogen: false,
    cycleDays: 300, tBase: 12, tRef: 25, tOptHi: 33, coolC: 18, hotC: 35, killC: 0, frostTolerance: 1, heatMaxC: 40,
    waterSource: "rain", waterNeedMm: [800, 1200], waterFail: 30, waterGood: 60, waterloggingTolerance: 1, rootDepth: 1.2, deepRoots: true, soilCover: 2, nDemand: 1,
    food: 5, market: 2, forage: 1,
    notes: {
      en: "Long-cycle root (about 10 months) that rides out dry spells by resting; a famine-reserve crop that can stay in the ground.",
      am: "ወደ 10 ወር የሚቆይ ሥር ሰብል፤ ደረቅ ጊዜን አርፎ ያልፋል፤ መሬት ውስጥ ተቀምጦ ለችግር ጊዜ የሚደርስ ሰብል።",
    },
  }),
  crop({
    id: "clover", name: { en: "Clover", am: "ክሎቨር" }, family: "legume", kind: "forage", staple: false, fixesNitrogen: true,
    cycleDays: 120, tBase: 3, tRef: 15, tOptHi: 25, coolC: 5, hotC: 25, killC: -25, frostTolerance: 4, heatMaxC: 32,
    waterSource: "rain", winterHardy: true, waterNeedMm: [350, 550], waterloggingTolerance: 3, rootDepth: 1.0, deepRoots: true, soilCover: 5,
    food: 0, market: 2, forage: 5,
    notes: {
      en: "Forage and cover legume: feeds animals, covers the ground and adds nitrogen, but gives no grain.",
      am: "የመኖና የሽፋን ጥራጥሬ፤ ከብትን ይመግባል፣ መሬቱን ይሸፍናል፣ ናይትሮጅን ይጨምራል፤ ግን እህል አይሰጥም።",
    },
  }),
];

export const CROP = Object.fromEntries(CROPS.map((c) => [c.id, c])) as Record<string, Crop>;

/** Teff is a top food and cash crop only where people eat injera (Ethiopia, Eritrea);
 *  elsewhere it is a niche grain or hay crop, so its food and market ratings drop. */
export function localCrop(c: Crop, countryCode: string): Crop {
  if (c.id === "teff" && countryCode !== "ET" && countryCode !== "ER") return { ...c, food: 2, market: 2 };
  return c;
}

/** Crop used as the cover crop between main crops when the farmer turns it on. */
export const COVER_CROP_ID = "clover";
