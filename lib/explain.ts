// Builds the five explanation sections the challenge asks for — why, evidence,
// benefits, information gaps, risks — plus trade-offs and confidence, from the
// computed numbers only. Every sentence exists in English and Amharic.
import type { Confidence, FieldSlope, ScoreKey, SoilType, Strategy } from "./contracts.ts";
import { type L, doyLabel, doyLabelEt } from "./i18n.ts";
import { CROP } from "./crops.ts";
import type { Scored, CropEval } from "./rotation.ts";

export type Explanation = Strategy["explanation"];
export type ExplainContext = {
  isCurrent: boolean; soil: SoilType; slope: FieldSlope; isET: boolean; cover: boolean; irrigated: boolean;
  firstYear: number; lastYear: number; satellite: boolean; showcase: boolean; seasonName: L;
};

const join = (ids: string[], k: "en" | "am") => [...new Set(ids)].map((i) => CROP[i].name[k]).join(k === "en" ? ", " : "፣ ");
const normDoy = (d: number) => ((Math.round(d) - 1 + 365) % 365) + 1;
const date = (d: number | null): L => (d === null ? { en: "–", am: "–" } : { en: doyLabel(normDoy(d)), am: doyLabelEt(normDoy(d)) });

export const STUDIES = {
  fabaWheat: {
    en: "Northern Ethiopia farmer-field trials: wheat after faba bean yielded about 2,196 kg/ha more than wheat after wheat, with 71% more nitrogen uptake (PMC10245104).",
    am: "በሰሜን ኢትዮጵያ የገበሬ ማሳ ሙከራ፡ ከባቄላ በኋላ የተዘራ ስንዴ ከስንዴ በኋላ ከተዘራው በሄክታር 2,196 ኪ.ግ ገደማ በልጧል፤ ናይትሮጅን አወሳሰዱም 71% ጨምሯል (PMC10245104)።",
  },
  teffLegume: {
    en: "Semi-arid Ethiopia: teff–legume rotation raised soil organic carbon and nitrogen; a study of 82 teff farms linked low yields to growing teff year after year (Univ. Bern; FAO AGRIS).",
    am: "በከፊል ደረቅ ኢትዮጵያ፡ የጤፍ–ጥራጥሬ ፈረቃ የአፈር ካርቦንና ናይትሮጅን ጨምሯል፤ በ82 የጤፍ ማሳዎች ጥናት ዝቅተኛ ምርት ጤፍን በየዓመቱ ከመዝራት ጋር ተያይዟል (በርን ዩኒቨርሲቲ፤ FAO AGRIS)።",
  },
  legumeCereal: {
    en: "Well-established agronomy: a cereal after a legume usually needs less nitrogen fertilizer, because legume roots and residues leave nitrogen in the soil (how much depends on soil, variety and management).",
    am: "በሰፊው የታወቀ የግብርና ዕውቀት፡ ከጥራጥሬ በኋላ የሚዘራ እህል ብዙውን ጊዜ ያነሰ የናይትሮጅን ማዳበሪያ ይፈልጋል፤ የጥራጥሬ ሥርና ቅሪት በአፈር ውስጥ ናይትሮጅን ይተዋል (መጠኑ በአፈር፣ በዝርያና በአያያዝ ይለያያል)።",
  },
  familyBreak: {
    en: "Well-established agronomy: changing crop family breaks the life cycle of pests, diseases and weeds that build up when one crop repeats.",
    am: "በሰፊው የታወቀ የግብርና ዕውቀት፡ የሰብል ቤተሰብን መቀየር አንድ ሰብል ሲደጋገም የሚከማቹ ተባዮች፣ በሽታዎችና አረሞችን ዑደት ይሰብራል።",
  },
  coverCrop: {
    en: "Well-established agronomy: a cover crop shields bare soil from heavy rain, adds organic matter and (if it is a legume) nitrogen, but it also uses some soil water.",
    am: "በሰፊው የታወቀ የግብርና ዕውቀት፡ የሽፋን ሰብል ባዶ አፈርን ከከባድ ዝናብ ይጠብቃል፣ ኦርጋኒክ ቁስ (ጥራጥሬ ከሆነ ናይትሮጅንም) ይጨምራል፤ ግን የተወሰነ የአፈር እርጥበት ይጠቀማል።",
  },
} satisfies Record<string, L>;

