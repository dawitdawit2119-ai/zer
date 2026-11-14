"use client";
import type { Analysis, Scenario, ScoreKey, Strategy } from "@/lib/contracts";
import type { L } from "@/lib/i18n";
import { useLang } from "./lang";
import { cropName } from "./data-source";
import { StepHead, Panel, Slider, RangeBar, ConfidenceBadge, RotationChips } from "./ui";
import { TradeoffChart, SERIES } from "./charts";
import { SpeakButton } from "./ask";
import { siModelOf } from "./model-charts";

export const SCORE_LABEL: Record<ScoreKey, L> = {
  reliability: { en: "Survives this climate", am: "የአየር ንብረቱን ይቋቋማል" },
  food: { en: "Food", am: "ምግብ" },
  income: { en: "Income", am: "ገቢ" },
  soil: { en: "Soil health", am: "የአፈር ጤና" },
  fertilizer: { en: "Fertilizer saving", am: "የማዳበሪያ ቁጠባ" },
  pests: { en: "Breaks pests & disease", am: "ተባይና በሽታን ይሰብራል" },
  water: { en: "Water saving", am: "የውሃ ቁጠባ" },
  forage: { en: "Animal feed", am: "የከብት መኖ" },
  erosion: { en: "Erosion protection", am: "የመሸርሸር መከላከል" },
};
const ORDER: ScoreKey[] = ["reliability", "food", "income", "soil", "fertilizer", "pests", "water", "forage", "erosion"];

const SECTIONS: { key: keyof Strategy["explanation"]; label: L; mark: string }[] = [
  { key: "why", label: { en: "Why this option", am: "ለምን ይህ አማራጭ" }, mark: "var(--forest)" },
  { key: "evidence", label: { en: "Evidence", am: "ማስረጃ" }, mark: "var(--rain)" },
  { key: "benefits", label: { en: "Benefits", am: "ጥቅሞች" }, mark: "var(--good)" },
  { key: "gaps", label: { en: "What we don't know", am: "የማናውቀው" }, mark: "var(--ink-3)" },
  { key: "risks", label: { en: "Risks to check locally", am: "በአካባቢው የሚረጋገጡ አደጋዎች" }, mark: "var(--failed)" },
];

