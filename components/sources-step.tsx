"use client";
import type { LocationData } from "@/lib/contracts";
import type { L } from "@/lib/i18n";
import { useLang } from "./lang";
import { StepHead, Panel } from "./ui";

const NASA: { name: string; what: L; res: L; years: string }[] = [
  { name: "GPM IMERG v07", years: "2001–2025", res: { en: "daily, ~11 km", am: "ዕለታዊ፣ ~11 ኪ.ሜ" },
    what: { en: "Satellite rainfall: when the season starts, dry spells, heavy storms.", am: "የሳተላይት ዝናብ፦ ወቅቱ መቼ እንደሚጀምር፣ ደረቅ ጊዜያት፣ ከባድ ዝናቦች።" } },
  { name: "NASA POWER", years: "2001–2025", res: { en: "daily, ~50 km", am: "ዕለታዊ፣ ~50 ኪ.ሜ" },
    what: { en: "Temperature, frost and heat; rain for live points anywhere on Earth; evaporation (Hargreaves).", am: "ሙቀት፣ ውርጭና ሙቀት ጫና፤ በዓለም ላይ ላሉ ቀጥታ ቦታዎች ዝናብ፤ ትነት።" } },
  { name: "SRTM GL3", years: "2000", res: { en: "~90 m", am: "~90 ሜ" },
    what: { en: "Ground height (crop altitude limits) and slope, which drives erosion risk.", am: "የመሬት ከፍታ (የሰብል የከፍታ ገደብ) እና የመሸርሸር አደጋን የሚወስነው ተዳፋት።" } },
  { name: "MODIS MOD13Q1 NDVI", years: "2016–2025", res: { en: "16-day, 250 m", am: "16 ቀን፣ 250 ሜ" },
    what: { en: "Field greenness: bare periods, weak seasons, and the target of the greenness model.", am: "የማሳ ልምላሜ፦ ባዶ ጊዜያት፣ ደካማ ወቅቶች፣ እና የልምላሜ ሞዴሉ ዒላማ።" } },
];

const METHOD: { h: L; p: L }[] = [
  { h: { en: "Season start", am: "የወቅት መጀመሪያ" }, p: { en: "The first 3 days with 20 mm of rain that are not followed by a 7-day dry spell.", am: "20 ሚ.ሜ ዝናብ ያላቸው የመጀመሪያዎቹ 3 ቀናት፣ ከዚያ የ7 ቀን ደረቅ ጊዜ ያልተከተላቸው።" } },
  { h: { en: "Crop water", am: "የሰብል ውሃ" }, p: { en: "A daily soil-water bucket per soil type and the FAO / FEWS NET water-satisfaction index decide whether each season was good, weak or failed.", am: "በአፈር ዓይነት ዕለታዊ የአፈር-ውሃ ሂሳብና የFAO / FEWS NET የውሃ እርካታ መለኪያ እያንዳንዱ ወቅት ጥሩ፣ ደካማ ወይም የወደቀ መሆኑን ይወስናሉ።" } },
  { h: { en: "Rotations", am: "ፈረቃዎች" }, p: { en: "Each rotation is replayed through all 25 years; scores come from those outcomes plus crop traits (nitrogen, ground cover, market, feed).", am: "እያንዳንዱ ፈረቃ በ25ቱም ዓመታት ይደገማል፤ ነጥቦቹ ከእነዚያ ውጤቶችና ከሰብል ባሕርያት (ናይትሮጅን፣ የመሬት ሽፋን፣ ገበያ፣ መኖ) ይመጣሉ።" } },
  { h: { en: "Uncertainty", am: "እርግጠኛ አለመሆን" }, p: { en: "Ranges are the 10th to 90th percentile across years. Confidence drops for live points (model rain only), short records and crops near their limits.", am: "ክልሎቹ በዓመታት መካከል ከ10ኛ እስከ 90ኛ ፐርሰንታይል ናቸው። ለቀጥታ ቦታዎች (የሞዴል ዝናብ ብቻ)፣ ለአጭር መረጃና በገደባቸው አቅራቢያ ላሉ ሰብሎች እምነቱ ይቀንሳል።" } },
  { h: { en: "Ask Zer", am: "ዘርን ይጠይቁ" }, p: { en: "The AI only receives this page's computed numbers and explains them. It never produces the numbers.", am: "AI የሚቀበለው በዚህ ገጽ የተሰሉትን ቁጥሮች ብቻ ነው፤ ያብራራቸዋል። ቁጥሮቹን በፍጹም አያመነጭም።" } },
];

