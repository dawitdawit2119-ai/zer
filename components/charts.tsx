"use client";
// Hand-made SVG charts. Every chart is role="img" with an aria-label summary.
// Text sizes are in viewBox units chosen so labels land at ~11–12 px on a phone.
import type { SeasonSummary, Strategy, SIModel, Range } from "@/lib/contracts";
import { MONTHS, type L } from "@/lib/i18n";
import { useLang, fmt } from "./lang";
import { cropName } from "./data-source";
import { cropColor } from "./ui";

/** Strategy series colours: current = quiet ink (dashed), A = forest, B = gold. */
export const SERIES: Record<Strategy["id"], { color: string; dash?: string; label: L }> = {
  current: { color: "var(--ink-3)", dash: "5 4", label: { en: "Now", am: "አሁን" } },
  a: { color: "var(--forest)", label: { en: "A", am: "ሀ" } },
  b: { color: "var(--gold)", label: { en: "B", am: "ለ" } },
};
const SEASON_COLORS = ["var(--rain)", "var(--gold)", "var(--soil)"];

const linfit = (pts: { x: number; y: number }[]) => {
  if (pts.length < 3) return null;
  const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length, my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  const sxx = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0);
  if (!sxx) return null;
  const b = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / sxx;
  return (x: number) => my + b * (x - mx);
};

