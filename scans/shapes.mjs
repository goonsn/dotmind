// Small pictures of all shapes for the picker, drawn from the models themselves: `node scans/shapes.mjs` writes web/public/shapes.png.
// White only, with the light in the transparency, so the page can give them any colour.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { BODIES } from "../shared/look.ts";
import { bodyOf } from "../web/src/brain/bodies.ts";
import { SCANNED, keep, read } from "../web/src/brain/scans.ts";

const SIDE = 168, FINE = 4, BIG = SIDE * FINE, names = Object.keys(BODIES), out = new Float32Array(SIDE * SIDE * names.length);
// How far a shape is turned, how big a speck is drawn, and how many notes it holds.
const HOW = {
  brain: { yaw: 0, dot: 0.02, notes: 16000 }, spine: { yaw: 3.14, dot: 0.02, notes: 12000 }, nerves: { yaw: 3.14, dot: 0.017, notes: 12000 }, grown: { yaw: 0.3, dot: 0.015, notes: 46000 },
  heart: { yaw: 0 }, skeleton: { yaw: 0.3, dot: 0.013 }, airways: { yaw: 0.1, dot: 0.015 }, foot: { yaw: 0.2 }, eye: { yaw: 0.55, dot: 0.022 }, neuron: { yaw: 0, dot: 0.014 }, net: { yaw: 0, dot: 0.014 }, dna: { yaw: 0.1, dot: 0.015 }, skull: { yaw: 0.45 }, gallbladder: { yaw: -0.6 }, ear: { yaw: 0 }, lungs: { yaw: 0.04 }, cell: { yaw: 0.1, dot: 0.014 },
};
// The growing body is put together from most of the others, so all of them are read first.
const here = new Set([...names, "backbone"].filter((name) => {
  if (!SCANNED.includes(name)) return true;
  const file = new URL(`../web/public/scans/${name}.bin`, import.meta.url);
  if (!existsSync(file)) { console.log("no file for", name); return false; }
  const b = readFileSync(file); keep(name, read(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))); return true;
}));
for (const [at, name] of names.entries()) {
  if (!here.has(name)) continue;
  const { yaw = 0.14, dot = 0.016, notes = 900 } = HOW[name] ?? {}, b = bodyOf(name, notes, name === "brain"), c = Math.cos(yaw), s = Math.sin(yaw), ct = Math.cos(0.1), st = Math.sin(0.1);
  const turn = (x, y, z) => { const u = x * c + z * s, w = -x * s + z * c; return [u, y * ct - w * st, y * st + w * ct]; };
  const spots = [], lay = b.lie && notes > 900;
  for (let i = 0; i < b.dust.n; i++) spots.push([turn(...b.dust.pos.subarray(i * 3, i * 3 + 3)), turn(...b.dust.face.subarray(i * 3, i * 3 + 3)), b.dust.speck[i * 3 + 2], dot]);
  if (notes > 900) for (let i = 0; i < b.n; i++) spots.push([turn(...b.pos.subarray(i * 3, i * 3 + 3)), lay ? turn(...b.lie.subarray(i * 4, i * 4 + 3)) : [0, 0, 0], 0.4 + 0.6 * b.shade[i], dot]);
  let [x0, x1, y0, y1] = [9, -9, 9, -9]; for (const [p] of spots) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const size = (BIG * 0.94) / Math.max(x1 - x0, y1 - y0), deep = new Float32Array(BIG * BIG).fill(-99), ink = new Float32Array(BIG * BIG);
  for (const [p, f, tone, d] of spots) {
    const faced = Math.hypot(...f) > 0.3; if (faced && f[2] < -0.02) continue;
    const light = faced ? (0.13 + 1.05 * Math.max(0, -0.5 * f[0] + 0.6 * f[1] + 0.62 * f[2]) ** 1.5 + 0.3 * (1 - Math.max(0, f[2])) ** 3) * Math.min(1.25, 0.25 + 0.75 * tone) : Math.min(1, 0.35 + 0.55 * tone) * (0.75 + 0.3 * p[2]);
    const x = (p[0] - (x0 + x1) / 2) * size + BIG / 2, y = BIG / 2 - (p[1] - (y0 + y1) / 2) * size, r = Math.max(1.5, d * size);
    for (let j = Math.max(0, Math.ceil(y - r)); j <= Math.min(BIG - 1, y + r); j++) for (let i = Math.max(0, Math.ceil(x - r)); i <= Math.min(BIG - 1, x + r); i++) {
      if ((i - x) ** 2 + (j - y) ** 2 > r * r) continue;
      const k = j * BIG + i; if (p[2] > deep[k]) { deep[k] = p[2]; ink[k] = light; }
    }
  }
  const sorted = ink.filter((v) => v > 0).sort(), top = sorted[Math.floor(sorted.length * 0.97)] || 1;
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) { let v = 0; for (let q = 0; q < FINE * FINE; q++) v += Math.min(1, ink[(j * FINE + (q >> 2)) * BIG + i * FINE + (q & 3)] / top); out[j * SIDE * names.length + at * SIDE + i] = v / (FINE * FINE); }
}
const wide = SIDE * names.length, raw = Buffer.alloc((wide * 2 + 1) * SIDE);
for (let j = 0; j < SIDE; j++) for (let i = 0; i < wide; i++) { const k = j * (wide * 2 + 1) + 1 + i * 2; raw[k] = 255; raw[k + 1] = Math.round(255 * out[j * wide + i]); }
const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const part = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), len = Buffer.alloc(4), sum = Buffer.alloc(4); len.writeUInt32BE(data.length); let c = ~0; for (const v of body) c = table[(c ^ v) & 255] ^ (c >>> 8); sum.writeUInt32BE(~c >>> 0); return Buffer.concat([len, body, sum]); };
const head = Buffer.alloc(13); head.writeUInt32BE(wide); head.writeUInt32BE(SIDE, 4); head.set([8, 4, 0, 0, 0], 8);
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", head), part("IDAT", deflateSync(raw, { level: 9 })), part("IEND", Buffer.alloc(0))]);
writeFileSync(new URL("../web/public/shapes.png", import.meta.url), png); console.log("shapes.png", png.length);
