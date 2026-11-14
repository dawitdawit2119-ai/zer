"use client";
import { useEffect, useRef, useState } from "react";
import type { Place } from "@/lib/contracts";
import type { L } from "@/lib/i18n";
import { useLang, fmt } from "./lang";
import { Icon } from "./ui";
import { type SI, TrainingMap, CurveChart, SeasonChart, SEASON_CHART_PAD, regionsOf, poorMark, signed } from "./model-charts";

const pct = (v: number) => Math.round(v * 100);

function SectionHead({ eyebrow, title, lede }: { eyebrow: L; title: L; lede?: L }) {
  const { t } = useLang();
  return (
    <header className="max-w-3xl">
      <p className="eyebrow">{t(eyebrow)}</p>
      <h3 className="display t-h2 mt-2">{t(title)}</h3>
      {lede && <p className="mt-3 muted measure text-[16px]">{t(lede)}</p>}
    </header>
  );
}

/** SI model versus the simple baseline on one measure: two thin bars, the longer the better. */
function VsBaseline({ si, base, max }: { si: number; base: number; max: number }) {
  const { t } = useLang();
  const w = (v: number) => `${Math.max(2, Math.min(100, (v / max) * 100))}%`;
  return (
    <div className="mt-4 space-y-1.5" aria-hidden>
      <div className="flex items-center gap-2 text-[11.5px]"><span className="w-[7.5rem] shrink-0 faint">{t({ en: "SI model", am: "የSI ሞዴል" })}</span>
        <span className="h-[6px] flex-1 rounded-full" style={{ background: "var(--line)" }}><span className="block h-full rounded-full" style={{ width: w(si), background: "var(--gold)" }} /></span></div>
      <div className="flex items-center gap-2 text-[11.5px]"><span className="w-[7.5rem] shrink-0 faint">{t({ en: "Simple model", am: "ቀላል ሞዴል" })}</span>
        <span className="h-[6px] flex-1 rounded-full" style={{ background: "var(--line)" }}><span className="block h-full rounded-full" style={{ width: w(base), background: "var(--ink-3)" }} /></span></div>
    </div>
  );
}

