// The next entry and the one before, from the one that is open: arrows, keys and a finger.
import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { type Trail, place, shown, talkOf } from "../../shared/trail.ts";
import { PHONE } from "./device.ts";
import { calm } from "./flight.ts";
import { ease, goes, usePull } from "./pull.ts";
import { get, go, num, useApp } from "./store.ts";
import { tr } from "../../shared/lang.ts";

/** Whoever steps on quickly gets the picture turned once, when it has stopped. */
export const steps = { last: 0, /** The entry it came to last. */ to: 0, way: 0 as -1 | 0 | 1, wait: () => (performance.now() - steps.last < 150 ? 150 : 0) };

/** `ahead` brings the words of the next one before it opens, so nothing flashes in between. */
export function useBeside(id: number, inTalk: boolean, on: boolean, box: RefObject<HTMLElement | null>, ahead: (id: number) => Promise<unknown>) {
  const brain = useApp((a) => a.brain), whole = useApp((a) => a.whole), filter = useApp((a) => a.view.filter), path = useApp((a) => a.path), days = useApp((a) => a.view.screen === "timeline");
  const until = useApp((a) => (!a.past ? 0 : a.past.playing ? -1 : a.past.t)), was = useRef<Trail | null>(null), order = useMemo(() => (brain && !path ? shown(brain, filter, Math.max(0, until), days) : path ?? []), [brain, filter, path, until, days]);
  const trail = useMemo(() => { const said = inTalk && whole ? talkOf(whole, id) : []; return place(said.length > 1 ? said : order, id, was.current); }, [order, inTalk, whole, id]);
  was.current = trail;
  // Pressed faster than the words arrive, it goes straight to the last one asked for.
  const aim = useRef<number | null>(null), live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  useEffect(() => { aim.current = null; }, [id]);
  const next = (way: 1 | -1) => trail?.ids[(aim.current ?? trail.at) + way];
  const step = (way: 1 | -1, from?: number) => {
    const to = next(way);
    if (!trail || to === undefined) return false;
    const at = aim.current = (aim.current ?? trail.at) + way;
    void ahead(to).catch(() => {}).then(() => {
      if (!live.current || aim.current !== at || get().view.entry !== id) return;
      const now = performance.now();
      steps.way = !from && now - steps.last < 220 ? 0 : way; steps.last = now; steps.to = to; came.current = from ?? 0;
      go({ entry: to }, get().sought, get().path);
    });
    return true;
  };
  // The new words come in from the side they were on.
  const came = useRef(0);
  useLayoutEffect(() => {
    const el = box.current, way = steps.way, wide = came.current;
    steps.way = 0; came.current = 0;
    if (!el) return;
    el.scrollTop = 0; el.style.transform = ""; el.style.transition = "";
    if (way && !calm()) el.animate([{ transform: `translateX(${way * (wide || 18)}px)`, opacity: wide ? 1 : 0 }, { transform: "none", opacity: 1 }], { duration: wide ? 220 : 170, easing: "cubic-bezier(.2,.9,.25,1)" });
  }, [id]);

  const now = useRef({ step, on }); now.current = { step, on };
  useEffect(() => {
    if (PHONE) return;
    const key = (e: KeyboardEvent) => {
      const a = get(), way = e.key === "ArrowRight" || e.code === "KeyJ" ? 1 : e.key === "ArrowLeft" || e.code === "KeyK" ? -1 : 0;
      if (!way || !now.current.on || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing) return;
      if (a.palette || a.quick || a.checks?.open || a.review || a.tour || a.talk || a.flying || a.intro || a.past?.film) return;
      if ((e.target as Element).closest?.("input, textarea, select, table, [contenteditable=true], [role=slider], [role=listbox], [role=menu], [role=radiogroup], .pop")) return;
      e.preventDefault(); now.current.step(way);
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);

  usePull(box, PHONE && on && trail ? {
    axis: "x",
    may: (_, way) => { const to = next(way > 0 ? -1 : 1); if (to !== undefined) void ahead(to).catch(() => {}); return to !== undefined; },
    move: (by) => { const el = box.current!; el.style.transition = "none"; el.style.transform = `translateX(${next(by > 0 ? -1 : 1) === undefined ? 0 : by}px)`; },
    end: (by, speed) => {
      const el = box.current!, wide = el.clientWidth, way = by > 0 ? -1 : 1;
      if (next(way) === undefined || !goes(by, speed, wide)) return ease(el, "", 220);
      ease(el, `translateX(${-way * wide}px)`, Math.min(180, (wide - Math.abs(by)) / Math.max(1.6, Math.abs(speed))), () => { if (!step(way, wide)) ease(el, "", 220); });
    },
  } : null);
  return { trail, step };
}

const Arrow = ({ way, go, off }: { way: 1 | -1; go: () => void; off: boolean }) => (
  <button className="quiet icon" aria-label={way > 0 ? tr("Next entry") : tr("Previous entry")} title={PHONE ? undefined : way > 0 ? tr("Next entry, the right arrow key") : tr("Previous entry, the left arrow key")} aria-disabled={off} onClick={off ? undefined : go}>
    <svg width="8" height="13" viewBox="0 0 8 13" fill="none" stroke="currentColor" strokeWidth="1.5"><path d={way > 0 ? "M1 1l5.5 5.5L1 12" : "M7 1L1.5 6.5 7 12"} /></svg>
  </button>
);
/** The arrows in the head of an entry, and where it stands. */
export function Beside({ trail, step }: { trail: Trail | null; step: (way: 1 | -1) => void }) {
  if (!trail || trail.ids.length < 2) return null;
  const of = num(trail.ids.length);
  return (
    <span className="beside">
      <Arrow way={-1} off={trail.at < 1} go={() => step(-1)} />
      {!PHONE && <small style={{ minWidth: `${of.length * 2 + 2}ch` }}>{tr("{0} of {1}", num(trail.at + 1), of)}</small>}
      <Arrow way={1} off={trail.at > trail.ids.length - 2} go={() => step(1)} />
    </span>
  );
}
