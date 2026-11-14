"use client";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { Analysis, FieldSlope, LocationData, Place, PlaceMetrics, Priorities, Scenario, SoilType, WaterAccess } from "@/lib/contracts";
import type { Lang, L } from "@/lib/i18n";
import { LangProvider } from "./lang";
import { PLACES, MOCK_FALLBACK, analyze, livePlace, placeMetrics } from "./data-source";
import { useOfflineReady } from "./offline";
import { SiteHeader, StepNav, PlaceStrip, type StepId } from "./site-header";
import { PlaceStep } from "./place-step";
import { FarmStep, type FarmInputs } from "./farm-step";
import { ClimateStep } from "./climate-step";
import { CalendarStep } from "./calendar-step";
import { CompareStep } from "./compare-step";
import { ReplayStep } from "./replay";
import { ModelStep } from "./model-step";
import { siModelOf } from "./model-charts";
import { AskStep } from "./ask";
import { SourcesStep } from "./sources-step";
import { WaitingForData } from "./live-loading";
import type { LayerId } from "./map-layers";

const DEFAULT_PRIORITIES: Priorities = { food: 3, income: 2, soil: 2, water: 1, cost: 2, forage: 1 };
const BASE_SCENARIO: Scenario = { rainFactor: 1, tempDelta: 0 };

function useDebounced<T>(value: T, ms = 120): T {
  const [v, setV] = useState(value);
  useEffect(() => { const id = setTimeout(() => setV(value), ms); return () => clearTimeout(id); }, [value, ms]);
  return v;
}

const slopeFrom = (d?: LocationData): FieldSlope => {
  const s = d?.terrain?.medianSlopePct;
  return s === undefined ? "gentle" : s < 5 ? "flat" : s < 15 ? "gentle" : "steep";
};

export type LiveJob = { lat: number; lon: number; startedAt: number; error?: string };

async function fetchShowcase(p: Place): Promise<LocationData> {
  try {
    const r = await fetch(`/data/${p.id}.json`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()) as LocationData;
  } catch (e) {
    if (MOCK_FALLBACK) return MOCK_FALLBACK(p);
    throw e;
  }
}