function Hero({ model, place }: { model: SI; place: Place }) {
  const { t } = useLang();
  const [focus, setFocus] = useState<string | null>(null);
  const regions = regionsOf(model.trainingSites);
  const s = model.skill;
  const auc10 = Math.round(s.auc * 10), base10 = Math.round(s.baselineAuc * 10);
  const stats: { v: string; k: L; sub: L; bars?: React.ReactNode }[] = [
    {
      // r² can go below zero on unseen regions (worse than guessing "a normal season"): show 0%, say so plainly
      v: `${Math.max(0, pct(s.r2))}%`,
      k: { en: "of the difference between good and poor seasons, explained", am: "በጥሩና በደካማ ወቅት መካከል ካለው ልዩነት የተብራራው" },
      sub: s.r2 < 0.05
        ? { en: `On world regions it never saw, it does no better than guessing a normal season. A simple model: ${Math.max(0, pct(s.baselineR2))}%.`, am: `ፈጽሞ ባላያቸው የዓለም አካባቢዎች ላይ የተለመደ ወቅት ከመገመት የተሻለ አይሠራም። ቀላል ሞዴል፦ ${Math.max(0, pct(s.baselineR2))}%።` }
        : { en: `on world regions it never saw. A simple model manages ${Math.max(0, pct(s.baselineR2))}%.`, am: `ፈጽሞ ባላያቸው የዓለም አካባቢዎች ላይ። ቀላል ሞዴል ${Math.max(0, pct(s.baselineR2))}% ብቻ ያገኛል።` },
      bars: <VsBaseline si={Math.max(0, s.r2)} base={Math.max(0, s.baselineR2)} max={Math.max(0.5, s.r2)} />,
    },
    {
      v: `${auc10}`,
      k: { en: "times in 10 it picks out the poorer of two seasons", am: "ከ10 ጊዜ ከሁለት ወቅቶች ደካማውን በትክክል የሚለይበት" },
      sub: s.auc < 0.56
        ? { en: `That is no better than a coin toss (5 in 10). A simple model gets ${base10}.`, am: `ይህ ሳንቲም ከመወርወር (ከ10 5) የተሻለ አይደለም። ቀላል ሞዴል ${base10} ያገኛል።` }
        : { en: `A coin toss gets 5 in 10. A simple model gets ${base10}.`, am: `ሳንቲም መወርወር ከ10 5 ያገኛል። ቀላል ሞዴል ${base10} ያገኛል።` },
      bars: <VsBaseline si={Math.max(0, s.auc - 0.5)} base={Math.max(0, s.baselineAuc - 0.5)} max={0.5} />,
    },
    {
      v: fmt(model.n),
      k: { en: "seasons studied", am: "የተጠኑ ወቅቶች" },
      sub: { en: `${fmt(model.places)} cropland places in ${model.regions} world regions, 25 years of NASA data.`, am: `በ${model.regions} የዓለም አካባቢዎች ${fmt(model.places)} የእርሻ ቦታዎች፣ የ25 ዓመት የናሳ መረጃ።` },
    },
  ];
  return (
    <section className="on-image relative overflow-hidden rounded-[28px] lift" style={{ background: "#04101a" }}
      aria-label={t({ en: "The SI model", am: "የSI ሞዴል" })}>
      <div className="relative z-20 grid gap-4 px-5 pt-8 sm:px-10 sm:pt-12 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-end lg:gap-12 lg:px-12 lg:pt-14">
        <div>
          <p className="eyebrow">{t({ en: "The SI model · learned from NASA data", am: "የSI ሞዴል · ከናሳ መረጃ የተማረ" })}</p>
          <h2 className="display mt-3 text-[clamp(2.2rem,4.4vw,3.9rem)] leading-[1.02]" style={{ color: "#fbf7ec" }}>
            {t({ en: "How weather drives the harvest", am: "የአየር ሁኔታ ምርትን እንዴት እንደሚወስን" })}
          </h2>
          <p className="display mt-2 text-[clamp(1.25rem,2.2vw,1.8rem)] leading-tight" style={{ color: "var(--gold)" }}>
            {t({ en: `learned from ${fmt(model.places)} farms around the world`, am: `በዓለም ዙሪያ ካሉ ${fmt(model.places)} እርሻዎች የተማረ` })}
          </p>
        </div>
        <p className="max-w-[46ch] text-[15.5px] leading-relaxed muted lg:pb-1">
          {t({ en: `It reads a season's weather and the water held in the soil, and predicts ${model.target.en}.`, am: `የወቅቱን የአየር ሁኔታና በአፈር ውስጥ ያለውን ውሃ ያነባል፤ ከዚያም ${model.target.am} ይገምታል።` })}
        </p>
      </div>
      <div className="relative mt-4 sm:mt-6">
        <TrainingMap sites={model.trainingSites} here={{ lat: place.lat, lon: place.lon }} focus={focus} />
        <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "linear-gradient(180deg, #04101a 0%, transparent 14%, transparent 80%, #04101a 100%)" }} />
      </div>

      <div className="relative z-20 px-5 sm:px-10 lg:-mt-10 lg:px-12">
        <ul className="flex flex-wrap gap-1.5" aria-label={t({ en: "World regions in the training data", am: "በስልጠናው መረጃ ውስጥ ያሉ የዓለም አካባቢዎች" })}>
          {regions.map((r) => (
            <li key={r.name}>
              <button type="button" aria-pressed={focus === r.name} onClick={() => setFocus(focus === r.name ? null : r.name)}
                className="inline-flex min-h-[34px] items-center gap-2 rounded-full border px-3 text-[12.5px] font-semibold transition-colors"
                style={{ borderColor: focus === r.name ? r.color : "var(--line)", background: focus === r.name ? "rgb(255 255 255 / .14)" : "rgb(8 14 18 / .5)", backdropFilter: "blur(8px)" }}>
                <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: r.color }} />
                {t(r.label)}<span className="num faint">{r.n}</span>
              </button>
            </li>
          ))}
          <li className="inline-flex min-h-[34px] items-center gap-2 px-2 text-[12.5px] muted">
            <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: "#fff", boxShadow: "0 0 0 3px rgb(255 255 255 / .3)" }} />{t(place.name)}
          </li>
        </ul>
      </div>

      <dl className="relative z-20 mt-8 grid border-t sm:grid-cols-3" style={{ borderColor: "var(--line)" }}>
        {stats.map((x, i) => (
          <div key={i} className={`px-5 py-7 sm:px-8 lg:px-12 lg:py-10 ${i ? "border-t sm:border-l sm:border-t-0" : ""}`} style={{ borderColor: "var(--line)" }}>
            <dt className="sr-only">{t(x.k)}</dt>
            <dd>
              <span className="display num block text-[clamp(3rem,6vw,4.6rem)] leading-[.9]" style={{ color: "#fbf7ec" }}>{x.v}</span>
              <span className="mt-3 block text-[15.5px] font-semibold leading-snug" aria-hidden>{t(x.k)}</span>
              <span className="mt-1.5 block small muted">{t(x.sub)}</span>
              {x.bars}
            </dd>
          </div>
        ))}
      </dl>
      <div className="relative z-20 flex gap-3 border-t px-5 py-6 sm:px-10 lg:px-12" style={{ borderColor: "var(--line)" }}>
        <span className="mt-0.5 flex-none" style={{ color: "var(--forest)" }}><Icon name="check" size={18} /></span>
        <p className="measure small muted"><b style={{ color: "var(--ink)" }}>{t({ en: "How it was tested. ", am: "እንዴት እንደተፈተነ። " })}</b>{t(s.validation)}</p>
      </div>
    </section>
  );
}

function Drivers({ model }: { model: SI }) {
  const { t } = useLang();
  const ranked = [...model.drivers].sort((a, b) => b.importance - a.importance);
  const [showAll, setShowAll] = useState(false);
  const TOP = 6;
  const max = Math.max(0.01, ...ranked.map((d) => d.importance));
  const dir = (d: -1 | 0 | 1): { glyph: string; text: L; color: string } =>
    d > 0 ? { glyph: "↑", text: { en: "more of it → greener", am: "ሲበዛ → ይለመልማል" }, color: "var(--good)" }
      : d < 0 ? { glyph: "↓", text: { en: "more of it → browner", am: "ሲበዛ → ይደርቃል" }, color: "var(--failed)" }
        : { glyph: "↕", text: { en: "depends on the amount", am: "እንደ መጠኑ ይለያያል" }, color: "var(--ink-3)" };
  return (
    <section className="space-y-8" aria-label={t({ en: "What drives a poor season", am: "ደካማ ወቅትን የሚያመጣው" })}>
      <SectionHead eyebrow={{ en: "What the model learned", am: "ሞዴሉ የተማረው" }} title={{ en: "What drives a poor season", am: "ደካማ ወቅትን የሚያመጣው ምንድን ነው" }}
        lede={{ en: "Ranked by how much each one changes the prediction, across every place and season the model studied.", am: "ሞዴሉ ባጠናቸው ቦታዎችና ወቅቶች ሁሉ፣ እያንዳንዱ ትንበያውን ምን ያህል እንደሚለውጥ በደረጃ።" }} />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-14">
        <div>
        <ol className="space-y-5" aria-label={t({ en: "Drivers, most important first", am: "ወሳኞቹ፣ በጣም አስፈላጊው መጀመሪያ" })}>
          {(showAll ? ranked : ranked.slice(0, TOP)).map((d, i) => {
            const x = dir(d.direction);
            return (
              <li key={d.key} className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-baseline gap-x-3">
                <span className="display num text-[22px] faint" aria-hidden>{i + 1}</span>
                <span>
                  <span className="block font-semibold">{t(d.label)}</span>
                  <span className="mt-0.5 block small" style={{ color: x.color }}><span aria-hidden className="font-bold">{x.glyph}</span> {t(x.text)}</span>
                </span>
                <span className="display num text-[26px] leading-none">{pct(d.importance)}<span className="text-[15px] faint">%</span></span>
                <span className="col-start-2 col-end-4 mt-2 block h-[7px] rounded-full" style={{ background: "var(--line)" }} aria-hidden>
                  <span className="block h-full rounded-full" style={{ width: `${(d.importance / max) * 100}%`, background: i === 0 ? "var(--forest)" : "color-mix(in oklab, var(--forest) 62%, var(--card))" }} />
                </span>
              </li>
            );
          })}
        </ol>
        {ranked.length > TOP && (
          <button type="button" className="btn btn-ghost mt-6 !min-h-[40px]" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
            {showAll ? t({ en: "Show the main ones only", am: "ዋናዎቹን ብቻ አሳይ" }) : t({ en: `Show all ${ranked.length}`, am: `ሁሉንም ${ranked.length} አሳይ` })}
          </button>
        )}
        </div>
        {model.curves.length > 0 && (
          <div>
            <p className="font-semibold">{t({ en: "How each one moves the harvest", am: "እያንዳንዱ ምርቱን እንዴት እንደሚያንቀሳቅስ" })}</p>
            <p className="mt-1 small muted measure">{t({ en: "Left to right, from little to a lot. Above the line the crops grow greener than usual; in the red area, poorer.", am: "ከግራ ወደ ቀኝ፣ ከትንሽ ወደ ብዙ። ከመስመሩ በላይ ሰብሉ ከተለመደው ይበልጥ ይለመልማል፤ በቀዩ ክፍል ደካማ ይሆናል።" })}</p>
            <div className="mt-5 grid gap-x-6 gap-y-7 sm:grid-cols-2">
              {model.curves.map((c) => (
                <figure key={c.key}>
                  <figcaption className="mb-1.5 small font-semibold">{t(c.label)}</figcaption>
                  <CurveChart c={c} />
                </figure>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function ThisFarm({ model, place }: { model: SI; place: Place }) {
  const { t } = useLang();
  const seasons = model.local;
  const [picked, setPicked] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = scroller.current; if (el) el.scrollLeft = el.scrollWidth; }, []);
  const n = seasons.length;
  const latestPoor = (() => { for (let i = n - 1; i >= 0; i--) if (seasons[i].pPoor >= 0.5) return i; return n - 1; })();
  const active = n ? Math.min(n - 1, hover ?? picked ?? latestPoor) : null;
  const s = active !== null ? seasons[active] : null;
  const poor = seasons.filter((x) => x.pPoor >= 0.5).length;
  const move = (i: number) => { setPicked(Math.max(0, Math.min(n - 1, i))); setHover(null); };

  return (
    <section className="space-y-8" aria-label={t({ en: "This farm, season by season", am: "ይህ እርሻ፣ ወቅት በወቅት" })}>
      <SectionHead eyebrow={place.name} title={{ en: "This farm, season by season", am: "ይህ እርሻ፣ ወቅት በወቅት" }}
        lede={{ en: `The model called ${poor} of ${n} seasons here likely poor. Pick a season to see why.`, am: `ሞዴሉ እዚህ ከ${n} ወቅቶች ${poor}ቱን ደካማ ሊሆኑ ይችላሉ ብሏል። ምክንያቱን ለማየት ወቅት ይምረጡ።` }} />
      {!n ? <p className="muted">{t({ en: "No seasons with data at this place yet.", am: "በዚህ ቦታ መረጃ ያላቸው ወቅቶች ገና የሉም።" })}</p> : (
        <div className="panel lift !p-0 overflow-hidden">
          <div className="px-4 pt-5 sm:px-8 sm:pt-7">
            <ul className="mb-4 flex flex-wrap gap-x-6 gap-y-2 small" aria-label={t({ en: "Legend", am: "መፍቻ" })}>
              <li className="flex items-center gap-2"><svg width="14" height="14" aria-hidden><rect x="3" y="3" width="8" height="8" transform="rotate(45 7 7)" fill="var(--card)" stroke="var(--ink)" strokeWidth="1.6" /></svg>{t({ en: "Measured by satellite", am: "በሳተላይት የተለካ" })}</li>
              <li className="flex items-center gap-2"><svg width="22" height="10" aria-hidden><line x1="0" x2="22" y1="5" y2="5" stroke="var(--rain)" strokeWidth="2" /><circle cx="11" cy="5" r="3" fill="var(--rain)" /></svg>{t({ en: "What the model expected from the weather", am: "ሞዴሉ ከአየር ሁኔታው የጠበቀው" })}</li>
              <li className="flex items-center gap-2"><span aria-hidden className="h-3.5 w-3.5 rounded-[3px]" style={{ background: "color-mix(in oklab, var(--failed) 22%, transparent)" }} />{t({ en: "Likely poor season (×)", am: "ደካማ ሊሆን የሚችል ወቅት (×)" })}</li>
            </ul>
            {/* on a phone the chart keeps a readable size and scrolls sideways, opened at the latest seasons */}
            <div ref={scroller} className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0" tabIndex={-1}>
            <div className="min-w-[620px]">
            <SeasonChart seasons={seasons} active={active} onHover={setHover} onPick={move} />
            <div role="group" aria-label={t({ en: "Seasons — use the arrow keys", am: "ወቅቶች — የቀስት ቁልፎችን ይጠቀሙ" })}
              className="mt-1 grid gap-[2px] pb-5" style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))`, marginLeft: SEASON_CHART_PAD.left, marginRight: SEASON_CHART_PAD.right }}
              onKeyDown={(e) => {
                const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : e.key === "Home" ? -n : e.key === "End" ? n : 0;
                if (!d) return;
                e.preventDefault();
                const k = Math.max(0, Math.min(n - 1, (active ?? 0) + d));
                move(k);
                (e.currentTarget.children[k] as HTMLElement | undefined)?.focus();
              }}>
              {seasons.map((x, i) => {
                const m = poorMark(x.pPoor);
                return (
                  <button key={i} type="button" tabIndex={i === active ? 0 : -1} aria-pressed={i === active}
                    aria-label={`${x.year} ${t(x.season)}: ${t(m.label)}, ${pct(x.pPoor)}%`}
                    onClick={() => move(i)} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
                    className={`${m.cls} grid h-7 place-items-center rounded-[3px] text-[10px] font-bold leading-none`}
                    style={{ outline: i === active ? "2px solid var(--ink)" : undefined, outlineOffset: 1 }}>
                    <span aria-hidden className="hidden lg:inline">{m.glyph}</span>
                  </button>
                );
              })}
            </div>
            </div>
            </div>
          </div>
          {s && <SeasonDetail s={s} />}
        </div>
      )}
    </section>
  );
}

function SeasonDetail({ s }: { s: SI["local"][number] }) {
  const { t } = useLang();
  const m = poorMark(s.pPoor);
  const shown = s.why.filter((w) => Math.abs(w.effect) >= 0.05);
  const why = shown.length ? shown : s.why.slice(0, 1);
  const maxE = Math.max(0.3, ...why.map((w) => Math.abs(w.effect)));
  return (
    <div className="rule grid gap-6 px-4 py-6 sm:px-8 sm:py-7 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] md:gap-10" style={{ background: "var(--card-2)" }} aria-live="polite">
      <div className="flex gap-4">
        <span className={`${m.cls} grid h-14 w-14 flex-none place-items-center rounded-[12px] text-[24px] font-bold`} aria-hidden>{m.glyph}</span>
        <div>
          <p className="display text-[24px] leading-tight">{s.year} · {t(s.season)}</p>
          <p className="mt-1"><b className="num">{pct(s.pPoor)}%</b> {t({ en: "chance of a poor season, says the model", am: "ደካማ ወቅት የመሆን ዕድል፣ ሞዴሉ እንደሚለው" })}</p>
          <p className="mt-1 small muted">
            {s.actual === null
              ? t({ en: "No satellite picture of this season to check against.", am: "ይህን ወቅት ለማረጋገጥ የሳተላይት ምስል የለም።" })
              : t({
                en: `The satellite measured ${signed(s.actual)} (${s.actual >= 0 ? "greener" : "browner"} than usual); the model expected ${signed(s.predicted)}.`,
                am: `ሳተላይቱ ${signed(s.actual)} ለካ (ከተለመደው ${s.actual >= 0 ? "የለመለመ" : "የደረቀ"})፤ ሞዴሉ ${signed(s.predicted)} ጠብቆ ነበር።`,
              })}
          </p>
        </div>
      </div>
      <div>
        <p className="small font-semibold">{t({ en: "Why the model thought so", am: "ሞዴሉ ለምን እንዲህ አሰበ" })}</p>
        <ul className="mt-2 space-y-2.5">
          {why.map((w) => {
            const down = w.effect < 0;
            if (Math.abs(w.effect) < 0.05) return <li key={w.key} className="text-[14.5px] muted">{t({ en: "No single part of the weather stood out this season.", am: "በዚህ ወቅት ጎልቶ የወጣ የአየር ሁኔታ የለም።" })}</li>;
            return (
              <li key={w.key} className="grid grid-cols-[minmax(0,1fr)_6rem] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
                <span className="text-[14.5px]">
                  {t({ en: `${w.label.en} pushed it ${down ? "down" : "up"}`, am: `${w.label.am} ${down ? "ወደ ታች" : "ወደ ላይ"} ገፋው` })}{" "}
                  <b className="num" style={{ color: down ? "var(--failed)" : "var(--good)" }}>{signed(w.effect)}</b>
                </span>
                <span className="relative h-2.5 rounded-full" style={{ background: "var(--line)" }} aria-hidden>
                  <span className="absolute inset-y-[-2px] left-1/2 w-px" style={{ background: "var(--ink-3)" }} />
                  <span className="absolute inset-y-0 rounded-full" style={{ [down ? "right" : "left"]: "50%", width: `${(Math.abs(w.effect) / maxE) * 50}%`, background: down ? "var(--failed)" : "var(--good)" }} />
                </span>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-[11.5px] faint">{t({ en: "Numbers are in “usual swings”: 1 is about as far from normal as a typical good or bad season goes.", am: "ቁጥሮቹ በ«የተለመደ መወዛወዝ» ልኬት ናቸው፦ 1 ማለት የተለመደ ጥሩ ወይም መጥፎ ወቅት ከተለመደው የሚርቀውን ያህል ነው።" })}</p>
      </div>
    </div>
  );
}

export function ModelStep({ model, place, next }: { model: SI | null; place: Place; next: () => void }) {
  const { t } = useLang();
  const nextBtn = (
    <div className="flex justify-end"><button type="button" className="btn btn-primary" onClick={next}>{t({ en: "Ask Zer a question", am: "ዘርን ጥያቄ ይጠይቁ" })}<Icon name="arrow" /></button></div>
  );
  if (!model) {
    return (
      <div className="space-y-8">
        <SectionHead eyebrow={{ en: "The SI model", am: "የSI ሞዴል" }} title={{ en: "How weather drives the harvest", am: "የአየር ሁኔታ ምርትን እንዴት እንደሚወስን" }} />
        <div className="panel-quiet max-w-3xl">
          <p className="font-semibold">{t({ en: "The model has no view of this place yet.", am: "ሞዴሉ ስለዚህ ቦታ ገና ምንም አይልም።" })}</p>
          <p className="mt-2 muted measure">{t({ en: "It learns from NASA weather, soil moisture and satellite greenness, and needs those records for this place before it can say anything. Until then Zer shows no prediction rather than a guess. Everything else in Zer still works.", am: "ሞዴሉ ከናሳ የአየር ሁኔታ፣ የአፈር እርጥበትና የሳተላይት ልምላሜ ይማራል፤ ስለዚህ ቦታ ከመናገሩ በፊት እነዚህ መረጃዎች ያስፈልጉታል። እስከዚያ ዘር ግምት ከማሳየት ምንም አያሳይም። ሌላው የዘር ክፍል ሁሉ ይሠራል።" })}</p>
        </div>
        {nextBtn}
      </div>
    );
  }
  return (
    <div className="space-y-14 sm:space-y-20">
      <Hero model={model} place={place} />
      {!model.inDomain && (
        <aside role="note" className="flex gap-4 rounded-[18px] border-2 p-5 sm:p-6" style={{ borderColor: "var(--gold)", background: "color-mix(in oklab, var(--gold-soft) 45%, transparent)" }}>
          <span aria-hidden className="display text-[34px] leading-none" style={{ color: "var(--gold-ink)" }}>!</span>
          <div>
            <p className="font-semibold">{t({ en: "Careful: this place is unlike the farms the model learned from", am: "ይጠንቀቁ፦ ይህ ቦታ ሞዴሉ ከተማረባቸው እርሻዎች የተለየ ነው" })}</p>
            <p className="mt-1 measure muted">{t({ en: "Its climate lies outside what the model saw in training, so its numbers here are a rough guide at best. Lean on the season replay and your own experience instead.", am: "የአየር ንብረቱ ሞዴሉ በስልጠና ካየው ውጭ ነው፤ ስለዚህ እዚህ ያሉት ቁጥሮች ግምታዊ መመሪያ ብቻ ናቸው። በምትኩ በወቅቶች ድግግሞሹና በራስዎ ልምድ ይመኩ።" })}</p>
          </div>
        </aside>
      )}
      <Drivers model={model} />
      <ThisFarm model={model} place={place} />
      <aside className="grid gap-4 border-t pt-8 sm:grid-cols-[auto_minmax(0,1fr)]" style={{ borderColor: "var(--line)" }}>
        <span aria-hidden className="display text-[40px] leading-none" style={{ color: "var(--gold)" }}>“</span>
        <div>
          <p className="eyebrow">{t({ en: "Read this before trusting it", am: "ከማመንዎ በፊት ይህን ያንብቡ" })}</p>
          <p className="display mt-2 max-w-[58ch] text-[clamp(1.15rem,1.8vw,1.45rem)] leading-snug">{t(model.note)}</p>
          <p className="mt-3 small faint">{t(model.name)} · {t(model.method)}</p>
        </div>
      </aside>
      {nextBtn}
    </div>
  );
}