export const SCORE_LABEL: Record<ScoreKey, L> = {
  reliability: { en: "survives the climate", am: "የአየር ንብረትን መቋቋም" },
  soil: { en: "soil health", am: "የአፈር ጤና" },
  fertilizer: { en: "fertilizer saving", am: "የማዳበሪያ ቁጠባ" },
  pests: { en: "pest & disease break", am: "ተባይና በሽታ መስበር" },
  water: { en: "water saving", am: "የውሃ ቁጠባ" },
  food: { en: "food", am: "ምግብ" },
  income: { en: "income", am: "ገቢ" },
  forage: { en: "animal feed", am: "የከብት መኖ" },
  erosion: { en: "erosion protection", am: "ከመሸርሸር መከላከል" },
};

export function explain(s: Scored, current: Scored, ctx: ExplainContext): Explanation {
  const r = s.rotation;
  const n = r.length;
  const evalOf = (id: string) => s.evals[r.indexOf(id)];
  const legumes = r.filter((id) => CROP[id].fixesNitrogen);
  const afterLegume = r.filter((id, i) => n > 1 && CROP[r[(i - 1 + n) % n]].fixesNitrogen && !CROP[id].fixesNitrogen);
  const why: L[] = [], evidence: L[] = [], benefits: L[] = [], gaps: L[] = [], risks: L[] = [];
  const yrs = `${ctx.firstYear}–${ctx.lastYear}`;

  // ---- why
  if (ctx.isCurrent) {
    why.push({ en: "This is what you grow now — the baseline to compare against.", am: "ይህ አሁን የሚዘሩት ነው — ለማነጻጸሪያ መነሻ።" });
  } else {
    if (afterLegume.length)
      why.push({
        en: `${join(legumes, "en")} adds nitrogen to the soil, so the ${join(afterLegume, "en")} that follows needs less fertilizer.`,
        am: `${join(legumes, "am")} በአፈር ላይ ናይትሮጅን ይጨምራል፤ ስለዚህ ከዚያ በኋላ የሚዘራው ${join(afterLegume, "am")} ያነሰ ማዳበሪያ ይፈልጋል።`,
      });
    if (s.scores.pests > current.scores.pests)
      why.push({
        en: "The crop family changes every season, which breaks the cycle of pests and diseases that build up when one crop repeats.",
        am: "የሰብል ቤተሰቡ በየወቅቱ ይቀየራል፤ አንድ ሰብል ሲደጋገም የሚከማቹ ተባዮችና በሽታዎች ዑደት ይሰበራል።",
      });
    if (s.scores.reliability > current.scores.reliability + 3)
      why.push({
        en: `These crops coped with this place's rain, frost and heat better (${s.scores.reliability} vs ${current.scores.reliability} out of 100).`,
        am: `እነዚህ ሰብሎች የአካባቢውን ዝናብ፣ ውርጭና ሙቀት በተሻለ ተቋቁመዋል (${s.scores.reliability} ከ${current.scores.reliability} ጋር፣ ከ100)።`,
      });
    if (s.scores.water > current.scores.water + 5)
      why.push({ en: "It needs less water over the rotation.", am: "በፈረቃው ሁሉ ያነሰ ውሃ ይፈልጋል።" });
    if (s.scores.income > current.scores.income + 5)
      why.push({ en: "It earns more from the market in a typical year.", am: "በተለመደ ዓመት ከገበያ የበለጠ ገቢ ያስገኛል።" });
    if (!why.length)
      why.push({ en: "It scores best on the priorities you set, among rotations that change crop every season.", am: "በየወቅቱ ሰብል ከሚቀይሩ ፈረቃዎች መካከል እርስዎ ባስቀመጧቸው ቅድሚያዎች ከፍተኛ ነጥብ አግኝቷል።" });
  }

  // ---- evidence: NASA data run through the crop model, plus field studies
  for (const id of new Set(r)) {
    const e = evalOf(id);
    const N = e.years.length;
    const d = date(e.plantingDoy);
    evidence.push({
      en: `${CROP[id].name.en}: good in ${e.good}, weak in ${e.weak}, failed in ${e.failed} of ${N} seasons here (${yrs}); sown ${e.slotName.en}, around ${d.en}; median water satisfaction ${Math.round(e.medianWrsi)}/100.`,
      am: `${CROP[id].name.am}፡ እዚህ ከ${N} ወቅቶች (${yrs}) በ${e.good}ዱ ጥሩ፣ በ${e.weak}ቱ ደካማ፣ በ${e.failed}ዱ ወድቋል፤ የሚዘራው ${e.slotName.am}፣ ${d.am} አካባቢ፤ የውሃ ፍላጎት መሟላት አማካይ ${Math.round(e.medianWrsi)}/100።`,
    });
  }
  if (ctx.isET && r.includes("faba") && afterLegume.includes("wheat")) evidence.push(STUDIES.fabaWheat);
  if (ctx.isET && r.includes("teff") && legumes.length) evidence.push(STUDIES.teffLegume);
  if (afterLegume.length && !(ctx.isET && r.includes("faba") && afterLegume.includes("wheat"))) evidence.push(STUDIES.legumeCereal);
  if (!ctx.isCurrent && s.scores.pests > current.scores.pests) evidence.push(STUDIES.familyBreak);
  if (ctx.cover) evidence.push(STUDIES.coverCrop);

  // ---- benefits
  if (s.scores.fertilizer >= 50)
    benefits.push(ctx.isET
      ? { en: "Less DAP/urea to buy for the cereal after the legume.", am: "ከጥራጥሬው በኋላ ለሚዘራው እህል የሚገዛው ዳፕ/ዩሪያ ይቀንሳል።" }
      : { en: "Less nitrogen fertilizer to buy for the cereal after the legume.", am: "ከጥራጥሬው በኋላ ለሚዘራው እህል የሚገዛው የናይትሮጅን ማዳበሪያ ይቀንሳል።" });
  if (s.scores.soil >= current.scores.soil + 10)
    benefits.push({ en: `Healthier soil (score ${s.scores.soil} vs ${current.scores.soil}).`, am: `ጤናማ አፈር (ነጥብ ${s.scores.soil} ከ${current.scores.soil} ጋር)።` });
  if (!ctx.isCurrent && s.scores.income >= current.scores.income)
    benefits.push({ en: "Keeps or improves cash income.", am: "ገቢን ይጠብቃል ወይም ያሻሽላል።" });
  if (s.scores.forage >= 70)
    benefits.push({ en: "Good straw and haulm for animal feed.", am: "ለከብት መኖ ጥሩ ጭድና ገለባ።" });
  if (s.scores.erosion > current.scores.erosion)
    benefits.push(ctx.slope === "steep"
      ? { en: "Better ground cover on your steep field — less soil lost in heavy rain.", am: "በገደላማ ማሳዎ ላይ የተሻለ የአፈር ሽፋን — በከባድ ዝናብ የሚጠፋው አፈር ይቀንሳል።" }
      : { en: "Better ground cover — less soil washed away.", am: "የተሻለ የአፈር ሽፋን — የሚታጠብ አፈር ይቀንሳል።" });
  if (ctx.cover)
    benefits.push({ en: "The cover crop protects the soil between main crops and adds nitrogen.", am: "የሽፋን ሰብሉ በዋና ሰብሎች መካከል አፈሩን ይጠብቃል፣ ናይትሮጅንም ይጨምራል።" });
  if (!benefits.length && ctx.isCurrent)
    benefits.push({ en: "Familiar crops, known markets and no new seed to buy.", am: "የሚያውቋቸው ሰብሎች፣ የታወቀ ገበያ፣ አዲስ ዘር መግዛት አያስፈልግም።" });

  // ---- information gaps
  gaps.push(ctx.satellite
    ? { en: "Rain comes from NASA GPM IMERG (~11 km) and temperature from NASA POWER (~50 km) — your hillside or valley may differ.", am: "ዝናቡ ከNASA GPM IMERG (~11 ኪ.ሜ)፣ ሙቀቱ ከNASA POWER (~50 ኪ.ሜ) ነው — የእርስዎ ተዳፋት ወይም ሸለቆ ሊለያይ ይችላል።" }
    : { en: "Rain and temperature come from the NASA POWER weather model (~50 km grid), not satellite rain — it smooths out dry spells, and your field may differ.", am: "ዝናብና ሙቀቱ ከNASA POWER የአየር ሁኔታ ሞዴል (~50 ኪ.ሜ ፍርግርግ) ነው እንጂ ከሳተላይት ዝናብ አይደለም — ደረቅ ጊዜያትን ያለሰልሳል፤ ማሳዎም ሊለያይ ይችላል።" });
  gaps.push({
    en: "Crop timings and temperature limits are typical varieties, not your exact seed. No lab soil test was used; soil water depends only on the soil type you chose.",
    am: "የሰብል ጊዜዎችና የሙቀት ገደቦች የተለመዱ ዝርያዎች ናቸው እንጂ የእርስዎ ዘር አይደሉም። የአፈር ላብራቶሪ ምርመራ አልተጠቀምንም፤ የአፈር እርጥበቱ በመረጡት የአፈር ዓይነት ብቻ ይወሰናል።",
  });
  if (r.some((id) => CROP[id].waterSource === "residual") && ctx.soil !== "clay" && !ctx.irrigated)
    gaps.push({
      en: `${join(r.filter((id) => CROP[id].waterSource === "residual"), "en")} grows on water left in the soil after the rains; on lighter soil that is uncertain.`,
      am: `${join(r.filter((id) => CROP[id].waterSource === "residual"), "am")} ከዝናብ በኋላ በአፈር ውስጥ በቀረ ውሃ ያድጋል፤ በቀላል አፈር ይህ እርግጠኛ አይደለም።`,
    });
  if (ctx.cover)
    gaps.push({ en: "The cover crop's water use is a fixed estimate; extra failure risk from it is not modelled.", am: "የሽፋን ሰብሉ የውሃ ፍጆታ ግምት ብቻ ነው፤ በእሱ ምክንያት የሚመጣ ተጨማሪ የመውደቅ አደጋ አልተሰላም።" });
  if (ctx.irrigated)
    gaps.push({ en: "With irrigation we assume water is always available; canal or well shortages are not modelled.", am: "በመስኖ ውሃ ሁልጊዜ እንደሚገኝ ገምተናል፤ የቦይ ወይም የጉድጓድ ውሃ እጥረት አልተሰላም።" });
  if (!ctx.showcase)
    gaps.push({ en: "This is a live point: no local terrain or satellite greenness checks were made here.", am: "ይህ በቀጥታ የተመረጠ ቦታ ነው፤ የመሬት ተዳፋትና የሳተላይት ልምላሜ ማረጋገጫ አልተደረገም።" });
  gaps.push({ en: "Food, market and feed ratings are general, not your local prices; yields are not predicted in kg.", am: "የምግብ፣ የገበያና የመኖ ደረጃዎቹ አጠቃላይ ናቸው እንጂ የአካባቢዎ ዋጋ አይደሉም፤ ምርት በኪሎ አልተተነበየም።" });

  // ---- risks that need local review
  for (const id of new Set(r)) {
    const e = evalOf(id);
    const c = CROP[id];
    const N = e.years.length;
    if (e.fails.frost)
      risks.push({ en: `${c.name.en}: killed or damaged by frost in ${e.fails.frost} of ${N} years.`, am: `${c.name.am}፡ ከ${N} ዓመታት በ${e.fails.frost}ዱ በውርጭ ተጎድቷል።` });
    if (e.fails.water + e.fails.noRain)
      risks.push({
        en: `${c.name.en}: not enough water (or the rains never started) in ${e.fails.water + e.fails.noRain} of ${N} years.`,
        am: `${c.name.am}፡ ከ${N} ዓመታት በ${e.fails.water + e.fails.noRain}ዱ በቂ ውሃ አልነበረም ወይም ዝናቡ አልጀመረም።`,
      });
    if (e.fails.heat)
      risks.push({ en: `${c.name.en}: heat at flowering ruined the crop in ${e.fails.heat} years.`, am: `${c.name.am}፡ በ${e.fails.heat} ዓመታት በአበባ ጊዜ ሙቀት ሰብሉን አበላሽቷል።` });
    if (e.fails.season)
      risks.push({ en: `${c.name.en}: season too short or too cold to ripen in ${e.fails.season} years.`, am: `${c.name.am}፡ በ${e.fails.season} ዓመታት ወቅቱ ለመድረስ አጭር ወይም ቀዝቃዛ ነበር።` });
    if (e.nearLimit)
      risks.push({ en: `${c.name.en} grows near its temperature limit here — a warmer or colder year changes the result.`, am: `${c.name.am} እዚህ በሙቀት ገደቡ አቅራቢያ ያድጋል — ሞቃት ወይም ቀዝቃዛ ዓመት ውጤቱን ይቀይራል።` });
    if (e.waterloggingRisk && !ctx.irrigated)
      risks.push(ctx.isET
        ? { en: `${c.name.en} on black clay soil can be waterlogged in Hamle–Nehase; broad-bed and furrow planting helps.`, am: `${c.name.am} በጥቁር አፈር በሐምሌ–ነሐሴ ውሃ ሊቋጥርበት ይችላል፤ ሰፋፊ ከፍታና ቦይ (BBF) ይረዳል።` }
        : { en: `${c.name.en} on heavy clay can be waterlogged in the wettest weeks; raised beds or drainage help.`, am: `${c.name.am} በከባድ የሸክላ አፈር በጣም ዝናባማ ሳምንታት ውሃ ሊቋጥርበት ይችላል፤ ከፍ ያለ መደብ ወይም የውሃ መውረጃ ይረዳል።` });
  }
  if (ctx.slope !== "flat" && r.includes("teff"))
    risks.push({
      en: `Teff on a ${ctx.slope === "steep" ? "steep" : "sloping"} field: its fine, much-ploughed seedbed washes away in heavy rain — keep stone or soil bunds and plough along the contour.`,
      am: `ጤፍ በ${ctx.slope === "steep" ? "ገደላማ" : "ተዳፋት"} ማሳ፡ ብዙ ጊዜ የታረሰው ልስላሴ አፈር በከባድ ዝናብ ይታጠባል — የድንጋይ ወይም የአፈር እርከን ይያዙ፤ በተዳፋቱ አግድም ያርሱ።`,
    });
  if (r.includes("faba"))
    risks.push({ en: "Faba bean: chocolate spot in wet years — ask about resistant varieties.", am: "ባቄላ፡ በዝናባማ ዓመት ቸኮሌት ስፖት — ስለ ተቋቋሚ ዝርያዎች ይጠይቁ።" });
  if (r.includes("rice") && !ctx.irrigated)
    risks.push({ en: "Rainfed rice needs bunded fields that hold water; without them a dry spell is costly.", am: "ያለ መስኖ የሚዘራ ሩዝ ውሃ የሚይዝ የተከለለ ማሳ ይፈልጋል፤ ያለዚያ ደረቅ ጊዜ ጉዳቱ ከባድ ነው።" });
  if (!ctx.isCurrent && legumes.some((id) => !current.rotation.includes(id)))
    risks.push({ en: "New legume seed and possibly rhizobium inoculant must be available locally.", am: "አዲስ የጥራጥሬ ዘርና ምናልባትም የራይዞቢየም ማዳበሪያ በአካባቢው መገኘት አለበት።" });
  risks.push(ctx.isET
    ? { en: "Check this plan with your Development Agent (የልማት ሠራተኛ) before changing your fields.", am: "ማሳዎን ከመቀየርዎ በፊት ይህን እቅድ ከልማት ሠራተኛዎ ጋር ያረጋግጡ።" }
    : { en: "Check this plan with your local extension officer (in Ethiopia: Development Agent, የልማት ሠራተኛ) before changing your fields.", am: "ማሳዎን ከመቀየርዎ በፊት ይህን እቅድ ከአካባቢዎ የግብርና ኤክስቴንሽን ባለሙያ (በኢትዮጵያ፡ የልማት ሠራተኛ) ጋር ያረጋግጡ።" });

  return { why, evidence, benefits, gaps, risks };
}

