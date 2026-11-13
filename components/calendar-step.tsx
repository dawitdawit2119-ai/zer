"use client";
import type { Analysis, LocationData, Strategy } from "@/lib/contracts";
import { useLang } from "./lang";
import { StepHead, Panel, RotationChips } from "./ui";
import { FieldCalendar, SERIES, type CalendarRow } from "./charts";

export function CalendarStep({ analysis, data, next }: { analysis: Analysis; data: LocationData; next: () => void }) {
  const { t, date } = useLang();
  const fit = Object.fromEntries(analysis.crops.map((c) => [c.cropId, c]));
  const seasonStart = analysis.climate.seasons[0]?.lateAvg ?? analysis.climate.seasons[0]?.window[0] ?? 160;
  const rowsFor = (s: Strategy): CalendarRow[] => s.rotation.map((id, i) => ({
    label: t({ en: `Year ${i + 1}`, am: `ዓመት ${i + 1}` }), cropId: id,
    startDoy: fit[id]?.plantingDoy ?? seasonStart, days: fit[id]?.cycleDays ?? 120,
  }));
  const bare = (s: Strategy) => Math.round(rowsFor(s).reduce((a, r) => a + Math.max(0, 365 - r.days), 0) / s.rotation.length);
  const green = data.green && data.green.curve.filter((v) => v !== null).length >= 12 ? data.green.curve : undefined;

  return (
    <div className="space-y-6">
      <StepHead title={{ en: "When your field is busy, and when it lies bare", am: "ማሳዎ መቼ ተይዟል፣ መቼስ ባዶ ነው" }}
        lede={{ en: `Each bar is a crop in the ground. Empty stretches are bare soil: open to erosion, and a gap a legume or cover crop could fill. The main season usually starts around ${date(seasonStart)}.`,
          am: `እያንዳንዱ አምድ መሬት ላይ ያለ ሰብል ነው። ባዶ ክፍሎቹ ባዶ አፈር ናቸው፦ ለመሸርሸር የተጋለጡ፣ ጥራጥሬ ወይም የሽፋን ሰብል ሊሞላው የሚችል ክፍተት። ዋናው ወቅት ብዙ ጊዜ በ${date(seasonStart)} ገደማ ይጀምራል።` }} />
      {analysis.strategies.map((s) => (
        <Panel key={s.id}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="h-3 w-3 rounded-full" style={{ background: SERIES[s.id].color }} aria-hidden />
              <h3 className="display t-h3">{t(s.title)}</h3>
              <RotationChips rotation={s.rotation} size="sm" />
            </div>
            <span className="small muted">{t({ en: `About ${bare(s)} bare days a year`, am: `በዓመት ወደ ${bare(s)} ባዶ ቀናት` })}</span>
          </div>
          <FieldCalendar rows={rowsFor(s)} monthlyRain={analysis.climate.monthly.rain} green={s.id === "current" ? green : undefined} />
        </Panel>
      ))}
      <p className="small faint measure">
        {green ? t({ en: "The green line is average field greenness from NASA MODIS (16-day steps): low stretches are bare or dry fields. ", am: "አረንጓዴው መስመር ከNASA MODIS አማካይ የማሳ ልምላሜ ነው (በ16 ቀን)፦ ዝቅተኛ ክፍሎቹ ባዶ ወይም ደረቅ ማሳዎች ናቸው። " }) : ""}
        {t({ en: "Months are labelled with the Ethiopian month that mostly overlaps when Amharic is on.", am: "ወራቱ በብዛት ከሚገጥማቸው የኢትዮጵያ ወር ጋር ተገልጸዋል።" })}
      </p>
      <div className="flex justify-end"><button type="button" className="btn btn-primary" onClick={next}>{t({ en: "Compare the options", am: "አማራጮቹን ያወዳድሩ" })}</button></div>
    </div>
  );
}
