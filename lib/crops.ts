// Crop knowledge base. Values are general Ethiopian agronomy ranges for
// common local varieties — a starting point that a Development Agent or
// EIAR variety sheet should confirm for each woreda. Ratings are 1 (low) – 5 (high).

export type Family = "teff" | "temperate-cereal" | "maize" | "sorghum" | "legume";
export type Level = 1 | 2 | 3 | 4 | 5;

export type Crop = {
  id: string;
  name: { en: string; am: string };
  family: Family;
  cycleDays: number; // typical local variety, planting → harvest
  waterNeedMm: [number, number]; // seasonal crop water use
  /** "rain": planted at the rainy-season start. "residual": planted near the
   *  end of Kiremt and grown on water stored in the soil. */
  waterSource: "rain" | "residual";
  belg: boolean; // can be grown in the short Belg season
  altitude: [number, number]; // metres
  frostTolerance: Level; // 1 = killed by light frost
  heatMaxC: number; // Tmax above this at flowering hurts yield
  waterloggingTolerance: Level; // matters on black (Vertisol) soils in Jul–Aug
  fixesNitrogen: boolean;
  deepRoots: boolean; // breaks hardpans, uses deeper water
  soilCover: Level; // erosion protection; teff needs a fine, much-ploughed seedbed
  food: Level;
  market: Level;
  forage: Level; // straw / haulm value for livestock
  notes: { en: string; am: string };
};

