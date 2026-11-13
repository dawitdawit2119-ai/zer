// Builds the five explanation sections the challenge asks for — why, evidence,
// benefits, information gaps, risks — from the computed numbers only.
import type { L } from "./i18n.ts";
import { CROP } from "./crops.ts";
import type { Scored, FieldSlope } from "./rotation.ts";
import type { SoilType } from "./climate.ts";

export type Explanation = { why: L[]; evidence: L[]; benefits: L[]; gaps: L[]; risks: L[] };

const name = (id: string): L => CROP[id].name;
const join = (ids: string[], k: "en" | "am") => ids.map((i) => CROP[i].name[k]).join(k === "en" ? ", " : "፣ ");

export const STUDIES = {
  fabaWheat: {
    en: "Northern Ethiopia farmer-field trials: wheat after faba bean yielded about 2,196 kg/ha more than wheat after wheat, with 71% more nitrogen uptake (PMC10245104).",
    am: "በሰሜን ኢትዮጵያ የገበሬ ማሳ ሙከራ፡ ከባቄላ በኋላ የተዘራ ስንዴ ከስንዴ በኋላ ከተዘራው በሄክታር 2,196 ኪ.ግ ገደማ በልጧል፤ ናይትሮጅን አወሳሰዱም 71% ጨምሯል (PMC10245104)።",
  },
  teffLegume: {
    en: "Semi-arid Ethiopia: teff–legume rotation raised soil organic carbon and nitrogen; a study of 82 teff farms linked low yields to growing teff year after year (Univ. Bern; FAO AGRIS).",
    am: "በከፊል ደረቅ ኢትዮጵያ፡ የጤፍ–ጥራጥሬ ፈረቃ የአፈር ካርቦንና ናይትሮጅን ጨምሯል፤ በ82 የጤፍ ማሳዎች ጥናት ዝቅተኛ ምርት ጤፍን በየዓመቱ ከመዝራት ጋር ተያይዟል (በርን ዩኒቨርሲቲ፤ FAO AGRIS)።",
  },
} satisfies Record<string, L>;

