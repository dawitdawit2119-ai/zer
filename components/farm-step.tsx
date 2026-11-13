"use client";
import type { Analysis, FieldSlope, Place, Priorities, SoilType, WaterAccess } from "@/lib/contracts";
import type { L } from "@/lib/i18n";
import { useLang } from "./lang";
import { CROPS, cropName } from "./data-source";
import { StepHead, Panel, Segmented, Switch, Slider, cropColor } from "./ui";

export type FarmInputs = { soil: SoilType; slope: FieldSlope; water: WaterAccess; coverCrop: boolean; current: string[]; priorities: Priorities };

const SOILS: Record<SoilType, { world: L; et: L; hint: L }> = {
  clay: { world: { en: "Clay", am: "ሸክላ" }, et: { en: "Black soil (ጥቁር አፈር)", am: "ጥቁር አፈር" }, hint: { en: "Holds water long; can waterlog", am: "ውሃ ረጅም ይይዛል፤ ሊጨቀይ ይችላል" } },
  loam: { world: { en: "Loam", am: "ለም አፈር" }, et: { en: "Red soil (ቀይ አፈር)", am: "ቀይ አፈር" }, hint: { en: "Drains well, holds a fair amount", am: "በደንብ ያጠነፍፋል፣ መጠነኛ ውሃ ይይዛል" } },
  sandy: { world: { en: "Sandy", am: "አሸዋማ" }, et: { en: "Sandy soil (አሸዋማ)", am: "አሸዋማ አፈር" }, hint: { en: "Dries out fast", am: "በፍጥነት ይደርቃል" } },
};
const SLOPES: { id: FieldSlope; label: L }[] = [
  { id: "flat", label: { en: "Flat", am: "ሜዳ" } },
  { id: "gentle", label: { en: "Gentle slope", am: "ትንሽ ተዳፋት" } },
  { id: "steep", label: { en: "Steep hillside", am: "ገደላማ" } },
];
const PRIORITIES: { key: keyof Priorities; label: L }[] = [
  { key: "food", label: { en: "Food for the family", am: "ለቤተሰብ ምግብ" } },
  { key: "income", label: { en: "Cash income", am: "ጥሬ ገንዘብ ገቢ" } },
  { key: "soil", label: { en: "Better soil", am: "የተሻለ አፈር" } },
  { key: "water", label: { en: "Use less water", am: "ያነሰ ውሃ መጠቀም" } },
  { key: "cost", label: { en: "Spend less on fertilizer", am: "ለማዳበሪያ ያነሰ ወጪ" } },
  { key: "forage", label: { en: "Feed for animals", am: "ለከብት መኖ" } },
];
const LEVELS: L[] = [{ en: "Not important", am: "አስፈላጊ አይደለም" }, { en: "A little", am: "ትንሽ" }, { en: "Important", am: "አስፈላጊ" }, { en: "Most important", am: "በጣም አስፈላጊ" }];