export const CROPS: Crop[] = [
  {
    id: "teff", name: { en: "Teff", am: "ጤፍ" }, family: "teff",
    cycleDays: 110, waterNeedMm: [300, 500], waterSource: "rain", belg: true,
    altitude: [1500, 2800], frostTolerance: 2, heatMaxC: 35, waterloggingTolerance: 4,
    fixesNitrogen: false, deepRoots: false, soilCover: 1, food: 5, market: 5, forage: 5,
    notes: {
      en: "Staple and best-paid grain; its straw is prized cattle feed. Needs many ploughings, which leaves soil open to erosion.",
      am: "ዋና ምግብና ከፍተኛ ዋጋ ያለው እህል፤ ጭዱ ለከብት ምርጥ መኖ ነው። ብዙ ጊዜ ማረስ ስለሚፈልግ አፈሩ ለመሸርሸር ይጋለጣል።",
    },
  },
  {
    id: "wheat", name: { en: "Wheat", am: "ስንዴ" }, family: "temperate-cereal",
    cycleDays: 130, waterNeedMm: [450, 650], waterSource: "rain", belg: false,
    altitude: [1800, 3000], frostTolerance: 3, heatMaxC: 30, waterloggingTolerance: 2,
    fixesNitrogen: false, deepRoots: false, soilCover: 3, food: 5, market: 4, forage: 3,
    notes: {
      en: "Responds strongly to nitrogen — gains most when it follows a legume. Rust diseases build up when wheat follows wheat or barley.",
      am: "ለናይትሮጅን በጣም ምላሽ ይሰጣል — ከጥራጥሬ በኋላ ሲዘራ በብዛት ይጠቀማል። ስንዴ ከስንዴ ወይም ከገብስ በኋላ ሲደጋገም የዋግ በሽታ ይበዛል።",
    },
  },
  {
    id: "barley", name: { en: "Barley", am: "ገብስ" }, family: "temperate-cereal",
    cycleDays: 110, waterNeedMm: [400, 500], waterSource: "rain", belg: true,
    altitude: [2000, 3500], frostTolerance: 5, heatMaxC: 28, waterloggingTolerance: 2,
    fixesNitrogen: false, deepRoots: false, soilCover: 3, food: 4, market: 3, forage: 4,
    notes: {
      en: "Hardiest cereal for cold highlands and frost. Malt barley can bring cash income.",
      am: "ለቀዝቃዛ ደጋና ለውርጭ በጣም ጠንካራ እህል። የቢራ ገብስ ጥሬ ገንዘብ ሊያስገኝ ይችላል።",
    },
  },
  {
    id: "maize", name: { en: "Maize", am: "በቆሎ" }, family: "maize",
    cycleDays: 150, waterNeedMm: [500, 800], waterSource: "rain", belg: false,
    altitude: [500, 2400], frostTolerance: 1, heatMaxC: 35, waterloggingTolerance: 2,
    fixesNitrogen: false, deepRoots: true, soilCover: 2, food: 5, market: 3, forage: 3,
    notes: {
      en: "High yield but thirsty and long; needs a long, reliable season.",
      am: "ምርቱ ከፍተኛ ቢሆንም ብዙ ውሃና ረጅም ወቅት ይፈልጋል።",
    },
  },
  {
    id: "sorghum", name: { en: "Sorghum", am: "ማሽላ" }, family: "sorghum",
    cycleDays: 140, waterNeedMm: [450, 650], waterSource: "rain", belg: false,
    altitude: [400, 2500], frostTolerance: 1, heatMaxC: 38, waterloggingTolerance: 3,
    fixesNitrogen: false, deepRoots: true, soilCover: 3, food: 4, market: 2, forage: 4,
    notes: {
      en: "Most drought-tolerant cereal; deep roots. Stalks feed livestock and build fences.",
      am: "ድርቅን በጣም የሚቋቋም እህል፤ ሥሩ ጥልቅ ነው። አገዳው ለከብት መኖና ለአጥር ይጠቅማል።",
    },
  },
  {
    id: "chickpea", name: { en: "Chickpea", am: "ሽንብራ" }, family: "legume",
    cycleDays: 110, waterNeedMm: [250, 400], waterSource: "residual", belg: false,
    altitude: [1400, 2500], frostTolerance: 2, heatMaxC: 35, waterloggingTolerance: 1,
    fixesNitrogen: true, deepRoots: true, soilCover: 2, food: 4, market: 5, forage: 3,
    notes: {
      en: "Sown at the end of Kiremt on moisture left in the soil — uses a field that would otherwise lie bare. Adds nitrogen. Exported, so it sells well.",
      am: "በክረምት መጨረሻ በአፈር ውስጥ በቀረው እርጥበት ይዘራል — ባዶ የሚቀርን ማሳ ይጠቀማል። ናይትሮጅን ይጨምራል። ወደ ውጭ ስለሚላክ ገበያው ጥሩ ነው።",
    },
  },
  {
    id: "faba", name: { en: "Faba bean", am: "ባቄላ" }, family: "legume",
    cycleDays: 130, waterNeedMm: [350, 500], waterSource: "rain", belg: true,
    altitude: [1800, 3000], frostTolerance: 4, heatMaxC: 28, waterloggingTolerance: 2,
    fixesNitrogen: true, deepRoots: false, soilCover: 3, food: 4, market: 4, forage: 3,
    notes: {
      en: "Highland legume. Wheat after faba bean yielded about 2,196 kg/ha more than wheat after wheat in northern Ethiopian trials. Watch for chocolate spot in wet years.",
      am: "የደጋ ጥራጥሬ። በሰሜን ኢትዮጵያ ሙከራ ከባቄላ በኋላ የተዘራ ስንዴ ከስንዴ በኋላ ከተዘራው በሄክታር 2,196 ኪ.ግ ገደማ በልጧል። በዝናባማ ዓመት ቸኮሌት ስፖት በሽታን ይጠንቀቁ።",
    },
  },
  {
    id: "fieldpea", name: { en: "Field pea", am: "አተር" }, family: "legume",
    cycleDays: 115, waterNeedMm: [350, 500], waterSource: "rain", belg: true,
    altitude: [1800, 3000], frostTolerance: 3, heatMaxC: 27, waterloggingTolerance: 2,
    fixesNitrogen: true, deepRoots: false, soilCover: 3, food: 4, market: 3, forage: 4,
    notes: {
      en: "Cool-highland legume; good break crop before wheat or barley.",
      am: "የቀዝቃዛ ደጋ ጥራጥሬ፤ ከስንዴ ወይም ከገብስ በፊት ለፈረቃ ጥሩ ነው።",
    },
  },
  {
    id: "lentil", name: { en: "Lentil", am: "ምስር" }, family: "legume",
    cycleDays: 100, waterNeedMm: [250, 350], waterSource: "residual", belg: false,
    altitude: [1800, 2800], frostTolerance: 3, heatMaxC: 30, waterloggingTolerance: 1,
    fixesNitrogen: true, deepRoots: false, soilCover: 2, food: 4, market: 5, forage: 3,
    notes: {
      en: "Short, low-water legume with a strong market price. Sensitive to waterlogging.",
      am: "አጭር ጊዜና ትንሽ ውሃ የሚፈልግ፣ ገበያው ጠንካራ የሆነ ጥራጥሬ። ውሃ መቋጠርን አይወድም።",
    },
  },
];

export const CROP = Object.fromEntries(CROPS.map((c) => [c.id, c])) as Record<string, Crop>;