/** Season start per year: one row of dots per season, trend line, early vs late decade means. */
export function OnsetChart({ seasons }: { seasons: SeasonSummary[] }) {
  const { t, date } = useLang();
  const W = 720, H = 300, pad = { l: 78, r: 16, t: 26, b: 34 };
  const all = seasons.flatMap((s) => s.onsetByYear.map((o) => o.doy).filter((d): d is number => d !== null));
  if (!all.length) return <p className="small muted">{t({ en: "No season start could be found in the record.", am: "በመረጃው ውስጥ የወቅት መጀመሪያ አልተገኘም።" })}</p>;
  const lo = Math.max(1, Math.min(...all) - 12), hi = Math.min(365, Math.max(...all) + 12);
  const years = seasons[0].onsetByYear.map((o) => o.year);
  const y0 = years[0], y1 = years[years.length - 1];
  const x = (yr: number) => pad.l + ((yr - y0) / (y1 - y0)) * (W - pad.l - pad.r);
  const y = (d: number) => pad.t + ((d - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const ticks = Array.from({ length: 6 }, (_, i) => Math.round(lo + ((hi - lo) * (i + 0.5)) / 6));
  const summary = seasons.map((s) => {
    const d = s.earlyAvg !== null && s.lateAvg !== null ? Math.round(s.lateAvg - s.earlyAvg) : null;
    return `${t(s.name)}: ${d === null ? "—" : d > 0 ? `+${d}` : d} ${t({ en: "days", am: "ቀን" })}`;
  }).join("; ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img"
      aria-label={`${t({ en: "Season start date each year, 2001–2025. Change from 2001–2010 to 2016–2025", am: "የወቅት መጀመሪያ ቀን በየዓመቱ፣ 2001–2025። ከ2001–2010 ወደ 2016–2025 ለውጥ" })} — ${summary}`}>
      {/* decade bands */}
      <rect x={x(2000.5)} y={pad.t - 14} width={x(2010.5) - x(2000.5)} height={H - pad.b - pad.t + 14} fill="var(--card-2)" />
      <rect x={x(2015.5)} y={pad.t - 14} width={x(2025.5) - x(2015.5)} height={H - pad.b - pad.t + 14} fill="var(--card-2)" />
      <text x={x(2005.5)} y={pad.t - 4} textAnchor="middle" fontSize="11" fill="var(--ink-3)">2001–2010</text>
      <text x={x(2020.5)} y={pad.t - 4} textAnchor="middle" fontSize="11" fill="var(--ink-3)">2016–2025</text>
      {ticks.map((d) => (
        <g key={d}>
          <line x1={pad.l} x2={W - pad.r} y1={y(d)} y2={y(d)} stroke="var(--line)" strokeDasharray="2 4" />
          <text x={pad.l - 8} y={y(d) + 4} textAnchor="end" fontSize="11.5" fill="var(--ink-2)">{date(d)}</text>
        </g>
      ))}
      {years.filter((yr) => yr % 5 === 0 || yr === y0).map((yr) => (
        <text key={yr} x={x(yr)} y={H - 10} textAnchor="middle" fontSize="11.5" fill="var(--ink-2)">{yr}</text>
      ))}
      {seasons.map((s, si) => {
        const c = SEASON_COLORS[si % 3];
        const pts = s.onsetByYear.filter((o) => o.doy !== null).map((o) => ({ x: o.year, y: o.doy as number }));
        const f = linfit(pts);
        return (
          <g key={si}>
            {s.earlyAvg !== null && <line x1={x(2000.6)} x2={x(2010.4)} y1={y(s.earlyAvg)} y2={y(s.earlyAvg)} stroke={c} strokeWidth="2.5" opacity=".55" />}
            {s.lateAvg !== null && <line x1={x(2015.6)} x2={x(2025.4)} y1={y(s.lateAvg)} y2={y(s.lateAvg)} stroke={c} strokeWidth="2.5" opacity=".55" />}
            {f && <line x1={x(y0)} x2={x(y1)} y1={y(f(y0))} y2={y(f(y1))} stroke={c} strokeWidth="1.5" strokeDasharray="6 5" />}
            {s.onsetByYear.map((o) => o.doy !== null
              ? <circle key={o.year} cx={x(o.year)} cy={y(o.doy)} r="5" fill={c} stroke="var(--card)" strokeWidth="1.5"><title>{`${o.year} · ${t(s.name)}: ${date(o.doy)}`}</title></circle>
              : <g key={o.year}><title>{`${o.year} · ${t(s.name)}: ${t({ en: "did not start", am: "አልጀመረም" })}`}</title>
                  <text x={x(o.year)} y={H - pad.b - 4 - si * 14} textAnchor="middle" fontSize="15" fontWeight="700" fill={c}>×</text></g>)}
          </g>
        );
      })}
    </svg>
  );
}

/** Season rain by year: one slim bar per year per season. */
export function SeasonRainChart({ seasons }: { seasons: SeasonSummary[] }) {
  const { t } = useLang();
  const W = 720, H = 200, pad = { l: 46, r: 10, t: 10, b: 26 };
  const years = seasons[0]?.rainByYear.map((r) => r.year) ?? [];
  const max = Math.max(1, ...seasons.flatMap((s) => s.rainByYear.map((r) => r.mm)));
  const bw = (W - pad.l - pad.r) / years.length;
  const sub = bw / (seasons.length + 0.6);
  const y = (mm: number) => H - pad.b - (mm / max) * (H - pad.t - pad.b);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img"
      aria-label={seasons.map((s) => `${t(s.name)}: ${t({ en: "average", am: "አማካይ" })} ${Math.round(s.rainByYear.reduce((a, r) => a + r.mm, 0) / Math.max(1, s.rainByYear.length))} mm`).join("; ")}>
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line x1={pad.l} x2={W - pad.r} y1={y(max * f)} y2={y(max * f)} stroke="var(--line)" strokeDasharray={f ? "2 4" : undefined} />
          <text x={pad.l - 6} y={y(max * f) + 4} textAnchor="end" fontSize="11" fill="var(--ink-2)">{fmt(max * f)}</text>
        </g>
      ))}
      {years.map((yr, i) => (
        <g key={yr}>
          {seasons.map((s, si) => {
            const mm = s.rainByYear[i]?.mm ?? 0;
            return <rect key={si} x={pad.l + i * bw + sub * 0.3 + si * sub} y={y(mm)} width={sub * 0.92} height={H - pad.b - y(mm)} rx="1.5" fill={SEASON_COLORS[si % 3]}>
              <title>{`${yr} · ${t(s.name)}: ${mm} mm`}</title></rect>;
          })}
          {(yr % 5 === 0) && <text x={pad.l + i * bw + bw / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--ink-2)">{yr}</text>}
        </g>
      ))}
    </svg>
  );
}

