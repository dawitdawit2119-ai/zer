"use client";
import { createContext, useContext } from "react";
import { type Lang, type L, tr, dateLabel } from "@/lib/i18n";

type Ctx = { lang: Lang; t: (l: L) => string; date: (doy: number) => string };
const LangCtx = createContext<Ctx>({ lang: "en", t: (l) => l.en, date: (d) => dateLabel("en", d) });

export function LangProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <LangCtx.Provider value={{ lang, t: (l) => tr(lang, l), date: (d) => dateLabel(lang, d) }}>{children}</LangCtx.Provider>;
}

/** `const { t, lang, date } = useLang()` — t({ en, am }) picks the language; date(doy) is Ethiopian in Amharic. */
export const useLang = () => useContext(LangCtx);

/** Numbers stay in Western digits in both languages (that is what Ethiopian schools and phones use). */
export const fmt = (n: number, digits = 0) => n.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });
