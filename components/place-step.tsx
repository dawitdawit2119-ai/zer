"use client";
import { useState } from "react";
import type { Place, PlaceMetrics } from "@/lib/contracts";
import { useLang } from "./lang";
import { LayerLegend, LAYERS, type LayerId } from "./map-layers";
import { SatelliteMap } from "./satellite-map";
import { SatStrip } from "./sat-strip";
import { LiveLoading } from "./live-loading";
import { RotationChips, Icon } from "./ui";
import type { LiveJob } from "./zer-app";

const LAYER_ORDER: LayerId[] = ["none", "shift", "fail", "frost", "rain", "erosion"];

export function PlaceStep({ place, places, metrics, layer, setLayer, onPickPlace, live, onAnalysePoint, onCancelLive, online, next, hasData, header, nav }: {
  place: Place; places: Place[]; metrics: Record<string, PlaceMetrics>; layer: LayerId; setLayer: (l: LayerId) => void;
  onPickPlace: (p: Place) => void; live: LiveJob | null; onAnalysePoint: (lat: number, lon: number) => void; onCancelLive: () => void;
  online: boolean; next: () => void; hasData: boolean;
  /** the site header, floated over the imagery */
  header: React.ReactNode;
  /** the step navigation, placed right under the hero */
  nav: React.ReactNode;
}) {
  const { t } = useLang();
  const [pending, setPending] = useState<{ lat: number; lon: number } | null>(null);
  const [focus, setFocus] = useState<{ key: number; lat: number; lon: number; zoom: number } | null>(null);
  const [geoNote, setGeoNote] = useState<string | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const showcase = places.filter((p) => p.showcase);
  const eth = showcase.filter((p) => p.countryCode === "ET"), world = showcase.filter((p) => p.countryCode !== "ET");

  const useMyLocation = () => {
    if (!("geolocation" in navigator)) { setGeoNote(t({ en: "This browser cannot share a location. Tap your farm on the map instead.", am: "ይህ አሳሽ አካባቢ ማጋራት አይችልም። በምትኩ ማሳዎን በካርታው ላይ ይንኩ።" })); return; }
    setGeoBusy(true); setGeoNote(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Math.round(pos.coords.latitude * 100) / 100, lon = Math.round(pos.coords.longitude * 100) / 100;
        setPending({ lat, lon }); setFocus({ key: Date.now(), lat, lon, zoom: 14 }); setGeoBusy(false);
      },
      (err) => {
        setGeoBusy(false);
        setGeoNote(err.code === err.PERMISSION_DENIED
          ? t({ en: "Location was not shared. That's fine: tap your farm on the map instead.", am: "አካባቢ አልተጋራም። ችግር የለም፦ በምትኩ ማሳዎን በካርታው ላይ ይንኩ።" })
          : t({ en: "Your location could not be found. Tap your farm on the map instead.", am: "አካባቢዎ ሊገኝ አልቻለም። በምትኩ ማሳዎን በካርታው ላይ ይንኩ።" }));
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 },
    );
  };

  const pick = (p: Place) => { setPending(null); onPickPlace(p); };

  // the card in the hero (desktop) or under it (phone)
  const card = live ? (
    <LiveLoading job={live} onCancel={onCancelLive} onRetry={() => onAnalysePoint(live.lat, live.lon)} />
  ) : pending ? (
    <div className="space-y-4">
      <p className="eyebrow">{t({ en: "Point you tapped", am: "የነኩት ቦታ" })}</p>
      <p className="display text-[30px] leading-none num">{Math.abs(pending.lat).toFixed(2)}°{pending.lat >= 0 ? "N" : "S"}&nbsp; {Math.abs(pending.lon).toFixed(2)}°{pending.lon >= 0 ? "E" : "W"}</p>
      <p className="small muted">
        {online
          ? t({ en: "Zer will fetch 25 years of NASA POWER weather for this point. It usually takes 30 seconds to 3 minutes.", am: "ዘር ለዚህ ቦታ የ25 ዓመት የNASA POWER የአየር ሁኔታ ያመጣል። ብዙ ጊዜ ከ30 ሰከንድ እስከ 3 ደቂቃ ይወስዳል።" })
          : t({ en: "You are offline. New points need internet; the showcase farms work offline.", am: "ከመስመር ውጭ ነዎት። አዲስ ቦታ ኢንተርኔት ይፈልጋል፤ ምሳሌ እርሻዎቹ ያለ ኢንተርኔት ይሠራሉ።" })}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" disabled={!online} onClick={() => onAnalysePoint(pending.lat, pending.lon)}>
          <Icon name="satellite" />{t({ en: "Analyse this point", am: "ይህን ቦታ ተንትን" })}
        </button>
        <button type="button" className="glass-btn" onClick={() => setPending(null)}>{t({ en: "Cancel", am: "ተው" })}</button>
      </div>
    </div>
  ) : (
    <div>
      <p className="eyebrow">{place.showcase ? t({ en: "Selected farm", am: "የተመረጠ እርሻ" }) : t({ en: "Selected point", am: "የተመረጠ ቦታ" })}</p>
      <h2 className="display mt-1.5 text-[34px] leading-[1.02] sm:text-[40px]">{t(place.name)}</h2>
      <p className="mt-1.5 small" style={{ color: "var(--ink-2)" }}>{t(place.subtitle)}{place.country && !t(place.subtitle).includes(place.country) ? `, ${place.country}` : ""}</p>
      {place.blurb && <p className="mt-3 text-[15px] leading-relaxed" style={{ color: "var(--ink-2)" }}>{t(place.blurb)}</p>}
      <div className="mt-4"><RotationChips rotation={place.exampleRotation} size="sm" /></div>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-primary !min-h-[50px] !px-6 text-[15.5px]" onClick={next} disabled={!hasData}>
          {hasData ? t({ en: "Analyse this farm", am: "ይህን እርሻ ተንትን" }) : t({ en: "Loading NASA data…", am: "የናሳ መረጃ በመጫን ላይ…" })}
          {hasData && <Icon name="arrow" />}
        </button>
        <button type="button" className="glass-btn" onClick={useMyLocation} disabled={geoBusy}>
          <Icon name="pin" size={16} />{geoBusy ? t({ en: "Finding you…", am: "በመፈለግ ላይ…" }) : t({ en: "My location", am: "የእኔ አካባቢ" })}
        </button>
      </div>
      {geoNote && <p role="status" className="mt-3 small muted">{geoNote}</p>}
    </div>
  );

  const layerPicker = (
    <div className="mt-2.5 flex flex-wrap items-center gap-2">
      <label className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-white/80">
        <Icon name="layers" size={14} />{t({ en: "Colour farms by", am: "እርሻዎችን በ" })}
        <select className="sat-select" value={layer} onChange={(e) => setLayer(e.target.value as LayerId)}>
          {LAYER_ORDER.map((id) => <option key={id} value={id}>{id === "none" ? t({ en: "Nothing", am: "ምንም" }) : t(LAYERS[id].label)}</option>)}
        </select>
      </label>
      {layer !== "none" && <div className="w-full"><LayerLegend layer={layer} /></div>}
    </div>
  );

  return (
    <>
      <section className="hero-sat">
        <SatelliteMap className="absolute inset-0" places={places} selectedId={place.id} metrics={metrics} layer={layer} pending={pending}
          onPickPlace={pick} onPickPoint={(lat, lon) => setPending({ lat, lon })} focusRequest={focus} panelExtra={layerPicker}>
          <div className="hero-scrim" aria-hidden />
          <div className="hero-copy reveal">
            <p className="eyebrow">{t({ en: "NASA Space Apps 2026 · Field Shift", am: "ናሳ ስፔስ አፕስ 2026 · ፊልድ ሺፍት" })}</p>
            <h1 className="display t-hero mt-3">{t({ en: "What should this field grow next?", am: "ይህ ማሳ በሚቀጥለው ምን ይዝራ?" })}</h1>
            <p className="hero-lede">
              {t({ en: "25 years of NASA satellite records, for any farm on Earth. Compare your rotation with two alternatives: what you gain, what it costs, and how sure we are.",
                am: "ለየትኛውም የምድር ማሳ የ25 ዓመት የናሳ የሳተላይት መረጃ። ፈረቃዎን ከሁለት አማራጮች ጋር ያወዳድሩ፦ የሚያገኙትን፣ የሚያስከፍለውን፣ እና ምን ያህል እርግጠኛ እንደሆንን።" })}
            </p>
          </div>
          <div data-ui className="hero-card on-image hidden lg:block">{card}</div>
        </SatelliteMap>
        <div className="absolute inset-x-0 top-0 z-[70]">{header}</div>
      </section>

      {nav}

      <main className="mx-auto w-full max-w-[1440px] px-4 pb-24 sm:px-6 lg:px-10">
        <div className="panel lift mt-6 lg:hidden">{card}</div>

        <FarmGrid title={{ en: "Ethiopia, in depth", am: "ኢትዮጵያ በጥልቀት" }} note={{ en: "Satellite rain, terrain and greenness for five highland areas.", am: "ለአምስት ደጋማ አካባቢዎች የሳተላይት ዝናብ፣ የመሬት አቀማመጥና ልምላሜ።" }} places={eth} selected={place.id} onPick={pick} />
        <FarmGrid title={{ en: "Around the world", am: "በዓለም ዙሪያ" }} note={{ en: "Six farming systems facing different climate shifts.", am: "የተለያየ የአየር ንብረት ለውጥ የሚገጥማቸው ስድስት የእርሻ ሥርዓቶች።" }} places={world} selected={place.id} onPick={pick} />
      </main>
    </>
  );
}

function FarmGrid({ title, note, places, selected, onPick }: {
  title: { en: string; am: string }; note: { en: string; am: string }; places: Place[]; selected: string; onPick: (p: Place) => void;
}) {
  const { t } = useLang();
  if (!places.length) return null;
  return (
    <section aria-label={t(title)} className="pt-14">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
        <h3 className="display t-h2">{t(title)}</h3>
        <p className="small muted">{t(note)}</p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {places.map((p) => {
          const on = p.id === selected;
          return (
            <li key={p.id}>
              <button type="button" aria-pressed={on} className={`farm-card ${on ? "on" : ""}`}
                onClick={() => { onPick(p); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                <span className="farm-thumb">
                  <SatStrip lat={p.lat} lon={p.lon} zoom={13} halfWidth={260} halfHeight={110} />
                  <span className="farm-thumb-scrim" />
                  <span className="farm-thumb-name display">{t(p.name)}</span>
                  <span className="farm-thumb-country">{p.country}</span>
                </span>
                <span className="flex flex-1 flex-col gap-3 p-4 pt-3.5">
                  {p.blurb && <span className="small muted">{t(p.blurb)}</span>}
                  <span className="mt-auto"><RotationChips rotation={p.exampleRotation} size="sm" /></span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
