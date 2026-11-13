import type { SoilType } from "./climate.ts";

export type Site = {
  id: string;
  name: { en: string; am: string };
  town: { en: string; am: string };
  region: { en: string; am: string };
  lat: number;
  lon: number;
  /** Typical rotation of the area, used as the starting "current rotation". */
  exampleRotation: [string, string, string];
  exampleSoil: SoilType;
};

export const SITES: Site[] = [
  {
    id: "south-wollo", name: { en: "South Wollo", am: "ደቡብ ወሎ" }, town: { en: "near Dessie", am: "ደሴ አካባቢ" },
    region: { en: "Amhara", am: "አማራ" }, lat: 11.13, lon: 39.63,
    exampleRotation: ["teff", "teff", "wheat"], exampleSoil: "red",
  },
  {
    id: "north-shewa", name: { en: "North Shewa", am: "ሰሜን ሸዋ" }, town: { en: "near Debre Berhan", am: "ደብረ ብርሃን አካባቢ" },
    region: { en: "Amhara", am: "አማራ" }, lat: 9.68, lon: 39.53,
    exampleRotation: ["barley", "barley", "wheat"], exampleSoil: "black",
  },
  {
    id: "bale", name: { en: "Bale", am: "ባሌ" }, town: { en: "near Robe", am: "ሮቤ አካባቢ" },
    region: { en: "Oromia", am: "ኦሮሚያ" }, lat: 7.12, lon: 40.0,
    exampleRotation: ["wheat", "wheat", "barley"], exampleSoil: "red",
  },
  {
    id: "east-gojjam", name: { en: "East Gojjam", am: "ምሥራቅ ጎጃም" }, town: { en: "near Debre Markos", am: "ደብረ ማርቆስ አካባቢ" },
    region: { en: "Amhara", am: "አማራ" }, lat: 10.33, lon: 37.73,
    exampleRotation: ["teff", "teff", "wheat"], exampleSoil: "red",
  },
  {
    id: "south-tigray", name: { en: "Southern Tigray", am: "ደቡባዊ ትግራይ" }, town: { en: "near Maychew", am: "ማይጨው አካባቢ" },
    region: { en: "Tigray", am: "ትግራይ" }, lat: 12.78, lon: 39.53,
    exampleRotation: ["teff", "barley", "teff"], exampleSoil: "red",
  },
];

export const SITE = Object.fromEntries(SITES.map((s) => [s.id, s])) as Record<string, Site>;
