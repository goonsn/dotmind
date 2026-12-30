import { type PointerEvent as Hand, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { inkOn } from "../../shared/look.ts";
import { luminance } from "../../shared/palette.ts";
import type { Word } from "./brain/scene.ts";
import { Choices, Toggle } from "./controls.tsx";
import { PHONE } from "./device.ts";
import { calm } from "./flight.ts";
import { type Size, type SizeName, SIZES, fits, margins, paint, pictureName, reread, summary } from "./painter.ts";
import { studio } from "./past.ts";
import { api, get, matcher, set, toast, useApp } from "./store.ts";
import { Together, useFocusBack } from "./ui.tsx";
import { key, tr } from "../../shared/lang.ts";

/** Whether the brain is there to be looked at, with nothing open over it. */
const free = () => { const a = get(); return a.view.screen === "brain" && !!a.brain?.ids.length && !a.flying && !a.shot && !a.past?.film; };
/** Puts everything but the brain away, or brings it back. */
export function aloneWith(on = !get().alone) { if (!on || free()) set({ alone: on, ...(on && { tour: 0 }), ...(on && PHONE && { viewMenu: false, chatOpen: false, more: false }) }); }
export function takePicture() {
  if (!free()) return;
  const { look } = get();
  set({ alone: false, tour: 0, ...(PHONE && { viewMenu: false }), shot: { page: luminance(look.page) > 0.3 ? "#ffffff" : "#000000", names: false, links: look.links } });
}

/** The way back from the brain alone. It shows itself for a moment, and whenever the mouse moves. */
export function BringBack() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    let t = window.setTimeout(() => setOn(false), 3000), x = NaN, y = NaN;
    const move = (e: PointerEvent) => { const far = Math.hypot(e.screenX - x, e.screenY - y); x = e.screenX; y = e.screenY; if (!(far > 0) || e.pointerType === "touch") return; clearTimeout(t); setOn(true); t = window.setTimeout(() => setOn(false), 1600); };
    // On a phone a tap anywhere is enough.
    let at: { x: number; y: number; t: number } | null = null;
    const down = (e: PointerEvent) => { at = at || !e.isPrimary ? null : { x: e.clientX, y: e.clientY, t: performance.now() }; };
    const up = (e: PointerEvent) => { const a = at; at = null; if (a && PHONE && performance.now() - a.t < 400 && Math.hypot(e.clientX - a.x, e.clientY - a.y) < 10) aloneWith(false); };
    addEventListener("pointermove", move); addEventListener("pointerdown", down); addEventListener("pointerup", up);
    return () => { clearTimeout(t); removeEventListener("pointermove", move); removeEventListener("pointerdown", down); removeEventListener("pointerup", up); };
  }, []);
  return <button className={`bring ${on ? "on" : ""}`} onClick={() => aloneWith(false)}>{PHONE ? tr("Tap to bring it all back") : tr("Bring it all back (H)")}</button>;
}

const NAMES = Object.keys(SIZES) as SizeName[];
const SIZE_NAMES: Record<SizeName, string> = { Computer: key("Computer"), Phone: key("Phone"), Poster: key("Poster"), Square: key("Square") };
/** Above this a phone may run out of memory. It is a page of A3 at 210 dots an inch. */
const MOST = PHONE ? 8.7e6 : Infinity;
const Frame = ({ of: { w, h } }: { of: Size }) => { const k = 15 / Math.max(w, h), a = Math.round(w * k), b = Math.round(h * k); return <svg width="17" height="17" viewBox="0 0 17 17" aria-hidden="true"><rect x={(16 - a) / 2 + 0.5} y={(16 - b) / 2 + 0.5} width={a} height={b} fill="none" stroke="currentColor" /></svg>; };

