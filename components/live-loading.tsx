"use client";
import { useEffect, useState } from "react";
import type { Place } from "@/lib/contracts";
import type { L } from "@/lib/i18n";
import { useLang } from "./lang";
import type { LiveJob } from "./zer-app";

/** A small satellite circling the point while NASA POWER answers. */
function OrbitMark() {
  return (
    <svg width="88" height="88" viewBox="0 0 88 88" aria-hidden>
      <circle cx="44" cy="44" r="30" fill="none" stroke="var(--line-2)" strokeDasharray="2 5" />
      <circle cx="44" cy="44" r="13" fill="var(--map-land-hi)" />
      <circle cx="44" cy="44" r="3.5" fill="var(--gold)" />
      <g className="orbit"><circle cx="74" cy="44" r="5" fill="var(--forest)" stroke="var(--card)" strokeWidth="2" /></g>
    </svg>
  );
}

const STAGES: { at: number; text: L }[] = [
  { at: 0, text: { en: "Asking NASA POWER for 25 years of daily weather at this point.", am: "ለዚህ ቦታ የ25 ዓመት ዕለታዊ የአየር ሁኔታን ከNASA POWER በመጠየቅ ላይ።" } },
  { at: 12, text: { en: "Rain, temperature and sunshine: about 9,100 days each.", am: "ዝናብ፣ ሙቀትና የፀሐይ ብርሃን፦ እያንዳንዳቸው ወደ 9,100 ቀናት።" } },
  { at: 40, text: { en: "Still working. NASA's servers answer large requests slowly, often a minute or two.", am: "አሁንም በሥራ ላይ። የናሳ አገልጋዮች ትልቅ ጥያቄን በዝግታ ይመልሳሉ፣ ብዙ ጊዜ አንድ ወይም ሁለት ደቂቃ።" } },
  { at: 120, text: { en: "Taking longer than usual. You can keep waiting, or cancel and pick a showcase farm, which opens at once.", am: "ከተለመደው በላይ እየወሰደ ነው። መጠበቅ ይችላሉ፣ ወይም ሰርዘው ወዲያው የሚከፈት ምሳሌ እርሻ ይምረጡ።" } },
];

export function LiveLoading({ job, onCancel, onRetry }: { job: LiveJob; onCancel: () => void; onRetry: () => void }) {
  const { t } = useLang();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (job.error) return; const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, [job.error]);
  const secs = Math.max(0, Math.floor((now - job.startedAt) / 1000));
  const stage = [...STAGES].reverse().find((s) => secs >= s.at)!;
  const mmss = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  const coords = `${Math.abs(job.lat).toFixed(2)}°${job.lat >= 0 ? "N" : "S"}, ${Math.abs(job.lon).toFixed(2)}°${job.lon >= 0 ? "E" : "W"}`;
  if (job.error) {
    return (
      <div role="alert" className="panel lift flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex-1">
          <p className="font-semibold">{t({ en: `NASA data for ${coords} did not arrive.`, am: `ለ${coords} የናሳ መረጃ አልደረሰም።` })}</p>
          <p className="small muted mt-1">{job.error}</p>
          <p className="small muted mt-1">{t({ en: "Check the internet connection and try again, or open a showcase farm, which works offline.", am: "የኢንተርኔት ግንኙነቱን አረጋግጠው እንደገና ይሞክሩ፣ ወይም ያለ ኢንተርኔት የሚሠራ ምሳሌ እርሻ ይክፈቱ።" })}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn btn-primary" onClick={onRetry}>{t({ en: "Try again", am: "እንደገና ሞክር" })}</button>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>{t({ en: "Close", am: "ዝጋ" })}</button>
        </div>
      </div>
    );
  }
  return (
    <div role="status" aria-live="polite" className="panel lift flex flex-col gap-4 sm:flex-row sm:items-center">
      <OrbitMark />
      <div className="flex-1 min-w-0">
        <p className="display text-[21px]">{t({ en: `Fetching ${coords}`, am: `${coords} በማምጣት ላይ` })}</p>
        <p className="mt-1 muted">{t(stage.text)}</p>
        <div className="mt-3 h-1 overflow-hidden rounded-full" style={{ background: "var(--line)" }} aria-hidden>
          {/* honest progress: we don't know the remaining time, so the bar fills slowly toward 3 minutes and never claims to finish */}
          <div className="h-full rounded-full transition-[width] duration-1000" style={{ width: `${Math.min(92, (1 - Math.exp(-secs / 70)) * 100)}%`, background: "var(--gold)" }} />
        </div>
      </div>
      <div className="flex items-center gap-4 sm:flex-col sm:items-end">
        <span className="display num text-[30px] leading-none" aria-label={t({ en: `${secs} seconds so far`, am: `እስካሁን ${secs} ሰከንድ` })}>{mmss}</span>
        <button type="button" className="btn btn-ghost !min-h-[40px]" onClick={onCancel}>{t({ en: "Cancel", am: "ሰርዝ" })}</button>
      </div>
    </div>
  );
}

/** Shown on steps that need the analysis while the place's data is still loading (or failed). */
export function WaitingForData({ place, title, error }: { place: Place; title: L; error: string | null }) {
  const { t } = useLang();
  return (
    <div className="panel-quiet flex min-h-[260px] flex-col items-center justify-center gap-3 text-center">
      {!error && <OrbitMark />}
      <h2 className="display t-h3">{t(title)}</h2>
      <p className="muted measure" role={error ? "alert" : "status"}>
        {error
          ? t({ en: `This step could not be calculated for ${place.name.en}: ${error}`, am: `ይህ ደረጃ ለ${place.name.am} ሊሰላ አልቻለም፦ ${error}` })
          : t({ en: `Loading 25 years of NASA data for ${place.name.en}…`, am: `ለ${place.name.am} የ25 ዓመት የናሳ መረጃ በመጫን ላይ…` })}
      </p>
    </div>
  );
}
