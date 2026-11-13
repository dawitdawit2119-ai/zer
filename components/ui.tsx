"use client";
import type { L } from "@/lib/i18n";
import type { Outcome, Range } from "@/lib/contracts";
import { useLang } from "./lang";
import { CROP, cropName } from "./data-source";

/** Section heading for a step: serif title + one plain sentence that says what the screen answers. */
export function StepHead({ title, lede, children }: { title: L; lede?: L; children?: React.ReactNode }) {
  const { t } = useLang();
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 pb-2">
      <div className="min-w-0 max-w-3xl">
        <h2 className="display t-h2">{t(title)}</h2>
        {lede && <p className="mt-2 muted measure text-[16px]">{t(lede)}</p>}
      </div>
      {children}
    </header>
  );
}

export function Panel({ title, note, children, className = "", quiet, id }: {
  title?: L; note?: L; children: React.ReactNode; className?: string; quiet?: boolean; id?: string;
}) {
  const { t } = useLang();
  return (
    <section id={id} className={`${quiet ? "panel-quiet" : "panel"} ${className}`} aria-label={title ? t(title) : undefined}>
      {title && <h3 className="display t-h3 mb-1">{t(title)}</h3>}
      {note && <p className="small muted mb-4 measure">{t(note)}</p>}
      {!note && title && <div className="mb-3" />}
      {children}
    </section>
  );
}

/** Accessible single-choice group (role=radiogroup with arrow-key support). */
export function Segmented<T extends string>({ value, onChange, options, label }: {
  value: T; onChange: (v: T) => void; options: { id: T; label: React.ReactNode; hint?: string }[]; label: string;
}) {
  const idx = options.findIndex((o) => o.id === value);
  return (
    <div className="seg" role="radiogroup" aria-label={label}
      onKeyDown={(e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        e.preventDefault();
        const n = (idx + (e.key === "ArrowRight" ? 1 : -1) + options.length) % options.length;
        onChange(options[n].id);
        (e.currentTarget.children[n] as HTMLElement | undefined)?.focus();
      }}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={o.id === value} tabIndex={o.id === value ? 0 : -1}
          title={o.hint} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 rounded-xl px-1 py-2 text-left min-h-[44px]">
      <span>
        <span className="block font-semibold">{label}</span>
        {hint && <span className="block small muted">{hint}</span>}
      </span>
      <span aria-hidden className="relative h-7 w-12 flex-none rounded-full border transition-colors"
        style={{ background: checked ? "var(--forest)" : "var(--card-2)", borderColor: checked ? "var(--forest)" : "var(--line-2)" }}>
        <span className="absolute top-[3px] h-5 w-5 rounded-full shadow transition-all"
          style={{ left: checked ? 24 : 3, background: checked ? "var(--on-forest)" : "var(--ink-3)" }} />
      </span>
    </button>
  );
}

/** Range slider with a filled track (via --fill) and a value read-out. */
export function Slider({ label, value, min, max, step, onChange, display, hint }: {
  label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; display: string; hint?: string;
}) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <label className="block">
      <span className="flex items-baseline justify-between gap-3">
        <span className="font-semibold">{label}</span>
        <span className="num display text-[19px]">{display}</span>
      </span>
      <input type="range" className="slider" min={min} max={max} step={step} value={value}
        style={{ ["--fill" as string]: `${fill}%` }} aria-valuetext={display}
        onChange={(e) => onChange(Number(e.target.value))} />
      {hint && <span className="block small faint -mt-1">{hint}</span>}
    </label>
  );
}

export const cropColor = (id: string) => {
  const c = CROP[id];
  if (!c) return "var(--ink-3)";
  if (c.fixesNitrogen) return "var(--legume)";
  return ["oilseed", "tuber", "forage"].includes(c.kind ?? "") || ["oilseed", "root", "potato", "cassava"].includes(c.family) ? "var(--other-crop)" : "var(--cereal)";
};

export function CropChip({ id, warn }: { id: string; warn?: boolean }) {
  const { t } = useLang();
  return (
    <span className="chip">
      <span className="chip-dot" style={{ background: cropColor(id) }} aria-hidden />
      {t(cropName(id))}
      {warn && <span aria-label="unsuitable" className="text-[var(--failed)]">!</span>}
    </span>
  );
}

/** Rotation as chips joined by thin connectors, with a loop mark that says "repeats". */
export function RotationChips({ rotation, size = "md" }: { rotation: string[]; size?: "sm" | "md" }) {
  const { t } = useLang();
  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${size === "sm" ? "text-[12.5px]" : ""}`}
      aria-label={`${rotation.map((r) => t(cropName(r))).join(", ")} — ${t({ en: "repeats", am: "ይደገማል" })}`}>
      {rotation.map((id, i) => (
        <span key={i} className="inline-flex items-center gap-1.5">
          <CropChip id={id} />
          {i < rotation.length - 1 && <span aria-hidden className="h-px w-3" style={{ background: "var(--line-2)" }} />}
        </span>
      ))}
      <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="1.8" strokeLinecap="round">
        <path d="M20 12a8 8 0 1 1-2.3-5.6" /><path d="M20 4v4h-4" />
      </svg>
    </span>
  );
}

/** good / weak / failed: glyph + colour + pattern, never colour alone. */
export const OUTCOME: Record<Outcome, { glyph: string; cls: string; label: L }> = {
  good: { glyph: "✓", cls: "st-good", label: { en: "Good season", am: "ጥሩ ወቅት" } },
  weak: { glyph: "~", cls: "st-weak", label: { en: "Weak season", am: "ደካማ ወቅት" } },
  failed: { glyph: "×", cls: "st-failed", label: { en: "Failed", am: "ወድቋል" } },
};

export function OutcomeKey() {
  const { t } = useLang();
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 small" aria-label={t({ en: "Legend", am: "መፍቻ" })}>
      {(Object.keys(OUTCOME) as Outcome[]).map((k) => (
        <li key={k} className="flex items-center gap-2">
          <span className={`${OUTCOME[k].cls} grid h-5 w-5 place-items-center rounded-[5px] text-[11px] font-bold`} aria-hidden>{OUTCOME[k].glyph}</span>
          {t(OUTCOME[k].label)}
        </li>
      ))}
    </ul>
  );
}

/** A score drawn as an uncertainty range: low–high band, mid tick, value. */
export function RangeBar({ label, value, range, tone = "var(--forest)" }: { label: string; value: number; range?: Range; tone?: string }) {
  const { t } = useLang();
  const r = range ?? { low: value, mid: value, high: value };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
      <span className="small truncate">{label}</span>
      <span className="num small font-semibold" aria-hidden>{value}</span>
      <div className="relative col-span-2 h-[10px]" role="img"
        aria-label={`${label}: ${value} ${t({ en: "of 100; bad years", am: "ከ100፤ በመጥፎ ዓመት" })} ${r.low}, ${t({ en: "good years", am: "በጥሩ ዓመት" })} ${r.high}`}>
        <div className="absolute inset-x-0 top-[4px] h-[2px] rounded" style={{ background: "var(--line)" }} />
        <div className="absolute top-[1px] h-[8px] rounded-full" style={{ left: `${r.low}%`, width: `${Math.max(1.5, r.high - r.low)}%`, background: `color-mix(in oklab, ${tone} 28%, transparent)` }} />
        <div className="absolute top-0 h-[10px] w-[3px] -translate-x-1/2 rounded-full" style={{ left: `${value}%`, background: tone }} />
      </div>
    </div>
  );
}

export function ConfidenceBadge({ level }: { level: "high" | "medium" | "low" }) {
  const { t } = useLang();
  const L: Record<typeof level, L> = { high: { en: "High confidence", am: "ከፍተኛ እምነት" }, medium: { en: "Medium confidence", am: "መካከለኛ እምነት" }, low: { en: "Low confidence", am: "ዝቅተኛ እምነት" } };
  const bars = level === "high" ? 3 : level === "medium" ? 2 : 1;
  return (
    <span className="inline-flex items-center gap-2 rounded-full border px-2.5 py-1 small font-semibold" style={{ borderColor: "var(--line-2)" }}>
      <span aria-hidden className="flex items-end gap-[2px]">
        {[1, 2, 3].map((b) => <span key={b} className="w-[3px] rounded-sm" style={{ height: 4 + b * 3, background: b <= bars ? "var(--gold)" : "var(--line-2)" }} />)}
      </span>
      {t(L[level])}
    </span>
  );
}

export function Icon({ name, size = 18 }: { name: "globe" | "pin" | "plus" | "minus" | "home" | "sun" | "moon" | "layers" | "satellite" | "speaker" | "send" | "stop" | "check" | "offline" | "contrast" | "arrow"; size?: number }) {
  const p: Record<string, React.ReactNode> = {
    globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" /></>,
    pin: <><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
    plus: <path d="M12 5v14M5 12h14" />,
    minus: <path d="M5 12h14" />,
    home: <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
    moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
    layers: <><path d="M12 3l9 5-9 5-9-5z" /><path d="M3 13l9 5 9-5" /></>,
    satellite: <><path d="M5 19l3-3M9 9l6 6M13 5l6 6-4 4-6-6z" /><path d="M3 14a7 7 0 0 0 7 7" /></>,
    speaker: <><path d="M4 9v6h4l5 4V5L8 9z" /><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" /></>,
    send: <path d="M4 12l16-8-6 16-3-7z" />,
    stop: <rect x="6" y="6" width="12" height="12" rx="2" />,
    check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
    contrast: <><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor" /></>,
    arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
    offline: <><path d="M2 8.5a15 15 0 0 1 20 0M5.5 12a10 10 0 0 1 13 0M9 15.5a5 5 0 0 1 6 0" /><path d="M3 3l18 18" /></>,
  };
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{p[name]}</svg>
  );
}
