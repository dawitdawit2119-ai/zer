export type Lang = "en" | "am";
export type L = { en: string; am: string };

export const tr = (lang: Lang, l: L) => l[lang];

/** Ethiopian month that mostly overlaps each Gregorian month (Jan → Tir …). */
export const MONTHS: L[] = [
  { en: "Jan", am: "ጥር" }, { en: "Feb", am: "የካቲት" }, { en: "Mar", am: "መጋቢት" },
  { en: "Apr", am: "ሚያዝያ" }, { en: "May", am: "ግንቦት" }, { en: "Jun", am: "ሰኔ" },
  { en: "Jul", am: "ሐምሌ" }, { en: "Aug", am: "ነሐሴ" }, { en: "Sep", am: "መስከረም" },
  { en: "Oct", am: "ጥቅምት" }, { en: "Nov", am: "ኅዳር" }, { en: "Dec", am: "ታኅሣሥ" },
];

const GREG_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Day of year → "Mar 27" (non-leap calendar; fine for averages). */
export function doyLabel(doy: number): string {
  const d = new Date(Date.UTC(2025, 0, Math.round(doy)));
  return `${GREG_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** Day of year → Ethiopian date "መጋቢት 18" (Meskerem 1 = Sep 11 in a common year). */
export function doyLabelEt(doy: number): string {
  const ET = ["መስከረም", "ጥቅምት", "ኅዳር", "ታኅሣሥ", "ጥር", "የካቲት", "መጋቢት", "ሚያዝያ", "ግንቦት", "ሰኔ", "ሐምሌ", "ነሐሴ", "ጳጉሜ"];
  const meskerem1 = 254; // Sep 11
  let k = Math.round(doy) - meskerem1;
  if (k < 0) k += 365;
  const m = Math.floor(k / 30);
  return `${ET[Math.min(m, 12)]} ${(k % 30) + 1}`;
}

export const dateLabel = (lang: Lang, doy: number) => (lang === "am" ? doyLabelEt(doy) : doyLabel(doy));
