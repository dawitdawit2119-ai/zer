// Draws the Zer app icon (a sprout on a green disc) as PNGs with no image
// libraries: raw RGBA → zlib → PNG chunks. Usage: node scripts/make-icons.mjs
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

function draw(size, fillSquare) {
  const px = Buffer.alloc(size * size * 4);
  const set = (x, y, [r, g, b, a = 255]) => { const i = (y * size + x) * 4; px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = a; };
  const BG = [63, 107, 42], SOIL = [168, 116, 42], LEAF = [196, 232, 150], STEM = [236, 246, 220];
  const s = size / 512;
  const inLeaf = (x, y, cx, cy, rx, ry, rot) => {
    const dx = x - cx, dy = y - cy, c = Math.cos(rot), si = Math.sin(rot);
    const u = dx * c + dy * si, v = -dx * si + dy * c;
    return (u * u) / (rx * rx) + (v * v) / (ry * ry) <= 1;
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (!fillSquare && Math.hypot(x - size / 2, y - size / 2) > size / 2 - 1) { set(x, y, [0, 0, 0, 0]); continue; }
    let col = BG;
    if (y > 360 * s && y < 400 * s && Math.abs(x - 256 * s) < 150 * s) col = SOIL;
    if (Math.abs(x - 256 * s) < 9 * s && y > 210 * s && y <= 365 * s) col = STEM;
    if (inLeaf(x, y, 196 * s, 222 * s, 70 * s, 34 * s, -0.55)) col = LEAF;
    if (inLeaf(x, y, 318 * s, 182 * s, 82 * s, 38 * s, 0.6)) col = LEAF;
    set(x, y, col);
  }
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) px.copy(raw, y * stride + 1, y * size * 4, (y + 1) * size * 4); // filter byte 0
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

const pub = join(import.meta.dirname, "..", "public");
await writeFile(join(pub, "icon-192.png"), draw(192, false));
await writeFile(join(pub, "icon-512.png"), draw(512, false));
await writeFile(join(pub, "icon-maskable-512.png"), draw(512, true));
await writeFile(join(pub, "apple-touch-icon.png"), draw(180, true));
console.log("icons written");
