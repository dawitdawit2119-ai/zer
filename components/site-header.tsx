"use client";
import type { LocationData, Place } from "@/lib/contracts";
import type { Lang, L } from "@/lib/i18n";
import { useLang, fmt } from "./lang";
import { Icon } from "./ui";
import { SatStrip } from "./sat-strip";
import { USING_MOCK } from "./data-source";

export type StepId = "place" | "farm" | "climate" | "calendar" | "compare" | "replay" | "model" | "ask" | "sources";
export const STEPS: { id: StepId; label: L; needs?: boolean }[] = [
  { id: "place", label: { en: "Place", am: "ቦታ" } },
  { id: "farm", label: { en: "Your farm", am: "ማሳዎ" } },
  { id: "climate", label: { en: "Climate", am: "የአየር ንብረት" }, needs: true },
  { id: "calendar", label: { en: "Field calendar", am: "የማሳ ቀን መቁጠሪያ" }, needs: true },
  { id: "compare", label: { en: "Compare", am: "ያወዳድሩ" }, needs: true },
  { id: "replay", label: { en: "Season replay", am: "የወቅቶች ድግግሞሽ" }, needs: true },
  { id: "model", label: { en: "The model", am: "ሞዴሉ" }, needs: true },
  { id: "ask", label: { en: "Ask Zer", am: "ዘርን ይጠይቁ" }, needs: true },
  { id: "sources", label: { en: "Data & sources", am: "መረጃና ምንጮች" } },
];

function Wordmark() {
  return (
    <span className="inline-flex items-baseline gap-2" aria-label="Zer, ዘር">
      <span className="display text-[26px] font-[560] leading-none tracking-tight" aria-hidden>Zer</span>
      <span aria-hidden className="h-[18px] w-px self-center" style={{ background: "var(--line-2)" }} />
      <span className="text-[22px] leading-none" style={{ fontFamily: "var(--font-eth-serif)" }} aria-hidden>ዘር</span>
    </span>
  );
}

const THEME_LABEL: Record<"system" | "light" | "dark", L> = {
  system: { en: "Switch to device colours", am: "ወደ መሣሪያው ቀለሞች ቀይር" },
  light: { en: "Switch to light colours", am: "ወደ ብሩህ ቀለሞች ቀይር" },
  dark: { en: "Switch to night colours", am: "ወደ ሌሊት ቀለሞች ቀይር" },
};

export function SiteHeader({ lang, setLang, theme, setTheme, online, ready, overlay }: {
  lang: Lang; setLang: (l: Lang) => void; theme: "system" | "light" | "dark"; setTheme: (t: "system" | "light" | "dark") => void;
  online: boolean; ready: boolean;
  /** float over the satellite hero (first screen) instead of a solid bar */
  overlay: boolean;
}) {
  const { t } = useLang();
  const nextTheme = theme === "system" ? "dark" : theme === "dark" ? "light" : "system";
  return (
    <header className={overlay ? "site-header on-image" : "site-header solid"}>
      <div className="relative mx-auto flex max-w-[1440px] items-center gap-3 px-4 py-3.5 sm:px-6 lg:px-10">
        <Wordmark />
        {USING_MOCK && <span className="hidden rounded-full border px-2 py-0.5 text-[11px] faint sm:inline" style={{ borderColor: "var(--line-2)" }}>dev data</span>}
        <span className="flex-1" />
        {!online ? (
          <span role="status" className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 small font-semibold" style={{ background: "var(--gold-soft)", color: "var(--gold-ink)" }}>
            <Icon name="offline" size={15} />{t({ en: "Offline", am: "ከመስመር ውጭ" })}
          </span>
        ) : ready && (
          <span className="hidden items-center gap-1.5 small muted md:inline-flex" title={t({ en: "Saved on this device", am: "በዚህ መሣሪያ ተቀምጧል" })}>
            <Icon name="check" size={15} />{t({ en: "Works offline", am: "ያለ ኢንተርኔት ይሠራል" })}
          </span>
        )}
        <button type="button" className="hdr-btn" onClick={() => setTheme(nextTheme)} aria-label={t(THEME_LABEL[nextTheme])} title={t(THEME_LABEL[nextTheme])}>
          <Icon name={theme === "dark" ? "moon" : theme === "light" ? "sun" : "contrast"} />
        </button>
        <div className="hdr-seg" role="radiogroup" aria-label={t({ en: "Language", am: "ቋንቋ" })}>
          <button type="button" role="radio" aria-checked={lang === "en"} onClick={() => setLang("en")} lang="en">EN</button>
          <button type="button" role="radio" aria-checked={lang === "am"} onClick={() => setLang("am")} lang="am" style={{ fontFamily: "var(--font-eth-sans)" }}>አማ</button>
        </div>
      </div>
    </header>
  );
}