export function SourcesStep({ data }: { data?: LocationData }) {
  const { t } = useLang();
  return (
    <div className="space-y-6">
      <StepHead title={{ en: "Where the numbers come from", am: "ቁጥሮቹ ከየት ይመጣሉ" }}
        lede={{ en: "Four NASA Earth observation records, reduced to one daily series per place and summarised by season and year.", am: "አራት የናሳ የምድር ምልከታ መረጃዎች፣ ለአንድ ቦታ ወደ አንድ ዕለታዊ ተከታታይ ተቀይረው በወቅትና በዓመት ተጠቃለዋል።" }} />
      <ul className="grid gap-4 sm:grid-cols-2">
        {NASA.map((d) => (
          <li key={d.name} className="panel">
            <p className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="display text-[22px]">{d.name}</span>
              <span className="small faint num">{t(d.res)}, {d.years}</span>
            </p>
            <p className="mt-2 muted">{t(d.what)}</p>
          </li>
        ))}
      </ul>
      {data && (
        <p className="small muted">{t({ en: "This place: ", am: "ይህ ቦታ፦ " })}{t({ en: "rain from", am: "ዝናብ ከ" })} {data.rainSource}; {t({ en: "temperature from", am: "ሙቀት ከ" })} {data.tempSource}.</p>
      )}
      <Panel title={{ en: "How Zer works it out", am: "ዘር እንዴት እንደሚያሰላ" }}>
        <dl className="grid gap-x-8 gap-y-5 md:grid-cols-2">
          {METHOD.map((m) => (
            <div key={m.h.en}>
              <dt className="font-semibold">{t(m.h)}</dt>
              <dd className="mt-1 muted measure">{t(m.p)}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      <aside className="rounded-[18px] p-6 sm:p-8" style={{ background: "var(--forest)", color: "var(--on-forest)" }}>
        <p className="display text-[clamp(1.4rem,2.6vw,2rem)] leading-snug measure">
          {t({ en: "Zer supports your judgement. It does not replace it, or your local extension officer or Development Agent.", am: "ዘር ውሳኔዎን ይደግፋል። የራስዎን ፍርድ፣ ወይም የአካባቢዎን የግብርና ባለሙያ ወይም የልማት ሠራተኛ አይተካም።" })}
        </p>
        <p className="mt-3 opacity-80 measure">{t({ en: "Crop timings and needs are general values for common varieties. Weather grids are coarse: a hillside or valley can differ. Check seed, prices and pests locally.", am: "የሰብል ጊዜና ፍላጎት ለተለመዱ ዝርያዎች አጠቃላይ እሴቶች ናቸው። የአየር ሁኔታ መረቦች ሰፊ ናቸው፦ ተዳፋት ወይም ሸለቆ ሊለይ ይችላል። ዘር፣ ዋጋና ተባይን በአካባቢው ያረጋግጡ።" })}</p>
      </aside>
      <p className="small faint">{t({ en: "Other sources: FAO-56 and FEWS NET WRSI method; Ethiopian field studies on legume rotations; Natural Earth / geoBoundaries borders.", am: "ሌሎች ምንጮች፦ FAO-56 እና FEWS NET WRSI ዘዴ፤ ስለ ጥራጥሬ ፈረቃ የኢትዮጵያ የመስክ ጥናቶች፤ የNatural Earth / geoBoundaries ወሰኖች።" })}</p>
    </div>
  );
}
