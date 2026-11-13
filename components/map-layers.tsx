"use client";
// Map layers that colour the showcase farms by a climate metric, and their legend.
import type { Place, PlaceMetrics } from "@/lib/contracts";
import type { L } from "@/lib/i18n";
import { useLang } from "./lang";

export type LayerId = "none" | "shift" | "fail" | "frost" | "rain" | "erosion";

type Scale = { kind: "seq" | "div" | "cat"; get: (m: PlaceMetrics) => number | null; domain: [number, number]; unit: L; ends: [L, L]; label: L; fmt: (v: number) => string };
export const LAYERS: Record<Exclude<LayerId, "none">, Scale> = {
  shift: { kind: "div", get: (m) => m.seasonShiftDays, domain: [-15, 15], unit: { en: "days", am: "ቀን" }, label: { en: "Season start shift", am: "የወቅት መጀመሪያ ለውጥ" },
    ends: [{ en: "earlier", am: "ቀድሞ" }, { en: "later", am: "ዘግይቶ" }], fmt: (v) => `${v > 0 ? "+" : ""}${Math.round(v)}` },
  fail: { kind: "seq", get: (m) => m.failRate * 100, domain: [0, 60], unit: { en: "% of years", am: "% ዓመታት" }, label: { en: "Failed seasons", am: "የወደቁ ወቅቶች" },
    ends: [{ en: "rare", am: "አልፎ አልፎ" }, { en: "often", am: "ብዙ ጊዜ" }], fmt: (v) => `${Math.round(v)}%` },
  frost: { kind: "seq", get: (m) => m.frostNights, domain: [0, 150], unit: { en: "nights a year", am: "ሌሊቶች በዓመት" }, label: { en: "Frost nights", am: "የውርጭ ሌሊቶች" },
    ends: [{ en: "none", am: "የለም" }, { en: "many", am: "ብዙ" }], fmt: (v) => `${Math.round(v)}` },
  rain: { kind: "div", get: (m) => -m.rainTrendPctPerDecade, domain: [-12, 12], unit: { en: "% per decade", am: "% በአሥር ዓመት" }, label: { en: "Season rain trend", am: "የወቅት ዝናብ አዝማሚያ" },
    ends: [{ en: "wetter", am: "እርጥብ" }, { en: "drier", am: "ደረቅ" }], fmt: (v) => `${v > 0 ? "−" : "+"}${Math.abs(v).toFixed(1)}` },
  erosion: { kind: "cat", get: (m) => m.erosion, domain: [0, 2], unit: { en: "", am: "" }, label: { en: "Erosion risk", am: "የመሸርሸር አደጋ" },
    ends: [{ en: "low", am: "ዝቅተኛ" }, { en: "high", am: "ከፍተኛ" }], fmt: (v) => ["low", "medium", "high"][Math.round(v)] ?? "" },
};

// Colour-blind-safe ramps: blue ↔ sand ↔ vermilion (diverging), sand → ochre → oxblood (sequential).
const DIV = ["#2a6a88", "#7fa9bd", "#e9dfc6", "#dd8c5f", "#b5432c"];
const SEQ = ["#f1e4bd", "#e2b55e", "#c47a25", "#9a4a1f", "#5e2416"];
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const ramp = (stops: string[], f: number) => {
  const p = Math.max(0, Math.min(1, f)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(p)), k = p - i;
  const a = hex(stops[i]), b = hex(stops[i + 1]);
  return `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * k)).join(",")})`;
};
export function layerColor(layer: LayerId, m?: PlaceMetrics): string | null {
  if (layer === "none" || !m) return null;
  const s = LAYERS[layer], v = s.get(m);
  if (v === null || Number.isNaN(v)) return null;
  const f = (v - s.domain[0]) / (s.domain[1] - s.domain[0]);
  return ramp(s.kind === "div" ? DIV : SEQ, s.kind === "cat" ? [0.1, 0.5, 0.9][Math.round(v)] ?? f : f);
}

export function LayerLegend({ layer }: { layer: LayerId }) {
  const { t } = useLang();
  if (layer === "none") return null;
  const s = LAYERS[layer];
  const stops = s.kind === "div" ? DIV : SEQ;
  return (
    <div className="min-w-[220px]" role="img" aria-label={`${t(s.label)}: ${t(s.ends[0])} ${s.fmt(s.domain[0])} – ${t(s.ends[1])} ${s.fmt(s.domain[1])} ${t(s.unit)}`}>
      <div className="small font-semibold">{t(s.label)} {t(s.unit) && <span className="faint font-normal">({t(s.unit)})</span>}</div>
      <div className="mt-1.5 h-2.5 rounded-full" style={{ background: s.kind === "cat" ? `linear-gradient(90deg, ${ramp(SEQ, .1)} 0 33%, ${ramp(SEQ, .5)} 33% 66%, ${ramp(SEQ, .9)} 66%)` : `linear-gradient(90deg, ${stops.join(",")})` }} />
      <div className="mt-1 flex justify-between text-[11.5px] muted num">
        <span>{s.kind === "cat" ? t(s.ends[0]) : `${s.fmt(s.domain[0])} ${t(s.ends[0])}`}</span>
        <span>{s.kind === "cat" ? t(s.ends[1]) : `${s.fmt(s.domain[1])} ${t(s.ends[1])}`}</span>
      </div>
    </div>
  );
}
