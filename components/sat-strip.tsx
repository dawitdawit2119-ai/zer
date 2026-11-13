"use client";
// A band of real satellite imagery centred on a farm: plain tiles, no map logic.
// Used as the farm banner on every step and as the photo on the farm cards.
const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile";
const TILE = 256;

export function SatStrip({ lat, lon, zoom = 13, halfWidth = 900, halfHeight = 160, className = "" }: {
  lat: number; lon: number; zoom?: number;
  /** how far (px) the imagery must reach left/right and up/down of the farm */
  halfWidth?: number; halfHeight?: number; className?: string;
}) {
  // a coarse layer (3 levels up, 8x scaled) loads fast and fills the band while the sharp tiles arrive
  const tiles = [...layer(lat, lon, Math.max(1, zoom - 3), zoom, halfWidth, halfHeight), ...layer(lat, lon, zoom, zoom, halfWidth, halfHeight)];
  return (
    <div className={`sat-strip ${className}`} aria-hidden>
      {tiles.map((t) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={t.key} src={t.src} alt="" loading="lazy" decoding="async" draggable={false}
          onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = "hidden"; }}
          style={{ left: `calc(50% + ${t.dx}px)`, top: `calc(50% + ${t.dy}px)`, width: t.size, height: t.size }} />
      ))}
    </div>
  );
}

function layer(lat: number, lon: number, z: number, viewZ: number, halfWidth: number, halfHeight: number) {
  const n = 2 ** z, k = 2 ** (viewZ - z), size = TILE * k;
  const sn = Math.sin((lat * Math.PI) / 180);
  const px = ((lon + 180) / 360) * n * size;
  const py = (0.5 - Math.log((1 + sn) / (1 - sn)) / (4 * Math.PI)) * n * size;
  const out: { key: string; src: string; dx: number; dy: number; size: number }[] = [];
  for (let tx = Math.floor((px - halfWidth) / size); tx <= Math.floor((px + halfWidth) / size); tx++) {
    for (let ty = Math.floor((py - halfHeight) / size); ty <= Math.floor((py + halfHeight) / size); ty++) {
      if (ty < 0 || ty >= n) continue;
      const wx = ((tx % n) + n) % n;
      out.push({ key: `${z}/${tx}/${ty}`, src: `${ESRI}/${z}/${ty}/${wx}`, dx: tx * size - px, dy: ty * size - py, size: size + 0.5 });
    }
  }
  return out;
}