export function StepNav({ step, go, hasAnalysis }: { step: StepId; go: (s: StepId) => void; hasAnalysis: boolean }) {
  const { t } = useLang();
  return (
    <nav id="zer-steps" aria-label={t({ en: "Steps", am: "ደረጃዎች" })} className="sticky top-0 z-30 border-b scroll-mt-0"
      style={{ borderColor: "var(--line)", background: "color-mix(in oklab, var(--paper) 86%, transparent)", backdropFilter: "blur(14px) saturate(1.2)" }}>
      <ol className="stepnav mx-auto flex max-w-[1440px] gap-1 overflow-x-auto px-3 py-2 sm:px-5 lg:px-9">
        {STEPS.map((s, i) => (
          <li key={s.id}>
            <button type="button" className="step-link" aria-current={step === s.id ? "step" : undefined} onClick={() => go(s.id)}
              title={s.needs && !hasAnalysis ? t({ en: "Waiting for this place's data", am: "የዚህን ቦታ መረጃ በመጠበቅ ላይ" }) : undefined}>
              <span className="step-n" aria-hidden>{s.id === "sources" ? "i" : i + 1}</span>{t(s.label)}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function PlaceStrip({ place, data, onChange, recomputing }: { place: Place; data?: LocationData; onChange: () => void; recomputing: boolean }) {
  const { t } = useLang();
  const ns = (v: number, p: string, n: string) => `${Math.abs(v).toFixed(2)}°${v >= 0 ? p : n}`;
  return (
    <section className="farm-banner on-image" aria-label={t(place.name)}>
      <SatStrip lat={place.lat} lon={place.lon} zoom={13} halfWidth={1100} halfHeight={130} />
      <div className="farm-banner-scrim" aria-hidden />
      <div className="relative mx-auto flex h-full max-w-[1440px] flex-wrap items-end gap-x-6 gap-y-3 px-4 pb-5 sm:px-6 lg:px-10">
        <div className="min-w-0 flex-1">
          <p className="eyebrow">{place.showcase ? t({ en: "Your farm", am: "ማሳዎ" }) : t({ en: "Your point", am: "የመረጡት ቦታ" })}</p>
          <h2 className="display mt-1 text-[30px] leading-none sm:text-[40px]">{t(place.name)}</h2>
          <p className="mt-2 small" style={{ color: "var(--ink-2)" }}>
            {t(place.subtitle)}{place.country && !t(place.subtitle).includes(place.country) ? `, ${place.country}` : ""}
            <span className="num" style={{ color: "var(--ink-3)" }}>{"  ·  "}{ns(place.lat, "N", "S")} {ns(place.lon, "E", "W")}{data ? `  ·  ${fmt(data.terrain?.elevation ?? data.elevation)} m` : ""}</span>
          </p>
        </div>
        <span aria-live="polite" className="small" style={{ color: "var(--ink-2)" }}>{recomputing ? t({ en: "Updating…", am: "በማዘመን ላይ…" }) : ""}</span>
        <button type="button" className="glass-btn" onClick={onChange}><Icon name="globe" size={16} />{t({ en: "Change place", am: "ቦታ ቀይር" })}</button>
      </div>
    </section>
  );
}
