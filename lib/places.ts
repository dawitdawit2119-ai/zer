// Places Zer knows. Showcase places ship with full precomputed NASA data in
// /data/<id>.json (GPM IMERG rain, NASA POWER temperature, SRTM terrain, MODIS
// greenness); any other point on Earth is a "live" place served by
// /api/climate from the NASA POWER daily point API.
// Crop ids must exist in the engine's crop table (lib/crops.ts).
import type { Place, SoilType } from "./contracts.ts";

const ET = { country: "Ethiopia", countryCode: "ET", showcase: true } as const;

export const PLACES: Place[] = [
  // ---------- Ethiopia (the original five pilot areas)
  {
    id: "south-wollo", ...ET, lat: 11.13, lon: 39.63,
    name: { en: "South Wollo", am: "ደቡብ ወሎ" },
    subtitle: { en: "near Dessie · Amhara", am: "ደሴ አካባቢ · አማራ" },
    exampleRotation: ["teff", "teff", "wheat"], exampleSoil: "loam",
    blurb: {
      en: "Steep, eroded highlands where the short Belg rains have become less reliable.",
      am: "የበልግ ዝናብ እየተዛባ የመጣበት፣ ተዳፋትና የተሸረሸረ ደጋማ አካባቢ።",
    },
  },
  {
    id: "north-shewa", ...ET, lat: 9.68, lon: 39.53,
    name: { en: "North Shewa", am: "ሰሜን ሸዋ" },
    subtitle: { en: "near Debre Berhan · Amhara", am: "ደብረ ብርሃን አካባቢ · አማራ" },
    exampleRotation: ["barley", "barley", "wheat"], exampleSoil: "clay",
    blurb: {
      en: "Cold, high barley country on heavy black soils, where frost limits what can grow.",
      am: "ውርጭ የሚያጠቃው፣ ጥቁር አፈር ያለው ቀዝቃዛ የገብስ አካባቢ።",
    },
  },
  {
    id: "bale", ...ET, lat: 7.12, lon: 40.0,
    name: { en: "Bale", am: "ባሌ" },
    subtitle: { en: "near Robe · Oromia", am: "ሮቤ አካባቢ · ኦሮሚያ" },
    exampleRotation: ["wheat", "wheat", "barley"], exampleSoil: "loam",
    blurb: {
      en: "Flat highland wheat belt with two rainy seasons, often sown wheat after wheat.",
      am: "ሁለት የዝናብ ወቅት ያለው፣ ስንዴ በስንዴ ላይ የሚዘራበት ሜዳማ ደጋ።",
    },
  },
  {
    id: "east-gojjam", ...ET, lat: 10.33, lon: 37.73,
    name: { en: "East Gojjam", am: "ምሥራቅ ጎጃም" },
    subtitle: { en: "near Debre Markos · Amhara", am: "ደብረ ማርቆስ አካባቢ · አማራ" },
    exampleRotation: ["teff", "teff", "wheat"], exampleSoil: "loam",
    blurb: {
      en: "One of Ethiopia's breadbaskets: a long, wet Kiremt and teff on most fields.",
      am: "ረጅም ክረምት ያለውና ብዙው ማሳ ጤፍ የሚዘራበት የኢትዮጵያ የእህል ጎተራ።",
    },
  },
  {
    id: "south-tigray", ...ET, lat: 12.78, lon: 39.53,
    name: { en: "Southern Tigray", am: "ደቡባዊ ትግራይ" },
    subtitle: { en: "near Maychew · Tigray", am: "ማይጨው አካባቢ · ትግራይ" },
    exampleRotation: ["teff", "barley", "teff"], exampleSoil: "loam",
    blurb: {
      en: "A short, erratic rainy season on steep slopes: drought and erosion are the risks.",
      am: "አጭርና ያልተረጋጋ ዝናብ በተዳፋት ማሳ ላይ፤ ድርቅና የአፈር መሸርሸር ዋና ስጋቶች።",
    },
  },

  // ---------- Global showcase farms
  {
    id: "nebraska", country: "United States", countryCode: "US", showcase: true, lat: 40.85, lon: -98.55,
    name: { en: "Central Nebraska", am: "መካከለኛው ኔብራስካ" },
    subtitle: { en: "Corn Belt · USA", am: "የበቆሎ ቀበቶ · አሜሪካ" },
    exampleRotation: ["maize", "soybean"], exampleSoil: "loam",
    blurb: {
      en: "The classic corn–soybean rotation on deep prairie soils, with hard winter frosts.",
      am: "ጥልቅ የሜዳ አፈር ላይ የሚደረገው የበቆሎ–አኩሪ አተር ፈረቃ፤ ክረምቱ ከባድ ውርጭ አለው።",
    },
  },
  {
    id: "punjab", country: "India", countryCode: "IN", showcase: true, lat: 30.78, lon: 75.55,
    name: { en: "Punjab", am: "ፑንጃብ" },
    subtitle: { en: "Rice–wheat belt · India", am: "የሩዝ–ስንዴ ቀጠና · ሕንድ" },
    exampleRotation: ["rice", "wheat"], exampleSoil: "loam", exampleWater: "irrigated",
    blurb: {
      en: "Farmers grow monsoon rice and winter wheat every year on falling groundwater; Zer models one main crop per year.",
      am: "ገበሬዎች በየዓመቱ የክረምት ሩዝና የበጋ ስንዴ ያመርታሉ፤ የከርሰ ምድር ውሃ እየቀነሰ ነው። ዘር በዓመት አንድ ዋና ሰብል ብቻ ያሰላል።",
    },
  },
  {
    id: "western-kenya", country: "Kenya", countryCode: "KE", showcase: true, lat: 0.45, lon: 34.65,
    name: { en: "Western Kenya", am: "ምዕራብ ኬንያ" },
    subtitle: { en: "Two rainy seasons · Kenya", am: "ሁለት የዝናብ ወቅቶች · ኬንያ" },
    exampleRotation: ["maize", "bean"], exampleSoil: "loam",
    blurb: {
      en: "Long and short rains on the equator: smallholder maize and beans on tired soils.",
      am: "በምድር ወገብ ላይ ረጅምና አጭር ዝናብ፤ በደከመ አፈር ላይ የአነስተኛ ገበሬ በቆሎና ቦሎቄ።",
    },
  },
  {
    id: "mato-grosso", country: "Brazil", countryCode: "BR", showcase: true, lat: -12.7, lon: -55.85,
    name: { en: "Mato Grosso", am: "ማቶ ግሮሶ" },
    subtitle: { en: "Soy frontier · Brazil", am: "የአኩሪ አተር ማሳዎች · ብራዚል" },
    exampleRotation: ["soybean", "maize"], exampleSoil: "clay",
    blurb: {
      en: "Vast soybean fields followed by a quick second-crop maize, timed to the rainy season's start.",
      am: "ሰፋፊ የአኩሪ አተር ማሳዎችና ተከትሎ የሚዘራ ፈጣን በቆሎ፤ ሁሉም በዝናቡ መጀመሪያ ላይ የተመሠረተ።",
    },
  },
  {
    id: "sahel-niger", country: "Niger", countryCode: "NE", showcase: true, lat: 13.53, lon: 2.66,
    name: { en: "Sahel", am: "ሳሄል" },
    subtitle: { en: "near Niamey · Niger", am: "ኒያሜ አካባቢ · ኒጀር" },
    exampleRotation: ["millet", "millet", "cowpea"], exampleSoil: "sandy",
    blurb: {
      en: "Sandy soils and one short, risky rainy season: pearl millet with cowpea for food and fodder.",
      am: "አሸዋማ አፈርና አንድ አጭር አስጊ የዝናብ ወቅት፤ ዳጉሳ ከአተር ዘር ጋር ለምግብና ለመኖ።",
    },
  },
  {
    id: "castilla-leon", country: "Spain", countryCode: "ES", showcase: true, lat: 41.95, lon: -4.85,
    name: { en: "Castilla y León", am: "ካስቲያ ኢ ሌዮን" },
    subtitle: { en: "Dryland cereals · Spain", am: "በዝናብ የሚለማ እህል · ስፔን" },
    exampleRotation: ["wheat", "barley", "sunflower"], exampleSoil: "loam",
    blurb: {
      en: "Autumn-sown wheat and barley on a dry plateau, with sunflower as the break crop.",
      am: "በደረቅ አምባ ላይ በበልግ የሚዘራ ስንዴና ገብስ፤ ሱፍ ደግሞ እንደ መለዋወጫ ሰብል።",
    },
  },
];

