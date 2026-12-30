import { useEffect, useMemo, useRef, useState } from "react";
import type { Entry } from "../../shared/types.ts";
import { PHONE } from "./device.ts";
import { calm } from "./flight.ts";
import { moment } from "./past-time.ts";
import { showUntil } from "./past.ts";
import { takePicture } from "./picture.tsx";
import { sounds } from "./sounds.ts";
import { api, endYear, get, set, useApp } from "./store.ts";
import { useFocusBack } from "./ui.tsx";
import { type Chapter, type Shot, type Step, chapters, plain, withEnds } from "./year.ts";
import { tr } from "../../shared/lang.ts";

/** The first of these that is a few plain words. */
async function wordsOf(ids: number[]) {
  for (const id of ids) { const text = plain(await api<Entry | null>(`peek?id=${id}`).catch(() => null)); if (text) return { id, text }; }
  return null;
}
interface Hand { bolt: (el: HTMLElement | null, ids: Set<number>) => void; pulse: (ids: number[]) => void; tie: (id: number | null, others?: number[]) => void; film: (on: boolean) => void; go: (steps: Step[], there?: (k: number) => void) => void; halt: (on: boolean) => void }

/** A stretch of time as a short film. The camera travels through the brain, from one thing worth knowing to the next. */
export function Year({ hand }: { hand: Hand }) {
  const period = useApp((a) => a.year!.period), away = useApp((a) => !!a.shot), still = useRef(calm()).current;
  // It tells what was there when it began. What comes in meanwhile waits.
  const made = useMemo(() => { const a = get(); return chapters(a.brain!, a.server!.folders, period); }, []), moments = useMemo(() => { const has = new Set(made.ids), b = get().brain!; return b.ts.filter((_, i) => has.has(b.ids[i])).sort((a, b) => a - b); }, []);
  const [list, setList] = useState<Chapter[] | null>(null), [at, setAt] = useState<[number, number]>([0, 0]), [on, setOn] = useState(!still);
  const root = useRef<HTMLDivElement>(null), bar = useRef<HTMLElement>(null), spark = useRef<HTMLElement>(null), done = useRef(0);
  useFocusBack();
  const chapter = list?.[at[0]], shot = chapter?.shots[at[1]], last = !!list && at[0] === list.length - 1, over = last && at[1] === chapter!.shots.length - 1;
  useEffect(() => {
    let live = true;
    root.current?.focus({ preventScroll: true }); hand.film(true); showUntil(Infinity); if (!still) sounds.play("dots", { secs: 1.5 });
    void Promise.all([wordsOf(made.ends.first), wordsOf(made.ends.last)]).then(([a, b]) => { if (live) setList(withEnds(still ? made.chapters.map((c) => ({ ...c, shots: c.shots.slice(-1) })) : made.chapters, a, b)); });
    return () => { live = false; hand.go([]); hand.halt(false); hand.film(false); showUntil(); };
  }, []);

  // Where the camera stops, the thought itself is read out.
  const [read, setRead] = useState("");
  const lit = shot?.lit, light = (ids?: number[]) => { const y = get().year; if (y) set({ year: { ...y, lit: new Set(ids) } }); };
  useEffect(() => light(lit), [lit]);
  useEffect(() => {
    if (!shot || away) return;
    const of = new Set(shot.lit), [one, ...rest] = shot.lit, wait: number[] = []; let live = true, beat = 0;
    const thoughts = shot.hops ? shot.go.map((s) => wordsOf(s.at!)) : [];
    hand.go(shot.go, (k) => {
      if (!shot.hops) return;
      void thoughts[k].then((e) => { if (live) setRead(e?.text ?? ""); });
      const here = shot.go[k].at!, next = shot.go[k + 1]?.at; hand.pulse(here); sounds.play("dots", { secs: 0.4, loud: 0.5 });
      if (next) wait.push(window.setTimeout(() => hand.tie(here[0], next), 1100));
    });
    if (shot.bolt) wait.push(window.setTimeout(() => hand.bolt(spark.current, of), 30));
    if (shot.flash && !still) wait.push(window.setTimeout(() => hand.pulse(shot.lit), 450));
    if (shot.tie === "rest") hand.tie(one, rest);
    if (shot.tie === "kin") { const kin = api<number[]>(`kin?id=${one}`).catch(() => []); beat = still ? 0 : window.setInterval(() => hand.pulse([one]), 1300); wait.push(window.setTimeout(() => void kin.then((ids) => { if (!live) return; light([one, ...ids]); wait.push(window.setTimeout(() => hand.tie(one, ids), 60)); }), 2900)); }
    return () => { live = false; setRead(""); wait.forEach(clearTimeout); clearInterval(beat); if (shot.bolt) hand.bolt(null, of); if (shot.tie || shot.hops) hand.tie(null); };
  }, [shot, away]);

  useEffect(() => { hand.halt(!on); }, [on]);
  useEffect(() => { if (away) hand.go([]); }, [away]);

  // One clock for the words, the line that fills and the dots that come in.
  const show = (x: number) => { if (shot?.grow) showUntil(x >= 1 ? period.to : moment(moments, x), true); };
  const fill = () => { const l = chapter!.shots, all = l.reduce((s, x) => s + x.secs, 0), before = l.slice(0, at[1]).reduce((s, x) => s + x.secs, 0); if (bar.current) bar.current.style.transform = `scaleX(${still ? 1 : Math.min(1, (before + done.current) / all)})`; };
  useEffect(() => { done.current = shot?.grow && still ? shot.secs : 0; if (shot?.grow) { show(done.current / shot.secs); if (!still) sounds.play("dots", { secs: 1.5 }); } if (shot) fill(); return () => { if (shot?.grow && get().year) showUntil(Infinity); }; }, [shot]);
  useEffect(() => {
    if (!shot || !on || away || (over && done.current >= shot.secs)) return;
    let raf = 0, was = performance.now();
    const step = (now: number) => {
      done.current += Math.min(0.1, Math.max(0, now - was) / 1000); was = now; fill(); show(Math.min(1, done.current / shot.secs));
      if (done.current < shot.secs) raf = requestAnimationFrame(step); else if (!over) next(false);
    };
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf);
  }, [shot, on, away]);

  /** The next picture, or the next chapter when it was asked for by hand. */
  const next = (skip = true) => setAt(([c, s]) => (!list ? [c, s] : (!skip || list[c].key === "ends") && s < list[c].shots.length - 1 ? [c, s + 1] : c < list.length - 1 ? [c + 1, 0] : [c, s]));
  const back = () => setAt(([c]) => [Math.max(0, c - 1), 0]);
  const does = useRef({ next, back }); does.current = { next, back };
  useEffect(() => {
    if (away) return;
    const key = (e: KeyboardEvent) => {
      const button = (e.target as HTMLElement).closest?.(".year button");
      if (e.key === "Tab" || /^F\d+$/.test(e.key) || ((e.ctrlKey || e.metaKey || e.altKey) && e.key.toLowerCase() !== "k") || (button && (e.key === "Enter" || (e.key === " " && !on && over)))) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.key === "Escape") endYear(); else if (/^(?:Arrow(?:Right|Down)|PageDown|Enter)$/.test(e.key)) does.current.next(); else if (/^(?:Arrow(?:Left|Up)|PageUp)$/.test(e.key)) does.current.back(); else if (e.key === " " && !e.repeat) setOn((o) => !o);
    };
    addEventListener("keydown", key, true); return () => removeEventListener("keydown", key, true);
  }, [away, on, over]);
  // On a phone the right half goes on and the left half goes back.
  const down = useRef<{ x: number; y: number; t: number } | null>(null);
  const tap = PHONE ? {
    onPointerDown: (e: React.PointerEvent) => { down.current = { x: e.clientX, y: e.clientY, t: performance.now() }; },
    onPointerUp: (e: React.PointerEvent) => { const d = down.current; down.current = null; if (!d || (e.target as HTMLElement).closest("button") || performance.now() - d.t > 500 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) return; if (e.clientX > innerWidth / 2) next(); else back(); },
  } : {};

  return (
    <div className="year" role="dialog" aria-label={tr("Your {0}", period.label)} tabIndex={-1} ref={root} hidden={away} {...tap}>
      <i ref={spark} aria-hidden="true" />
      <div className="year-foot">
        <Words shot={shot} read={read} />
        <div className="year-does">
          {list && list.length > 1 && <div className="year-at" role="img" aria-label={tr("Part {0} of {1}", at[0] + 1, list.length)}>{list.map((c, i) => <span key={c.key}><i key={i === at[0] ? "now" : i < at[0] ? "past" : "next"} ref={i === at[0] ? bar : undefined} className={i < at[0] ? "full" : ""} /></span>)}</div>}
          <div className="row">
            {list && list.length > 1 && !PHONE && <button className="line" disabled={!at[0]} onClick={back}>{tr("Back")}</button>}
            {!over && !PHONE && <button className="line" onClick={() => next()}>{tr("Next")}</button>}
            {over && made.ids.length > 0 && <button className="line" onClick={takePicture}>{tr("Save as picture")}</button>}
            {(over || !PHONE) && <button className="line" onClick={endYear}>{tr("Close")}</button>}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The old words fade while the new ones come up. */
function Words({ shot, read }: { shot?: Shot; read: string }) {
  const [was, setWas] = useState<{ now?: Shot; old?: Shot; n: number }>({ n: 0 }), other = shot?.say !== was.now?.say;
  if (other) setWas({ now: shot, old: was.now, n: was.n + 1 });
  useEffect(() => { if (!was.old) return; const t = setTimeout(() => setWas((w) => ({ ...w, old: undefined })), 350); return () => clearTimeout(t); }, [was.n]);
  const words = (s: Shot, old: boolean) => <div key={old ? was.n - 1 : was.n} className={old ? "going" : ""} aria-hidden={old || undefined}><h1>{s.say}</h1>{s.quote || (!old && read) ? <blockquote key={read}>“{s.quote || read}”</blockquote> : s.more && <p>{s.more}</p>}</div>;
  return <div className="year-words" aria-live="polite">{was.old && words(was.old, true)}{was.now && words(was.now, false)}</div>;
}