export default function ZerApp() {
  const [lang, setLang] = useState<Lang>("en");
  const [theme, setTheme] = useState<"system" | "light" | "dark">("system");
  const [step, setStep] = useState<StepId>("place");
  const [place, setPlace] = useState<Place>(PLACES[0]);
  const [extraPlaces, setExtraPlaces] = useState<Place[]>([]);
  const [data, setData] = useState<Record<string, LocationData>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<Record<string, PlaceMetrics>>({});
  const [layer, setLayer] = useState<LayerId>("none");
  const [live, setLive] = useState<LiveJob | null>(null);
  const liveAbort = useRef<AbortController | null>(null);
  const [farm, setFarm] = useState<FarmInputs>({
    soil: PLACES[0].exampleSoil, slope: "gentle", water: "rainfed", coverCrop: false, current: [...PLACES[0].exampleRotation], priorities: DEFAULT_PRIORITIES,
  });
  const [scenario, setScenario] = useState<Scenario>(BASE_SCENARIO);
  const { online, ready } = useOfflineReady();

  // ---------- persisted preferences
  useEffect(() => {
    try {
      const l = localStorage.getItem("zer-lang"); if (l === "am" || l === "en") setLang(l);
      const th = localStorage.getItem("zer-theme"); if (th === "light" || th === "dark") setTheme(th);
    } catch {}
  }, []);
  useEffect(() => { try { localStorage.setItem("zer-lang", lang); } catch {} document.documentElement.lang = lang; }, [lang]);
  useEffect(() => {
    try { if (theme === "system") localStorage.removeItem("zer-theme"); else localStorage.setItem("zer-theme", theme); } catch {}
    if (theme === "system") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme;
  }, [theme]);

  // ---------- showcase data, lazily per place
  const ensureData = useCallback(async (p: Place) => {
    if (data[p.id]) return data[p.id];
    const d = await fetchShowcase(p);
    setData((m) => ({ ...m, [p.id]: d }));
    return d;
  }, [data]);

  useEffect(() => {
    if (!place.showcase || data[place.id]) return;
    let alive = true;
    setLoadError(null);
    fetchShowcase(place)
      .then((d) => { if (alive) setData((m) => ({ ...m, [place.id]: d })); })
      .catch((e: Error) => { if (alive) setLoadError(e.message); });
    return () => { alive = false; };
  }, [place, data]);

  // ---------- map layers: fetch each showcase file once, compute its metrics, cache
  useEffect(() => {
    if (layer === "none") return;
    const todo = PLACES.filter((p) => !metrics[p.id]);
    if (!todo.length) return;
    let alive = true;
    (async () => {
      for (const p of todo) {
        try {
          const d = data[p.id] ?? (await fetchShowcase(p));
          if (!alive) return;
          const m = placeMetrics(p, d);
          setMetrics((x) => ({ ...x, [p.id]: m }));
          setData((x) => (x[p.id] ? x : { ...x, [p.id]: d }));
        } catch { /* a missing file just leaves that marker uncoloured */ }
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layer]);

  const choosePlace = useCallback((p: Place, d?: LocationData) => {
    setPlace(p);
    setFarm((f) => ({ ...f, soil: p.exampleSoil, water: p.exampleWater ?? "rainfed", current: [...p.exampleRotation], slope: slopeFrom(d ?? data[p.id]) }));
    setScenario(BASE_SCENARIO);
    setLoadError(null);
  }, [data]);

  // when a showcase file arrives, take the slope guess from its terrain
  useEffect(() => {
    const d = data[place.id];
    if (d?.terrain) setFarm((f) => ({ ...f, slope: slopeFrom(d) }));
  }, [data, place.id]);

  // ---------- live point: GET /api/climate (NASA POWER, 30 s – 3 min)
  const analysePoint = useCallback(async (lat: number, lon: number) => {
    liveAbort.current?.abort();
    const ac = new AbortController(); liveAbort.current = ac;
    setLive({ lat, lon, startedAt: Date.now() });
    try {
      const r = await fetch(`/api/climate?lat=${lat}&lon=${lon}`, { signal: ac.signal });
      if (!r.ok) throw new Error((await r.text().catch(() => "")) || `HTTP ${r.status}`);
      const d = (await r.json()) as LocationData;
      const p = livePlace(lat, lon);
      setData((m) => ({ ...m, [p.id]: d }));
      setExtraPlaces((xs) => [p, ...xs.filter((x) => x.id !== p.id)].slice(0, 4));
      choosePlace(p, d);
      setLive(null);
    } catch (e) {
      if ((e as Error).name === "AbortError") { setLive(null); return; }
      setLive({ lat, lon, startedAt: Date.now(), error: (e as Error).message });
    }
  }, [choosePlace]);
  const cancelLive = () => { liveAbort.current?.abort(); setLive(null); };

  // ---------- analysis: debounced + deferred so sliders stay smooth
  const dPri = useDeferredValue(useDebounced(farm.priorities));
  const dScenario = useDeferredValue(useDebounced(scenario));
  const dCurrent = useDeferredValue(farm.current);
  const raw = data[place.id];
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const analysis: Analysis | null = useMemo(() => {
    if (!raw) return null;
    try {
      return analyze({ place, data: raw, soil: farm.soil, slope: farm.slope, water: farm.water, current: dCurrent, priorities: dPri, scenario: dScenario, coverCrop: farm.coverCrop });
    } catch (e) {
      console.error(e);
      queueMicrotask(() => setAnalysisError((e as Error).message));
      return null;
    }
  }, [raw, place, farm.soil, farm.slope, farm.water, farm.coverCrop, dCurrent, dPri, dScenario]);
  useEffect(() => { if (analysis) setAnalysisError(null); }, [analysis]);
  const recomputing = dPri !== farm.priorities || dScenario !== scenario || dCurrent !== farm.current;

  const go = (s: StepId) => { setStep(s); requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "smooth" })); };
  const needAnalysis = (node: (a: Analysis) => React.ReactNode, title: L) =>
    analysis ? node(analysis) : <WaitingForData place={place} title={title} error={loadError ?? analysisError} />;

  const header = (overlay: boolean) => <SiteHeader lang={lang} setLang={setLang} theme={theme} setTheme={setTheme} online={online} ready={ready} overlay={overlay} />;
  const nav = <StepNav step={step} go={go} hasAnalysis={!!analysis} />;

  return (
    <LangProvider lang={lang}>
      {step === "place" ? (
        <PlaceStep place={place} places={[...PLACES, ...extraPlaces]} metrics={metrics} layer={layer} setLayer={setLayer}
          onPickPlace={(p) => { choosePlace(p); ensureData(p).catch(() => {}); }}
          live={live} onAnalysePoint={analysePoint} onCancelLive={cancelLive} online={online}
          next={() => go("farm")} hasData={!!raw} header={header(true)} nav={nav} />
      ) : (
        <>
          {header(false)}
          <PlaceStrip place={place} data={raw} onChange={() => go("place")} recomputing={recomputing} />
          {nav}
          <main className="mx-auto w-full max-w-[1440px] px-4 pb-24 sm:px-6 lg:px-10">
            <div className="pt-8 sm:pt-10">
              {step === "farm" && <FarmStep place={place} farm={farm} setFarm={setFarm} analysis={analysis} next={() => go("climate")} />}
              {step === "climate" && needAnalysis((a) => <ClimateStep analysis={a} data={raw!} place={place} next={() => go("calendar")} />, { en: "Your climate", am: "የአየር ንብረትዎ" })}
              {step === "calendar" && needAnalysis((a) => <CalendarStep analysis={a} data={raw!} next={() => go("compare")} />, { en: "Field calendar", am: "የማሳ ቀን መቁጠሪያ" })}
              {step === "compare" && needAnalysis((a) => <CompareStep analysis={a} scenario={scenario} setScenario={setScenario} recomputing={recomputing} next={() => go("replay")} />, { en: "Compare", am: "ያወዳድሩ" })}
              {step === "replay" && needAnalysis((a) => <ReplayStep analysis={a} place={place} next={() => go("model")} />, { en: "Season replay", am: "የወቅቶች ድግግሞሽ" })}
              {step === "model" && needAnalysis((a) => <ModelStep model={siModelOf(a)} place={place} next={() => go("ask")} />, { en: "The model", am: "ሞዴሉ" })}
              {step === "ask" && needAnalysis((a) => <AskStep facts={a.factsForAI} online={online} place={place} />, { en: "Ask Zer", am: "ዘርን ይጠይቁ" })}
              {step === "sources" && <SourcesStep data={raw} />}
            </div>
          </main>
        </>
      )}
      <SiteFooter lang={lang} />
    </LangProvider>
  );
}

function SiteFooter({ lang }: { lang: Lang }) {
  return (
    <footer className="rule">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-3 px-4 py-10 sm:flex-row sm:items-end sm:justify-between sm:px-6 lg:px-10">
        <p className="display text-[19px] measure">
          {lang === "en"
            ? "Zer supports your judgement. It does not replace it, or the advice of your local extension officer or Development Agent."
            : "ዘር ውሳኔዎን ይደግፋል። የራስዎን ፍርድ ወይም የአካባቢዎን የግብርና ባለሙያ ወይም የልማት ሠራተኛ ምክር አይተካም።"}
        </p>
        <p className="small faint">NASA Space Apps 2026, Field Shift</p>
      </div>
    </footer>
  );
}

export type { SoilType, WaterAccess };
