"use client";
import type { Place, SIModel } from "@/lib/contracts";
import { useLang } from "./lang";
import { StepHead, Panel } from "./ui";
import { ModelScatter, DriverBars } from "./charts";

export function ModelStep({ model, place, next }: { model: SIModel; place: Place; next: () => void }) {
  const { t } = useLang();
  if (!model) {
    return (
      <div className="space-y-6">
        <StepHead title={{ en: "The model behind the numbers", am: "ከቁጥሮቹ ጀርባ ያለው ሞዴል" }} />
        <div className="panel-quiet"><p className="muted">{t({ en: "No model is available for this place yet: it needs satellite greenness (MODIS), which live points don't have.", am: "ለዚህ ቦታ ገና ሞዴል የለም፦ የሳተላይት ልምላሜ (MODIS) ያስፈልገዋል፤ ቀጥታ ቦታዎች ይህ የላቸውም።" })}</p></div>
        <div className="flex justify-end"><button type="button" className="btn btn-primary" onClick={next}>{t({ en: "Ask Zer", am: "ዘርን ይጠይቁ" })}</button></div>
      </div>
    );
  }
  const pct = Math.round(model.r2 * 100);
  const fitted = model.points.length > 2 && model.n > 0;
  return (
    <div className="space-y-6">
      <StepHead title={{ en: "The model behind the numbers", am: "ከቁጥሮቹ ጀርባ ያለው ሞዴል" }}
        lede={{ en: `A simple, open statistical model that predicts ${model.target.en} from the weather of each season. It checks whether what Zer counts as a good season matches what the satellite saw.`,
          am: `ከእያንዳንዱ ወቅት የአየር ሁኔታ ${model.target.am}ን የሚገምት ቀላልና ግልጽ የስታቲስቲክስ ሞዴል። ዘር ጥሩ ወቅት የሚለው ሳተላይቱ ካየው ጋር መስማማቱን ያረጋግጣል።` }} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <Panel title={model.name} note={model.method}>
          {!fitted && <p className="muted">{t({ en: "Not enough satellite greenness yet to fit an honest model, so Zer shows no prediction rather than a weak one.", am: "ታማኝ ሞዴል ለመገንባት በቂ የሳተላይት ልምላሜ መረጃ ገና የለም፤ ስለዚህ ዘር ደካማ ትንበያ ከማሳየት ምንም አያሳይም።" })}</p>}
          {fitted && <>
          <dl className="grid grid-cols-3 gap-3">
            {[
              { k: { en: "Explained", am: "የተብራራ" }, v: `${pct}%`, s: `r² ${model.r2.toFixed(2)}` },
              { k: { en: "Seasons", am: "ወቅቶች" }, v: String(model.n), s: "n" },
              { k: { en: "Typical miss", am: "የተለመደ ስህተት" }, v: model.rmse.toFixed(3), s: "RMSE, NDVI" },
            ].map((x) => (
              <div key={x.s} className="rounded-[14px] border p-3" style={{ borderColor: "var(--line)" }}>
                <dt className="small muted">{t(x.k)}</dt>
                <dd className="display num mt-1 text-[30px] leading-none">{x.v}</dd>
                <dd className="mt-1 text-[11.5px] faint">{x.s}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4">{t({ en: `In plain words: weather explains about ${pct}% of why one season is greener than another. The rest is seed, soil, pests, labour and luck.`, am: `በቀላል ቃላት፦ አንድ ወቅት ከሌላው ለምን እንደሚለመልም የአየር ሁኔታ ወደ ${pct}% ያህል ያብራራል። የቀረው ዘር፣ አፈር፣ ተባይ፣ ጉልበትና ዕድል ነው።` })}</p>
          <div className="mt-6 rule pt-5">
            <h4 className="font-semibold">{t({ en: "What drives greenness", am: "ልምላሜን የሚወስኑት" })}</h4>
            <p className="small muted mb-4">{t({ en: "Standardised weights. Right of centre helps, left of centre hurts; longer means stronger.", am: "ደረጃውን የጠበቁ ክብደቶች። ከመሃል ቀኝ ይረዳል፣ ከመሃል ግራ ይጎዳል፤ ረጅም ማለት ጠንካራ ነው።" })}</p>
            {model.drivers.length ? <DriverBars drivers={model.drivers} /> : <p className="small faint">—</p>}
          </div>
          </>}
        </Panel>
        <Panel title={{ en: "Predicted against measured", am: "የተገመተ ከተለካ ጋር" }}
          note={{ en: `Each dot is one place-season. Gold dots are ${place.name.en}. Dots on the dashed line were predicted perfectly.`, am: `እያንዳንዱ ነጥብ አንድ ቦታ-ወቅት ነው። የወርቅ ቀለም ነጥቦች ${place.name.am} ናቸው። በሰረዝ መስመሩ ላይ ያሉ ነጥቦች በትክክል ተገምተዋል።` }}>
          {fitted ? <ModelScatter model={model} /> : <p className="muted">{t({ en: "The model has not been fitted to the satellite record yet, so there is nothing to plot. Run the model-fitting script to fill this in.", am: "ሞዴሉ ገና ከሳተላይት መረጃ ጋር አልተገጠመም፤ ስለዚህ የሚሳል ነገር የለም።" })}</p>}
        </Panel>
      </div>

      <aside className="panel-quiet flex gap-4" style={{ borderColor: "var(--gold)" }}>
        <span aria-hidden className="display text-[34px] leading-none" style={{ color: "var(--gold)" }}>!</span>
        <div>
          <p className="font-semibold">{t({ en: "Read this before trusting it", am: "ከማመንዎ በፊት ይህን ያንብቡ" })}</p>
          <p className="mt-1 measure">{t(model.note)}</p>
        </div>
      </aside>
      <div className="flex justify-end"><button type="button" className="btn btn-primary" onClick={next}>{t({ en: "Ask Zer a question", am: "ዘርን ጥያቄ ይጠይቁ" })}</button></div>
    </div>
  );
}
