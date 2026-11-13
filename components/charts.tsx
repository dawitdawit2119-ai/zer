"use client";
import type { YearStats } from "@/lib/climate";
import { type Lang, MONTHS, tr, dateLabel } from "@/lib/i18n";
import { CROP } from "@/lib/crops";

const W = 640;

/** Dots for Belg and Kiremt start dates per year, with a trend line each. */
export function OnsetChart({ years, lang }: { years: YearStats[]; lang: Lang }) {
  const H = 220, pad = { l: 64, r: 12, t: 12, b: 28 };
  const y0 = 30, y1 = 250; // day-of-year range shown (Feb–early Sep)
  const x = (yr: number) => pad.l + ((yr - years[0].year) / (years.length - 1)) * (W - pad.l - pad.r);
  const y = (doy: number) => pad.t + ((doy - y0) / (y1 - y0)) * (H - pad.t - pad.b);
  const ticks = [32, 60, 91, 121, 152, 182, 213, 244];
  const line = (key: "belgOnset" | "kiremtOnset") => {
    const p = years.filter((q) => q[key] !== null).map((q) => ({ x: q.year, y: q[key] as number }));
    if (p.length < 3) return null;
    const mx = p.reduce((a, q) => a + q.x, 0) / p.length, my = p.reduce((a, q) => a + q.y, 0) / p.length;
    const b = p.reduce((a, q) => a + (q.x - mx) * (q.y - my), 0) / p.reduce((a, q) => a + (q.x - mx) ** 2, 0);
    const a0 = years[0].year, a1 = years[years.length - 1].year;
    return { x1: x(a0), y1: y(my + b * (a0 - mx)), x2: x(a1), y2: y(my + b * (a1 - mx)) };
  };
  const lb = line("belgOnset"), lk = line("kiremtOnset");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img"
      aria-label={lang === "en" ? "Rainy season start date by year" : "የዝናብ ወቅት መጀመሪያ ቀን በዓመት"}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="stroke-[var(--grid)]" />
          <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" className="fill-[var(--muted)] text-[11px]">
            {dateLabel(lang, t)}
          </text>
        </g>
      ))}
      {years.filter((_, i) => i % 4 === 0).map((q) => (
        <text key={q.year} x={x(q.year)} y={H - 8} textAnchor="middle" className="fill-[var(--muted)] text-[11px]">{q.year}</text>
      ))}
      {lb && <line {...lb} className="stroke-[var(--belg)]" strokeWidth={2} strokeDasharray="5 4" />}
      {lk && <line {...lk} className="stroke-[var(--kiremt)]" strokeWidth={2} strokeDasharray="5 4" />}
      {years.map((q) => (
        <g key={q.year}>
          {q.belgOnset !== null
            ? <circle cx={x(q.year)} cy={y(q.belgOnset)} r={4} className="fill-[var(--belg)]"><title>{`${q.year} Belg: ${dateLabel(lang, q.belgOnset)}`}</title></circle>
            : <text x={x(q.year)} y={y(45)} textAnchor="middle" className="fill-[var(--belg)] text-[12px] font-bold"><title>{`${q.year}: Belg failed`}</title>×</text>}
          {q.kiremtOnset !== null && (
            <circle cx={x(q.year)} cy={y(q.kiremtOnset)} r={4} className="fill-[var(--kiremt)]"><title>{`${q.year} Kiremt: ${dateLabel(lang, q.kiremtOnset)}`}</title></circle>
          )}
        </g>
      ))}
    </svg>
  );
}

/** Seasonal rain totals per year as paired bars. */
export function SeasonRainChart({ years, lang }: { years: YearStats[]; lang: Lang }) {
  const H = 180, pad = { l: 44, r: 12, t: 10, b: 24 };
  const max = Math.max(...years.map((q) => Math.max(q.belgRain, q.kiremtRain))) * 1.05;
  const bw = (W - pad.l - pad.r) / years.length;
  const y = (v: number) => H - pad.b - (v / max) * (H - pad.t - pad.b);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img"
      aria-label={lang === "en" ? "Belg and Kiremt rain per year" : "የበልግና የክረምት ዝናብ በዓመት"}>
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line x1={pad.l} x2={W - pad.r} y1={y(max * f)} y2={y(max * f)} className="stroke-[var(--grid)]" />
          <text x={pad.l - 6} y={y(max * f) + 4} textAnchor="end" className="fill-[var(--muted)] text-[11px]">{Math.round(max * f)}</text>
        </g>
      ))}
      {years.map((q, i) => (
        <g key={q.year}>
          <rect x={pad.l + i * bw + 1} y={y(q.belgRain)} width={bw / 2 - 1} height={H - pad.b - y(q.belgRain)} className="fill-[var(--belg)]">
            <title>{`${q.year} Belg ${Math.round(q.belgRain)} mm`}</title></rect>
          <rect x={pad.l + i * bw + bw / 2} y={y(q.kiremtRain)} width={bw / 2 - 1} height={H - pad.b - y(q.kiremtRain)} className="fill-[var(--kiremt)]">
            <title>{`${q.year} Kiremt ${Math.round(q.kiremtRain)} mm`}</title></rect>
          {i % 4 === 0 && <text x={pad.l + i * bw + bw / 2} y={H - 6} textAnchor="middle" className="fill-[var(--muted)] text-[11px]">{q.year}</text>}
        </g>
      ))}
      <text x={pad.l} y={pad.t + 2} className="fill-[var(--muted)] text-[11px]">mm</text>
    </svg>
  );
}

