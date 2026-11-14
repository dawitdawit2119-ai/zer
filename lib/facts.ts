// Turns the computed Analysis into a compact fact sheet for the "Ask Zer" AI.
// The AI may only use these numbers, so everything it says traces back here.
import type { Analysis, AnalysisInput } from "./contracts.ts";
import { CROP } from "./crops.ts";
import { doyLabel } from "./i18n.ts";

const day = (d: number | null) => (d === null ? "none" : doyLabel(((Math.round(d) - 1 + 365) % 365) + 1));
const name = (id: string) => CROP[id]?.name.en ?? id;

export function buildFacts(input: AnalysisInput, a: Omit<Analysis, "factsForAI">): string {
  const { place, data, soil, slope, water, priorities: pri, scenario } = input;
  const c = a.climate;
  const L: string[] = [];
  L.push(`PLACE: ${place.name.en} (${place.subtitle.en}), ${place.country}. Lat ${place.lat.toFixed(2)}, lon ${place.lon.toFixed(2)}, elevation ${Math.round(data.elevation)} m. ${place.showcase ? "Showcase place (precomputed NASA data)." : "Live point (NASA POWER data fetched for this point)."}`);
  L.push(`FARM: soil ${soil}; field slope ${slope}; water ${water}; cover crop ${input.coverCrop ? "on" : "off"}.`);
  L.push(`PRIORITIES (0-3): food ${pri.food}, income ${pri.income}, soil ${pri.soil}, water saving ${pri.water}, fertilizer cost ${pri.cost}, animal feed ${pri.forage}.`);
  if (scenario.rainFactor !== 1 || scenario.tempDelta !== 0)
    L.push(`WHAT-IF SCENARIO ACTIVE: rain ${Math.round((scenario.rainFactor - 1) * 100)}%, temperature ${scenario.tempDelta >= 0 ? "+" : ""}${scenario.tempDelta} °C applied to every day.`);
  L.push(`DATA: rain = ${data.rainSource}; temperature = ${data.tempSource || "NASA POWER"}; daily from ${data.start}.`);
  L.push(`WHAT LIMITS THE SEASON HERE: ${c.kind}.`);
  for (const s of c.seasons) {
    const fails = s.onsetByYear.filter((o) => o.doy === null).length;
    const rain = Math.round(s.rainByYear.reduce((t, r) => t + r.mm, 0) / Math.max(1, s.rainByYear.length));
    L.push(`SEASON ${s.name.en}: typical window ${day(s.window[0])}-${day(s.window[1])}; start avg ${day(s.earlyAvg)} in 2001-2010 vs ${day(s.lateAvg)} in 2016-2025; failed to start ${s.failedEarly} times in 2001-2010 and ${s.failedLate} in 2016-2025 (${fails} of ${s.onsetByYear.length} years overall); avg season rain ${rain} mm.`);
  }
  const p = c.perYear;
  L.push(`PER YEAR (10th/50th/90th percentile): frost nights (<=2 °C) ${p.frostNights.low}/${p.frostNights.mid}/${p.frostNights.high}; hot days (>=30 °C) ${p.hotDays.low}/${p.hotDays.mid}/${p.hotDays.high}; heavy-rain days (>=20 mm) ${p.heavyRainDays.low}/${p.heavyRainDays.mid}/${p.heavyRainDays.high}; growing-season days ${p.growingDays.low}/${p.growingDays.mid}/${p.growingDays.high}.`);
  for (const t of c.trends) L.push(`TREND ${t.label.en}: ${t.text.en}`);
  if (c.erosion) L.push(`EROSION RISK (NASA SRTM slope + heavy rain): ${c.erosion.text.en}`);
  if (c.satelliteVsModel) L.push(`SATELLITE vs MODEL RAIN: ${c.satelliteVsModel.rows.map((r) => `${r.label.en}: IMERG ${r.satellite}, POWER ${r.model}`).join("; ")}.`);
  if (data.green) {
    const peaks = data.green.peaks.filter((g) => g.peak !== null).map((g) => `${g.year} ${g.peak!.toFixed(2)}`).join(", ");
    if (peaks) L.push(`CROP GREENNESS (NASA MODIS NDVI, yearly peak): ${peaks}. Low peaks mean stressed crops.`);
  }
  const fit = a.crops.filter((x) => x.suitable).map((x) => `${x.name.en} (good ${x.goodYears}/${x.years})`);
  const unfit = a.crops.filter((x) => !x.suitable).map((x) => `${x.name.en}: ${x.why?.en ?? "unsuitable"}`);
  L.push(`CROPS THAT FIT: ${fit.join(", ") || "none"}.`);
  L.push(`CROPS THAT DO NOT FIT: ${unfit.join(" | ") || "none"}.`);
  const labels: Record<string, string> = { current: "CURRENT ROTATION", a: "OPTION A", b: "OPTION B" };
  for (const s of a.strategies) {
    L.push(`\n${labels[s.id]}: ${s.rotation.map(name).join(" -> ")} (repeats). Overall fit ${s.overall}/100. Confidence ${s.confidence.level}: ${s.confidence.reasons.map((r) => r.en).join(" ")}`);
    L.push(`  scores (0-100): ${Object.entries(s.scores).map(([k, v]) => `${k} ${v}`).join(", ")}.`);
    const rg = Object.entries(s.ranges).map(([k, r]) => `${k} ${r!.low}/${r!.mid}/${r!.high}`).join(", ");
    if (rg) L.push(`  ranges across years (10th/50th/90th): ${rg}.`);
    const rs = s.replaySummary;
    L.push(`  season replay ${s.replay[0]?.year ?? ""}-${s.replay[s.replay.length - 1]?.year ?? ""}: ${rs.good} good, ${rs.weak} weak, ${rs.failed} failed; longest run of weak/failed years ${rs.worstRun}.`);
    if (s.tradeoff.gains.length || s.tradeoff.costs.length)
      L.push(`  vs current: gains ${s.tradeoff.gains.map((g) => g.text.en).join(", ") || "none"}; costs ${s.tradeoff.costs.map((g) => g.text.en).join(", ") || "none"}.`);
    for (const [k, items] of Object.entries(s.explanation)) if (items.length) L.push(`  ${k}: ${items.map((x) => x.en).join(" | ")}`);
  }
  if (a.model) {
    const m = a.model, k = m.skill;
    const dir = (d: number) => (d > 0 ? "more → greener" : d < 0 ? "more → browner" : "mixed effect");
    L.push(`\nSI MODEL: ${m.name.en}. ${m.method.en} Predicts ${m.target.en}. Skill on world regions left out of training: r2 ${k.r2.toFixed(2)} (simple linear model ${k.baselineR2.toFixed(2)}), poor-season AUC ${k.auc.toFixed(2)} (linear ${k.baselineAuc.toFixed(2)}), Brier ${k.brier.toFixed(3)}. ${k.validation.en} Main drivers: ${m.drivers.slice(0, 5).map((d) => `${d.label.en} ${Math.round(d.importance * 100)}% (${dir(d.direction)})`).join(", ")}.`);
    const recent = m.local.slice(-4).map((s) => `${s.year} ${s.season.en}: predicted ${s.predicted.toFixed(2)}${s.actual === null ? "" : `, seen ${s.actual.toFixed(2)}`}, chance poor ${Math.round(s.pPoor * 100)}%${s.why.length ? ` (${s.why.slice(0, 2).map((w) => `${w.label.en} ${w.effect > 0 ? "+" : ""}${w.effect.toFixed(2)}`).join(", ")})` : ""}`);
    L.push(`SI MODEL HERE: greenness anomalies are z-scores (0 = normal for this place, -1 = clearly browner). Expected share of poor seasons ${Math.round(m.outlook.recorded * 100)}% with the climate as recorded${m.outlook.scenario !== m.outlook.recorded ? `, ${Math.round(m.outlook.scenario * 100)}% under the what-if scenario` : ""}. ${m.inDomain ? "This place's climate is inside the training range." : "This place's climate is OUTSIDE the training range: low trust."} Recent seasons: ${recent.join("; ")}. Caveat: ${m.note.en}`);
  }
  return L.join("\n");
}