export function SeasonKey({ seasons }: { seasons: SeasonSummary[] }) {
  const { t, date } = useLang();
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 small">
      {seasons.map((s, i) => (
        <li key={i} className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: SEASON_COLORS[i % 3] }} aria-hidden />
          <b>{t(s.name)}</b> <span className="muted">{date(s.window[0])} – {date(s.window[1])}</span>
        </li>
      ))}
    </ul>
  );
}

/** Low–mid–high on a number line: shows a yearly count as a range, not one number. */
export function RangeLine({ range, max, unit }: { range: Range; max: number; unit: string }) {
  const p = (v: number) => `${Math.min(100, (v / Math.max(1, max)) * 100)}%`;
  return (
    <div className="relative mt-3 h-6" aria-hidden>
      <div className="absolute inset-x-0 top-[11px] h-[2px] rounded" style={{ background: "var(--line)" }} />
      <div className="absolute top-[7px] h-[10px] rounded-full" style={{ left: p(range.low), width: `calc(${p(range.high)} - ${p(range.low)} + 4px)`, background: "color-mix(in oklab, var(--gold) 35%, transparent)" }} />
      <div className="absolute top-[3px] h-[18px] w-[3px] -translate-x-1/2 rounded" style={{ left: p(range.mid), background: "var(--gold-ink)" }} />
      <span className="absolute -bottom-3 text-[10.5px] faint -translate-x-1/2 num" style={{ left: p(range.low) }}>{range.low}</span>
      <span className="absolute -bottom-3 text-[10.5px] faint -translate-x-1/2 num" style={{ left: p(range.high) }}>{range.high}{unit}</span>
    </div>
  );
}

export type CalendarRow = { label: string; cropId: string; startDoy: number; days: number };

