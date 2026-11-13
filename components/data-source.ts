// The ONE place the UI picks its engine and data modules.
// Each line below can switch independently from the dev mock to the real module:
//
//   engine  →  @/lib/analyze      (analyze, placeMetrics)
//   crops   →  @/lib/crops        (CROPS, CROP)
//   places  →  @/lib/places       (PLACES, livePlace)
//   map     →  @/lib/world-map    (WORLD, project, unproject)
//
// and set MOCK_FALLBACK to null once every showcase place has /data/<id>.json.
import type { L } from "@/lib/i18n";
import type { LocationData, Place } from "@/lib/contracts";
import * as engine from "@/lib/analyze";
import * as crops from "@/lib/crops";
import * as places from "@/lib/places";
import * as map from "@/lib/world-map";

/** What the UI needs from a crop; the real Crop type carries more. */
export type UICrop = { id: string; name: L; family: string; kind?: string; fixesNitrogen: boolean };

export const analyze = engine.analyze;
export const placeMetrics = engine.placeMetrics;
export const CROPS = crops.CROPS as UICrop[];
export const CROP = crops.CROP as Record<string, UICrop>;
export const PLACES: Place[] = places.PLACES;
export const livePlace: (lat: number, lon: number, country?: string) => Place = places.livePlace;
export const WORLD: { width: number; height: number; countries: { name: string; code: string; d: string }[] } = map.WORLD;
export const project: (lat: number, lon: number) => [number, number] = map.project;
export const unproject: (x: number, y: number) => [number, number] = map.unproject;

/** Used only when a showcase file is missing (mock mode). Set to null for production. */
export const MOCK_FALLBACK: ((p: Place) => LocationData) | null = null;

/** True while any module above still points at the mock (shown as a small dev badge). */
export const USING_MOCK = false;

export const cropName = (id: string): L => CROP[id]?.name ?? { en: id, am: id };
export const isLegume = (id: string) => !!CROP[id]?.fixesNitrogen;