// ---------------------------------------------------------------- trade-offs vs current
const KEYS: ScoreKey[] = ["reliability", "food", "income", "soil", "fertilizer", "pests", "water", "forage", "erosion"];
const signed = (d: number) => (d > 0 ? `+${d}` : `−${Math.abs(d)}`);

export function tradeoff(s: Scored, current: Scored): Strategy["tradeoff"] {
  const gains: Strategy["tradeoff"]["gains"] = [], costs: Strategy["tradeoff"]["costs"] = [];
  for (const k of KEYS) {
    const d = s.scores[k] - current.scores[k];
    const item = { key: k, delta: d, text: { en: `${signed(d)} ${SCORE_LABEL[k].en}`, am: `${signed(d)} ${SCORE_LABEL[k].am}` } };
    if (d >= 3) gains.push(item);
    else if (d <= -3) costs.push(item);
    else {
      // about equal on average, but worse when the weather is bad
      const lo = s.ranges[k]?.low, clo = current.ranges[k]?.low;
      if (lo !== undefined && clo !== undefined && lo - clo <= -5) {
        const dl = Math.round(lo - clo);
        costs.push({ key: k, delta: dl, text: { en: `${signed(dl)} ${SCORE_LABEL[k].en} in bad years`, am: `${signed(dl)} ${SCORE_LABEL[k].am} በመጥፎ ዓመታት` } });
      }
    }
  }
  gains.sort((a, b) => b.delta - a.delta);
  costs.sort((a, b) => a.delta - b.delta);
  return { gains: gains.slice(0, 5), costs: costs.slice(0, 5) };
}

