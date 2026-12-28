// The mouse pointers of this computer with black and white swapped, for pages with a light background.
// They are read from Windows itself, so they have the very shape the person is used to.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";

/** One picture in a few sizes: how many pixels it has for one on the page, where it points and the picture itself. */
export type Pointer = { x: number; y: number; at: [number, string][] };
const FILES = { arrow: "aero_arrow", hand: "aero_link", slide: "aero_ew" };

function png(w: number, h: number, rgba: Buffer) {
  const rows = Buffer.alloc(h * (w * 4 + 1)); for (let y = 0; y < h; y++) rgba.copy(rows, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const part = (name: string, data: Buffer) => { const b = Buffer.alloc(data.length + 12); b.writeUInt32BE(data.length); b.write(name, 4, "latin1"); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, data.length + 8)), data.length + 8); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 6], 8);
  return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), part("IHDR", head), part("IDAT", deflateSync(rows)), part("IEND", Buffer.alloc(0))]);
}

/** Every picture in a .cur file that has soft edges, with its colours turned round. */
export function flipped(file: Buffer): Pointer | null {
  const at: [number, string][] = []; let x = 0, y = 0;
  for (let i = 0; i < file.readUInt16LE(4); i++) {
    const e = 6 + i * 16, from = file.readUInt32LE(e + 12), w = file.readInt32LE(from + 4), h = file.readInt32LE(from + 8) / 2;
    if (file.readUInt32LE(from) !== 40 || file.readUInt16LE(from + 14) !== 32 || ![32, 48, 64, 96].includes(w)) continue;
    const rgba = Buffer.alloc(w * h * 4);
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      const s = from + 40 + ((h - 1 - r) * w + c) * 4, d = (r * w + c) * 4;
      rgba.fill(255 - Math.round(file[s] * 0.114 + file[s + 1] * 0.587 + file[s + 2] * 0.299), d, d + 3); rgba[d + 3] = file[s + 3];
    }
    if (w === 32) { x = file.readUInt16LE(e + 4); y = file.readUInt16LE(e + 6); }
    at.push([w / 32, `data:image/png;base64,${png(w, h, rgba).toString("base64")}`]);
  }
  return at.some(([k]) => k === 1) ? { x, y, at: at.sort((a, b) => a[0] - b[0]) } : null;
}

let kept: Record<string, Pointer> | null = null;
/** Empty where there is no Windows to read them from. The page then keeps the usual pointers. */
export function windowsPointers() {
  if (kept) return kept;
  kept = {};
  for (const [name, file] of Object.entries(FILES)) try {
    const path = join(process.env.SystemRoot ?? "C:\\Windows", "Cursors", `${file}.cur`), p = existsSync(path) ? flipped(readFileSync(path)) : null;
    if (p) kept[name] = p;
  } catch { /* A file of another kind is left alone. */ }
  return kept;
}