export const PLACE: Record<string, Place> = Object.fromEntries(PLACES.map((p) => [p.id, p]));

const fmt = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(2)}°${v >= 0 ? pos : neg}`;

/** A typical rotation for a point we know nothing about except where it is. */
function rotationFor(lat: number, country?: string): string[] {
  if (country === "Ethiopia") return ["teff", "wheat", "teff"];
  const a = Math.abs(lat);
  if (a < 23.5) return ["maize", "bean", "maize"]; // tropics
  if (a < 35) return ["wheat", "chickpea", "wheat"]; // subtropics, often a winter cereal
  if (a < 50) return ["maize", "soybean", "wheat"]; // temperate
  return ["barley", "fieldpea", "wheat"]; // cool, short summers
}

/** Any point on Earth; its data comes live from /api/climate (NASA POWER). */
export function livePlace(lat: number, lon: number, country?: string): Place {
  const la = Math.round(lat * 100) / 100;
  const lo = Math.round(lon * 100) / 100;
  const coords = `${fmt(la, "N", "S")} ${fmt(lo, "E", "W")}`;
  const soil: SoilType = "loam";
  return {
    id: `pt_${la}_${lo}`,
    name: { en: `Your farm · ${coords}`, am: `የእርስዎ ማሳ · ${coords}` },
    subtitle: country
      ? { en: `${country} · NASA POWER data`, am: `${country} · የNASA POWER መረጃ` }
      : { en: "NASA POWER data", am: "የNASA POWER መረጃ" },
    country: country ?? "",
    countryCode: "",
    lat: la,
    lon: lo,
    showcase: false,
    exampleRotation: rotationFor(la, country),
    exampleSoil: soil,
  };
}
