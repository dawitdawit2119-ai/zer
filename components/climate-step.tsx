"use client";
import type { Analysis, LocationData, Place, Range, SeasonSummary } from "@/lib/contracts";
import type { L } from "@/lib/i18n";
import { useLang, fmt } from "./lang";
import { StepHead, Panel } from "./ui";
import { OnsetChart, SeasonRainChart, SeasonKey, RangeLine, GreenPeaks } from "./charts";

const KIND: Record<Analysis["climate"]["kind"], L> = {
  "tropical-rain": { en: "Here the rains decide the season.", am: "እዚህ ወቅቱን የሚወስነው ዝናብ ነው።" },
  "temperate-frost": { en: "Here frost and cold decide the season.", am: "እዚህ ወቅቱን የሚወስኑት ውርጭና ቅዝቃዜ ናቸው።" },
  dry: { en: "Here water is the hard limit: the season is short and dry.", am: "እዚህ ውሃ ዋናው ገደብ ነው፦ ወቅቱ አጭርና ደረቅ ነው።" },
  mixed: { en: "Here both rain and temperature shape the season.", am: "እዚህ ዝናብም ሙቀትም ወቅቱን ይቀርጻሉ።" },
};

/** Honest wording for a trend's strength from its correlation. */
export const strength = (r: number): L => {
  const a = Math.abs(r);
  return a >= 0.5 ? { en: "strong trend", am: "ጠንካራ አዝማሚያ" } : a >= 0.3 ? { en: "moderate trend", am: "መካከለኛ አዝማሚያ" } : { en: "weak, could be chance", am: "ደካማ፣ በአጋጣሚ ሊሆን ይችላል" };
};

function OnsetSentence({ s }: { s: SeasonSummary }) {
  const { t, date, lang } = useLang();
  if (s.earlyAvg === null || s.lateAvg === null) return <li>{t(s.name)}: {t({ en: "not enough years with a clear start to compare.", am: "ለማነጻጸር ግልጽ መጀመሪያ ያላቸው በቂ ዓመታት የሉም።" })}</li>;
  const d = Math.round(s.lateAvg - s.earlyAvg);
  const shift = Math.abs(d) < 4 ? t({ en: "about the same time as", am: "እንደ ቀድሞው ጊዜ" })
    : d > 0 ? t({ en: `${d} days later than`, am: `በ${d} ቀን ዘግይቶ፣ ከ` }) : t({ en: `${-d} days earlier than`, am: `በ${-d} ቀን ቀድሞ፣ ከ` });
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
      <span className="display num text-[34px] leading-none" style={{ color: d > 3 ? "var(--failed)" : d < -3 ? "var(--rain)" : "var(--ink)" }}>{d > 0 ? "+" : ""}{d}</span>
      <span>
        {lang === "en"
          ? <><b>{s.name.en}</b> now starts around {date(s.lateAvg)}, {shift} in 2001–2010 ({date(s.earlyAvg)}).</>
          : <><b>{s.name.am}</b> አሁን በ{date(s.lateAvg)} ገደማ ይጀምራል፤ {shift} 2001–2010 ({date(s.earlyAvg)})።</>}
        {(s.failedEarly + s.failedLate > 0) && (
          <span className="block small muted mt-0.5">
            {t({ en: `It failed to start in ${s.failedEarly} of 10 years in 2001–2010 and ${s.failedLate} of 10 in 2016–2025.`, am: `በ2001–2010 ከ10 ዓመታት በ${s.failedEarly}ዱ፣ በ2016–2025 ከ10 በ${s.failedLate}ዱ አልጀመረም።` })}
          </span>
        )}
      </span>
    </li>
  );
}

