/** The names of topics, drawn into one picture over the brain. Forty elements that move with every picture kept a slow computer busy with styles alone. The elements stay for the hand, the keyboard and screen readers, and follow more slowly. */
export interface Sign {
  el: HTMLElement; name: string; w: number; h: number; x: number; y: number; far: boolean; here?: number; level?: number; at?: number;
  /** The end of its line at the box, and the point it belongs to. */ led?: [end: number, x: number, y: number]; thin?: number;
  /** How far it has gone back, how much the pointer is on it, and whether it is held apart from the rest. */ back?: number; lit?: number; hush?: boolean; /** Where it was, and for how long it has stood there. */ was?: [x: number, y: number, secs: number];
}
interface Ink { font: string; space: string; bg: string; ink: string; edge: string; dim: string; rim: string }

/** Goes up when letters arrive that were not there yet, such as Greek ones. What was measured and drawn before that is drawn again. */
export let faces = 0;
if (typeof document !== "undefined") document.fonts?.addEventListener("loadingdone", () => { faces++; });

export class Signs {
  readonly canvas = document.createElement("canvas");
  private sheet = document.createElement("canvas"); private at = new Map<string, { y: number; w: number; h: number }>(); private key = ""; private ink: Ink | null = null; private asked = 0; private last: number[] = [];

  /** The colours have changed, so they are asked for again. */
  stale() { this.asked = 0; }

  private look(el: HTMLElement) {
    const now = performance.now(); if (this.ink && now - this.asked < 2000) return this.ink;
    this.asked = now;
    // What the style sheet says about a name in front and one behind. A probe, so no name has to change for it.
    const probe = document.createElement("span"); probe.className = "box"; probe.style.cssText = "visibility:hidden;transition:none"; el.parentElement!.append(probe);
    const s = getComputedStyle(probe), near = [s.color, s.borderTopColor], font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`, space = s.letterSpacing, bg = s.backgroundColor; probe.classList.add("far");
    const ink = { font, space, bg, ink: near[0], edge: near[1], dim: s.color, rim: s.borderTopColor }; probe.remove();
    return (this.ink = ink);
  }
  /** Every name three times: in front, behind and under the pointer. */
  private write(list: Sign[], ink: Ink, dpr: number) {
    const key = [dpr, faces, ...Object.values(ink), ...list.map((s) => `${s.name} ${s.w} ${s.h}`)].join("|"); if (key === this.key) return;
    this.key = key; this.at.clear(); this.last = [];
    const px = (v: number) => Math.ceil(v * dpr) + 2, wide = Math.max(1, ...list.map((s) => px(s.w))); let y = 0;
    for (const s of list) if (!this.at.has(s.name)) { this.at.set(s.name, { y, w: s.w, h: s.h }); y += px(s.h); }
    this.sheet.width = wide * 3; this.sheet.height = Math.max(1, y);
    const g = this.sheet.getContext("2d")!; g.font = ink.font; g.letterSpacing = ink.space === "normal" ? "0px" : ink.space; g.textBaseline = "alphabetic";
    for (const [name, r] of this.at) [[ink.ink, ink.edge], [ink.dim, ink.rim], [ink.ink, ink.ink]].forEach(([color, edge], k) => {
      g.setTransform(dpr, 0, 0, dpr, wide * k, r.y);
      // A line of a screen that shows 1.25 pixels for one is one of them wide, as the browser does it.
      const b = Math.max(1, Math.floor(dpr)) / dpr, m = g.measureText(name);
      g.fillStyle = edge; g.fillRect(0, 0, r.w, r.h); g.fillStyle = ink.bg; g.fillRect(b, b, r.w - 2 * b, r.h - 2 * b);
      g.fillStyle = color; g.fillText(name, (r.w - m.width) / 2, (r.h + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2);
    });
  }

  draw(list: Sign[], w: number, h: number, dt: number) {
    const c = this.canvas, dpr = devicePixelRatio || 1, W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; this.last = []; }
    const over = list[0]?.el.parentElement?.querySelector("span:hover"), some = list.filter((s) => (s.here ?? 0) > 0), lines: number[] = [], boxes: number[] = [];
    if (some.length) this.write(list, this.look(list[0].el), dpr);
    for (const s of some) {
      if (s.led && s.thin) lines.push(s.thin * 0.45, ...s.led);
      s.back = Math.max(0, Math.min(1, (s.back ?? +s.far) + (s.far ? dt : -dt) / 0.3)); s.lit = Math.max(0, Math.min(1, (s.lit ?? 0) + (s.el === over ? dt : -dt) / 0.3));
      const r = this.at.get(s.name); if (!r) continue;
      // It opens out of its point, from the side that is nearer to it.
      const open = 1 - (1 - s.here!) ** 3, from = s.at ?? 0, side = from <= 0.25 ? 0 : from >= 0.75 ? 1 : 0.5, x0 = (1 - open) * side * r.w, x1 = r.w - (1 - open) * (1 - side) * r.w, a = open * (s.level ?? 0) * (s.hush ? 0.35 : 1);
      if (x1 - x0 < 0.5 || a < 0.01) continue;
      // One that stands still stands on whole pixels, so it is sharp.
      const p = (s.was ??= [s.x, s.y, 0]); if (Math.abs(s.x - p[0]) + Math.abs(s.y - p[1]) < 0.06) p[2] += dt; else { p[0] = s.x; p[1] = s.y; p[2] = 0; }
      const whole = (v: number) => (p[2] > 0.2 ? Math.round(v * dpr) / dpr : v), sx = whole(s.x), sy = whole(s.y), put = (k: number, alpha: number) => { if (alpha >= 0.004) boxes.push(k, alpha, sx, sy, x0, x1, r.y, r.h); }, soft = (v: number) => v * v * (3 - 2 * v);
      if (s.lit >= 1) put(2, a); else { const back = soft(s.back); if (back > 0) put(1, a); if (back < 1) put(0, back > 0 ? a * (1 - back) : a); if (s.lit > 0) put(2, a * soft(s.lit)); }
    }
    // The same picture is not drawn a second time.
    const now = [lines.length, ...lines, ...boxes], was = this.last; if (now.length === was.length ? now.every((v, i) => v === was[i]) : now.length === 1 && !was.length) return;
    this.last = now; const g = c.getContext("2d")!, wide = this.sheet.width / 3;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.lineWidth = 1; if (this.ink) g.strokeStyle = this.ink.ink;
    for (let i = 0; i < lines.length; i += 4) { g.globalAlpha = lines[i]; g.beginPath(); g.moveTo(lines[i + 1], lines[i + 3]); g.lineTo(lines[i + 2], lines[i + 3]); g.stroke(); }
    for (let i = 0; i < boxes.length; i += 8) { const [k, alpha, x, y, x0, x1, at, tall] = boxes.slice(i, i + 8); g.globalAlpha = alpha; g.drawImage(this.sheet, wide * k + x0 * dpr, at, (x1 - x0) * dpr, tall * dpr, x + x0, y, x1 - x0, tall); }
  }
}
