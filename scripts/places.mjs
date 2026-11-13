// The place list for the data scripts comes from lib/places.ts (Node 24 strips
// the TypeScript types on import). SITE=a,b limits a run to some places.
const { PLACES } = await import(new URL("../lib/places.ts", import.meta.url).href);
const only = process.env.SITE?.split(",").map((s) => s.trim()).filter(Boolean);

/** Showcase places (full precomputed data), optionally filtered by SITE. */
export const SITES = PLACES.filter((p) => p.showcase && (!only || only.includes(p.id)));
export { PLACES };
