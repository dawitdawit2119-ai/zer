// Turns what the app computed into a compact fact sheet for the "Ask Zer" AI.
// The AI may only use these numbers, so everything it says traces back here.
import type { YearStats, SoilType, Scenario } from "./climate.ts";
import type { Scored, Priorities, FieldSlope } from "./rotation.ts";
import type { Explanation } from "./explain.ts";
import type { Site } from "./sites.ts";
import { CROP } from "./crops.ts";
import { doyLabel } from "./i18n.ts";

export type Terrain = { elevation: number | null; medianSlopePct: number; flat: number; gentle: number; moderate: number; steep: number; verySteep: number };
export type Greenness = { curve: (number | null)[]; peaks: { year: number; peak: number | null }[] };

const mean = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

export function buildFacts(a: {
  site: Site; soil: SoilType; slope: FieldSlope; pri: Priorities; scenario: Scenario; elevation: number;
  rainSource: string; years: YearStats[]; result: { current: Scored; options: Scored[] }; explanations: Explanation[];
  terrain?: Terrain; green?: Greenness;
}): string {
  const { years } = a;
  const early = years.filter((y) => y.year <= 2010), late = years.filter((y) => y.year >= 2016);
  const on = (ys: YearStats[], k: "belgOnset" | "kiremtOnset") => { const m = mean(ys.map((y) => y[k])); return m === null ? "none" : doyLabel(m); };
  const fails = (ys: YearStats[]) => ys.filter((y) => y.belgOnset === null).length;
  const lines: string[] = [];
  lines.push(`AREA: ${a.site.name.en} (${a.site.town.en}), ${a.site.region.en} region, Ethiopia. Elevation ${a.elevation} m.`);
  lines.push(`SOIL: ${a.soil}. FIELD SLOPE (farmer's choice): ${a.slope}.`);
  lines.push(`PRIORITIES (0-3): food ${a.pri.food}, income ${a.pri.income}, soil ${a.pri.soil}, water saving ${a.pri.water}, fertilizer cost ${a.pri.cost}, animal feed ${a.pri.forage}.`);
  if (a.scenario.rainFactor !== 1 || a.scenario.tempDelta !== 0)
    lines.push(`WHAT-IF SCENARIO ACTIVE: rain ${Math.round((a.scenario.rainFactor - 1) * 100)}%, temperature +${a.scenario.tempDelta} °C applied to every day.`);
  lines.push(`DATA: rain = ${a.rainSource}; temperature = NASA POWER; 2001-2025 daily.`);
  lines.push(`BELG (Feb-May) start: avg ${on(early, "belgOnset")} in 2001-2010 vs ${on(late, "belgOnset")} in 2016-2025; Belg failed to start in ${fails(early)}/10 and ${fails(late)}/10 years. Avg Belg rain ${Math.round(mean(years.map((y) => y.belgRain)) ?? 0)} mm.`);
  lines.push(`KIREMT (Jun-Sep) start: avg ${on(early, "kiremtOnset")} in 2001-2010 vs ${on(late, "kiremtOnset")} in 2016-2025. Avg Kiremt rain ${Math.round(mean(years.map((y) => y.kiremtRain)) ?? 0)} mm.`);
  lines.push(`PER YEAR AVERAGE: frost nights (<=2 °C) ${Math.round(mean(years.map((y) => y.frostNights)) ?? 0)}, hot days (>=30 °C) ${Math.round(mean(years.map((y) => y.hotDays)) ?? 0)}, heavy-rain days (>=20 mm) ${Math.round(mean(years.map((y) => y.heavyRainDays)) ?? 0)}, growing season ${Math.round(mean(years.map((y) => y.mainSeasonDays)) ?? 0)} days.`);
  if (a.terrain)
    lines.push(`TERRAIN (NASA SRTM, ~5 km around): median slope ${a.terrain.medianSlopePct}%; land share flat ${a.terrain.flat}%, gentle ${a.terrain.gentle}%, moderate ${a.terrain.moderate}%, steep ${a.terrain.steep}%, very steep ${a.terrain.verySteep}%.`);
  if (a.green) {
    const peaks = a.green.peaks.filter((p) => p.peak !== null).map((p) => `${p.year} ${p.peak!.toFixed(2)}`).join(", ");
    if (peaks) lines.push(`CROP GREENNESS (NASA MODIS NDVI, Aug-Oct peak per year): ${peaks}. Low peaks mean stressed crops.`);
  }
  const names = ["CURRENT ROTATION", "OPTION A", "OPTION B"];
  [a.result.current, ...a.result.options].forEach((s, i) => {
    const ex = a.explanations[i];
    lines.push(`\n${names[i]}: ${s.rotation.map((id) => CROP[id].name.en).join(" -> ")} (repeats). Overall fit ${s.overall}/100.`);
    lines.push(`  scores: survives climate ${s.scores.reliability}, soil ${s.scores.soil}, fertilizer saving ${s.scores.fertilizerSaving}, pest break ${s.scores.pestBreak}, water saving ${s.scores.waterUse}, food ${s.scores.food}, income ${s.scores.income}, feed ${s.scores.forage}, erosion protection ${s.scores.erosion}.`);
    if (ex) for (const [k, items] of Object.entries(ex)) if (items.length) lines.push(`  ${k}: ${items.map((x: { en: string }) => x.en).join(" | ")}`);
  });
  return lines.join("\n");
}
