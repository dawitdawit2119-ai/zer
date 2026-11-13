"use client";
import { useEffect, useMemo, useState } from "react";
import {
  type SiteSeries, type SoilType, type Scenario, BASE_SCENARIO,
  applyScenario, yearlyStats, monthlyClimate, trend, onset, dayIndex,
} from "@/lib/climate";
import { CROPS, CROP } from "@/lib/crops";
import { SITES, SITE } from "@/lib/sites";
import { cropFit, suggest, DEFAULT_PRIORITIES, type Priorities, type CropFit, type Scored, type FieldSlope } from "@/lib/rotation";
import { explain, type Explanation } from "@/lib/explain";
import { type Lang, type L, tr, dateLabel } from "@/lib/i18n";
import { MAP, REGIONS, project } from "@/lib/ethiopia-map";
import { buildFacts, type Terrain, type Greenness } from "@/lib/facts";
import terrainJson from "@/lib/terrain.json";
import ndviJson from "@/lib/ndvi.json";
import { OnsetChart, SeasonRainChart, FieldCalendar, ScoreBar, GreenCurve, type CalendarRow } from "./charts";
import { AskPanel, SpeakButton } from "./ask";
import { useOfflineReady } from "./offline";

const TERRAIN = (terrainJson as { sites: Record<string, Terrain> }).sites;
const GREEN = (ndviJson as { sites: Record<string, Greenness> }).sites;
const hasGreen = (g?: Greenness) => !!g && g.curve.filter((v) => v !== null).length >= 12;
/** Starting guess for the farmer's own field, from the land around them. */
const slopeGuess = (t?: Terrain): FieldSlope => !t ? "gentle" : t.medianSlopePct < 5 ? "flat" : t.medianSlopePct < 15 ? "gentle" : "steep";

type SiteData = SiteSeries & { elevation: number; lon: number; source: string; rainSource?: string; rainModel?: number[] };
type Step = "farm" | "climate" | "calendar" | "compare" | "sources";

const STEPS: { id: Step; label: L }[] = [
  { id: "farm", label: { en: "1 · Your farm", am: "1 · ማሳዎ" } },
  { id: "climate", label: { en: "2 · Your climate", am: "2 · የአየር ንብረትዎ" } },
  { id: "calendar", label: { en: "3 · Field calendar", am: "3 · የማሳ ቀን መቁጠሪያ" } },
  { id: "compare", label: { en: "4 · Compare rotations", am: "4 · ፈረቃዎችን ያወዳድሩ" } },
  { id: "sources", label: { en: "Data & sources", am: "መረጃና ምንጮች" } },
];

const SOILS: { id: SoilType; label: L }[] = [
  { id: "black", label: { en: "Black clay (ጥቁር አፈር, Vertisol)", am: "ጥቁር አፈር (ኮትቻ)" } },
  { id: "red", label: { en: "Red soil (ቀይ አፈር, Nitisol)", am: "ቀይ አፈር" } },
  { id: "light", label: { en: "Light / sandy soil", am: "ቀላል / አሸዋማ አፈር" } },
];

const PRIORITY_LABELS: { key: keyof Priorities; label: L }[] = [
  { key: "food", label: { en: "Food for the family", am: "ለቤተሰብ ምግብ" } },
  { key: "income", label: { en: "Cash income", am: "ጥሬ ገንዘብ ገቢ" } },
  { key: "soil", label: { en: "Better soil", am: "የተሻለ አፈር" } },
  { key: "water", label: { en: "Use less water", am: "ያነሰ ውሃ መጠቀም" } },
  { key: "cost", label: { en: "Less fertilizer cost", am: "ያነሰ የማዳበሪያ ወጪ" } },
  { key: "forage", label: { en: "Feed for animals", am: "ለከብት መኖ" } },
];

