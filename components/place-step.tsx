"use client";
import { useState } from "react";
import type { Place, PlaceMetrics } from "@/lib/contracts";
import { useLang } from "./lang";
import { LayerLegend, LAYERS, type LayerId } from "./map-layers";
import { SatelliteMap } from "./satellite-map";
import { LiveLoading } from "./live-loading";
import { RotationChips, Icon } from "./ui";
import type { LiveJob } from "./zer-app";

const LAYER_ORDER: LayerId[] = ["none", "shift", "fail", "frost", "rain", "erosion"];

export function PlaceStep({ place, places, metrics, layer, setLayer, onPickPlace, live, onAnalysePoint, onCancelLive, online, next, hasData }: {
  place: Place; places: Place[]; metrics: Record<string, PlaceMetrics>; layer: LayerId; setLayer: (l: LayerId) => void;
  onPickPlace: (p: Place) => void; live: LiveJob | null; onAnalysePoint: (lat: number, lon: number) => void; onCancelLive: () => void;
  online: boolean; next: () => void; hasData: boolean;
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

  return (
    <div className="space-y-8">
      {/* map controls row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="display t-h2">{t({ en: "Find your farm", am: "ማሳዎን ያግኙ" })}</h2>
          <p className="mt-2 muted measure">{t({ en: "Tap a showcase farm, or tap anywhere on land to fetch that point's NASA record (needs internet).", am: "ምሳሌ እርሻ ይንኩ፣ ወይም የዚያን ቦታ የናሳ መረጃ ለማምጣት በየትኛውም መሬት ላይ ይንኩ (ኢንተርኔት ይፈልጋል)።" })}</p>
        </div>
        <div className="flex flex-col items-start gap-1">
          <button type="button" className="btn btn-ghost" onClick={useMyLocation} disabled={geoBusy}>
            <Icon name="pin" />{geoBusy ? t({ en: "Finding you…", am: "በመፈለግ ላይ…" }) : t({ en: "Use my location", am: "የእኔን አካባቢ ተጠቀም" })}
          </button>
          <span className="small faint max-w-[34ch]">{t({ en: "Your browser asks first. Only the coordinates are used, to fetch NASA data.", am: "አሳሽዎ መጀመሪያ ይጠይቃል። ጥቅም ላይ የሚውሉት መጋጠሚያዎቹ ብቻ ናቸው፣ የናሳ መረጃ ለማምጣት።" })}</span>
        </div>
      </div>

      <div className="space-y-3">
        <SatelliteMap places={places} selectedId={place.id} metrics={metrics} layer={layer} pending={pending}
          onPickPlace={(p) => { setPending(null); onPickPlace(p); }} onPickPoint={(lat, lon) => setPending({ lat, lon })} focusRequest={focus} />

        {/* layers */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <fieldset className="min-w-0">
            <legend className="small muted mb-2 inline-flex items-center gap-1.5"><Icon name="layers" size={15} />{t({ en: "Colour the farms by", am: "እርሻዎቹን በዚህ ቀለም ይሳሉ" })}</legend>
            <div className="stepnav -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="radiogroup">
              {LAYER_ORDER.map((id) => (
                <button key={id} type="button" role="radio" aria-checked={layer === id} onClick={() => setLayer(id)}
                  className="chip !min-h-[40px] !px-3.5 whitespace-nowrap"
                  style={layer === id ? { background: "var(--forest)", color: "var(--on-forest)", borderColor: "var(--forest)" } : undefined}>
                  {id === "none" ? t({ en: "No layer", am: "ምንም" }) : t(LAYERS[id].label)}
                </button>
              ))}
            </div>
          </fieldset>
          <LayerLegend layer={layer} />
        </div>
      </div>

      {/* tapped point → confirm, then fetch */}
      {live ? (
        <LiveLoading job={live} onCancel={onCancelLive} onRetry={() => onAnalysePoint(live.lat, live.lon)} />
      ) : pending && (
        <div className="panel lift flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex-1">
            <p className="display text-[21px] num">{Math.abs(pending.lat).toFixed(2)}°{pending.lat >= 0 ? "N" : "S"}, {Math.abs(pending.lon).toFixed(2)}°{pending.lon >= 0 ? "E" : "W"}</p>
            <p className="small muted mt-1">
              {online
                ? t({ en: "Zer will fetch 25 years of NASA POWER weather for this point. It usually takes 30 seconds to 3 minutes.", am: "ዘር ለዚህ ቦታ የ25 ዓመት የNASA POWER የአየር ሁኔታ ያመጣል። ብዙ ጊዜ ከ30 ሰከንድ እስከ 3 ደቂቃ ይወስዳል።" })
                : t({ en: "You are offline. New points need internet; the showcase farms below work offline.", am: "ከመስመር ውጭ ነዎት። አዲስ ቦታ ኢንተርኔት ይፈልጋል፤ ከታች ያሉት ምሳሌ እርሻዎች ያለ ኢንተርኔት ይሠራሉ።" })}
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn btn-primary" disabled={!online} onClick={() => { onAnalysePoint(pending.lat, pending.lon); }}>
              <Icon name="satellite" />{t({ en: "Analyse this point", am: "ይህን ቦታ ተንትን" })}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setPending(null)}>{t({ en: "Clear", am: "አጽዳ" })}</button>
          </div>
        </div>
      )}
      {geoNote && <p role="status" className="small muted">{geoNote}</p>}

      {/* selected place */}
      <section className="panel lift grid gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-end" aria-live="polite">
        <div className="min-w-0">
          <p className="small muted">{place.showcase ? t({ en: "Selected showcase farm", am: "የተመረጠ ምሳሌ እርሻ" }) : t({ en: "Selected point", am: "የተመረጠ ቦታ" })}</p>
          <h3 className="display mt-1 text-[30px] sm:text-[38px] leading-tight">{t(place.name)}</h3>
          <p className="muted mt-1">{t(place.subtitle)}{place.country && !t(place.subtitle).includes(place.country) ? `, ${place.country}` : ""}</p>
          {place.blurb && <p className="mt-3 measure">{t(place.blurb)}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <span className="small faint">{t({ en: "Typical rotation here", am: "እዚህ የተለመደው ፈረቃ" })}</span>
            <RotationChips rotation={place.exampleRotation} />
          </div>
        </div>
        <button type="button" className="btn btn-primary !min-h-[52px] !px-7 text-[16px]" onClick={next}>
          {hasData ? t({ en: "Describe your farm", am: "ማሳዎን ይግለጹ" }) : t({ en: "Loading data…", am: "መረጃ በመጫን ላይ…" })}
        </button>
      </section>

      <ShowcaseGrid title={{ en: "Ethiopia, in depth", am: "ኢትዮጵያ በጥልቀት" }} note={{ en: "Satellite rain, terrain and greenness for five highland areas.", am: "ለአምስት ደጋማ አካባቢዎች የሳተላይት ዝናብ፣ የመሬት አቀማመጥና ልምላሜ።" }} places={eth} selected={place.id} onPick={onPickPlace} />
      <ShowcaseGrid title={{ en: "Around the world", am: "በዓለም ዙሪያ" }} note={{ en: "Six farming systems facing different climate shifts.", am: "የተለያየ የአየር ንብረት ለውጥ የሚገጥማቸው ስድስት የእርሻ ሥርዓቶች።" }} places={world} selected={place.id} onPick={onPickPlace} />
    </div>
  );
}

function ShowcaseGrid({ title, note, places, selected, onPick }: {
  title: { en: string; am: string }; note: { en: string; am: string }; places: Place[]; selected: string; onPick: (p: Place) => void;
}) {
  const { t } = useLang();
  if (!places.length) return null;
  return (
    <section aria-label={t(title)}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 rule pt-6">
        <h3 className="display t-h3">{t(title)}</h3>
        <p className="small muted">{t(note)}</p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {places.map((p) => {
          const on = p.id === selected;
          return (
            <li key={p.id}>
              <button type="button" onClick={() => { onPick(p); window.scrollTo({ top: 0, behavior: "smooth" }); }} aria-pressed={on}
                className="group flex h-full w-full flex-col gap-3 rounded-[16px] border p-4 text-left transition-colors"
                style={{ borderColor: on ? "var(--forest)" : "var(--line)", background: on ? "var(--card)" : "transparent", boxShadow: on ? "0 0 0 1px var(--forest)" : undefined }}>
                <span className="flex items-baseline justify-between gap-2">
                  <span className="display text-[21px] leading-tight">{t(p.name)}</span>
                  <span className="small faint whitespace-nowrap">{p.country}</span>
                </span>
                {p.blurb && <span className="small muted">{t(p.blurb)}</span>}
                <span className="mt-auto"><RotationChips rotation={p.exampleRotation} size="sm" /></span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