function StrategyCard({ s, best }: { s: Strategy; best: boolean }) {
  const { t } = useLang();
  const tone = SERIES[s.id].color;
  const listen = `${t(s.title)}. ${s.rotation.map((id) => t(cropName(id))).join(", ")}. ${s.explanation.why.map(t).join(" ")}`;
  return (
    <article className={`panel flex flex-col gap-5 ${best ? "lift" : ""}`} style={best ? { borderColor: "var(--forest)", boxShadow: "var(--shadow-lift), 0 0 0 1px var(--forest)" } : undefined}
      aria-label={t(s.title)}>
      <header className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 small muted">
              <span className="inline-block h-[3px] w-6 rounded" style={{ background: tone, opacity: s.id === "current" ? 0.6 : 1 }} aria-hidden />
              {s.id === "current" ? t({ en: "Your rotation", am: "የእርስዎ ፈረቃ" }) : best ? t({ en: "Best fit for you", am: "ለእርስዎ በጣም ተስማሚ" }) : t({ en: "Alternative", am: "አማራጭ" })}
            </p>
            <h3 className="display mt-1 text-[26px] leading-tight">{t(s.title)}</h3>
          </div>
          <div className="text-right">
            <div className="display num text-[52px] leading-[.9]" style={{ color: s.id === "current" ? "var(--ink-2)" : "var(--ink)" }}>{s.overall}</div>
            <div className="small faint">{t({ en: "fit, of 100", am: "ተስማሚነት፣ ከ100" })}</div>
          </div>
        </div>
        <RotationChips rotation={s.rotation} />
        <div className="flex flex-wrap items-center gap-2">
          <ConfidenceBadge level={s.confidence.level} />
          <span className="small muted">{t({ en: `${s.replaySummary.good} good seasons of ${s.replay.length || 25}`, am: `ከ${s.replay.length || 25} ወቅቶች ${s.replaySummary.good} ጥሩ` })}</span>
        </div>
        {s.confidence.reasons.length > 0 && (
          <ul className="space-y-1 small muted">{s.confidence.reasons.map((r, i) => <li key={i} className="flex gap-2"><span aria-hidden className="mt-[9px] h-1 w-1 flex-none rounded-full" style={{ background: "var(--gold)" }} />{t(r)}</li>)}</ul>
        )}
      </header>

      {(s.tradeoff.gains.length > 0 || s.tradeoff.costs.length > 0) && (
        <div className="grid grid-cols-2 gap-3 rule pt-4">
          <div>
            <p className="small font-semibold" style={{ color: "var(--good)" }}>{t({ en: "You gain", am: "የሚያገኙት" })}</p>
            <ul className="mt-1.5 space-y-1 small">
              {s.tradeoff.gains.length ? s.tradeoff.gains.map((g) => <li key={g.key}><span className="num font-semibold">+{Math.round(g.delta)}</span> {t(SCORE_LABEL[g.key])}</li>) : <li className="faint">—</li>}
            </ul>
          </div>
          <div>
            <p className="small font-semibold" style={{ color: "var(--failed)" }}>{t({ en: "It costs", am: "የሚያስከፍለው" })}</p>
            <ul className="mt-1.5 space-y-1 small">
              {s.tradeoff.costs.length ? s.tradeoff.costs.map((g) => <li key={g.key}><span className="num font-semibold">−{Math.abs(Math.round(g.delta))}</span> {t(SCORE_LABEL[g.key])}</li>) : <li className="faint">{t({ en: "nothing notable", am: "ጉልህ ነገር የለም" })}</li>}
            </ul>
          </div>
        </div>
      )}

      <div className="space-y-3 rule pt-4">
        <p className="small faint">{t({ en: "Score 0–100. The band runs from a bad year to a good one.", am: "ነጥብ 0–100። ክፍሉ ከመጥፎ ዓመት እስከ ጥሩ ዓመት ይደርሳል።" })}</p>
        {ORDER.map((k) => <RangeBar key={k} label={t(SCORE_LABEL[k])} value={s.scores[k]} range={s.ranges[k]} tone={s.id === "current" ? "var(--ink-3)" : tone} />)}
      </div>

      <div className="rule">
        {SECTIONS.map((sec, i) => {
          const items = s.explanation[sec.key];
          if (!items.length) return null;
          return (
            <details key={sec.key} open={i === 0} className="border-b py-3" style={{ borderColor: "var(--line)" }}>
              <summary className="flex min-h-[32px] items-center gap-2.5 font-semibold">
                <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: sec.mark }} />
                <span className="flex-1">{t(sec.label)}</span>
                <span className="small faint num">{items.length}</span>
                <svg className="chev" aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 6l6 6-6 6" /></svg>
              </summary>
              <ul className="mt-2 space-y-2 pl-[18px]">{items.map((x, j) => <li key={j} className="measure">{t(x)}</li>)}</ul>
            </details>
          );
        })}
      </div>
      <div className="mt-auto"><SpeakButton text={listen} /></div>
    </article>
  );
}