export type CalendarRow = { label: string; cropId: string; startDoy: number | null; days: number };

/** Twelve-month field calendar: average rain behind, crop in the field, bare gaps. */
export function FieldCalendar({ monthlyRain, rows, lang }: { monthlyRain: number[]; rows: CalendarRow[]; lang: Lang }) {
  const rowH = 34, top = 70, H = top + rows.length * (rowH + 6) + 8;
  const pad = { l: 78, r: 8 };
  const cw = (W - pad.l - pad.r) / 12;
  const maxR = Math.max(...monthlyRain);
  const xDoy = (doy: number) => pad.l + ((doy - 1) / 365) * (W - pad.l - pad.r);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img"
      aria-label={lang === "en" ? "Field calendar" : "የማሳ የቀን መቁጠሪያ"}>
      {monthlyRain.map((r, m) => {
        const h = (r / maxR) * 46;
        return (
          <g key={m}>
            <rect x={pad.l + m * cw + 2} y={top - 22 - h} width={cw - 4} height={h} className="fill-[var(--rain)]">
              <title>{`${tr(lang, MONTHS[m])}: ${Math.round(r)} mm`}</title></rect>
            <text x={pad.l + m * cw + cw / 2} y={top - 8} textAnchor="middle" className="fill-[var(--muted)] text-[11px]">{tr(lang, MONTHS[m])}</text>
          </g>
        );
      })}
      <text x={4} y={top - 40} className="fill-[var(--muted)] text-[11px]">{lang === "en" ? "avg rain" : "አማካይ ዝናብ"}</text>
      {rows.map((row, i) => {
        const y = top + i * (rowH + 6);
        const c = CROP[row.cropId];
        const segs: [number, number][] = [];
        if (row.startDoy !== null) {
          const end = row.startDoy + row.days;
          if (end <= 366) segs.push([row.startDoy, end]);
          else { segs.push([row.startDoy, 366]); segs.push([1, end - 365]); }
        }
        return (
          <g key={i}>
            <text x={4} y={y + rowH / 2 + 4} className="fill-[var(--fg)] text-[12px] font-semibold">{row.label}</text>
            <rect x={pad.l} y={y} width={W - pad.l - pad.r} height={rowH} rx={6} className="fill-[var(--bare)]">
              <title>{lang === "en" ? "Field bare" : "ማሳው ባዶ"}</title></rect>
            {segs.map(([a, b], k) => (
              <g key={k}>
                <rect x={xDoy(a)} y={y} width={Math.max(2, xDoy(b) - xDoy(a))} height={rowH} rx={6}
                  className={c.fixesNitrogen ? "fill-[var(--legume)]" : "fill-[var(--cereal)]"} />
                {k === 0 && <text x={xDoy(a) + 8} y={y + rowH / 2 + 4} className="fill-white text-[12px] font-semibold">{tr(lang, c.name)}</text>}
              </g>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

/** MODIS greenness through the year (23 sixteen-day steps), with month labels. */
export function GreenCurve({ curve, lang }: { curve: (number | null)[]; lang: Lang }) {
  const H = 120, pad = { l: 78, r: 8, t: 8, b: 22 };
  const pts = curve.map((v, i) => ({ v, doy: i * 16 + 8 })).filter((p): p is { v: number; doy: number } => p.v !== null);
  if (pts.length < 4) return null;
  const x = (doy: number) => pad.l + ((doy - 1) / 365) * (W - pad.l - pad.r);
  const lo = 0.1, hi = Math.max(0.6, ...pts.map((p) => p.v));
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${x(p.doy).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  const area = `${d}L${x(pts[pts.length - 1].doy)},${H - pad.b}L${x(pts[0].doy)},${H - pad.b}Z`;
  const cw = (W - pad.l - pad.r) / 12;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img"
      aria-label={lang === "en" ? "Satellite greenness through the year" : "በዓመቱ ውስጥ የሳተላይት ልምላሜ"}>
      <text x={4} y={pad.t + 14} className="fill-[var(--muted)] text-[11px]">{lang === "en" ? "greenness" : "ልምላሜ"}</text>
      <text x={4} y={pad.t + 28} className="fill-[var(--muted)] text-[10px]">(MODIS NDVI)</text>
      <path d={area} className="fill-[var(--legume)]" opacity={0.25} />
      <path d={d} className="stroke-[var(--legume)]" fill="none" strokeWidth={2.5} />
      {MONTHS.map((m, i) => (
        <text key={i} x={pad.l + i * cw + cw / 2} y={H - 6} textAnchor="middle" className="fill-[var(--muted)] text-[11px]">{tr(lang, m)}</text>
      ))}
    </svg>
  );
}

export function ScoreBar({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="text-sm" title={hint}>
      <div className="flex justify-between"><span>{label}</span><span className="tabular-nums font-semibold">{value}</span></div>
      <div className="h-2 rounded-full bg-[var(--bare)] overflow-hidden" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}