function YearRange({ label, unit, range, max, note }: { label: L; unit: L; range: Range; max: number; note: L }) {
  const { t } = useLang();
  return (
    <div className="rounded-[14px] border p-4" style={{ borderColor: "var(--line)" }}>
      <p className="small muted">{t(label)}</p>
      <p className="mt-1 flex items-baseline gap-2"><span className="display num text-[34px] leading-none">{range.mid}</span><span className="small muted">{t(unit)}</span></p>
      <p className="small faint mt-1">{t({ en: `Usually ${range.low} to ${range.high}`, am: `ብዙ ጊዜ ከ${range.low} እስከ ${range.high}` })}</p>
      <RangeLine range={range} max={max} unit="" />
      <p className="small muted mt-5">{t(note)}</p>
    </div>
  );
}

export function ClimateStep({ analysis, data, place, next }: { analysis: Analysis; data: LocationData; place: Place; next: () => void }) {
  const { t } = useLang();
  const c = analysis.climate;
  const py = c.perYear;
  const terrain = data.terrain;
  const peaks = data.green?.peaks;
  const bands: [L, number, string][] | null = terrain ? [
    [{ en: "flat <3%", am: "ሜዳ <3%" }, terrain.flat, "#cfe3b8"], [{ en: "gentle 3–8%", am: "ትንሽ 3–8%" }, terrain.gentle, "#e7d58a"],
    [{ en: "moderate 8–15%", am: "መካከለኛ 8–15%" }, terrain.moderate, "#e0a052"], [{ en: "steep 15–30%", am: "ገደላማ 15–30%" }, terrain.steep, "#c4632e"],
    [{ en: "very steep >30%", am: "በጣም ገደላማ >30%" }, terrain.verySteep, "#8a3b1c"],
  ] : null;
  const LEVEL: L[] = [{ en: "Low", am: "ዝቅተኛ" }, { en: "Medium", am: "መካከለኛ" }, { en: "High", am: "ከፍተኛ" }];

  return (
    <div className="space-y-6">
      <StepHead title={{ en: "How the climate here has changed", am: "እዚህ የአየር ንብረቱ እንዴት ተለወጠ" }} lede={KIND[c.kind]} />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title={{ en: "When does the season start?", am: "ወቅቱ መቼ ይጀምራል?" }}
          note={{ en: "Each dot is one year. Shaded bands compare the first decade with the last; the dashed line is the 25-year trend. × marks a season that never properly started.", am: "እያንዳንዱ ነጥብ አንድ ዓመት ነው። የተጠቆሩት ክፍሎች የመጀመሪያውን አሥርት ከመጨረሻው ያነጻጽራሉ፤ ሰረዝ መስመሩ የ25 ዓመት አዝማሚያ ነው። × በትክክል ያልጀመረ ወቅት ነው።" }}>
          <OnsetChart seasons={c.seasons} />
          <div className="mt-3"><SeasonKey seasons={c.seasons} /></div>
        </Panel>
        <Panel title={{ en: "In plain words", am: "በቀላል ቃላት" }}>
          <ul className="space-y-5">{c.seasons.map((s, i) => <OnsetSentence key={i} s={s} />)}</ul>
        </Panel>
      </div>

      <Panel title={{ en: "Rain in each season", am: "በእያንዳንዱ ወቅት ዝናብ" }} note={{ en: "Total millimetres per season, every year since 2001.", am: "ከ2001 ጀምሮ በየዓመቱ በወቅት ጠቅላላ ሚሊ ሜትር።" }}>
        <SeasonRainChart seasons={c.seasons} />
        <div className="mt-3"><SeasonKey seasons={c.seasons} /></div>
      </Panel>

      <section aria-label={t({ en: "A typical year, as a range", am: "የተለመደ ዓመት፣ በክልል" })}>
        <h3 className="display t-h3 mb-1">{t({ en: "A typical year, as a range", am: "የተለመደ ዓመት፣ በክልል" })}</h3>
        <p className="small muted mb-4 measure">{t({ en: "Years differ a lot, so each number is shown with its spread: the band runs from a bad year to a good one (10th to 90th percentile).", am: "ዓመታት በጣም ስለሚለያዩ እያንዳንዱ ቁጥር ከስርጭቱ ጋር ይታያል፦ ክፍሉ ከመጥፎ ዓመት እስከ ጥሩ ዓመት ይደርሳል።" })}</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <YearRange label={{ en: "Frost nights (≤2 °C)", am: "የውርጭ ሌሊቶች (≤2 °ሴ)" }} unit={{ en: "a year", am: "በዓመት" }} range={py.frostNights} max={Math.max(10, py.frostNights.high * 1.1)}
            note={{ en: "Frost kills maize, sorghum and beans at flowering.", am: "ውርጭ በቆሎን፣ ማሽላንና ቦሎቄን በአበባ ጊዜ ይገድላል።" }} />
          <YearRange label={{ en: "Hot days (≥30 °C)", am: "ሞቃት ቀናት (≥30 °ሴ)" }} unit={{ en: "a year", am: "በዓመት" }} range={py.hotDays} max={Math.max(10, py.hotDays.high * 1.1)}
            note={{ en: "Heat at flowering cuts grain set.", am: "በአበባ ጊዜ ሙቀት የፍሬ መያዝን ይቀንሳል።" }} />
          <YearRange label={{ en: "Heavy-rain days (≥20 mm)", am: "ከባድ ዝናብ ቀናት (≥20 ሚ.ሜ)" }} unit={{ en: "a year", am: "በዓመት" }} range={py.heavyRainDays} max={Math.max(10, py.heavyRainDays.high * 1.1)}
            note={{ en: "Storms that wash soil off bare, sloping fields.", am: "ከባዶና ተዳፋት ማሳ አፈር የሚያጥቡ ዝናቦች።" }} />
          <YearRange label={{ en: "Growing season", am: "የእድገት ወቅት" }} unit={{ en: "days", am: "ቀናት" }} range={py.growingDays} max={Math.max(100, py.growingDays.high * 1.1)}
            note={{ en: "Long enough for the crop's whole cycle?", am: "ለሰብሉ ሙሉ ዑደት በቂ ነው?" }} />
        </div>
      </section>

      {c.trends.length > 0 && (
        <Panel title={{ en: "What's trending, and how sure we are", am: "ምን እየተለወጠ ነው፣ ምን ያህል እርግጠኛ ነን" }}>
          <ul className="divide-y" style={{ borderColor: "var(--line)" }}>
            {c.trends.map((tr) => {
              const st = strength(tr.r), a = Math.abs(tr.r);
              return (
                <li key={tr.key} className="grid gap-2 py-4 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] sm:items-center" style={{ borderColor: "var(--line)" }}>
                  <span className="font-semibold">{t(tr.label)}</span>
                  <span className="muted">{t(tr.text)}</span>
                  <span className="flex items-center gap-3 sm:justify-end">
                    <span className="display num text-[20px] whitespace-nowrap">{tr.perDecade > 0 ? "+" : ""}{fmt(tr.perDecade, Math.abs(tr.perDecade) < 10 ? 1 : 0)} {tr.unit}<span className="small faint"> /{t({ en: "decade", am: "አሥርት" })}</span></span>
                    <span className="inline-flex items-center gap-1.5 small whitespace-nowrap" title={`r = ${tr.r.toFixed(2)}`}>
                      <span aria-hidden className="flex gap-[2px]">{[0.15, 0.3, 0.5].map((th) => <span key={th} className="h-3 w-1.5 rounded-sm" style={{ background: a >= th ? "var(--gold)" : "var(--line-2)" }} />)}</span>
                      {t(st)}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {c.erosion && (
          <Panel title={{ en: "Soil erosion risk", am: "የአፈር መሸርሸር አደጋ" }}>
            <p className="flex items-baseline gap-3">
              <span className="display text-[34px] leading-none" style={{ color: ["var(--good)", "var(--weak)", "var(--failed)"][c.erosion.level] }}>{t(LEVEL[c.erosion.level])}</span>
              <span className="small muted">{t({ en: `${c.erosion.slopedSharePct}% of nearby land slopes over 8%`, am: `በአቅራቢያ ካለው መሬት ${c.erosion.slopedSharePct}% ከ8% በላይ ተዳፋት` })}</span>
            </p>
            <p className="mt-3">{t(c.erosion.text)}</p>
            {bands && (
              <>
                <div className="mt-4 flex h-4 w-full overflow-hidden rounded-full" role="img" aria-label={bands.map(([l, v]) => `${t(l)} ${v}%`).join(", ")}>
                  {bands.map(([l, v, col]) => <div key={l.en} style={{ width: `${v}%`, background: col }} title={`${t(l)}: ${v}%`} />)}
                </div>
                <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 small muted">
                  {bands.map(([l, v, col]) => <li key={l.en} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: col }} aria-hidden />{t(l)} {v}%</li>)}
                </ul>
              </>
            )}
            <p className="mt-3 small faint">{t({ en: "Slope from NASA SRTM (~90 m) × heavy-rain days from satellite rain.", am: "ተዳፋት ከናሳ SRTM (~90 ሜ) × ከሳተላይት ዝናብ የከባድ ዝናብ ቀናት።" })}</p>
          </Panel>
        )}
        {peaks && peaks.some((p) => p.peak !== null) && (
          <Panel title={{ en: "How green the fields got, seen from space", am: "ማሳዎቹ ምን ያህል ለመለሙ፣ ከጠፈር ሲታይ" }}
            note={{ en: "Peak MODIS greenness (NDVI) each season. Amber bars are seasons clearly below average: compare them with the rain chart.", am: "በየወቅቱ ከፍተኛው የMODIS ልምላሜ (NDVI)። ቢጫ አምዶች ከአማካይ በግልጽ ያነሱ ወቅቶች ናቸው፤ ከዝናብ ገበታው ጋር ያነጻጽሩ።" }}>
            <GreenPeaks peaks={peaks} />
          </Panel>
        )}
        {c.satelliteVsModel && (
          <Panel title={{ en: "Satellite or weather model?", am: "ሳተላይት ወይስ የአየር ሁኔታ ሞዴል?" }} className="lg:col-span-2">
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
              <table className="w-full text-[14.5px]">
                <thead>
                  <tr className="text-left small muted">
                    <th className="pb-2 font-normal"><span className="sr-only">{t({ en: "Measure", am: "መለኪያ" })}</span></th>
                    <th className="pb-2 font-semibold" style={{ color: "var(--rain)" }}>{t({ en: "Satellite (GPM IMERG)", am: "ሳተላይት (GPM IMERG)" })}</th>
                    <th className="pb-2 font-normal">{t({ en: "Model (NASA POWER)", am: "ሞዴል (NASA POWER)" })}</th>
                  </tr>
                </thead>
                <tbody>
                  {c.satelliteVsModel.rows.map((r) => (
                    <tr key={r.label.en} className="rule">
                      <td className="py-2 pr-3">{t(r.label)}</td>
                      <td className="py-2 num font-semibold">{r.satellite}</td>
                      <td className="py-2 num muted">{r.model}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="measure">{t(c.satelliteVsModel.note)}</p>
            </div>
          </Panel>
        )}
      </div>

      <p className="small faint">{t({ en: `Rain: ${data.rainSource}. Temperature: ${data.tempSource}.`, am: `ዝናብ፦ ${data.rainSource}። ሙቀት፦ ${data.tempSource}።` })} {place.showcase ? "" : t({ en: "Live points use the weather model for rain, which hides dry spells.", am: "ቀጥታ ቦታዎች ለዝናብ የአየር ሁኔታ ሞዴሉን ይጠቀማሉ፤ ይህ ደረቅ ጊዜያትን ይደብቃል።" })}</p>
      <div className="flex justify-end"><button type="button" className="btn btn-primary" onClick={next}>{t({ en: "See your field's calendar", am: "የማሳዎን ቀን መቁጠሪያ ይመልከቱ" })}</button></div>
    </div>
  );
}