export default function ZerApp() {
  const [lang, setLang] = useState<Lang>("en");
  const [step, setStep] = useState<Step>("farm");
  const [siteId, setSiteId] = useState(SITES[0].id);
  const [soil, setSoil] = useState<SoilType>(SITES[0].exampleSoil);
  const [rotation, setRotation] = useState<string[]>([...SITES[0].exampleRotation]);
  const [pri, setPri] = useState<Priorities>(DEFAULT_PRIORITIES);
  const [scenario, setScenario] = useState<Scenario>(BASE_SCENARIO);
  const [data, setData] = useState<Record<string, SiteData>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [slope, setSlope] = useState<FieldSlope>(slopeGuess(TERRAIN[SITES[0].id]));
  const { online, ready } = useOfflineReady();
  const t = (l: L) => tr(lang, l);

  useEffect(() => {
    try { const saved = localStorage.getItem("zer-lang"); if (saved === "am" || saved === "en") setLang(saved); } catch {}
  }, []);
  useEffect(() => {
    try { localStorage.setItem("zer-lang", lang); } catch {}
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (data[siteId]) return;
    let live = true;
    fetch(`/data/${siteId}.json`)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d: SiteData) => { if (live) setData((m) => ({ ...m, [siteId]: d })); })
      .catch((e: Error) => { if (live) setLoadError(`${siteId}: ${e.message}`); });
    return () => { live = false; };
  }, [siteId, data]);

  const pickSite = (id: string) => {
    setSiteId(id);
    setSoil(SITE[id].exampleSoil);
    setRotation([...SITE[id].exampleRotation]);
    setSlope(slopeGuess(TERRAIN[id]));
    setLoadError(null);
  };

  const raw = data[siteId];
  const terrain = TERRAIN[siteId];
  const green = hasGreen(GREEN[siteId]) ? GREEN[siteId] : undefined;
  // SRTM gives the real ground height; the NASA POWER grid cell is an average over ~50 km
  const elevation = terrain?.elevation ?? raw?.elevation ?? 0;
  const analysis = useMemo(() => {
    if (!raw) return null;
    const s = applyScenario(raw, scenario);
    const years = yearlyStats(s, soil);
    const monthly = monthlyClimate(s);
    const fits: Record<string, CropFit> = {};
    for (const c of CROPS) fits[c.id] = cropFit(s, soil, elevation, c);
    const result = suggest(rotation, fits, pri, slope);
    const explanations = [result.current, ...result.options].map((x, i) => explain(x, result.current, soil, i === 0, slope));
    return { s, years, monthly, fits, result, explanations };
  }, [raw, scenario, soil, rotation, pri, slope, elevation]);

  const site = SITE[siteId];
  const facts = analysis && raw ? buildFacts({
    site, soil, slope, pri, scenario, elevation, rainSource: raw.rainSource ?? "NASA POWER",
    years: analysis.years, result: analysis.result, explanations: analysis.explanations, terrain, green,
  }) : "";

  return (
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--fg)]">
      <header className="border-b border-[var(--line)] bg-[var(--card)]">
        <div className="mx-auto max-w-5xl px-4 py-3 flex items-center gap-3">
          <div className="text-2xl" aria-hidden>🌱</div>
          <div className="flex-1 min-w-0">
            <h1 className="text-lg font-bold leading-tight">Zer · ዘር</h1>
            <p className="text-xs text-[var(--muted)] truncate">
              {t({ en: "Crop rotations for a changing climate — NASA Earth data for Ethiopian farms",
                am: "ለሚለዋወጥ የአየር ንብረት የሰብል ፈረቃ — የናሳ የምድር መረጃ ለኢትዮጵያ ማሳዎች" })}
            </p>
          </div>
          {!online
            ? <span className="rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-900" role="status">{t({ en: "Offline", am: "ከመስመር ውጭ" })}</span>
            : ready && <span className="hidden sm:inline rounded-full bg-[var(--bare)] px-2 py-1 text-xs text-[var(--muted)]" title={t({ en: "Saved on this device — works without internet", am: "በዚህ መሣሪያ ተቀምጧል — ያለ ኢንተርኔት ይሠራል" })}>✓ {t({ en: "Works offline", am: "ያለ ኢንተርኔት ይሠራል" })}</span>}
          <button onClick={() => setLang(lang === "en" ? "am" : "en")}
            className="rounded-full border border-[var(--line)] px-3 py-1.5 text-sm font-semibold hover:bg-[var(--bare)]">
            {lang === "en" ? "አማርኛ" : "English"}
          </button>
        </div>
        <nav className="mx-auto max-w-5xl px-4 flex gap-1 overflow-x-auto pb-2" aria-label="Steps">
          {STEPS.map((s) => (
            <button key={s.id} onClick={() => setStep(s.id)} aria-current={step === s.id ? "step" : undefined}
              className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${step === s.id ? "bg-[var(--accent)] text-white font-semibold" : "hover:bg-[var(--bare)]"}`}>
              {t(s.label)}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-5 space-y-5">
        <p className="text-sm text-[var(--muted)]">
          📍 <b className="text-[var(--fg)]">{t(site.name)}</b>, {t(site.town)} · {t(site.region)}
          {raw && <> · {elevation} m</>}
          {" · "}{t(SOILS.find((x) => x.id === soil)!.label)}
        </p>
        {loadError && <p role="alert" className="rounded-lg bg-red-100 text-red-900 p-3 text-sm">Could not load data ({loadError}).</p>}

        {step === "farm" && (
          <FarmStep {...{ lang, siteId, pickSite, soil, setSoil, rotation, setRotation, pri, setPri, slope, setSlope, fits: analysis?.fits }}
            next={() => setStep("climate")} />
        )}
        {step !== "farm" && step !== "sources" && !analysis && !loadError && <p>{t({ en: "Loading NASA data…", am: "የናሳ መረጃ በመጫን ላይ…" })}</p>}
        {step === "climate" && analysis && raw && (
          <ClimateStep lang={lang} years={analysis.years} raw={raw} soil={soil} terrain={terrain} green={green} />
        )}
        {step === "calendar" && analysis && (
          <CalendarStep lang={lang} s={analysis.s} monthlyRain={analysis.monthly.rain} result={analysis.result} green={green} />
        )}
        {step === "compare" && analysis && (
          <CompareStep lang={lang} result={analysis.result} explanations={analysis.explanations}
            scenario={scenario} setScenario={setScenario} facts={facts} online={online} />
        )}
        {step === "sources" && <SourcesStep lang={lang} />}

        <p className="text-xs text-[var(--muted)] border-t border-[var(--line)] pt-4">
          {t({ en: "Zer supports your decision — it does not replace your own judgement or your Development Agent's advice.",
            am: "ዘር ውሳኔዎን ይደግፋል — የራስዎን ፍርድ ወይም የልማት ሠራተኛዎን ምክር አይተካም።" })}
        </p>
      </main>
    </div>
  );
}

function Card({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 space-y-3">
      {title && <h2 className="font-bold">{title}</h2>}
      {children}
    </section>
  );
}

function FarmStep(p: {
  lang: Lang; siteId: string; pickSite: (id: string) => void; soil: SoilType; setSoil: (s: SoilType) => void;
  rotation: string[]; setRotation: (r: string[]) => void; pri: Priorities; setPri: (p: Priorities) => void;
  slope: FieldSlope; setSlope: (s: FieldSlope) => void;
  fits?: Record<string, CropFit>; next: () => void;
}) {
  const SLOPES: { id: FieldSlope; label: L }[] = [
    { id: "flat", label: { en: "Flat", am: "ሜዳ" } },
    { id: "gentle", label: { en: "Gentle slope", am: "ትንሽ ተዳፋት" } },
    { id: "steep", label: { en: "Steep hillside", am: "ገደላማ" } },
  ];
  const t = (l: L) => tr(p.lang, l);
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <Card title={t({ en: "Where is your farm?", am: "ማሳዎ የት ነው?" })}>
        <svg viewBox={`0 0 ${MAP.width} ${MAP.height}`} className="w-full h-auto" role="group"
          aria-label={t({ en: "Map of Ethiopia — choose an area", am: "የኢትዮጵያ ካርታ — አካባቢ ይምረጡ" })}>
          {REGIONS.map((r) => <path key={r.name} d={r.d} className="fill-[var(--land)] stroke-[var(--card)]" strokeWidth={2}><title>{r.name}</title></path>)}
          {SITES.map((s) => {
            const [x, y] = project(s.lat, s.lon);
            const on = s.id === p.siteId;
            return (
              <g key={s.id} onClick={() => p.pickSite(s.id)} className="cursor-pointer" role="button" tabIndex={0}
                aria-pressed={on} aria-label={t(s.name)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") p.pickSite(s.id); }}>
                <circle cx={x} cy={y} r={on ? 16 : 11} className={on ? "fill-[var(--accent)]" : "fill-[var(--kiremt)]"} stroke="white" strokeWidth={3} />
                <text x={x + 20} y={y + 7} className={`text-[26px] ${on ? "font-bold fill-[var(--fg)]" : "fill-[var(--muted)]"}`}>{t(s.name)}</text>
              </g>
            );
          })}
        </svg>
        <p className="text-xs text-[var(--muted)]">
          {t({ en: "Five example areas with 25 years of NASA data loaded. Tap one.", am: "የ25 ዓመት የናሳ መረጃ የተጫነባቸው አምስት ምሳሌ አካባቢዎች። አንዱን ይንኩ።" })}
        </p>
      </Card>

      <div className="space-y-5">
        <Card title={t({ en: "Your soil", am: "የእርሻዎ አፈር" })}>
          <div className="grid gap-2">
            {SOILS.map((s) => (
              <label key={s.id} className={`flex items-center gap-2 rounded-lg border p-2 cursor-pointer ${p.soil === s.id ? "border-[var(--accent)] bg-[var(--bare)]" : "border-[var(--line)]"}`}>
                <input type="radio" name="soil" checked={p.soil === s.id} onChange={() => p.setSoil(s.id)} />
                <span className="text-sm">{t(s.label)}</span>
              </label>
            ))}
          </div>
          <div className="pt-1">
            <div className="text-sm font-semibold mb-1">{t({ en: "Your field's slope", am: "የማሳዎ ተዳፋትነት" })}</div>
            <div className="grid grid-cols-3 gap-2" role="radiogroup">
              {SLOPES.map((s) => (
                <button key={s.id} type="button" role="radio" aria-checked={p.slope === s.id} onClick={() => p.setSlope(s.id)}
                  className={`rounded-lg border p-2 text-sm ${p.slope === s.id ? "border-[var(--accent)] bg-[var(--bare)] font-semibold" : "border-[var(--line)]"}`}>
                  {t(s.label)}
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {t({ en: "Pre-set from NASA SRTM terrain around this area — change it to match your own field.",
                am: "በአካባቢው ከናሳ SRTM የመሬት ከፍታ መረጃ የተገመተ — ከራስዎ ማሳ ጋር እንዲስማማ ይቀይሩት።" })}
            </p>
          </div>
        </Card>

        <Card title={t({ en: "What you grow now (3 years)", am: "አሁን የሚዘሩት (3 ዓመት)" })}>
          <div className="grid grid-cols-3 gap-2">
            {p.rotation.map((id, i) => (
              <label key={i} className="text-xs text-[var(--muted)]">
                {t({ en: `Year ${i + 1}`, am: `ዓመት ${i + 1}` })}
                <select value={id} onChange={(e) => { const r = [...p.rotation]; r[i] = e.target.value; p.setRotation(r); }}
                  className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--card)] p-2 text-sm text-[var(--fg)]">
                  {CROPS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {t(c.name)}{p.fits && !p.fits[c.id].altitudeOk ? " ⚠" : ""}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <p className="text-xs text-[var(--muted)]">⚠ {t({ en: "= unusual at this altitude", am: "= በዚህ ከፍታ የተለመደ አይደለም" })}</p>
        </Card>

        <Card title={t({ en: "What matters most to you?", am: "ለእርስዎ በጣም አስፈላጊው ምንድነው?" })}>
          {PRIORITY_LABELS.map(({ key, label }) => (
            <label key={key} className="flex items-center gap-3 text-sm">
              <span className="w-44 shrink-0">{t(label)}</span>
              <input type="range" min={0} max={3} step={1} value={p.pri[key]} className="flex-1 accent-[var(--accent)]"
                onChange={(e) => p.setPri({ ...p.pri, [key]: Number(e.target.value) })} />
              <span className="w-16 text-xs text-[var(--muted)]">
                {[t({ en: "not", am: "አይደለም" }), t({ en: "a little", am: "ትንሽ" }), t({ en: "matters", am: "ያስፈልጋል" }), t({ en: "most", am: "በጣም" })][p.pri[key]]}
              </span>
            </label>
          ))}
        </Card>
        <button onClick={p.next} className="w-full rounded-xl bg-[var(--accent)] py-3 font-semibold text-white">
          {t({ en: "See how your climate changed →", am: "የአየር ንብረትዎ እንዴት እንደተለወጠ ይመልከቱ →" })}
        </button>
      </div>
    </div>
  );
}

function ClimateStep({ lang, years, raw, soil, terrain, green }: {
  lang: Lang; years: ReturnType<typeof yearlyStats>; raw: SiteData; soil: SoilType; terrain?: Terrain; green?: Greenness;
}) {
  const t = (l: L) => tr(lang, l);
  const early = years.filter((y) => y.year <= 2010), late = years.filter((y) => y.year >= 2016);
  const mean = (ys: typeof years, f: (y: (typeof years)[number]) => number | null) => {
    const v = ys.map(f).filter((x): x is number => x !== null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const shift = (key: "belgOnset" | "kiremtOnset") => {
    const a = mean(early, (y) => y[key]), b = mean(late, (y) => y[key]);
    return a === null || b === null ? null : { a, b, d: Math.round(b - a) };
  };
  const bs = shift("belgOnset"), ks = shift("kiremtOnset");
  const belgFails = (ys: typeof years) => ys.filter((y) => y.belgOnset === null).length;
  const tb = trend(years.map((y) => ({ x: y.year, y: y.belgRain })));
  const sentence = (s: { a: number; b: number; d: number } | null, season: L) => {
    if (!s) return null;
    const dir = Math.abs(s.d) < 4
      ? t({ en: "about the same time as", am: "እንደ ቀድሞው ጊዜ" })
      : s.d > 0 ? t({ en: `${s.d} days later than`, am: `ከቀድሞው በ${s.d} ቀን ዘግይቶ` }) : t({ en: `${-s.d} days earlier than`, am: `ከቀድሞው በ${-s.d} ቀን ቀድሞ` });
    return lang === "en"
      ? `${season.en} now starts around ${dateLabel(lang, s.b)} — ${dir} in 2001–2010 (${dateLabel(lang, s.a)}).`
      : `${season.am} አሁን በ${dateLabel(lang, s.b)} ገደማ ይጀምራል — ${dir} (2001–2010፡ ${dateLabel(lang, s.a)})።`;
  };
  const stat = (l: L, v: number | null, unit: L) => (
    <div className="rounded-xl bg-[var(--bare)] p-3">
      <div className="text-xs text-[var(--muted)]">{t(l)}</div>
      <div className="text-xl font-bold tabular-nums">{v === null ? "—" : Math.round(v)} <span className="text-xs font-normal">{t(unit)}</span></div>
    </div>
  );
  return (
    <div className="space-y-5">
      <DataNote lang={lang} rainSource={raw.rainSource} />
      <Card title={t({ en: "When do the rains start?", am: "ዝናቡ መቼ ይጀምራል?" })}>
        <ul className="space-y-1 text-sm">
          <li>🟠 {sentence(bs, { en: "Belg", am: "በልግ" })} {t({ en: `Belg failed to start in ${belgFails(early)} of 10 years in 2001–2010 and ${belgFails(late)} of 10 in 2016–2025.`, am: `በልግ በ2001–2010 ከ10 ዓመታት በ${belgFails(early)}ዱ፣ በ2016–2025 ከ10 በ${belgFails(late)}ዱ አልጀመረም።` })}</li>
          <li>🔵 {sentence(ks, { en: "Kiremt", am: "ክረምት" })}</li>
        </ul>
        <OnsetChart years={years} lang={lang} />
        <p className="text-xs text-[var(--muted)]">
          {t({ en: "Each dot is one year's start date (first 3 days with 20 mm rain and no 7-day dry spell after). × = Belg never really started. Dashed line = trend.",
            am: "እያንዳንዱ ነጥብ የአንድ ዓመት መጀመሪያ ቀን ነው (20 ሚ.ሜ ዝናብ በ3 ቀን፣ ከዚያ 7 ቀን ደረቅ ያልተከተለው)። × = በልግ በትክክል አልጀመረም። ሰረዝ መስመር = አዝማሚያ።" })}
        </p>
      </Card>
      <Card title={t({ en: "How much rain per season?", am: "በየወቅቱ ምን ያህል ዝናብ?" })}>
        <SeasonRainChart years={years} lang={lang} />
        <p className="text-xs text-[var(--muted)]">
          🟠 {t({ en: "Belg (Feb–May)", am: "በልግ (የካቲት–ግንቦት)" })} · 🔵 {t({ en: "Kiremt (Jun–Sep)", am: "ክረምት (ሰኔ–መስከረም)" })} ·{" "}
          {t({ en: `Belg trend: ${Math.round(tb.slope * 10)} mm per decade`, am: `የበልግ አዝማሚያ፡ በአሥር ዓመት ${Math.round(tb.slope * 10)} ሚ.ሜ` })}
        </p>
      </Card>
      <Card title={t({ en: "Risks in an average year", am: "በአማካይ ዓመት ያሉ አደጋዎች" })}>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {stat({ en: "Frost nights (≤2 °C)", am: "የውርጭ ሌሊቶች (≤2°ሴ)" }, mean(years, (y) => y.frostNights), { en: "/yr", am: "/ዓመት" })}
          {stat({ en: "Hot days (≥30 °C)", am: "ሞቃት ቀናት (≥30°ሴ)" }, mean(years, (y) => y.hotDays), { en: "/yr", am: "/ዓመት" })}
          {stat({ en: "Heavy-rain days (≥20 mm)", am: "ከባድ ዝናብ ቀናት (≥20 ሚ.ሜ)" }, mean(years, (y) => y.heavyRainDays), { en: "/yr", am: "/ዓመት" })}
          {stat({ en: "Growing season", am: "የእድገት ወቅት" }, mean(years, (y) => y.mainSeasonDays), { en: "days", am: "ቀናት" })}
        </div>
      </Card>
      {terrain && <ErosionCard lang={lang} terrain={terrain} heavyDays={mean(years, (y) => y.heavyRainDays) ?? 0} />}
      {green && <GreennessCard lang={lang} green={green} />}
      {raw.rainModel && raw.rainSource?.includes("IMERG") && <SourceCompare lang={lang} raw={raw} soil={soil} />}
    </div>
  );
}

/** NASA SRTM slope around the area × heavy-rain days from IMERG → erosion risk. */
function ErosionCard({ lang, terrain, heavyDays }: { lang: Lang; terrain: Terrain; heavyDays: number }) {
  const t = (l: L) => tr(lang, l);
  const sloped = terrain.moderate + terrain.steep + terrain.verySteep; // ≥ 8 %
  const level = sloped >= 50 && heavyDays >= 6 ? 2 : sloped >= 25 || heavyDays >= 10 ? 1 : 0;
  const LEVEL: L[] = [{ en: "Low", am: "ዝቅተኛ" }, { en: "Medium", am: "መካከለኛ" }, { en: "High", am: "ከፍተኛ" }];
  const bands: [L, number, string][] = [
    [{ en: "flat <3%", am: "ሜዳ <3%" }, terrain.flat, "#cfe3b8"],
    [{ en: "gentle 3–8%", am: "ትንሽ 3–8%" }, terrain.gentle, "#e7d58a"],
    [{ en: "moderate 8–15%", am: "መካከለኛ 8–15%" }, terrain.moderate, "#e0a052"],
    [{ en: "steep 15–30%", am: "ገደላማ 15–30%" }, terrain.steep, "#c4632e"],
    [{ en: "very steep >30%", am: "በጣም ገደላማ >30%" }, terrain.verySteep, "#8a3b1c"],
  ];
  return (
    <Card title={t({ en: "Soil erosion risk", am: "የአፈር መሸርሸር አደጋ" })}>
      <p className="text-sm">
        <b>{t(LEVEL[level])}.</b>{" "}
        {t({ en: `${sloped}% of the land within ~5 km slopes more than 8%, and about ${Math.round(heavyDays)} days a year bring heavy rain (≥20 mm).`,
          am: `በ~5 ኪ.ሜ ውስጥ ካለው መሬት ${sloped}% ከ8% በላይ ተዳፋት ነው፤ በዓመት ወደ ${Math.round(heavyDays)} ቀናት ከባድ ዝናብ (≥20 ሚ.ሜ) ይዘንባል።` })}
      </p>
      <div className="flex h-5 w-full overflow-hidden rounded-full" role="img"
        aria-label={bands.map(([l, v]) => `${t(l)} ${v}%`).join(", ")}>
        {bands.map(([l, v, c]) => <div key={l.en} style={{ width: `${v}%`, background: c }} title={`${t(l)}: ${v}%`} />)}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
        {bands.map(([l, v, c]) => <span key={l.en}><span className="inline-block h-2 w-2 rounded-full mr-1" style={{ background: c }} />{t(l)} {v}%</span>)}
      </div>
      <p className="text-xs text-[var(--muted)]">
        {t({ en: "Slope from NASA SRTM elevation (~90 m). Crops that cover the ground (legumes, barley, sorghum) and contour bunds hold soil; teff's fine seedbed loses the most.",
          am: "ተዳፋቱ ከናሳ SRTM የመሬት ከፍታ (~90 ሜ) ተሰልቷል። መሬቱን የሚሸፍኑ ሰብሎች (ጥራጥሬ፣ ገብስ፣ ማሽላ) እና እርከኖች አፈርን ይይዛሉ፤ የጤፍ ልስላሴ ማሳ ብዙ አፈር ያጣል።" })}
      </p>
    </Card>
  );
}

/** Peak crop greenness per year from MODIS: a direct satellite view of good and bad seasons. */
function GreennessCard({ lang, green }: { lang: Lang; green: Greenness }) {
  const t = (l: L) => tr(lang, l);
  const peaks = green.peaks.filter((p): p is { year: number; peak: number } => p.peak !== null);
  if (!peaks.length) return null;
  const avg = peaks.reduce((a, p) => a + p.peak, 0) / peaks.length;
  const worst = peaks.reduce((a, p) => (p.peak < a.peak ? p : a));
  const max = Math.max(...peaks.map((p) => p.peak));
  return (
    <Card title={t({ en: "How green did the fields get? (satellite view)", am: "ማሳዎቹ ምን ያህል ለመለሙ? (የሳተላይት እይታ)" })}>
      <div className="flex items-end gap-1 h-24">
        {peaks.map((p) => (
          <div key={p.year} className="flex-1 flex flex-col items-center gap-1">
            <div className={`w-full rounded-t ${p.peak < avg * 0.93 ? "bg-[var(--belg)]" : "bg-[var(--legume)]"}`}
              style={{ height: `${(p.peak / max) * 100}%` }} title={`${p.year}: NDVI ${p.peak.toFixed(2)}`} />
            <span className="text-[10px] text-[var(--muted)]">{String(p.year).slice(2)}</span>
          </div>
        ))}
      </div>
      <p className="text-sm">
        {t({ en: `Weakest season since 2016: ${worst.year} (peak greenness ${worst.peak.toFixed(2)} vs average ${avg.toFixed(2)}). Orange bars are seasons noticeably below average — check them against the rain chart above.`,
          am: `ከ2016 ወዲህ ደካማው ወቅት፡ ${worst.year} (ከፍተኛ ልምላሜ ${worst.peak.toFixed(2)}፣ አማካይ ${avg.toFixed(2)})። ብርቱካናማ አምዶች ከአማካይ በግልጽ ያነሱ ወቅቶች ናቸው — ከላይ ካለው የዝናብ ገበታ ጋር ያነጻጽሩ።` })}
      </p>
      <p className="text-xs text-[var(--muted)]">
        {t({ en: "NASA MODIS NDVI, highest value in Aug–Oct each year, median of a ~2 km square around the area.",
          am: "የናሳ MODIS NDVI፣ በየዓመቱ በነሐሴ–ጥቅምት ያለው ከፍተኛ እሴት፣ በአካባቢው ~2 ኪ.ሜ ካሬ መካከለኛ እሴት።" })}
      </p>
    </Card>
  );
}

/** Satellite (IMERG) vs weather-model (POWER) rainfall for the same place. */
function SourceCompare({ lang, raw, soil }: { lang: Lang; raw: SiteData; soil: SoilType }) {
  const t = (l: L) => tr(lang, l);
  const model = { ...raw, rain: raw.rainModel! };
  const sat = monthlyClimate(raw).rain, mod = monthlyClimate(model).rain;
  const ySat = yearlyStats(raw, soil), yMod = yearlyStats(model, soil);
  const avg = (ys: typeof ySat, f: (y: (typeof ySat)[number]) => number) => ys.reduce((a, y) => a + f(y), 0) / ys.length;
  const dryDays = (rain: number[]) => rain.filter((r) => r < 1).length / (rain.length / 365);
  const max = Math.max(...sat, ...mod);
  const rows: [L, string, string][] = [
    [{ en: "Rain per year", am: "ዓመታዊ ዝናብ" }, `${Math.round(avg(ySat, (y) => y.annualRain))} mm`, `${Math.round(avg(yMod, (y) => y.annualRain))} mm`],
    [{ en: "Dry days (<1 mm) per year", am: "ደረቅ ቀናት (<1 ሚ.ሜ) በዓመት" }, `${Math.round(dryDays(raw.rain))}`, `${Math.round(dryDays(raw.rainModel!))}`],
    [{ en: "10-day dry spells in Kiremt", am: "በክረምት የ10 ቀን ደረቅ ጊዜያት" }, avg(ySat, (y) => y.kiremtDrySpells).toFixed(1), avg(yMod, (y) => y.kiremtDrySpells).toFixed(1)],
    [{ en: "Heavy-rain days (≥20 mm)", am: "ከባድ ዝናብ ቀናት (≥20 ሚ.ሜ)" }, avg(ySat, (y) => y.heavyRainDays).toFixed(1), avg(yMod, (y) => y.heavyRainDays).toFixed(1)],
  ];
  return (
    <Card title={t({ en: "Satellite or weather model? Why the source matters", am: "ሳተላይት ወይስ የአየር ሁኔታ ሞዴል? ምንጩ ለምን ያስፈልጋል" })}>
      <div className="grid grid-cols-12 items-end gap-1 h-28" aria-hidden>
        {sat.map((s, m) => (
          <div key={m} className="flex h-full items-end justify-center gap-0.5">
            <div className="w-1/2 rounded-t bg-[var(--kiremt)]" style={{ height: `${(s / max) * 100}%` }} title={`IMERG ${Math.round(s)} mm`} />
            <div className="w-1/2 rounded-t bg-[var(--muted)]" style={{ height: `${(mod[m] / max) * 100}%` }} title={`POWER ${Math.round(mod[m])} mm`} />
          </div>
        ))}
      </div>
      <p className="text-xs text-[var(--muted)]">
        🔵 {t({ en: "NASA GPM IMERG (satellite, ~11 km)", am: "NASA GPM IMERG (ሳተላይት፣ ~11 ኪ.ሜ)" })} · ⬛ {t({ en: "NASA POWER (weather model, ~50 km)", am: "NASA POWER (የአየር ሁኔታ ሞዴል፣ ~50 ኪ.ሜ)" })} — {t({ en: "average rain per month", am: "አማካይ ወርሃዊ ዝናብ" })}
      </p>
      <table className="w-full text-sm">
        <thead><tr className="text-left text-[var(--muted)]"><th className="font-normal" /><th className="font-normal">IMERG</th><th className="font-normal">POWER</th></tr></thead>
        <tbody>{rows.map(([l, a, b]) => <tr key={l.en} className="border-t border-[var(--line)]"><td className="py-1">{t(l)}</td><td className="tabular-nums font-semibold">{a}</td><td className="tabular-nums">{b}</td></tr>)}</tbody>
      </table>
      <p className="text-sm">
        {t({ en: "A weather model spreads rain thinly over many days, so it hides the dry spells that hurt crops. Zer uses the satellite record for rain and the model only for temperature. Neither replaces a rain gauge: Ethiopia's ENACTS station data would be the next check.",
          am: "የአየር ሁኔታ ሞዴል ዝናብን በብዙ ቀናት ላይ በቀጭኑ ስለሚያሰራጭ ሰብልን የሚጎዱ ደረቅ ጊዜያትን ይደብቃል። ዘር ለዝናብ የሳተላይቱን መረጃ፣ ለሙቀት ብቻ ሞዴሉን ይጠቀማል። ሁለቱም የዝናብ መለኪያን አይተኩም፤ ቀጣዩ ማረጋገጫ የኢትዮጵያ ENACTS የጣቢያ መረጃ ነው።" })}
      </p>
    </Card>
  );
}

function CalendarStep({ lang, s, monthlyRain, result, green }: {
  lang: Lang; s: SiteSeries; monthlyRain: number[]; result: { current: Scored; options: Scored[] }; green?: Greenness;
}) {
  const t = (l: L) => tr(lang, l);
  // typical Kiremt start for this place, for drawing when crops occupy the field
  const first = new Date(s.start + "T00:00:00Z").getUTCFullYear();
  const starts: number[] = [];
  for (let y = first; y < first + 25; y++) {
    const o = onset(s, dayIndex(s.start, y, 6, 1), dayIndex(s.start, y, 8, 31));
    if (o !== null) starts.push(o - dayIndex(s.start, y, 1, 1) + 1);
  }
  starts.sort((a, b) => a - b);
  const kStart = starts.length ? starts[Math.floor(starts.length / 2)] : 170;
  const rowsFor = (r: Scored, name: L): CalendarRow[] => r.rotation.map((id, i) => ({
    label: `${t(name)} ${i + 1}`,
    cropId: id,
    startDoy: CROP[id].waterSource === "residual" ? 244 : kStart,
    days: CROP[id].cycleDays,
  }));
  return (
    <div className="space-y-5">
      <Card title={t({ en: "When is your field busy — and when is it bare?", am: "ማሳዎ መቼ ተይዟል — መቼስ ባዶ ነው?" })}>
        <FieldCalendar lang={lang} monthlyRain={monthlyRain} rows={rowsFor(result.current, { en: "Now", am: "አሁን" })} />
        {green && (
          <>
            <GreenCurve curve={green.curve} lang={lang} />
            <p className="text-xs text-[var(--muted)]">
              {t({ en: "What the satellite sees: average field greenness 2016–2025 (NASA MODIS). Low stretches are when fields are bare or dry — the gaps a legume or cover crop could fill.",
                am: "ሳተላይቱ የሚያየው፡ ከ2016–2025 አማካይ የማሳ ልምላሜ (NASA MODIS)። ዝቅተኛ ክፍሎቹ ማሳ ባዶ ወይም ደረቅ የሆነባቸው ጊዜያት ናቸው — ጥራጥሬ ወይም ሽፋን ሰብል ሊሞላቸው የሚችሉ ክፍተቶች።" })}
            </p>
          </>
        )}
        <p className="text-sm">
          {t({ en: `In most years the field lies bare from harvest until Kiremt returns (about ${dateLabel(lang, kStart)}). On black soil, chickpea or lentil sown at the end of Kiremt can use the moisture left in that gap.`,
            am: `በአብዛኛው ዓመት ማሳው ከአጨዳ እስከ ክረምት መመለስ (${dateLabel(lang, kStart)} ገደማ) ባዶ ይቀመጣል። በጥቁር አፈር፣ በክረምት መጨረሻ የሚዘራ ሽንብራ ወይም ምስር በዚያ ክፍተት የቀረውን እርጥበት ሊጠቀም ይችላል።` })}
        </p>
      </Card>
      {result.options.map((o, k) => (
        <Card key={k} title={t({ en: `Option ${"AB"[k]}`, am: `አማራጭ ${"ሀለ"[k]}` })}>
          <FieldCalendar lang={lang} monthlyRain={monthlyRain} rows={rowsFor(o, { en: "Year", am: "ዓመት" })} />
        </Card>
      ))}
      <p className="text-xs text-[var(--muted)]">
        🟫 {t({ en: "cereal", am: "እህል" })} · 🟩 {t({ en: "legume (adds nitrogen)", am: "ጥራጥሬ (ናይትሮጅን ይጨምራል)" })} · ⬜ {t({ en: "bare field", am: "ባዶ ማሳ" })} ·{" "}
        {t({ en: "Months are shown with the Ethiopian month that mostly overlaps.", am: "ወራቱ በብዛት ከሚገጥማቸው የኢትዮጵያ ወር ጋር ተገልጸዋል።" })}
      </p>
    </div>
  );
}

function CompareStep({ lang, result, explanations, scenario, setScenario, facts, online }: {
  lang: Lang; result: { current: Scored; options: Scored[] }; explanations: Explanation[];
  scenario: Scenario; setScenario: (s: Scenario) => void; facts: string; online: boolean;
}) {
  const t = (l: L) => tr(lang, l);
  const all = [result.current, ...result.options];
  const titles: L[] = [{ en: "Your current rotation", am: "የአሁኑ ፈረቃዎ" }, { en: "Option A", am: "አማራጭ ሀ" }, { en: "Option B", am: "አማራጭ ለ" }];
  return (
    <div className="space-y-5">
      <Card title={t({ en: "What if the climate shifts further?", am: "የአየር ንብረቱ ይበልጥ ቢለወጥስ?" })}>
        <label className="flex items-center gap-3 text-sm">
          <span className="w-36 shrink-0">{t({ en: "Rain", am: "ዝናብ" })}</span>
          <input type="range" min={-30} max={20} step={5} value={Math.round((scenario.rainFactor - 1) * 100)} className="flex-1 accent-[var(--accent)]"
            onChange={(e) => setScenario({ ...scenario, rainFactor: 1 + Number(e.target.value) / 100 })} />
          <span className="w-14 tabular-nums text-right">{Math.round((scenario.rainFactor - 1) * 100) > 0 ? "+" : ""}{Math.round((scenario.rainFactor - 1) * 100)}%</span>
        </label>
        <label className="flex items-center gap-3 text-sm">
          <span className="w-36 shrink-0">{t({ en: "Temperature", am: "ሙቀት" })}</span>
          <input type="range" min={0} max={2} step={0.5} value={scenario.tempDelta} className="flex-1 accent-[var(--accent)]"
            onChange={(e) => setScenario({ ...scenario, tempDelta: Number(e.target.value) })} />
          <span className="w-14 tabular-nums text-right">+{scenario.tempDelta} °C</span>
        </label>
        <p className="text-xs text-[var(--muted)]">
          {t({ en: "Every score below is recalculated from the 25 years of NASA data with this change applied to every day.",
            am: "ከታች ያሉት ነጥቦች በሙሉ ይህ ለውጥ በእያንዳንዱ ቀን ላይ ተተግብሮ ከ25 ዓመት የናሳ መረጃ እንደገና ይሰላሉ።" })}
        </p>
      </Card>
      <div className="grid gap-4 lg:grid-cols-3">
        {all.map((s, i) => (
          <StrategyCard key={i} lang={lang} title={t(titles[i])} s={s} ex={explanations[i]} highlight={i === 1} />
        ))}
      </div>
      <AskPanel lang={lang} facts={facts} online={online} />
    </div>
  );
}

function StrategyCard({ lang, title, s, ex, highlight }: { lang: Lang; title: string; s: Scored; ex: Explanation; highlight: boolean }) {
  const t = (l: L) => tr(lang, l);
  const section = (icon: string, head: L, items: L[], open = false) => (
    <details open={open} className="border-t border-[var(--line)] pt-2">
      <summary className="cursor-pointer text-sm font-semibold">{icon} {t(head)} <span className="text-[var(--muted)] font-normal">({items.length})</span></summary>
      <ul className="mt-1 space-y-1 text-sm list-disc pl-5">{items.map((x, i) => <li key={i}>{t(x)}</li>)}</ul>
    </details>
  );
  return (
    <section className={`rounded-2xl border-2 bg-[var(--card)] p-4 space-y-3 ${highlight ? "border-[var(--accent)]" : "border-[var(--line)]"}`}>
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-bold">{title}</h2>
        <div className="text-right">
          <div className="text-3xl font-black tabular-nums leading-none">{s.overall}</div>
          <div className="text-[10px] text-[var(--muted)]">{t({ en: "fit to your priorities", am: "ከቅድሚያዎችዎ ጋር መስማማት" })}</div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1 text-sm">
        {s.rotation.map((id, i) => (
          <span key={i} className="flex items-center gap-1">
            <span className={`rounded-full px-2 py-0.5 text-white ${CROP[id].fixesNitrogen ? "bg-[var(--legume)]" : "bg-[var(--cereal)]"}`}>{t(CROP[id].name)}</span>
            {i < s.rotation.length - 1 && <span aria-hidden>→</span>}
          </span>
        ))}
        <span className="text-[var(--muted)]" aria-hidden>↺</span>
      </div>
      <div className="space-y-1.5">
        <ScoreBar label={t({ en: "Survives this climate", am: "የአየር ንብረቱን ይቋቋማል" })} value={s.scores.reliability} />
        <ScoreBar label={t({ en: "Soil health", am: "የአፈር ጤና" })} value={s.scores.soil} />
        <ScoreBar label={t({ en: "Fertilizer saving", am: "የማዳበሪያ ቁጠባ" })} value={s.scores.fertilizerSaving} />
        <ScoreBar label={t({ en: "Breaks pests & disease", am: "ተባይና በሽታን ይሰብራል" })} value={s.scores.pestBreak} />
        <ScoreBar label={t({ en: "Water saving", am: "የውሃ ቁጠባ" })} value={s.scores.waterUse} />
        <ScoreBar label={t({ en: "Food", am: "ምግብ" })} value={s.scores.food} />
        <ScoreBar label={t({ en: "Income", am: "ገቢ" })} value={s.scores.income} />
        <ScoreBar label={t({ en: "Animal feed", am: "የከብት መኖ" })} value={s.scores.forage} />
        <ScoreBar label={t({ en: "Erosion protection", am: "የአፈር መሸርሸር መከላከል" })} value={s.scores.erosion} />
      </div>
      {section("💡", { en: "Why suggested", am: "ለምን ተጠቆመ" }, ex.why, true)}
      {ex.why.length > 0 && (
        <SpeakButton lang={lang} text={`${title}. ${s.rotation.map((id) => t(CROP[id].name)).join(", ")}. ${ex.why.map(t).join(" ")}`} />
      )}
      {section("📊", { en: "Evidence", am: "ማስረጃ" }, ex.evidence)}
      {section("✅", { en: "Benefits", am: "ጥቅሞች" }, ex.benefits)}
      {section("❓", { en: "What we don't know", am: "የማናውቀው" }, ex.gaps)}
      {section("⚠️", { en: "Risks — check locally", am: "አደጋዎች — በአካባቢው ያረጋግጡ" }, ex.risks)}
    </section>
  );
}

function DataNote({ lang, rainSource }: { lang: Lang; rainSource?: string }) {
  if (rainSource?.includes("IMERG"))
    return (
      <p className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-3 text-sm">
        🛰️ {tr(lang, {
          en: "Rainfall: NASA GPM IMERG satellite record, 2001–2025 (~11 km). Temperature and frost: NASA POWER.",
          am: "ዝናብ፡ የናሳ GPM IMERG የሳተላይት መረጃ፣ 2001–2025 (~11 ኪ.ሜ)። ሙቀትና ውርጭ፡ NASA POWER።",
        })}
      </p>
    );
  return (
    <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
      {tr(lang, {
        en: "Data note: rainfall here is NASA POWER (a weather-model product). It tends to show light rain on most days, which hides dry spells. We are adding NASA GPM IMERG satellite rainfall and comparing both with Ethiopian station data.",
        am: "የመረጃ ማስታወሻ፡ እዚህ ያለው የዝናብ መረጃ NASA POWER (የአየር ሁኔታ ሞዴል ውጤት) ነው። በብዙ ቀናት ቀላል ዝናብ ስለሚያሳይ ደረቅ ጊዜያትን ይደብቃል። የናሳ GPM IMERG የሳተላይት ዝናብ መረጃ እየጨመርን ከኢትዮጵያ የሜትሮሎጂ ጣቢያዎች ጋር እናነጻጽራለን።",
      })}
    </p>
  );
}

function SourcesStep({ lang }: { lang: Lang }) {
  const t = (l: L) => tr(lang, l);
  const rows: [string, L][] = [
    ["NASA POWER (daily, 2001–2025)", { en: "Temperature, frost and heat, rainfall (for now), and reference evapotranspiration via Hargreaves.", am: "ሙቀት፣ ውርጭና ሙቀት ጫና፣ ዝናብ (ለጊዜው)፣ እና የትነት መጠን።" }],
    ["NASA GPM IMERG v07 (daily, 2001–2025)", { en: "Satellite rainfall: season start, dry spells, heavy storms. Final run, with the Late run for the newest months.", am: "የሳተላይት ዝናብ፡ የወቅት መጀመሪያ፣ ደረቅ ጊዜያት፣ ከባድ ዝናብ።" }],
    ["NASA SRTM GL3 (~90 m)", { en: "Ground elevation (for crop altitude limits) and slope → erosion risk.", am: "የመሬት ከፍታ (ለሰብል የከፍታ ገደብ) እና ተዳፋት → የመሸርሸር አደጋ።" }],
    ["NASA MODIS MOD13Q1 NDVI (250 m, 2016–2025)", { en: "Field greenness through the year: bare-field periods and weak seasons.", am: "በዓመቱ ውስጥ የማሳ ልምላሜ፡ ባዶ ማሳ ጊዜያትና ደካማ ወቅቶች።" }],
    ["Claude (Anthropic) — 'Ask Zer'", { en: "Explains the computed results in plain Amharic or English. It only receives this page's numbers and never produces them.", am: "የተሰሉትን ውጤቶች በቀላል አማርኛ ወይም እንግሊዝኛ ያብራራል። የዚህን ገጽ ቁጥሮች ብቻ ይቀበላል፤ ቁጥሮችን አያመነጭም።" }],
    ["Not used yet: NASA SMAP", { en: "Satellite soil moisture (2015–) would check the soil-water model; planned next.", am: "የሳተላይት የአፈር እርጥበት (2015–) የአፈር-ውሃ ሞዴሉን ያረጋግጣል፤ ቀጣይ እቅድ።" }],
    ["geoBoundaries ETH ADM1 (CC BY 4.0)", { en: "Region borders on the map.", am: "በካርታው ላይ ያሉ የክልል ወሰኖች።" }],
    ["FAO-56 / FEWS NET WRSI", { en: "Crop water-satisfaction index used to judge whether each crop gets enough water.", am: "እያንዳንዱ ሰብል በቂ ውሃ ማግኘቱን የሚለካ መረጃ ጠቋሚ።" }],
    ["Ethiopian field studies", { en: "Faba bean → wheat yield gain (PMC10245104); teff–legume soil carbon (Univ. Bern); teff monocropping (FAO AGRIS); Belg onset in South Wollo (UFZ thesis).", am: "የባቄላ → ስንዴ ምርት ጭማሪ፤ የጤፍ–ጥራጥሬ የአፈር ካርቦን፤ የጤፍ ተደጋጋሚ ዘር፤ በደቡብ ወሎ የበልግ መጀመሪያ።" }],
  ];
  return (
    <Card title={t({ en: "Where the numbers come from", am: "ቁጥሮቹ ከየት ይመጣሉ" })}>
      <dl className="space-y-3 text-sm">
        {rows.map(([k, v]) => (<div key={k}><dt className="font-semibold">{k}</dt><dd className="text-[var(--muted)]">{t(v)}</dd></div>))}
      </dl>
      <h3 className="font-semibold pt-2">{t({ en: "How we combine data of different sizes", am: "የተለያየ መጠን ያላቸውን መረጃዎች እንዴት እናጣምራለን" })}</h3>
      <p className="text-sm text-[var(--muted)]">
        {t({ en: "Every dataset is reduced to one daily series per area, then summarised by season and year. Crop timings and needs are general Ethiopian values — the app shows where local checking is needed.",
          am: "እያንዳንዱ መረጃ ለአንድ አካባቢ ወደ አንድ ዕለታዊ ተከታታይ ይቀየራል፣ ከዚያም በወቅትና በዓመት ይጠቃለላል። የሰብል ጊዜና ፍላጎት አጠቃላይ የኢትዮጵያ እሴቶች ናቸው — መተግበሪያው የአካባቢ ማረጋገጫ የሚያስፈልግበትን ያሳያል።" })}
      </p>
    </Card>
  );
}