// ---------------------------------------------------------------- confidence
export function confidence(s: Scored, ctx: { satellite: boolean; showcase: boolean; years: number; scenario: boolean }): Confidence {
  let pts = 0;
  const reasons: L[] = [];
  if (ctx.satellite) {
    pts++;
    reasons.push({ en: "Rain is measured from space (NASA GPM IMERG), which keeps real dry spells.", am: "ዝናቡ ከሕዋ (NASA GPM IMERG) የተለካ ነው፤ እውነተኛ ደረቅ ጊዜያትን ይይዛል።" });
  } else {
    pts--;
    reasons.push({ en: "Rain comes only from a weather model (NASA POWER), which smooths out dry spells.", am: "ዝናቡ ከአየር ሁኔታ ሞዴል (NASA POWER) ብቻ ነው፤ ደረቅ ጊዜያትን ያለሰልሳል።" });
  }
  if (!ctx.showcase) {
    pts--;
    reasons.push({ en: "A live point: no local terrain or satellite greenness to cross-check.", am: "በቀጥታ የተመረጠ ቦታ፡ ለማረጋገጫ የመሬት ተዳፋትና የሳተላይት ልምላሜ የለም።" });
  }
  const rr = s.ranges.reliability;
  if (rr) {
    const spread = rr.high - rr.low;
    if (spread >= 50) { pts--; reasons.push({ en: `Results swing a lot between years (${rr.low}–${rr.high} out of 100).`, am: `ውጤቱ ከዓመት ዓመት በጣም ይለዋወጣል (ከ100 ${rr.low}–${rr.high})።` }); }
    else if (spread <= 20) { pts++; reasons.push({ en: `Results are consistent across ${ctx.years} years.`, am: `ውጤቱ በ${ctx.years} ዓመታት ውስጥ ወጥ ነው።` }); }
  }
  const uniq = (es: CropEval[]) => [...new Map(es.map((e) => [e.crop.id, e.crop.name])).values()];
  const near = uniq(s.evals.filter((e) => e.nearLimit));
  if (near.length) {
    pts--;
    reasons.push({ en: `${near.map((x) => x.en).join(", ")} sits near its temperature limit here.`, am: `${near.map((x) => x.am).join("፣ ")} እዚህ በሙቀት ገደቡ አቅራቢያ ነው።` });
  }
  const unsuitable = uniq(s.evals.filter((e) => !e.suitable));
  if (unsuitable.length) {
    pts--;
    reasons.push({ en: `${unsuitable.map((x) => x.en).join(", ")} does not fit this place well, so its numbers are shaky.`, am: `${unsuitable.map((x) => x.am).join("፣ ")} ለዚህ ቦታ በደንብ አይስማማም፤ ቁጥሮቹ እርግጠኛ አይደሉም።` });
  }
  if (ctx.years < 15) {
    pts--;
    reasons.push({ en: `Only ${ctx.years} years of record.`, am: `የ${ctx.years} ዓመታት መረጃ ብቻ።` });
  }
  if (ctx.scenario)
    reasons.push({ en: "A what-if scenario is applied: it shifts every day equally, unlike real climate change.", am: "የ'ቢሆንስ' ሁኔታ ተተግብሯል፡ እያንዳንዱን ቀን እኩል ይቀይራል፤ እውነተኛ የአየር ንብረት ለውጥ እንደዚያ አይደለም።" });
  const level = pts >= 2 ? "high" : pts <= -2 ? "low" : "medium";
  return { level, reasons };
}

export type { CropEval };