export function FarmStep({ place, farm, setFarm, analysis, next }: {
  place: Place; farm: FarmInputs; setFarm: (f: FarmInputs | ((f: FarmInputs) => FarmInputs)) => void; analysis: Analysis | null; next: () => void;
}) {
  const { t } = useLang();
  const eth = place.countryCode === "ET" || place.country === "Ethiopia";
  const set = <K extends keyof FarmInputs>(k: K, v: FarmInputs[K]) => setFarm((f) => ({ ...f, [k]: v }));
  const fit = Object.fromEntries((analysis?.crops ?? []).map((c) => [c.cropId, c]));
  const suits = CROPS.filter((c) => fit[c.id]?.suitable !== false), odd = CROPS.filter((c) => fit[c.id]?.suitable === false);
  const setYear = (i: number, id: string) => set("current", farm.current.map((c, j) => (j === i ? id : c)));

  return (
    <div className="space-y-6">
      <StepHead title={{ en: "Tell us about your field", am: "ስለ ማሳዎ ይንገሩን" }}
        lede={{ en: "Start from what's typical here and change anything that's different on your own field.", am: "እዚህ ከተለመደው ይጀምሩ፤ በራስዎ ማሳ ላይ የተለየውን ይቀይሩ።" }} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Panel title={{ en: "What you grow now", am: "አሁን የሚዘሩት" }} note={{ en: "One main crop per year, in order. The cycle repeats.", am: "በዓመት አንድ ዋና ሰብል፣ በቅደም ተከተል። ዑደቱ ይደገማል።" }}>
            <ol className="space-y-3">
              {farm.current.map((id, i) => {
                const f = fit[id];
                return (
                  <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
                    <span className="display num grid h-9 w-9 place-items-center rounded-full border text-[15px]" style={{ borderColor: "var(--line-2)" }} aria-hidden>{i + 1}</span>
                    <label className="relative block min-w-0">
                      <span className="sr-only">{t({ en: `Year ${i + 1}`, am: `ዓመት ${i + 1}` })}</span>
                      <span className="pointer-events-none absolute left-3 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full" style={{ background: cropColor(id) }} aria-hidden />
                      <select className="field !pl-8" value={id} onChange={(e) => setYear(i, e.target.value)}>
                        <optgroup label={t({ en: "Suits this place", am: "ለዚህ ቦታ ተስማሚ" })}>
                          {suits.map((c) => <option key={c.id} value={c.id}>{t(c.name)}{fit[c.id] ? `  (${fit[c.id].goodYears}/${fit[c.id].years})` : ""}</option>)}
                        </optgroup>
                        {odd.length > 0 && <optgroup label={t({ en: "Unusual here", am: "እዚህ ያልተለመደ" })}>
                          {odd.map((c) => <option key={c.id} value={c.id}>{t(c.name)}</option>)}
                        </optgroup>}
                      </select>
                    </label>
                    <button type="button" className="btn btn-ghost btn-icon !min-h-[40px] !w-[40px]" disabled={farm.current.length <= 1}
                      onClick={() => set("current", farm.current.filter((_, j) => j !== i))} aria-label={t({ en: `Remove year ${i + 1}`, am: `ዓመት ${i + 1}ን አስወግድ` })}>×</button>
                    {f && !f.suitable && f.why && <p className="col-span-3 -mt-1 pl-12 small" style={{ color: "var(--failed)" }}>{t(cropName(id))}: {t(f.why)}</p>}
                  </li>
                );
              })}
            </ol>
            {farm.current.length < 4 && (
              <button type="button" className="btn btn-ghost mt-4" onClick={() => set("current", [...farm.current, farm.current[0]])}>
                + {t({ en: "Add a year", am: "ዓመት ጨምር" })}
              </button>
            )}
            <p className="mt-3 small faint">{t({ en: "The numbers in brackets are good seasons out of 25 at this place.", am: "በቅንፍ ያሉት ቁጥሮች በዚህ ቦታ ከ25 ወቅቶች ጥሩ የሆኑት ናቸው።" })}</p>
          </Panel>

          <Panel title={{ en: "Your soil and land", am: "አፈርና መሬትዎ" }}>
            <div className="space-y-5">
              <div>
                <p className="mb-2 font-semibold">{t({ en: "Soil", am: "አፈር" })}</p>
                <Segmented value={farm.soil} onChange={(v) => set("soil", v)} label={t({ en: "Soil", am: "አፈር" })}
                  options={(Object.keys(SOILS) as SoilType[]).map((id) => ({ id, label: t(eth ? SOILS[id].et : SOILS[id].world), hint: t(SOILS[id].hint) }))} />
                <p className="mt-1.5 small faint">{t(SOILS[farm.soil].hint)}</p>
              </div>
              <div>
                <p className="mb-2 font-semibold">{t({ en: "Slope", am: "ተዳፋትነት" })}</p>
                <Segmented value={farm.slope} onChange={(v) => set("slope", v)} label={t({ en: "Slope", am: "ተዳፋትነት" })} options={SLOPES.map((s) => ({ id: s.id, label: t(s.label) }))} />
                <p className="mt-1.5 small faint">{t({ en: "Pre-set from NASA SRTM terrain when we have it.", am: "ካለን ከናሳ SRTM የመሬት አቀማመጥ የተገመተ።" })}</p>
              </div>
              <div>
                <p className="mb-2 font-semibold">{t({ en: "Water", am: "ውሃ" })}</p>
                <Segmented value={farm.water} onChange={(v) => set("water", v)} label={t({ en: "Water", am: "ውሃ" })}
                  options={[{ id: "rainfed" as WaterAccess, label: t({ en: "Rain only", am: "ዝናብ ብቻ" }) }, { id: "irrigated" as WaterAccess, label: t({ en: "Irrigated", am: "በመስኖ" }) }]} />
              </div>
              <div className="rule pt-3">
                <Switch checked={farm.coverCrop} onChange={(v) => set("coverCrop", v)}
                  label={t({ en: "Sow a cover crop between main crops", am: "በዋና ሰብሎች መካከል የሽፋን ሰብል ዝራ" })}
                  hint={t({ en: "Covers bare soil after harvest: less erosion, more organic matter.", am: "ከአጨዳ በኋላ ባዶ አፈርን ይሸፍናል፦ ያነሰ መሸርሸር፣ ተጨማሪ ብስባሽ።" })} />
              </div>
            </div>
          </Panel>
        </div>

        <Panel title={{ en: "What matters most to you?", am: "ለእርስዎ በጣም አስፈላጊው ምንድነው?" }}
          note={{ en: "Zer ranks the options by these. Survival in bad years always counts.", am: "ዘር አማራጮቹን በእነዚህ ያደራጃል። በመጥፎ ዓመት መትረፍ ሁልጊዜ ይቆጠራል።" }} className="self-start">
          <div className="space-y-2">
            {PRIORITIES.map(({ key, label }) => (
              <Slider key={key} label={t(label)} min={0} max={3} step={1} value={farm.priorities[key]} display={t(LEVELS[farm.priorities[key]])}
                onChange={(v) => setFarm((f) => ({ ...f, priorities: { ...f.priorities, [key]: v } }))} />
            ))}
          </div>
          <div className="mt-6 rule pt-5">
            <button type="button" className="btn btn-primary w-full !min-h-[52px] text-[16px]" onClick={next}>
              {t({ en: "See how the climate here has changed", am: "እዚህ የአየር ንብረቱ እንዴት እንደተለወጠ ይመልከቱ" })}
            </button>
          </div>
        </Panel>
      </div>
    </div>
  );
}
