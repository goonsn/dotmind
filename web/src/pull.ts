// Things that go along with a finger: a sheet that is pulled down, a row or an entry that is pushed aside.
import { type RefObject, useEffect, useRef } from "react";
import { PHONE } from "./device.ts";
import { calm } from "./flight.ts";

export interface Pull {
  axis: "x" | "y";
  /** What else may be held to pull, though it has its own use for a finger. */
  free?(at: Element): boolean;
  /** Whether it may go this way from here. 1 is right or down. */
  may?(at: Element, way: 1 | -1): boolean;
  move(by: number): void;
  /** Where it was let go, and how fast it went then, in dots a millisecond. Nothing at all when the finger was taken away from it. */
  end(by: number, speed: number): void;
}

/** What has its own use for a finger that moves. */
const OWN = "input, textarea, select, [role=slider], [contenteditable=true], .week, .no-pull";
/** So far it may tremble before it means anything. */
export const SLACK = 8;
/** Which way a finger went: nothing yet, along the axis, or across it. */
export const wayOf = (axis: "x" | "y", dx: number, dy: number): 0 | 1 | -1 | "other" => {
  const along = axis === "x" ? dx : dy, across = axis === "x" ? dy : dx;
  if (Math.max(Math.abs(along), Math.abs(across)) < SLACK) return 0;
  return Math.abs(along) > Math.abs(across) * (axis === "x" ? 1.4 : 1) ? (along > 0 ? 1 : -1) : "other";
};
/** Whether it goes on by itself: far enough, or thrown. */
export const goes = (by: number, speed: number, size: number) => Math.abs(by) > size / 3 ? !(Math.sign(speed) === -Math.sign(by) && Math.abs(speed) > 0.35) : Math.abs(by) > 24 && Math.abs(speed) > 0.5 && Math.sign(speed) === Math.sign(by);
const wide = (at: Element, el: Element) => { for (let x: Element | null = at; x && x !== el; x = x.parentElement) if (x.scrollWidth > x.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(x).overflowX)) return true; return false; };

export function pull(el: HTMLElement, o: Pull): () => void {
  let from: { x: number; y: number; at: Element } | null = null, on = false, start = 0, trace: [number, number][] = [];
  const place = (t: Touch) => (o.axis === "x" ? t.clientX : t.clientY);
  const stop = () => { const was = on; from = null; on = false; if (was) o.end(0, 0); };
  const down = (e: TouchEvent) => {
    if (e.touches.length > 1) return stop();
    const at = e.target as Element;
    from = (at.closest?.(OWN) && !o.free?.(at)) || (o.axis === "x" && wide(at, el)) ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY, at };
  };
  const move = (e: TouchEvent) => {
    if (!from) return;
    const t = e.touches[0];
    if (!on) {
      const way = wayOf(o.axis, t.clientX - from.x, t.clientY - from.y);
      if (!way) return;
      if (way === "other" || !e.cancelable || (o.may && !o.may(from.at, way))) { from = null; return; }
      // It starts where the finger is now, so nothing jumps.
      on = true; start = place(t); trace = [];
    }
    e.preventDefault();
    trace.push([e.timeStamp, place(t)]);
    if (trace.length > 12) trace.shift();
    o.move(place(t) - start);
  };
  const up = (e: TouchEvent) => {
    if (!on) { from = null; return; }
    const last = trace.at(-1)!, first = trace.find(([t]) => last[0] - t <= 90) ?? last, rested = e.timeStamp - last[0] > 90;
    on = false; from = null;
    // What was under the finger isn't pressed as well.
    if (e.cancelable) e.preventDefault();
    o.end(last[1] - start, rested || last[0] === first[0] ? 0 : (last[1] - first[1]) / (last[0] - first[0]));
  };
  el.addEventListener("touchstart", down, { passive: true });
  el.addEventListener("touchmove", move, { passive: false });
  el.addEventListener("touchend", up); el.addEventListener("touchcancel", stop);
  return () => { el.removeEventListener("touchstart", down); el.removeEventListener("touchmove", move); el.removeEventListener("touchend", up); el.removeEventListener("touchcancel", stop); };
}
/** The same for as long as something is on the page. */
export function usePull(ref: RefObject<HTMLElement | null>, o: Pull | null) {
  const now = useRef(o), had = useRef<{ el: HTMLElement; off(): void } | null>(null), axis = o?.axis;
  now.current = o;
  useEffect(() => {
    const el = o ? ref.current : null;
    if (had.current?.el === el || (!had.current && !el)) return;
    had.current?.off();
    had.current = el && axis ? { el, off: pull(el, { axis, free: (at) => !!now.current?.free?.(at), may: (at, way) => now.current?.may?.(at, way) ?? !!now.current, move: (by) => now.current?.move(by), end: (by, speed) => now.current?.end(by, speed) }) } : null;
  });
  useEffect(() => () => { had.current?.off(); had.current = null; }, []);
}

/** Slides something to where it belongs, by itself. */
export function ease(el: HTMLElement, to: string, ms: number, done?: () => void) {
  if (calm()) ms = 0;
  el.style.transition = ms ? `transform ${Math.round(ms)}ms cubic-bezier(.2,.9,.25,1)` : "none";
  el.style.transform = to || (ms ? "translate(0)" : "");
  setTimeout(() => { if (done) done(); else if (el.style.transform === "translate(0px)" || el.style.transform === "translate(0)" || !ms) { el.style.transform = to; el.style.transition = ""; } }, ms);
}
/** Whether everything around a finger is scrolled to its top. */
const atTop = (at: Element, el: Element) => { for (let x: Element | null = at; x; x = x.parentElement) { if (x.scrollTop > 0) return false; if (x === el) break; } return true; };
/** A sheet that came up from below goes down with a finger, on a phone. `itself` when it slides away by itself once it is closed. */
export function useSheet(ref: RefObject<HTMLElement | null>, close: () => void, { on = true, itself = false, free }: { on?: boolean; itself?: boolean; free?: Pull["free"] } = {}) {
  const shade = () => { const s = ref.current?.previousElementSibling as HTMLElement | null; return s?.matches(".shade:not(.bare)") ? s : null; };
  usePull(ref, PHONE && on ? {
    axis: "y", free,
    may: (at, way) => way === 1 && atTop(at, ref.current!),
    move: (by) => {
      const el = ref.current!, s = shade(), y = Math.max(0, by);
      el.style.animation = "none"; el.style.transition = "none"; el.style.transform = `translateY(${y}px)`;
      if (s) { s.style.transition = "none"; s.style.opacity = String(1 - y / el.offsetHeight); }
    },
    end: (by, speed) => {
      const el = ref.current!, s = shade(), size = el.offsetHeight;
      if (by <= 0 || !goes(by, speed, size)) { ease(el, "", 220); if (s) { s.style.transition = "opacity 0.22s"; s.style.opacity = "1"; } return; }
      if (itself) { el.style.animation = ""; el.style.transition = ""; return close(); }
      const ms = Math.min(220, (size - by) / Math.max(1.2, speed));
      if (s) { s.style.transition = `opacity ${ms}ms`; s.style.opacity = "0"; }
      ease(el, "translateY(100%)", ms, close);
    },
  } : null);
}