export function explain(s: Scored, current: Scored, soil: SoilType, isCurrent: boolean, slope: FieldSlope = "flat"): Explanation {
  const r = s.rotation;
  const n = r.length;
  const fitOf = (id: string) => s.fits[r.indexOf(id)];
  const legumes = r.filter((id) => CROP[id].fixesNitrogen);
  const afterLegume = r.filter((id, i) => CROP[r[(i - 1 + n) % n]].fixesNitrogen && !CROP[id].fixesNitrogen);
  const why: L[] = [], evidence: L[] = [], benefits: L[] = [], gaps: L[] = [], risks: L[] = [];

  // ---- why
  if (isCurrent) {
    why.push({ en: "This is what you grow now — the baseline to compare against.", am: "ይህ አሁን የሚዘሩት ነው — ለማነጻጸሪያ መነሻ።" });
  } else {
    if (afterLegume.length)
      why.push({
        en: `${join(legumes, "en")} adds nitrogen to the soil, so the ${join(afterLegume, "en")} that follows needs less fertilizer.`,
        am: `${join(legumes, "am")} በአፈር ላይ ናይትሮጅን ይጨምራል፤ ስለዚህ ከዚያ በኋላ የሚዘራው ${join(afterLegume, "am")} ያነሰ ማዳበሪያ ይፈልጋል።`,
      });
    if (s.scores.pestBreak > current.scores.pestBreak)
      why.push({
        en: "The crop type changes every season, which breaks the cycle of pests and diseases that build up when one crop repeats.",
        am: "የሰብል ዓይነቱ በየወቅቱ ይቀየራል፤ አንድ ሰብል ሲደጋገም የሚከማቹ ተባዮችና በሽታዎች ዑደት ይሰበራል።",
      });
    if (s.scores.reliability > current.scores.reliability + 3)
      why.push({
        en: `These crops survived this area's rain, frost and heat more often (${s.scores.reliability}% vs ${current.scores.reliability}% of seasons).`,
        am: `እነዚህ ሰብሎች የአካባቢውን ዝናብ፣ ውርጭና ሙቀት በብዛት ተቋቁመዋል (${s.scores.reliability}% ከ${current.scores.reliability}% ወቅቶች ጋር)።`,
      });
    if (s.scores.waterUse > current.scores.waterUse + 5)
      why.push({ en: "It needs less water over the rotation.", am: "በፈረቃው ሁሉ ያነሰ ውሃ ይፈልጋል።" });
  }

  // ---- evidence (numbers from NASA data run through the crop model)
  for (const id of new Set(r)) {
    const f = fitOf(id);
    evidence.push({
      en: `${name(id).en}: succeeded in ${f.goodYears} of ${f.years} seasons here (2001–2025), median water-satisfaction ${Math.round(f.medianWrsi)}/100.`,
      am: `${name(id).am}፡ እዚህ ከ${f.years} ወቅቶች በ${f.goodYears}ኙ ተሳክቷል (2001–2025)፤ የውሃ ፍላጎት መሟላት አማካይ ${Math.round(f.medianWrsi)}/100።`,
    });
  }
  if (r.includes("faba") && afterLegume.includes("wheat")) evidence.push(STUDIES.fabaWheat);
  if (r.includes("teff") && legumes.length) evidence.push(STUDIES.teffLegume);

  // ---- benefits
  if (s.scores.fertilizerSaving >= 50)
    benefits.push({ en: "Less DAP/urea to buy for the cereal after the legume.", am: "ከጥራጥሬው በኋላ ለሚዘራው እህል የሚገዛው ዳፕ/ዩሪያ ይቀንሳል።" });
  if (s.scores.soil >= current.scores.soil + 10)
    benefits.push({ en: `Healthier soil (score ${s.scores.soil} vs ${current.scores.soil}).`, am: `ጤናማ አፈር (ነጥብ ${s.scores.soil} ከ${current.scores.soil} ጋር)።` });
  if (s.scores.income >= current.scores.income)
    benefits.push({ en: "Keeps or improves cash income — legumes like chickpea and lentil sell well.", am: "ገቢን ይጠብቃል ወይም ያሻሽላል — እንደ ሽንብራና ምስር ያሉ ጥራጥሬዎች ገበያቸው ጥሩ ነው።" });
  if (s.scores.forage >= 70)
    benefits.push({ en: "Good straw and haulm for cattle feed.", am: "ለከብት መኖ ጥሩ ጭድና ገለባ።" });
  if (s.scores.erosion > current.scores.erosion)
    benefits.push({ en: "Fewer years of fine, much-ploughed teff seedbed — less soil washed away.", am: "ብዙ ጊዜ የሚታረስ የጤፍ ማሳ ዓመታት ይቀንሳሉ — የሚታጠብ አፈር ይቀንሳል።" });
  if (!benefits.length && isCurrent)
    benefits.push({ en: "Familiar crops, known markets and no new seed to buy.", am: "የሚያውቋቸው ሰብሎች፣ የታወቀ ገበያ፣ አዲስ ዘር መግዛት አያስፈልግም።" });

  // ---- information gaps
  gaps.push({
    en: "Weather comes from a NASA grid about 50 km wide — your hillside or valley may differ.",
    am: "የአየር ሁኔታ መረጃው ከ50 ኪ.ሜ ገደማ ስፋት ካለው የናሳ ፍርግርግ ነው — የእርስዎ ተዳፋት ወይም ሸለቆ ሊለያይ ይችላል።",
  });
  gaps.push({
    en: "Crop timings are typical local varieties, not your exact seed. No lab soil test was used.",
    am: "የሰብል ጊዜዎቹ የተለመዱ የአካባቢ ዝርያዎች ናቸው እንጂ የእርስዎ ዘር አይደሉም። የአፈር ላብራቶሪ ምርመራ አልተጠቀምንም።",
  });
  if (r.some((id) => CROP[id].waterSource === "residual") && soil !== "black")
    gaps.push({
      en: "Chickpea and lentil grow on water left in the soil after the rains; on red or light soil that is uncertain.",
      am: "ሽንብራና ምስር ከዝናብ በኋላ በአፈር ውስጥ በቀረ ውሃ ያድጋሉ፤ በቀይ ወይም ቀላል አፈር ይህ እርግጠኛ አይደለም።",
    });
  gaps.push({ en: "Market ratings are national, not your local market.", am: "የገበያ ደረጃዎቹ አገራዊ ናቸው እንጂ የአካባቢዎ ገበያ አይደሉም።" });

  // ---- risks that need local review
  for (const id of new Set(r)) {
    const f = fitOf(id);
    const c = CROP[id];
    if (f.fails.frost)
      risks.push({ en: `${c.name.en}: frost at flowering in ${f.fails.frost} of ${f.years} years.`, am: `${c.name.am}፡ ከ${f.years} ዓመታት በ${f.fails.frost}ዱ በአበባ ጊዜ ውርጭ።` });
    if (f.fails.water + f.fails.noOnset)
      risks.push({
        en: `${c.name.en}: not enough water in ${f.fails.water + f.fails.noOnset} of ${f.years} years.`,
        am: `${c.name.am}፡ ከ${f.years} ዓመታት በ${f.fails.water + f.fails.noOnset}ዱ በቂ ውሃ አልነበረም።`,
      });
    if (f.fails.heat)
      risks.push({ en: `${c.name.en}: heat stress at flowering in ${f.fails.heat} years.`, am: `${c.name.am}፡ በ${f.fails.heat} ዓመታት በአበባ ጊዜ የሙቀት ጫና።` });
    if (f.waterloggingRisk)
      risks.push({
        en: `${c.name.en} on black soil can be waterlogged in Hamle–Nehase; broad-bed and furrow planting helps.`,
        am: `${c.name.am} በጥቁር አፈር በሐምሌ–ነሐሴ ውሃ ሊቋጥርበት ይችላል፤ ሰፋፊ ከፍታና ቦይ (BBF) ይረዳል።`,
      });
  }
  if (slope !== "flat" && r.includes("teff"))
    risks.push({
      en: `Teff on a ${slope === "steep" ? "steep" : "sloping"} field: its fine, much-ploughed seedbed washes away in heavy Kiremt rain — keep stone or soil bunds and plough along the contour.`,
      am: `ጤፍ በ${slope === "steep" ? "ገደላማ" : "ተዳፋት"} ማሳ፡ ብዙ ጊዜ የታረሰው ልስላሴ አፈር በከባድ የክረምት ዝናብ ይታጠባል — የድንጋይ ወይም የአፈር እርከን ይያዙ፤ በተዳፋቱ አግድም ያርሱ።`,
    });
  if (slope === "steep" && s.scores.erosion > current.scores.erosion)
    benefits.push({ en: "Better ground cover on your steep field — less soil lost each Kiremt.", am: "በገደላማ ማሳዎ ላይ የተሻለ የአፈር ሽፋን — በየክረምቱ የሚጠፋው አፈር ይቀንሳል።" });
  if (r.includes("faba"))
    risks.push({ en: "Faba bean: chocolate spot in wet years — ask your DA about resistant varieties.", am: "ባቄላ፡ በዝናባማ ዓመት ቸኮሌት ስፖት — ስለ ተቋቋሚ ዝርያዎች የልማት ሠራተኛዎን ይጠይቁ።" });
  if (!isCurrent && legumes.length)
    risks.push({ en: "New legume seed and possibly rhizobium inoculant must be available locally.", am: "አዲስ የጥራጥሬ ዘርና ምናልባትም የራይዞቢየም ማዳበሪያ በአካባቢው መገኘት አለበት።" });
  risks.push({ en: "Check this plan with your Development Agent (የልማት ሠራተኛ) before changing your fields.", am: "ማሳዎን ከመቀየርዎ በፊት ይህን እቅድ ከልማት ሠራተኛዎ ጋር ያረጋግጡ።" });

  return { why, evidence, benefits, gaps, risks };
}
