/** The dots in the air between the brain and a table. They are the same dots, so each one is only ever in one place. */
export interface Spot { x: number; y: number; r: number; c: string }
export type Spots = Map<number, Spot>;

/** The brain signs in here, so a table can ask where its dots are. */
export const brain: { spots: () => Spots; away: (on: boolean) => void } = { spots: () => new Map(), away: () => {} };
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

let sky: HTMLCanvasElement | null = null, raf = 0, at: Spots = new Map(), stamps = new Map<string, HTMLCanvasElement>();
export const setSky = (el: HTMLCanvasElement | null) => { sky = el; };
/** Where every dot is right now, in the air or landed. */
export const placed = () => at;
export const settle = (spots: Spots) => { at = spots; };
export function clear() { cancelAnimationFrame(raf); raf = 0; sky?.getContext("2d")!.clearRect(0, 0, sky.width, sky.height); }

function stamp(color: string) {
  let s = stamps.get(color);
  if (!s) {
    s = document.createElement("canvas"); s.width = s.height = 48;
    const g = s.getContext("2d")!;
    g.fillStyle = color; g.beginPath(); g.arc(24, 24, 22, 0, 7); g.fill();
    if (stamps.size > 200) stamps.clear();
    stamps.set(color, s);
  }
  return s;
}
const ease = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - (2 - 2 * u) ** 3 / 2);
const chance = (id: number) => { const v = Math.sin(id * 12.9898) * 43758.5453; return v - Math.floor(v); };

/** Sends the dots from one place to another. `to` is asked again every frame, so they can land on something that moves. */
export function fly(o: { from: Spots; to: () => Spots; ms: number; spread: number; wait?: (id: number) => number; fade?: number; land: () => void }) {
  if (!sky) { o.land(); return; }
  cancelAnimationFrame(raf);
  const el = sky, g = el.getContext("2d")!, began = performance.now(), start = new Map(o.from);
  let landed = 0;
  const frame = (now: number) => {
    const dpr = devicePixelRatio || 1, W = Math.round(el.clientWidth * dpr), H = Math.round(el.clientHeight * dpr);
    if (el.width !== W || el.height !== H) { el.width = W; el.height = H; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.globalAlpha = landed && o.fade ? Math.max(0, 1 - (now - landed) / o.fade) : 1;
    const to = o.to(), next: Spots = new Map();
    let up = false;
    for (const [id, a] of start) {
      const b = to.get(id), luck = chance(id);
      if (!b) { next.set(id, a); if (!to.size) up = true; continue; }
      const u = Math.max(0, Math.min(1, (now - began - (o.wait?.(id) ?? luck) * o.spread) / o.ms)), e = ease(u);
      if (u < 1) up = true;
      // Each takes its own slightly bent way, and swells a little on it.
      const dx = b.x - a.x, dy = b.y - a.y, bend = Math.sin(Math.PI * e) * (luck - 0.5) * 0.34, r = a.r + (b.r - a.r) * e + Math.sin(Math.PI * e) * 0.5;
      const s = { x: a.x + dx * e - dy * bend, y: a.y + dy * e + dx * bend, r, c: e < 0.5 ? a.c : b.c };
      next.set(id, s);
      const d = (r * 48) / 22;
      g.drawImage(stamp(s.c), s.x - d / 2, s.y - d / 2, d, d);
    }
    // The ones that were not there before come up where they belong.
    for (const [id, b] of to) if (!start.has(id)) { const u = ease(Math.max(0, Math.min(1, (now - began - o.ms * 0.5) / (o.ms * 0.5)))), d = (b.r * u * 48) / 22; next.set(id, b); if (u) g.drawImage(stamp(b.c), b.x - d / 2, b.y - d / 2, d, d); }
    at = next;
    if (up && now - began < 8000) { raf = requestAnimationFrame(frame); return; }
    // What they land on is drawn a moment before the air is cleared.
    if (!landed) { landed = now; o.land(); }
    if (now - landed < Math.max(40, o.fade ?? 0)) raf = requestAnimationFrame(frame); else clear();
  };
  raf = requestAnimationFrame(frame);
}