/** The brain on a page of its own, just as it will be saved. */
export function Picture() {
  const shot = useApp((a) => a.shot)!, brain = useApp((a) => a.brain)!, seen = useApp((a) => a.view.filter), year = useApp((a) => a.year?.period), filter = useMemo(() => (year ? { period: year } : seen), [seen, year]), until = useApp((a) => a.past?.t ?? Infinity);
  const [name, setName] = useState<SizeName>(PHONE ? "Phone" : "Poster"), [line, setLine] = useState(true), [busy, setBusy] = useState(false), [side, setSide] = useState(Infinity);
  const root = useRef<HTMLDivElement>(null), area = useRef<HTMLDivElement>(null), sheet = useRef<HTMLCanvasElement>(null), solid = useRef<HTMLButtonElement>(null);
  const words = useMemo(() => { const m = matcher(brain, filter), lit = brain.ts.filter((t, i) => t <= until && (!m || m(i))); return summary(lit); }, [brain, filter, until]);
  const size = SIZES[name], out = fits(size, side, MOST);
  // What every picture is drawn with is read from here, so a change never has to start the studio again.
  const now = useRef({ w: size.w as number, h: size.h as number, shown: 1, line, words, shot, side, take: null as ((picture: HTMLCanvasElement, words: Word[]) => void) | null, old: null as HTMLCanvasElement | null, fade: 0 });
  Object.assign(now.current, { line, words, shot, side });
  useFocusBack();
  // What lies under the picture is out of reach.
  useLayoutEffect(() => { const under = [...root.current!.parentElement!.children].filter((x) => x !== root.current && !x.hasAttribute("inert")); under.forEach((x) => x.setAttribute("inert", "")); return () => under.forEach((x) => x.removeAttribute("inert")); }, []);
  const close = () => { if (!busy) set({ shot: null }); };

  const draw = useRef((c: CanvasRenderingContext2D, W: number, H: number, picture: HTMLCanvasElement, found: Word[]) => {
    const n = now.current, S = W / n.w, css = getComputedStyle(document.documentElement), v = (k: string) => css.getPropertyValue(k).trim(), bg = n.shot.page, ink = inkOn(bg), font = getComputedStyle(document.body).fontFamily;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high"; c.drawImage(picture, 0, 0, W, H);
    if (n.shot.names) paint(c, S, found, { ink, bg, font, as: reread({ bg: v("--bg"), ink: v("--ink") }, { bg, ink }) });
    if (n.line && n.words) { const m = margins(n, true); c.setTransform(S, 0, 0, S, 0, 0); c.font = `500 13px ${font}`; c.textAlign = "left"; c.textBaseline = "alphabetic"; c.fillStyle = ink; c.fillText(n.words, m.l, n.h - m.l); }
  });
  /** Hands the scene its size. The shape keeps the middle of the page. */
  const open = (dpr: number) => {
    const n = now.current, a = area.current!, s = sheet.current!, box = a.getBoundingClientRect();
    n.shown = Math.min((box.width - 2) / n.w, (box.height - 2) / n.h);
    s.style.width = `${n.w * n.shown}px`; s.style.height = `${n.h * n.shown}px`;
    studio.open?.({ w: n.w, h: n.h, dpr, edges: margins(n, n.line && !!n.words), draw: (picture, found) => {
      if (n.take) { n.take(picture, found); return; }
      const W = Math.round(n.w * n.shown * Math.max(1, devicePixelRatio)), H = Math.round(n.h * n.shown * Math.max(1, devicePixelRatio)), c = s.getContext("2d", { alpha: false })!;
      if (s.width !== W || s.height !== H) { s.width = W; s.height = H; }
      if (n.side === Infinity) { const g = picture.getContext("webgl2"); if (g) setSide(n.side = Math.min(g.getParameter(g.MAX_RENDERBUFFER_SIZE), ...g.getParameter(g.MAX_VIEWPORT_DIMS))); }
      draw.current(c, W, H, picture, found);
      // From one page to the other in a soft change.
      if (n.old) { const k = 1 - (performance.now() - n.fade) / 420; if (k <= 0) n.old = null; else { c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = k * k * (3 - 2 * k); c.drawImage(n.old, 0, 0, W, H); c.globalAlpha = 1; } }
    } });
  };
  useLayoutEffect(() => { open(2); solid.current?.focus({ preventScroll: true }); return () => { studio.open?.(null); }; }, []);
  useEffect(() => { const o = new ResizeObserver(() => { if (!now.current.take) open(2); }); o.observe(area.current!); return () => o.disconnect(); }, []);
  // The page takes its new shape in a moment, and the brain goes along.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const n = now.current, from = { w: n.w, h: n.h }, began = performance.now(), ms = calm() || (from.w === size.w && from.h === size.h) ? 1 : 300; let raf = 0;
    const step = () => {
      const x = Math.min(1, (performance.now() - began) / ms), k = x * x * (3 - 2 * x), at = (a: number, b: number) => (x < 1 ? Math.round(a + (b - a) * k) : b);
      n.w = at(from.w, size.w); n.h = at(from.h, size.h); open(2); if (x < 1) raf = requestAnimationFrame(step);
    };
    step(); return () => cancelAnimationFrame(raf);
  }, [name, line]);
  const turnPage = (page: string) => {
    const s = sheet.current!, n = now.current;
    if (!calm()) { const old = document.createElement("canvas"); old.width = s.width; old.height = s.height; old.getContext("2d")!.drawImage(s, 0, 0); n.old = old; n.fade = performance.now(); }
    set({ shot: { ...shot, page } });
  };

  useEffect(() => {
    // Nothing behind the picture hears a key.
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); close(); }
      else if (e.key.length === 1 && !(e.key === " " && (e.target as HTMLElement).closest?.("button"))) { e.stopPropagation(); if (e.ctrlKey || e.metaKey ? e.key.toLowerCase() === "k" : true) e.preventDefault(); }
    };
    addEventListener("keydown", key, true); return () => removeEventListener("keydown", key, true);
  });
  // A wheel over the picture may not scroll or zoom the page, so it can't be heard passively.
  useEffect(() => {
    const s = sheet.current!, wheel = (e: WheelEvent) => { e.preventDefault(); const b = s.getBoundingClientRect(), k = now.current.shown; studio.closer?.(Math.exp(-e.deltaY * 0.0012), (e.clientX - b.left) / k, (e.clientY - b.top) / k); };
    s.addEventListener("wheel", wheel, { passive: false }); return () => s.removeEventListener("wheel", wheel);
  }, []);
  const hands = useRef(new Map<number, { x: number; y: number }>());
  const down = (e: Hand) => { e.currentTarget.setPointerCapture(e.pointerId); hands.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
  const move = (e: Hand) => {
    const all = hands.current, was = all.get(e.pointerId); if (!was) return;
    const at = { x: e.clientX, y: e.clientY }, k = now.current.shown;
    if (all.size === 1) studio.hand?.((at.x - was.x) / (e.buttons > 1 ? k : 1), (at.y - was.y) / (e.buttons > 1 ? k : 1), e.buttons > 1);
    else {
      const other = [...all].find(([id]) => id !== e.pointerId)![1], b = sheet.current!.getBoundingClientRect(), far = (p: typeof at) => Math.max(20, Math.hypot(p.x - other.x, p.y - other.y));
      studio.closer?.(far(at) / far(was), ((at.x + other.x) / 2 - b.left) / k, ((at.y + other.y) / 2 - b.top) / k); studio.hand?.((at.x - was.x) / 2 / k, (at.y - was.y) / 2 / k, true);
    }
    all.set(e.pointerId, at);
  };
  const up = (e: Hand) => { hands.current.delete(e.pointerId); };

  const save = async () => {
    const n = now.current; let big: HTMLCanvasElement | null = null; setBusy(true);
    try {
      n.w = size.w; n.h = size.h; n.old = null;
      // After a change the dots are still on their way for a moment.
      for (let still = 0, t = 0; still < 6 && t < 60; t++) { await new Promise((r) => setTimeout(r, 90)); still = studio.rested?.() === false ? 0 : still + 1; }
      let want = out;
      // Where the card gives less than was asked for, the picture is taken again in what it gives.
      for (let go = 0; !big && go < 4; go++) {
        big = await new Promise<HTMLCanvasElement | null>((ok, no) => {
          const late = setTimeout(() => { n.take = null; no(new Error(tr("The picture could not be made. Try a smaller size."))); }, 12_000);
          n.take = (picture, found) => {
            clearTimeout(late); n.take = null;
            const g = picture.getContext("webgl2"), got = g ? Math.min(g.drawingBufferWidth / picture.width, g.drawingBufferHeight / picture.height) : 1;
            if (got < 0.999) { want = fits(size, side, want.W * want.H * got * got * 0.96); ok(null); return; }
            const page = document.createElement("canvas"); page.width = want.W; page.height = want.H; const c = page.getContext("2d", { alpha: false });
            if (!c) { no(new Error(tr("The picture could not be made. Try a smaller size."))); return; }
            draw.current(c, page.width, page.height, picture, found); ok(page);
          };
          open(want.dpr);
        });
      }
      open(2);
      const file = big && await new Promise<Blob | null>((ok) => big!.toBlob(ok, "image/png"));
      if (!file) throw new Error(tr("The picture could not be made. Try a smaller size."));
      if (PHONE) { if (!(await api<{ saved: boolean }>(`picture?name=${encodeURIComponent(pictureName())}`, file)).saved) { setBusy(false); return; } toast(tr("Your picture is saved")); }
      else { const url = URL.createObjectURL(file), a = document.createElement("a"); a.href = url; a.download = pictureName(); a.click(); setTimeout(() => URL.revokeObjectURL(url), 120_000); toast(tr("Your picture is ready")); }
    } catch (e) {
      // It stays open, so a smaller size is one press away.
      toast((e as Error).message);
      if (area.current) { open(2); setBusy(false); }
      return;
    } finally { now.current.take = null; if (big) big.width = big.height = 0; }
    set({ shot: null });
  };

  return (
    <div className="studio picture" aria-busy={busy} ref={root} role="dialog" aria-modal="true" aria-label={tr("Save as picture")}>
      <div ref={area}><canvas ref={sheet} role="img" aria-label={tr("Your picture, as it will be saved")} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onContextMenu={(e) => e.preventDefault()} /></div>
      <aside>
        <h3>{tr("Size")}</h3>
        <Together className="choices sizes" aria-label={tr("Size")}>{NAMES.map((k) => <button key={k} aria-pressed={k === name} onClick={() => setName(k)}><Frame of={SIZES[k]} /><span>{tr(SIZE_NAMES[k])}</span></button>)}</Together>
        <p className="small soft">{tr("{0} by {1} dots", out.W, out.H)}</p>
        <h3>{tr("Page")}</h3>
        <Choices label={tr("Page")} value={shot.page} of={[["#000000", tr("Black")], ["#ffffff", tr("White")]]} set={turnPage} />
        <div className="sets">
          <Toggle label={tr("Names")} on={shot.names} set={(names) => set({ shot: { ...shot, names } })} />
          <Toggle label={tr("Connections")} on={shot.links} set={(links) => set({ shot: { ...shot, links } })} />
          <Toggle label={tr("Line at the bottom")} on={line} set={setLine} />
        </div>
        <div className="row"><button className="solid" ref={solid} disabled={busy} onClick={() => void save()}>{busy ? tr("Saving") : tr("Save")}</button><button className="line" disabled={busy} onClick={close}>{tr("Cancel")}</button></div>
      </aside>
    </div>
  );
}
