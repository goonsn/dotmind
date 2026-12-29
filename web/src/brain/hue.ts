/** How far the colours are round right now, or null while they stand still. */
export let hue: [turn: number, lean: number] | null = null;
let rule: CSSStyleRule | undefined;
/** Takes the dots of the page along. The two numbers stand in a rule of their own, so only the dots are worked out again and not every element. */
export function along(to: [turn: number, lean: number] | null) {
  if (!rule) { const s = new CSSStyleSheet(); s.insertRule(".dot { --turn: 0; --lean: 0; }"); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; rule = s.cssRules[0] as CSSStyleRule; }
  const root = document.documentElement.dataset; if (!!to !== !!hue) { if (to) root.turned = ""; else delete root.turned; }
  hue = to; if (!to) return;
  to.forEach((v, i) => rule!.style.setProperty(i ? "--lean" : "--turn", ((v * 180) / Math.PI).toFixed(1)));
}

/** The same turn round the colour wheel the shader gives every project colour (TURN in scene.ts), for what is drawn outside of it. Colours go from 0 to 1. */
export function turned(c: readonly number[], by: number, lean: number, how: number): [number, number, number] {
  const same: [number, number, number] = [c[0], c[1], c[2]];
  if (how < 0.002) return same;
  const l = same.map((v) => (v >= 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92)), dot = (x: number[], y: number[]) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  const m = [[0.4122, 0.5363, 0.0515], [0.2119, 0.6807, 0.1074], [0.0883, 0.2817, 0.63]].map((r) => Math.cbrt(Math.max(0, dot(l, r))));
  let L = dot(m, [0.21045, 0.79362, -0.00407]), a = dot(m, [1.978, -2.42859, 0.45059]), b = dot(m, [0.0259, 0.78277, -0.80868]);
  const C = Math.hypot(a, b);
  if (C < 0.02) return same;
  const h = Math.atan2(b, a); let g = h + by;
  g += 0.75 * Math.sin(lean - g); L += 0.09 * (Math.cos(g - 1.75) - Math.cos(h - 1.75)); a = C * Math.cos(g); b = C * Math.sin(g);
  const n = [L + 0.39634 * a + 0.2158 * b, L - 0.10556 * a - 0.06385 * b, L - 0.08948 * a - 1.29149 * b].map((v) => v * v * v);
  return [[4.07674, -3.30771, 0.23097], [-1.26844, 2.60976, -0.34132], [-0.0042, -0.70342, 1.70761]].map((r, i) => {
    const v = Math.max(0, Math.min(1, dot(n, r)));
    return same[i] + ((v >= 0.0031308 ? 1.055 * v ** (1 / 2.4) - 0.055 : v * 12.92) - same[i]) * how;
  }) as [number, number, number];
}
