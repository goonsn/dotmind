/**
 * Clear on pure black and about equally strong, so no project shouts over the others where they mix. The first eight
 * keep a colour-blind-checked order, so neighbours never look alike. Later
 * folders reuse the extras; the region of the brain and the key tell them apart.
 */
export const COLORS = [
  "#e8644e", "#22b0a0", "#e09a35", "#3a8fe8", "#d563b4", "#c9a83a", "#8f7df5", "#57b36a",
  "#7fb8d8", "#a3b85a", "#d98a5c", "#b79ad8", "#e0627e", "#d99686",
  "#a552d6", "#7fc4a6", "#c98a2e", "#d67f9f", "#2497b5", "#8cbf4f",
];
export const UNSORTED = "#8c8c8c";

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (c: number[]) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
export const blend = (a: string, b: string, k: number) => { const p = rgb(a), q = rgb(b); return hex(p.map((v, i) => v + (q[i] - v) * k)); };
export function luminance(c: string) {
  const [r, g, b] = rgb(c).map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Takes some of the colour out and keeps the brightness. 1 changes nothing, 0 is grey. */
export const soften = (c: string, k: number) => { if (k >= 1) return c; const [r, g, b] = rgb(c), y = 0.299 * r + 0.587 * g + 0.114 * b; return hex([r, g, b].map((v) => y + (v - y) * k)); };
export const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/** The order steps of a ramp are handed out in. However many are in use, they are spread over all of it. */
const DEALT = (() => { const at = COLORS.map((_, i) => (0.45 + i * 0.6180339887) % 1), up = [...at].sort((a, b) => a - b); return at.map((v) => up.indexOf(v)); })();
/** Twenty steps along a ramp, dealt out so that folders next to each other sit far apart on it. */
function ramp(...stops: string[]) {
  const n = COLORS.length;
  const at = (t: number) => { const x = t * (stops.length - 1); const i = Math.min(stops.length - 2, Math.floor(x)); return blend(stops[i], stops[i + 1], x - i); };
  return DEALT.map((k) => at(k / (n - 1)));
}
export const PALETTES = {
  dotmind: COLORS,
  lava: ramp("#8f1010", "#e02b12", "#ff6a13", "#ffb01f", "#fff0a0"),
  ocean: ramp("#1c49d8", "#1f8fff", "#22c7e8", "#4ff0c8", "#dcfbff"),
  forest: ramp("#1d7a3c", "#4fb64a", "#a9d84a", "#e2d97a", "#b0793c"),
  aurora: ramp("#5b2be0", "#b44dff", "#3fa9ff", "#2ff0a0", "#d8ff9e"),
  sunset: ramp("#5a2a9c", "#c2357a", "#ff5a4e", "#ff9f3d", "#ffe08a"),
  candy: ramp("#ff3d8b", "#ff8ad1", "#c79bff", "#7fb8ff", "#ffe48a"),
  neon: ramp("#ff4f8b", "#ff8a3d", "#ffd23a", "#4fe08a", "#1fe0cf", "#36b4ff", "#9b6bff"),
  ice: ramp("#5a6cff", "#8fb4ff", "#c4e6ff", "#ffffff"),
  mono: ramp("#5c5c5c", "#9a9a9a", "#ffffff"),
};
export type PaletteName = keyof typeof PALETTES;

/** Twenty shades of one colour, from deep to pale. The first few already lie far apart, so five projects never look alike. */
export function shadesOf(one: string): string[] {
  const [r, g, b] = rgb(one).map((v) => v / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo;
  const hue = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4, sat = !d ? 0 : Math.max(0.25, d / (1 - Math.abs(hi + lo - 1) || 1));
  const make = (h: number, s: number, l: number) => { const f = (n: number) => { const k = (n + h * 2 + 12) % 12; return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }; return hex([f(0), f(8), f(4)]); };
  // Deep shades lean a little one way round the colour wheel and pale ones the other, which tells them apart without leaving the colour.
  return COLORS.map((_, i) => { const t = (0.45 + i * 0.6180339887) % 1; return make(hue + (0.5 - t) * (sat ? 0.4 : 0), Math.min(1, sat), 0.3 + 0.62 * t); });
}

/** A palette as a strip that runs smoothly from end to end, for showing it. */
export function stripOf(name: PaletteName, one = ""): string[] {
  if (one) return shadesOf(one).sort((a, b) => luminance(a) - luminance(b));
  if (name !== "dotmind") return PALETTES[name].map((_, k) => PALETTES[name][DEALT.indexOf(k)]);
  const hue = (c: string) => { const [r, g, b] = rgb(c); return Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b); }, from = (c: string) => (hue(c) + 7) % (2 * Math.PI);
  return COLORS.slice(0, 8).sort((a, b) => from(a) - from(b));
}

/** The colours a look gives the dots, by their number. On a light page, pale ones are darkened until they can be seen. Colours picked by hand stay exact. */
export function paletteOf(name: PaletteName, own: Record<string, string>, page: string, vivid = 1, one = "") {
  const seen = (c: string) => { let out = c; for (let i = 0; i < 12 && contrast(out, page) < 1.9; i++) out = blend(out, luminance(page) > 0.3 ? "#000000" : "#ffffff", 0.12); return out; };
  const active = (one ? shadesOf(one) : PALETTES[name]).map((c, i) => own[i] ?? seen(soften(c, vivid)));
  const loose = own[-1] ?? seen(one ? blend(UNSORTED, soften(one, 0.8), 0.45) : UNSORTED);
  return (slot: number | null | undefined) => (slot == null || slot < 0 ? loose : active[slot % active.length]);
}
let now = (slot: number | null | undefined) => (slot == null || slot < 0 ? UNSORTED : COLORS[slot % COLORS.length]);
/** Sets the colours the window uses. */
export const usePalette = (...of: Parameters<typeof paletteOf>) => { now = paletteOf(...of); };
export const colorOf = (slot: number | null | undefined) => now(slot);
