import type { BodyName } from "../../shared/look.ts";
import type { Word } from "./brain/scene.ts";
import { moment, share, upTo } from "./past-time.ts";
import { type BrainData, fail, get, go, set, toast } from "./store.ts";

/** Plays the record from its first day to today, and can save that as a video. */
type Hear = (t: number | null, spark: boolean) => void;
const ears = new Set<Hear>();
/** Called for every picture while time moves, far more often than the store changes. */
export const onPast = (f: Hear) => { ears.add(f); return () => { ears.delete(f); }; };
export const HELD = 2.4;

let made: { ts: number[]; days: number[] } | null = null;
/** Every entry's moment, in order. */
function days(d: BrainData) { if (made?.ts !== d.ts) made = { ts: d.ts, days: [...d.ts].sort((a, b) => a - b) }; return made!.days; }
let raf = 0, last = 0, told = 0, x = 0;
const tell = (t: number | null, spark = false) => ears.forEach((f) => f(t, spark));
function step(now: number) {
  raf = 0;
  const p = get().past, d = get().brain;
  if (!p?.playing || !d?.ids.length) return;
  x = Math.min(1, x + Math.min(0.1, (now - last) / 1000) / p.secs); last = now;
  const t = moment(days(d), x);
  tell(t, true);
  if (x >= 1) { set({ past: { ...p, t, playing: false } }); return; }
  if (now - told > 90) { told = now; set({ past: { ...p, t } }); }
  raf = requestAnimationFrame(step);
}
const roll = () => { last = performance.now(); if (!raf) raf = requestAnimationFrame(step); };

export function play() {
  const { past, brain, view } = get();
  if (!brain?.ids.length || past?.film) return;
  const l = days(brain);
  if (past?.playing) { set({ past: { ...past, playing: false } }); return; }
  if (!past || x >= 1) x = 0;
  if (!past) go({ filter: { ...view.filter, period: undefined }, entry: undefined });
  set({ viewMenu: false, past: { t: moment(l, x), playing: true, secs: past?.secs ?? 30, film: null } });
  tell(get().past!.t);
  roll();
}
export function scrub(t: number) {
  const { past, brain } = get();
  if (!past || past.film || !brain?.ids.length) return;
  const l = days(brain); t = Math.max(l[0] - 1, Math.min(l[l.length - 1], t));
  x = share(l, t); tell(t); set({ past: { ...past, t } });
}
export const pace = (secs: number) => { const p = get().past; if (p) set({ past: { ...p, secs } }); };
export function leavePast() { if (get().past?.film) { stopFilm?.(); return; } set({ past: null }); x = 0; tell(null); }

/** What the film draws with. The brain page sets it. */
export const studio: { open: ((r: { w: number; h: number; dpr: number; draw: (c: HTMLCanvasElement, words: Word[]) => void } | null) => void) | null; show: ((c: HTMLCanvasElement | null) => void) | null } = { open: null, show: null };
/** Has a shape made while the pointer rests on its button. */
export const ahead: { of: ((name: BodyName) => void) | null } = { of: null };
/** Goes back to the whole picture. Says no when it is whole already. */
export const picture = { whole: () => false };
let stopFilm: (() => void) | null = null;

