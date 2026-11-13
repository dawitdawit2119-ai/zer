"use client";
import { useMemo } from "react";
import type { LocationData, Place } from "@/lib/contracts";
import type { Lang, L } from "@/lib/i18n";
import { useLang, fmt } from "./lang";
import { Icon } from "./ui";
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

/** Hand-drawn-looking terrain contours, generated once (deterministic). */
function Contours() {
  const paths = useMemo(() => {
    const out: string[] = [];
    const centres = [[1040, 120], [260, 380]];
    centres.forEach(([cx, cy], ci) => {
      for (let i = 1; i <= 14; i++) {
        const r = i * 30 + ci * 12, pts: string[] = [];
        for (let a = 0; a <= 64; a++) {
          const th = (a / 64) * Math.PI * 2;
          const wob = 1 + 0.09 * Math.sin(th * 3 + i * 0.7 + ci) + 0.05 * Math.sin(th * 5 - i * 0.4);
          pts.push(`${(cx + Math.cos(th) * r * wob * 1.35).toFixed(1)},${(cy + Math.sin(th) * r * wob).toFixed(1)}`);
        }
        out.push("M" + pts.join("L") + "Z");
      }
    });
    return out;
  }, []);
  return (
    <svg className="hero-contours" viewBox="0 0 1320 520" preserveAspectRatio="xMidYMid slice" aria-hidden>
      {paths.map((d, i) => <path key={i} d={d} fill="none" stroke="currentColor" strokeWidth={i % 5 === 4 ? 1.4 : 0.7} />)}
    </svg>
  );
}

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

export function SiteHeader({ lang, setLang, theme, setTheme, online, ready, compact }: {
  lang: Lang; setLang: (l: Lang) => void; theme: "system" | "light" | "dark"; setTheme: (t: "system" | "light" | "dark") => void;
  online: boolean; ready: boolean; compact: boolean;
}) {
  const { t } = useLang();
  const nextTheme = theme === "system" ? "dark" : theme === "dark" ? "light" : "system";
  return (
    <header className={compact ? "border-b" : "hero"} style={compact ? { borderColor: "var(--line)", background: "var(--paper-deep)" } : undefined}>
      {!compact && <Contours />}
      <div className="relative mx-auto flex max-w-[1320px] items-center gap-3 px-4 py-3 sm:px-6 lg:px-10">
        <Wordmark />
        {USING_MOCK && <span className="hidden rounded-full border px-2 py-0.5 text-[11px] faint sm:inline" style={{ borderColor: "var(--line-2)" }}>dev data</span>}
        <span className="flex-1" />
        {!online ? (
          <span role="status" className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 small font-semibold" style={{ background: "var(--gold-soft)", color: "var(--gold-ink)" }}>
            <Icon name="offline" size={15} />{t({ en: "Offline", am: "ከመስመር ውጭ" })}
          </span>
        ) : ready && (
          <span className="hidden items-center gap-1.5 small muted sm:inline-flex" title={t({ en: "Saved on this device", am: "በዚህ መሣሪያ ተቀምጧል" })}>
            <Icon name="check" size={15} />{t({ en: "Works offline", am: "ያለ ኢንተርኔት ይሠራል" })}
          </span>
        )}
        <button type="button" className="btn btn-ghost btn-icon" onClick={() => setTheme(nextTheme)}
          aria-label={t(THEME_LABEL[nextTheme])}>
          <Icon name={theme === "dark" ? "moon" : theme === "light" ? "sun" : "satellite"} />
        </button>
        <div className="seg !grid-cols-2 !p-[3px]" role="radiogroup" aria-label={t({ en: "Language", am: "ቋንቋ" })} style={{ gridAutoColumns: "auto" }}>
          <button type="button" role="radio" aria-checked={lang === "en"} onClick={() => setLang("en")} className="!min-h-[38px] !px-3" lang="en">English</button>
          <button type="button" role="radio" aria-checked={lang === "am"} onClick={() => setLang("am")} className="!min-h-[38px] !px-3" lang="am" style={{ fontFamily: "var(--font-eth-sans)" }}>አማርኛ</button>
        </div>
      </div>
      {!compact && (
        <div className="relative mx-auto max-w-[1320px] px-4 pb-12 pt-8 sm:px-6 sm:pt-14 lg:px-10 lg:pb-16">
          <div className="reveal grid gap-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-end">
            <h1 className="display t-hero max-w-[15ch]">
              {t({ en: "What should this field grow next?", am: "ይህ ማሳ በሚቀጥለው ምን ይዝራ?" })}
            </h1>
            <div className="space-y-4">
              <p className="text-[17px] leading-relaxed muted measure">
                {t({ en: "Zer reads 25 years of NASA satellite records for any farm on Earth, and compares the rotation you grow now with two alternatives: what you gain, what it costs, and how sure we are.",
                  am: "ዘር በምድር ላይ ላለ ማንኛውም ማሳ የ25 ዓመት የናሳ የሳተላይት መረጃን ያነባል፤ አሁን የሚዘሩትን ፈረቃ ከሁለት አማራጮች ጋር ያወዳድራል፦ የሚያገኙትን፣ የሚያስከፍለውን፣ እና ምን ያህል እርግጠኛ እንደሆንን።" })}
              </p>
              <p className="small faint">{t({ en: "Built for farmers and extension officers. Ethiopia shown in depth.", am: "ለገበሬዎችና ለግብርና ባለሙያዎች የተሠራ። ኢትዮጵያ በጥልቀት ቀርባለች።" })}</p>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

export function StepNav({ step, go, hasAnalysis }: { step: StepId; go: (s: StepId) => void; hasAnalysis: boolean }) {
  const { t } = useLang();
  return (
    <nav id="zer-steps" aria-label={t({ en: "Steps", am: "ደረጃዎች" })} className="sticky top-0 z-30 border-b scroll-mt-0"
      style={{ borderColor: "var(--line)", background: "color-mix(in oklab, var(--paper) 86%, transparent)", backdropFilter: "blur(14px) saturate(1.2)" }}>
      <ol className="stepnav mx-auto flex max-w-[1320px] gap-1 overflow-x-auto px-3 py-1.5 sm:px-5 lg:px-9">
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
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-5">
      <span className="inline-flex items-center gap-2 font-semibold"><Icon name="pin" size={17} />{t(place.name)}</span>
      <span className="small muted">{t(place.subtitle)}{place.country && !t(place.subtitle).includes(place.country) ? `, ${place.country}` : ""}</span>
      <span className="small faint num">{ns(place.lat, "N", "S")} {ns(place.lon, "E", "W")}{data ? `, ${fmt(data.terrain?.elevation ?? data.elevation)} m` : ""}</span>
      <span aria-live="polite" className="small faint">{recomputing ? t({ en: "Updating…", am: "በማዘመን ላይ…" }) : ""}</span>
      <span className="flex-1" />
      <button type="button" className="btn btn-ghost !min-h-[38px] !px-4 small" onClick={onChange}>{t({ en: "Change place", am: "ቦታ ቀይር" })}</button>
    </div>
  );
}