/** Field calendar: 12 months, monthly rain bars on top, MODIS greenness curve, crop occupancy rows; empty = bare. */
export function FieldCalendar({ rows, monthlyRain, green }: { rows: CalendarRow[]; monthlyRain: number[]; green?: (number | null)[] }) {
  const { t } = useLang();
  const W = 760, labelW = 118, rowH = 30, gap = 8, rainH = 64, greenH = green ? 54 : 0;
  const top = rainH + greenH + 26;
  const H = top + rows.length * (rowH + gap) + 4;
  const xd = (doy: number) => labelW + (doy / 365) * (W - labelW);
  const maxR = Math.max(1, ...monthlyRain);
  const gv = (green ?? []).filter((v): v is number => v !== null);
  const gMin = gv.length ? Math.min(...gv) : 0, gMax = gv.length ? Math.max(...gv) : 1;
  const gPath = green && gv.length > 3 ? green.map((v, i) => (v === null ? null : [xd((i * 16 + 8) % 365), rainH + 10 + greenH - 8 - ((v - gMin) / Math.max(0.01, gMax - gMin)) * (greenH - 16)])).filter((p): p is number[] => !!p).map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("") : null;
  const segs = (r: CalendarRow) => {
    const s = ((Math.round(r.startDoy) % 365) + 365) % 365, e = s + Math.min(364, r.days);
    return e <= 365 ? [[s, e]] : [[s, 365], [0, e - 365]];
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img"
      aria-label={`${t({ en: "Field calendar", am: "የማሳ ቀን መቁጠሪያ" })}: ${rows.map((r) => `${r.label} ${t(cropName(r.cropId))}`).join(", ")}`}>
      {monthlyRain.map((mm, m) => {
        const x0 = xd(m * 30.42), w = (W - labelW) / 12;
        const h = (mm / maxR) * (rainH - 14);
        return (
          <g key={m}>
            <rect x={x0 + w * 0.18} y={rainH - h} width={w * 0.64} height={h} rx="2" fill="var(--rain)" opacity=".75"><title>{`${t(MONTHS[m])}: ${mm} mm`}</title></rect>
            {mm >= maxR * 0.35 && <text x={x0 + w / 2} y={rainH - h - 3} textAnchor="middle" fontSize="10" fill="var(--ink-2)">{mm}</text>}
          </g>
        );
      })}
      <text x={0} y={rainH - 4} fontSize="11.5" fill="var(--ink-2)">{t({ en: "Rain, mm", am: "ዝናብ፣ ሚ.ሜ" })}</text>
      {gPath && <>
        <text x={0} y={rainH + 10 + greenH / 2 + 4} fontSize="11.5" fill="var(--ink-2)">{t({ en: "Greenness", am: "ልምላሜ" })}</text>
        <path d={gPath} fill="none" stroke="var(--legume)" strokeWidth="2.2" strokeLinejoin="round" />
      </>}
      {MONTHS.map((m, i) => (
        <g key={i}>
          <line x1={xd(i * 30.42)} x2={xd(i * 30.42)} y1={rainH + greenH + 12} y2={H} stroke="var(--line)" />
          <text x={xd(i * 30.42 + 15)} y={rainH + greenH + 22} textAnchor="middle" fontSize="11" fill="var(--ink-2)">{t(m)}</text>
        </g>
      ))}
      {rows.map((r, i) => {
        const y = top + i * (rowH + gap);
        return (
          <g key={i}>
            <text x={0} y={y + rowH / 2 + 4} fontSize="12" fill="var(--ink)">{r.label}</text>
            <rect x={labelW} y={y} width={W - labelW} height={rowH} rx="6" fill="var(--bare)" />
            {segs(r).map(([a, b], k) => (
              <g key={k}>
                <rect x={xd(a)} y={y} width={Math.max(2, xd(b) - xd(a))} height={rowH} rx="6" fill={cropColor(r.cropId)}><title>{`${t(cropName(r.cropId))}: ${r.days} ${t({ en: "days", am: "ቀናት" })}`}</title></rect>
                {k === 0 && xd(b) - xd(a) > 60 && <text x={xd(a) + 9} y={y + rowH / 2 + 4} fontSize="12" fontWeight="600" fill="#fff">{t(cropName(r.cropId))}</text>}
              </g>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

/** Trade-offs on three parallel axes — food, soil health, safety (inverse of risk) — with each strategy's low–high whiskers. */
export function TradeoffChart({ strategies }: { strategies: Strategy[] }) {
  const { t } = useLang();
  const axes: { key: "food" | "soil" | "reliability"; label: L }[] = [
    { key: "food", label: { en: "Food", am: "ምግብ" } },
    { key: "soil", label: { en: "Soil health", am: "የአፈር ጤና" } },
    { key: "reliability", label: { en: "Safety in bad years", am: "በመጥፎ ዓመት ደህንነት" } },
  ];
  const W = 520, H = 260, pad = { l: 40, r: 40, t: 34, b: 30 };
  const ax = (i: number) => pad.l + (i / (axes.length - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / 100) * (H - pad.t - pad.b);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img"
      aria-label={strategies.map((s) => `${t(s.title)}: ${axes.map((a) => `${t(a.label)} ${s.scores[a.key]}`).join(", ")}`).join(". ")}>
      {[0, 50, 100].map((v) => <line key={v} x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeDasharray="2 5" />)}
      {axes.map((a, i) => (
        <g key={a.key}>
          <line x1={ax(i)} x2={ax(i)} y1={y(100)} y2={y(0)} stroke="var(--line-2)" />
          <text x={ax(i)} y={pad.t - 14} textAnchor={i === 0 ? "start" : i === axes.length - 1 ? "end" : "middle"} fontSize="13" fontWeight="600" fill="var(--ink)">{t(a.label)}</text>
          <text x={ax(i) + (i === axes.length - 1 ? 6 : -6)} y={y(0) + 4} textAnchor={i === axes.length - 1 ? "start" : "end"} fontSize="10" fill="var(--ink-3)">0</text>
          <text x={ax(i) + (i === axes.length - 1 ? 6 : -6)} y={y(100) + 4} textAnchor={i === axes.length - 1 ? "start" : "end"} fontSize="10" fill="var(--ink-3)">100</text>
        </g>
      ))}
      {strategies.map((s, si) => {
        const c = SERIES[s.id];
        const off = (si - 1) * 7;
        return (
          <g key={s.id}>
            <path d={axes.map((a, i) => `${i ? "L" : "M"}${ax(i) + off},${y(s.scores[a.key])}`).join("")} fill="none" stroke={c.color} strokeWidth={s.id === "current" ? 2 : 3} strokeDasharray={c.dash} strokeLinejoin="round" />
            {axes.map((a, i) => {
              const r = s.ranges[a.key];
              return (
                <g key={a.key}>
                  {r && <line x1={ax(i) + off} x2={ax(i) + off} y1={y(r.low)} y2={y(r.high)} stroke={c.color} strokeWidth="5" strokeLinecap="round" opacity=".3" />}
                  <circle cx={ax(i) + off} cy={y(s.scores[a.key])} r="5.5" fill="var(--card)" stroke={c.color} strokeWidth="2.5" />
                </g>
              );
            })}
            <text x={ax(axes.length - 1) + off + 12} y={y(s.scores.reliability) + 4} fontSize="12" fontWeight="700" fill={c.color}>{t(c.label)}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** SI model: actual vs predicted greenness, 1:1 line, this place highlighted. */
export function ModelScatter({ model }: { model: NonNullable<SIModel> }) {
  const { t } = useLang();
  const W = 420, H = 320, pad = { l: 46, r: 14, t: 14, b: 40 };
  const vals = model.points.flatMap((p) => [p.actual, p.predicted]);
  const lo = Math.floor(Math.min(...vals) * 20) / 20, hi = Math.ceil(Math.max(...vals) * 20) / 20;
  const x = (v: number) => pad.l + ((v - lo) / (hi - lo || 1)) * (W - pad.l - pad.r);
  const y = (v: number) => H - pad.b - ((v - lo) / (hi - lo || 1)) * (H - pad.t - pad.b);
  const ticks = [lo, (lo + hi) / 2, hi];
  const local = model.points.filter((p) => p.local);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img"
      aria-label={`${t({ en: "Actual versus predicted", am: "ትክክለኛ ከተገመተ ጋር" })}: r² ${model.r2.toFixed(2)}, n ${model.n}. ${local.length} ${t({ en: "points from this place highlighted", am: "የዚህ ቦታ ነጥቦች ጎልተዋል" })}.`}>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeDasharray="2 4" />
          <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--ink-2)">{v.toFixed(2)}</text>
          <text x={x(v)} y={H - pad.b + 16} textAnchor="middle" fontSize="11" fill="var(--ink-2)">{v.toFixed(2)}</text>
        </g>
      ))}
      <line x1={x(lo)} y1={y(lo)} x2={x(hi)} y2={y(hi)} stroke="var(--ink-3)" strokeDasharray="5 4" />
      <text x={x(hi) - 4} y={y(hi) + 14} textAnchor="end" fontSize="10.5" fill="var(--ink-3)">{t({ en: "perfect prediction", am: "ፍጹም ግምት" })}</text>
      {model.points.filter((p) => !p.local).map((p, i) => <circle key={i} cx={x(p.predicted)} cy={y(p.actual)} r="3.6" fill="var(--ink-3)" opacity=".38"><title>{`${p.label}: ${p.actual.toFixed(2)} / ${p.predicted.toFixed(2)}`}</title></circle>)}
      {local.map((p, i) => (
        <g key={i}>
          <circle cx={x(p.predicted)} cy={y(p.actual)} r="6.5" fill="var(--gold)" stroke="var(--card)" strokeWidth="2"><title>{`${p.label}: ${p.actual.toFixed(2)} / ${p.predicted.toFixed(2)}`}</title></circle>
        </g>
      ))}
      <text x={(W + pad.l) / 2} y={H - 6} textAnchor="middle" fontSize="11.5" fill="var(--ink)">{t({ en: "Predicted greenness", am: "የተገመተ ልምላሜ" })}</text>
      <text transform={`translate(12 ${(H - pad.b) / 2}) rotate(-90)`} textAnchor="middle" fontSize="11.5" fill="var(--ink)">{t({ en: "Measured by satellite", am: "በሳተላይት የተለካ" })}</text>
    </svg>
  );
}

/** Standardised driver weights, centred at zero: right = more greenness, left = less. */
export function DriverBars({ drivers }: { drivers: NonNullable<SIModel>["drivers"] }) {
  const { t } = useLang();
  const max = Math.max(0.01, ...drivers.map((d) => Math.abs(d.weight)));
  return (
    <ul className="space-y-3" aria-label={t({ en: "What drives greenness", am: "ልምላሜን የሚወስኑ" })}>
      {drivers.map((d, i) => {
        const w = (Math.abs(d.weight) / max) * 50;
        const pos = d.weight >= 0;
        return (
          <li key={i}>
            <div className="flex items-baseline justify-between small"><span>{t(d.label)}</span>
              <span className="num font-semibold" style={{ color: pos ? "var(--good)" : "var(--failed)" }}>{pos ? "+" : "−"}{Math.abs(d.weight).toFixed(2)}</span></div>
            <div className="relative mt-1 h-2.5 rounded-full" style={{ background: "var(--card-2)" }} aria-hidden>
              <div className="absolute top-0 bottom-0 w-px left-1/2" style={{ background: "var(--line-2)" }} />
              <div className="absolute top-0 bottom-0 rounded-full" style={{ [pos ? "left" : "right"]: "50%", width: `${w}%`, background: pos ? "var(--good)" : "var(--failed)" }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Yearly peak greenness, small bars; below-average years marked. */
export function GreenPeaks({ peaks }: { peaks: { year: number; peak: number | null }[] }) {
  const { t } = useLang();
  const v = peaks.filter((p): p is { year: number; peak: number } => p.peak !== null);
  if (v.length < 3) return null;
  const avg = v.reduce((a, p) => a + p.peak, 0) / v.length;
  const lo = Math.min(...v.map((p) => p.peak)) * 0.9, hi = Math.max(...v.map((p) => p.peak));
  const W = 520, H = 120, bw = W / v.length;
  const y = (n: number) => H - 18 - ((n - lo) / (hi - lo || 1)) * (H - 30);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img"
      aria-label={`${t({ en: "Peak greenness per year; average", am: "በዓመት ከፍተኛ ልምላሜ፤ አማካይ" })} ${avg.toFixed(2)}`}>
      <line x1="0" x2={W} y1={y(avg)} y2={y(avg)} stroke="var(--ink-3)" strokeDasharray="3 4" />
      {v.map((p, i) => {
        const weak = p.peak < avg * 0.93;
        return (
          <g key={p.year}>
            <rect x={i * bw + bw * 0.18} y={y(p.peak)} width={bw * 0.64} height={H - 18 - y(p.peak)} rx="2" fill={weak ? "var(--weak)" : "var(--legume)"}><title>{`${p.year}: NDVI ${p.peak.toFixed(2)}`}</title></rect>
            {(i === 0 || i === v.length - 1 || p.year % 5 === 0) && <text x={i * bw + bw / 2} y={H - 4} textAnchor="middle" fontSize="10.5" fill="var(--ink-2)">{p.year}</text>}
          </g>
        );
      })}
    </svg>
  );
}
