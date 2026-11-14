"use client";
import { useMemo, useState } from "react";
import type { Analysis, FailReason, Place, SeasonOutcome, Strategy } from "@/lib/contracts";
import type { L } from "@/lib/i18n";
import { useLang } from "./lang";
import { cropName } from "./data-source";
import { OUTCOME, OutcomeKey, RotationChips } from "./ui";
import { SERIES } from "./charts";
import { siModelOf, poorMark } from "./model-charts";

const REASON: Record<FailReason, L> = {
  noRain: { en: "The rains never properly started.", am: "ዝናቡ በትክክል አልጀመረም።" },
  water: { en: "Not enough water while the crop was growing.", am: "ሰብሉ ሲያድግ በቂ ውሃ አልነበረም።" },
  frost: { en: "Frost hit before harvest.", am: "ከአጨዳ በፊት ውርጭ መታው።" },
  heat: { en: "Heat at flowering.", am: "በአበባ ጊዜ ሙቀት።" },
  season: { en: "The season was too short for this crop.", am: "ወቅቱ ለዚህ ሰብል በጣም አጭር ነበር።" },
};

const initial = (s: string) => Array.from(s.trim())[0] ?? "?";

export function ReplayStep({ analysis, place, next }: { analysis: Analysis; place: Place; next: () => void }) {
  const { t } = useLang();
  const strategies = analysis.strategies;
  const years = strategies[0]?.replay.map((r) => r.year) ?? [];
  const [sel, setSel] = useState<{ sid: Strategy["id"]; year: number } | null>(null);
  const [hoverYear, setHoverYear] = useState<number | null>(null);
  const [run, setRun] = useState(0); // re-keys the grid to play the reveal again
  const selected: { s: Strategy; o: SeasonOutcome } | null = useMemo(() => {
    if (!sel) return null;
    const s = strategies.find((x) => x.id === sel.sid); const o = s?.replay.find((r) => r.year === sel.year);
    return s && o ? { s, o } : null;
  }, [sel, strategies]);
  const n = years.length;
  const first = years[0] ?? 2001;
  // the SI model's view of each year (one entry per season it studied), to set beside the crop simulation
  const model = siModelOf(analysis);
  const modelByYear = useMemo(() => {
    const m = new Map<number, NonNullable<typeof model>["local"]>();
    for (const x of model?.local ?? []) m.set(x.year, [...(m.get(x.year) ?? []), x]);
    return m;
  }, [model]);
  const modelLine = (year: number) => (modelByYear.get(year) ?? []).map((x) =>
    t({ en: `model: ${Math.round(x.pPoor * 100)}% chance of a poor ${x.season.en}`, am: `ሞዴል፦ ${x.season.am} ደካማ የመሆን ዕድል ${Math.round(x.pPoor * 100)}%` })).join(" · ");

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-[24px] border lift" style={{ borderColor: "var(--line)", background: "var(--card)" }} aria-label={t({ en: "Season replay", am: "የወቅቶች ድግግሞሽ" })}>
        <div className="px-5 pt-7 sm:px-8 sm:pt-10 lg:px-12">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div className="max-w-3xl">
              <p className="small muted">{t(place.name)}, {first}–{years[n - 1]}</p>
              <h2 className="display mt-2 text-[clamp(2rem,4.6vw,3.6rem)] leading-[1.04]">
                {t({ en: `If you had farmed this way since ${first}…`, am: `ከ${first} ጀምሮ በዚህ መንገድ ቢያርሱ ኖሮ…` })}
              </h2>
              <p className="mt-3 muted measure">{t({ en: "Every square is one real season from the NASA record, played through each rotation. Same weather for all three rows, so the difference is the rotation.", am: "እያንዳንዱ ካሬ ከናሳ መረጃ አንድ እውነተኛ ወቅት ነው፣ በእያንዳንዱ ፈረቃ ተደግሟል። ለሦስቱም ረድፎች አንድ ዓይነት የአየር ሁኔታ ነው፤ ስለዚህ ልዩነቱ የፈረቃው ነው።" })}</p>
            </div>
            <div className="flex flex-col items-start gap-3 sm:items-end">
              <OutcomeKey />
              <button type="button" className="btn btn-ghost !min-h-[40px]" onClick={() => setRun((r) => r + 1)}>{t({ en: "Play again", am: "እንደገና አጫውት" })}</button>
            </div>
          </div>
        </div>

        <div key={run} className="mt-8 space-y-7 px-5 pb-8 sm:px-8 lg:px-12" onMouseLeave={() => setHoverYear(null)}>
          {/* year axis */}
          <div className="grid grid-cols-[minmax(0,1fr)] gap-2 lg:grid-cols-[13rem_minmax(0,1fr)_12rem] lg:gap-6" aria-hidden>
            <span className="hidden lg:block" />
            <div className="grid gap-[3px] sm:gap-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }}>
              {years.map((y) => (
                <span key={y} className={`text-center text-[10.5px] num ${hoverYear === y ? "font-bold" : "faint"}`}>
                  {(y - first) % 5 === 0 || y === years[n - 1] ? `’${String(y).slice(2)}` : ""}
                </span>
              ))}
            </div>
            <span className="hidden lg:block" />
          </div>

          {strategies.map((s, row) => {
            const sum = s.replaySummary;
            return (
              <div key={s.id} className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[13rem_minmax(0,1fr)_12rem] lg:items-center lg:gap-6">
                <div className="flex items-center justify-between gap-3 lg:block">
                  <p className="flex items-center gap-2 font-semibold">
                    <span className="inline-block h-[3px] w-5 rounded" style={{ background: SERIES[s.id].color }} aria-hidden />{t(s.title)}
                  </p>
                  <div className="lg:mt-2"><RotationChips rotation={s.rotation} size="sm" /></div>
                </div>
                <ol className="grid gap-[3px] sm:gap-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }} aria-label={`${t(s.title)}: ${sum.good} ${t(OUTCOME.good.label)}, ${sum.weak} ${t(OUTCOME.weak.label)}, ${sum.failed} ${t(OUTCOME.failed.label)}`}>
                  {s.replay.map((o, i) => {
                    const out = OUTCOME[o.outcome];
                    const isSel = sel?.sid === s.id && sel.year === o.year;
                    const crop = t(cropName(o.cropId));
                    return (
                      <li key={o.year} className="contents">
                        <button type="button" onClick={() => setSel({ sid: s.id, year: o.year })} onMouseEnter={() => setHoverYear(o.year)} onFocus={() => setHoverYear(o.year)}
                          className={`replay-cell ${out.cls} relative grid aspect-[3/4] place-items-center rounded-[4px] sm:rounded-[6px] text-[11px] font-bold leading-none sm:text-[13px]`}
                          style={{
                            animationDelay: `${row * 160 + i * 34}ms`,
                            outline: isSel ? "2.5px solid var(--ink)" : hoverYear === o.year ? "1.5px solid var(--ink-3)" : undefined, outlineOffset: 1,
                          }}
                          aria-label={`${o.year}, ${crop}: ${t(out.label)}`} aria-pressed={isSel}
                          title={modelByYear.has(o.year) ? `${o.year} · ${t({ en: "simulation", am: "ማስመሰያ" })}: ${t(out.label).toLowerCase()} · ${modelLine(o.year)}` : undefined}>
                          <span className="hidden sm:block" aria-hidden>{initial(crop)}</span>
                          <span className="absolute right-[2px] top-[1px] hidden text-[9px] opacity-80 md:block" aria-hidden>{out.glyph}</span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
                <div className="flex items-center gap-4 lg:block">
                  <div className="flex h-2.5 w-full max-w-[12rem] overflow-hidden rounded-full" aria-hidden>
                    <span className="st-good" style={{ width: `${(sum.good / n) * 100}%` }} />
                    <span className="st-weak" style={{ width: `${(sum.weak / n) * 100}%` }} />
                    <span className="st-failed" style={{ width: `${(sum.failed / n) * 100}%` }} />
                  </div>
                  <p className="mt-0 whitespace-nowrap small lg:mt-2">
                    <b className="num">{sum.good}</b> {t({ en: "good", am: "ጥሩ" })}, <b className="num">{sum.weak}</b> {t({ en: "weak", am: "ደካማ" })}, <b className="num">{sum.failed}</b> {t({ en: "failed", am: "የወደቀ" })}
                  </p>
                  <p className="hidden small muted lg:block">{t({ en: `Worst run: ${sum.worstRun} bad seasons in a row`, am: `ረጅሙ መጥፎ ተከታታይ፦ ${sum.worstRun} ወቅቶች` })}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* detail for the tapped season */}
        <div className="rule px-5 py-5 sm:px-8 lg:px-12" aria-live="polite" style={{ background: "var(--card-2)" }}>
          {selected ? (
            <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,16rem)] sm:items-center">
              <span className={`${OUTCOME[selected.o.outcome].cls} grid h-14 w-14 place-items-center rounded-[10px] text-[24px] font-bold`} aria-hidden>{OUTCOME[selected.o.outcome].glyph}</span>
              <div>
                <p className="display text-[22px]">{selected.o.year}: {t(cropName(selected.o.cropId))}, {t(OUTCOME[selected.o.outcome].label).toLowerCase()}</p>
                <p className="muted">{selected.o.reason ? t(REASON[selected.o.reason]) : t({ en: "Enough water through the season.", am: "በወቅቱ ሁሉ በቂ ውሃ ነበር።" })} <span className="faint">({t(selected.s.title)})</span></p>
                {modelByYear.has(selected.o.year) && (
                  <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 small">
                    <span className="faint">{t({ en: "Simulation", am: "ማስመሰያ" })}: <b style={{ color: "var(--ink)" }}>{t(OUTCOME[selected.o.outcome].label).toLowerCase()}</b></span>
                    {modelByYear.get(selected.o.year)!.map((x, i) => {
                      const mk = poorMark(x.pPoor);
                      return (
                        <span key={i} className="inline-flex items-center gap-1.5 faint">
                          <span className={`${mk.cls} grid h-4 w-4 place-items-center rounded-[4px] text-[9px] font-bold`} aria-hidden>{mk.glyph}</span>
                          {t({ en: `SI model, ${x.season.en}:`, am: `የSI ሞዴል፣ ${x.season.am}፦` })} <b className="num" style={{ color: "var(--ink)" }}>{Math.round(x.pPoor * 100)}%</b> {t({ en: "chance of a poor season", am: "ደካማ ወቅት የመሆን ዕድል" })}
                        </span>
                      );
                    })}
                  </p>
                )}
              </div>
              <div>
                <p className="flex justify-between small"><span>{t({ en: "Water the crop got", am: "ሰብሉ ያገኘው ውሃ" })}</span><b className="num">{Math.round(selected.o.wrsi)}%</b></p>
                <div className="mt-1 h-2 rounded-full" style={{ background: "var(--line)" }} role="img" aria-label={`${Math.round(selected.o.wrsi)}%`}>
                  <div className="h-full rounded-full" style={{ width: `${Math.min(100, selected.o.wrsi)}%`, background: "var(--rain)" }} />
                </div>
                <p className="mt-1 small faint">{t({ en: "Water-satisfaction index (FAO / FEWS NET WRSI)", am: "የውሃ እርካታ መለኪያ (FAO / FEWS NET WRSI)" })}</p>
              </div>
            </div>
          ) : (
            <p className="muted">{t({ en: "Tap any square to see that season: the crop, what happened and why.", am: "ያንን ወቅት ለማየት ማንኛውንም ካሬ ይንኩ፦ ሰብሉን፣ የሆነውንና ለምን።" })}</p>
          )}
        </div>
      </section>

      <p className="small faint measure">{t({ en: "Squares show each rotation's main crop for that year. The replay repeats the cycle from 2001, so each row's first crop is the first in the list.", am: "ካሬዎቹ የእያንዳንዱን ፈረቃ የዚያን ዓመት ዋና ሰብል ያሳያሉ። ድግግሞሹ ዑደቱን ከ2001 ይጀምራል።" })}</p>
      <div className="flex justify-end"><button type="button" className="btn btn-primary" onClick={next}>{t({ en: "How the model works", am: "ሞዴሉ እንዴት ይሠራል" })}</button></div>
    </div>
  );
}