export async function film() {
  const { past, brain } = get();
  if (!past || past.film || !brain?.ids.length || !studio.open) return;
  const type = ["video/mp4;codecs=avc1.640028", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
  if (!type) return fail(new Error("This device can't make videos."));
  const W = 1920, H = 1080, S = 1.5, sheet = document.createElement("canvas"); sheet.width = W; sheet.height = H;
  const c = sheet.getContext("2d", { alpha: false })!, css = getComputedStyle(document.documentElement), v = (n: string) => css.getPropertyValue(n).trim(), font = getComputedStyle(document.body).fontFamily;
  const ink = v("--ink"), soft = v("--ink2"), bg = v("--bg"), here = v("--here"), one = v("--one") || ink;
  const l = days(brain), lo = l[0], hi = l[l.length - 1], bars = new Array<number>(Math.max(26, Math.min(180, Math.ceil((hi - lo) / 604800000)))).fill(0);
  for (const t of l) bars[Math.min(bars.length - 1, Math.floor(((t - lo) / Math.max(1, hi - lo)) * bars.length))]++;
  const top = Math.max(...bars), L = 48, R = W / S - 48, B = H / S - 38;
  let t = lo - 1, n = 0;
  const draw = (picture: HTMLCanvasElement, words: Word[]) => {
    c.setTransform(1, 0, 0, 1, 0, 0); c.imageSmoothingQuality = "high"; c.globalAlpha = 1;
    c.drawImage(picture, 0, 0, W, H);
    c.setTransform(S, 0, 0, S, 0, 0); c.textBaseline = "middle";
    for (const w of words) if (w.to) { c.globalAlpha = 0.45 * w.seen; c.strokeStyle = ink; c.lineWidth = 1; c.beginPath(); c.moveTo(w.x + w.w / 2, w.y + w.h / 2); c.lineTo(...w.to); c.stroke(); }
    for (const w of words) {
      const kind = w.kind.split(" ")[0], big = kind === "big";
      c.save(); c.globalAlpha = w.seen; c.font = `${big || !kind || w.dot ? 600 : 500} ${big ? 34 : kind && !w.dot ? 12 : 13}px ${font}`;
      c.translate(w.x, w.y); if (w.turn) { c.rotate((w.turn * Math.PI) / 180); c.translate(-w.ax * w.w, 0); } else c.translate(0, w.h / 2);
      // Only the part of a name that nothing stands in front of.
      if (kind === "box") { c.fillStyle = bg; c.fillRect(0, -w.h / 2, w.w, w.h); c.strokeStyle = w.color; c.lineWidth = 1; c.strokeRect(0.5, -w.h / 2 + 0.5, w.w - 1, w.h - 1); }
      else { c.lineJoin = "round"; c.lineWidth = 4; c.strokeStyle = bg; c.strokeText(w.text, w.dot ? 13 : 0, 1); }
      if (w.dot) { c.fillStyle = w.dot; c.beginPath(); c.arc(4, 0, 3.5, 0, 7); c.fill(); }
      c.fillStyle = w.color; c.fillText(w.text, w.dot ? 13 : kind === "box" ? 6 : 0, 1); c.restore();
    }
    c.globalAlpha = 1; c.textBaseline = "alphabetic"; c.fillStyle = ink; c.font = `600 30px ${font}`; c.textAlign = "left";
    c.fillText(new Date(Math.max(lo, t)).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }), L, B - 42);
    c.textAlign = "right"; c.font = `500 17px ${font}`; c.fillStyle = soft; c.fillText(`${n.toLocaleString("en")} ${n === 1 ? "entry" : "entries"}`, R, B - 42); c.textAlign = "left";
    const step = (R - L) / bars.length, at = L + (R - L) * Math.max(0, Math.min(1, (t - lo) / Math.max(1, hi - lo)));
    bars.forEach((b, i) => { const h = b ? Math.max(1.5, (b / top) * 28) : 0.7, bx = L + i * step; c.globalAlpha = bx <= at ? 1 : 0.24; c.fillStyle = bx <= at ? one : ink; c.fillRect(bx, B - h, Math.max(0.8, step - 1), h); });
    c.globalAlpha = 1; c.fillStyle = here; c.fillRect(Math.round(at) - 1, B - 33, 1.5, 34);
  };
  const secs = past.secs, of = secs + HELD, parts: Blob[] = [];
  let cancelled = false, done = 0, was = 0, run = 0;
  window.desktop?.keepDrawing?.(true);
  studio.open({ w: W / S, h: H / S, dpr: 2.25, draw });
  studio.show?.(sheet);
  tell(t); set({ past: { ...past, t, playing: false, film: { done: 0, of } } });
  try {
    // The first pictures settle before they are kept.
    await new Promise<void>((r) => { const t = setTimeout(r, 700); stopFilm = () => { cancelled = true; clearTimeout(t); r(); }; }); if (cancelled) return;
    const cam = new MediaRecorder(sheet.captureStream(60), { mimeType: type, videoBitsPerSecond: 9e6 });
    cam.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    const ended = new Promise<void>((ok, no) => { cam.onstop = () => ok(); cam.onerror = () => no(new Error("The video could not be made.")); });
    cam.start(1000);
    await new Promise<void>((ok) => {
      stopFilm = () => { cancelled = true; ok(); };
      was = performance.now(); let shown = 0;
      const next = (now: number) => {
        if (cancelled) return;
        done += Math.min(0.25, Math.max(0, now - was) / 1000); was = now;
        x = Math.min(1, done / secs); t = moment(l, x); n = upTo(l, t); tell(t, true);
        if (now - shown > 200) { shown = now; set({ past: { ...get().past!, t, film: { done, of } } }); }
        if (done >= of) { ok(); return; }
        run = requestAnimationFrame(next);
      };
      run = requestAnimationFrame(next);
    });
    cam.stop(); await ended;
    if (!cancelled) {
      const url = URL.createObjectURL(new Blob(parts, { type: type.split(";")[0] })), a = document.createElement("a"), when = (d: number) => new Date(d).toLocaleDateString("en-GB", { month: "short", year: "numeric" });
      a.href = url; a.download = `My brain, ${when(lo)} to ${when(hi)}.${type.includes("mp4") ? "mp4" : "webm"}`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 600000);
      toast("Your video is ready");
    }
  } catch (e) { fail(e); } finally {
    cancelAnimationFrame(run); stopFilm = null; x = 1;
    window.desktop?.keepDrawing?.(false);
    studio.show?.(null); studio.open(null);
    tell(hi); set({ past: { ...get().past!, t: hi, playing: false, film: null } });
  }
}