/** The SI model's view of the what-if: share of seasons it calls likely poor, recorded climate vs the scenario. */
function ClimateOutlook({ analysis, changed, recomputing }: { analysis: Analysis; changed: boolean; recomputing: boolean }) {
  const { t } = useLang();
  const m = siModelOf(analysis);
  if (!m) return null;
  const a = Math.round(m.outlook.recorded * 100), b = Math.round(m.outlook.scenario * 100);
  const d = b - a;
  const tone = d >= 3 ? "var(--failed)" : d <= -3 ? "var(--good)" : "var(--ink-2)";
  const bar = (v: number, c: string, label: string) => (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)_2.6rem] items-center gap-3 small">
      <span className="muted">{label}</span>
      <span className="h-2 rounded-full" style={{ background: "var(--line)" }}><span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.max(1, v)}%`, background: c }} /></span>
      <b className="num text-right">{v}%</b>
    </div>
  );
  return (
    <div className={`mt-6 rounded-[16px] p-5 transition-opacity ${recomputing ? "opacity-70" : ""}`} style={{ background: "var(--card-2)" }}
      aria-label={t({ en: "Climate outlook from the SI model", am: "ከSI ሞዴሉ የአየር ንብረት እይታ" })} role="group">
      <p className="eyebrow">{t({ en: "Climate outlook · SI model", am: "የአየር ንብረት እይታ · የSI ሞዴል" })}</p>
      <p className="mt-2 font-semibold">{t({ en: "With this climate, poor seasons:", am: "በዚህ የአየር ንብረት፣ ደካማ ወቅቶች፦" })}</p>
      <p className="mt-1 flex items-baseline gap-3" aria-live="polite">
        <span className="display num text-[44px] leading-none faint">{a}%</span>
        <span aria-hidden className="display text-[28px] leading-none faint">→</span>
        <span className="display num text-[56px] leading-none" style={{ color: changed ? tone : "var(--ink)" }}>{b}%</span>
        <span className="sr-only">{t({ en: `from ${a}% to ${b}%`, am: `ከ${a}% ወደ ${b}%` })}</span>
      </p>
      <div className="mt-4 space-y-2">
        {bar(a, "var(--ink-3)", t({ en: "As recorded", am: "እንደተመዘገበው" }))}
        {bar(b, changed ? tone : "var(--ink-3)", t({ en: "What-if", am: "ቢሆንስ" }))}
      </div>
      <p className="mt-3 small muted">
        {!changed
          ? t({ en: "Move the sliders to see how a drier or hotter climate changes the share of poor seasons.", am: "ደረቅ ወይም ሞቃት የአየር ንብረት የደካማ ወቅቶችን ድርሻ እንዴት እንደሚለውጥ ለማየት ተንሸራታቾቹን ያንቀሳቅሱ።" })
          : d >= 3 ? t({ en: `About ${d} more poor seasons in every 100.`, am: `በየ100 ወቅቶች ወደ ${d} ተጨማሪ ደካማ ወቅቶች።` })
            : d <= -3 ? t({ en: `About ${-d} fewer poor seasons in every 100.`, am: `በየ100 ወቅቶች ወደ ${-d} ያነሱ ደካማ ወቅቶች።` })
              : t({ en: "Little change in poor seasons.", am: "በደካማ ወቅቶች ላይ ብዙም ለውጥ የለም።" })}
        {" "}{t({ en: "A poor season is one in the bottom fifth for this place.", am: "ደካማ ወቅት ማለት ለዚህ ቦታ ከአምስቱ የመጨረሻው አንድ ክፍል ውስጥ ያለ ነው።" })}
      </p>
      {!m.inDomain && <p className="mt-2 small" style={{ color: "var(--gold-ink)" }}>{t({ en: "Careful: this place is unlike the farms the model learned from.", am: "ይጠንቀቁ፦ ይህ ቦታ ሞዴሉ ከተማረባቸው እርሻዎች የተለየ ነው።" })}</p>}
    </div>
  );
}

export function CompareStep({ analysis, scenario, setScenario, recomputing, next }: {
  analysis: Analysis; scenario: Scenario; setScenario: (s: Scenario) => void; recomputing: boolean; next: () => void;
}) {
  const { t } = useLang();
  const st = analysis.strategies;
  const alts = st.filter((s) => s.id !== "current");
  const bestId = alts.length ? alts.reduce((a, b) => (b.overall > a.overall ? b : a)).id : null;
  const rainPct = Math.round((scenario.rainFactor - 1) * 100);
  const changed = rainPct !== 0 || scenario.tempDelta !== 0;

  return (
    <div className="space-y-6">
      <StepHead title={{ en: "Your rotation against two alternatives", am: "የእርስዎ ፈረቃ ከሁለት አማራጮች ጋር" }}
        lede={{ en: "Every number below comes from replaying 25 seasons of NASA data with each rotation. Ranges show how much a bad year can pull a score down.", am: "ከታች ያሉት ቁጥሮች በሙሉ እያንዳንዱን ፈረቃ በ25 ወቅቶች የናሳ መረጃ ላይ በመድገም የተገኙ ናቸው። ክልሎቹ መጥፎ ዓመት ነጥቡን ምን ያህል እንደሚያወርድ ያሳያሉ።" }} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <Panel title={{ en: "What if the climate shifts further?", am: "የአየር ንብረቱ ይበልጥ ቢለወጥስ?" }}
          note={{ en: "The change is applied to every day of the record, and all scores are recalculated.", am: "ለውጡ በመረጃው እያንዳንዱ ቀን ላይ ይተገበራል፤ ሁሉም ነጥቦች እንደገና ይሰላሉ።" }}>
          <Slider label={t({ en: "Rain", am: "ዝናብ" })} min={-30} max={20} step={5} value={rainPct}
            display={`${rainPct > 0 ? "+" : rainPct < 0 ? "−" : ""}${Math.abs(rainPct)}%`}
            onChange={(v) => setScenario({ ...scenario, rainFactor: 1 + v / 100 })} />
          <Slider label={t({ en: "Temperature", am: "ሙቀት" })} min={0} max={2} step={0.5} value={scenario.tempDelta}
            display={`+${scenario.tempDelta.toFixed(1)} °C`} onChange={(v) => setScenario({ ...scenario, tempDelta: v })} />
          <div className="mt-2 flex min-h-[44px] items-center justify-between gap-3">
            <span className="small muted" aria-live="polite">{recomputing ? t({ en: "Recalculating…", am: "እንደገና በማስላት ላይ…" }) : changed ? t({ en: "Showing the what-if climate.", am: "የ'ቢሆንስ' የአየር ንብረትን በማሳየት ላይ።" }) : t({ en: "Showing the climate as recorded.", am: "እንደተመዘገበው የአየር ንብረትን በማሳየት ላይ።" })}</span>
            {changed && <button type="button" className="btn btn-ghost !min-h-[40px]" onClick={() => setScenario({ rainFactor: 1, tempDelta: 0 })}>{t({ en: "Reset", am: "መልስ" })}</button>}
          </div>
          <ClimateOutlook analysis={analysis} changed={changed} recomputing={recomputing} />
        </Panel>
        <Panel title={{ en: "The trade-off at a glance", am: "ልውውጡ በአንድ እይታ" }}
          note={{ en: "Higher is better on every axis. Faint bars show the bad-year to good-year range.", am: "በእያንዳንዱ ዘንግ ከፍ ማለት የተሻለ ነው። ደብዛዛ አምዶቹ ከመጥፎ እስከ ጥሩ ዓመት ክልል ያሳያሉ።" }}>
          <TradeoffChart strategies={st} />
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 small">
            {st.map((s) => (
              <li key={s.id} className="flex items-center gap-2">
                <svg width="22" height="6" aria-hidden><line x1="0" x2="22" y1="3" y2="3" stroke={SERIES[s.id].color} strokeWidth="3" strokeDasharray={SERIES[s.id].dash} /></svg>
                {t(s.title)}
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <div className={`grid gap-5 lg:grid-cols-3 transition-opacity ${recomputing ? "opacity-70" : ""}`}>
        {st.map((s) => <StrategyCard key={s.id} s={s} best={s.id === bestId} />)}
      </div>
      <div className="flex justify-end"><button type="button" className="btn btn-primary" onClick={next}>{t({ en: "Replay 25 seasons", am: "25 ወቅቶችን ይድገሙ" })}</button></div>
    </div>
  );
}
