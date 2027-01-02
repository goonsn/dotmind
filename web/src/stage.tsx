import { memo, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { tinting } from "./brain/arrange.ts";
import { type Air, BrainScene, type Edges } from "./brain/scene.ts";
import { BODIES, type BodyName } from "../../shared/look.ts";
import type { BrainData } from "../../shared/types.ts";
import { FURTHER, SMALLER } from "./brain/closer.ts";
import { leads } from "./brain/grown.ts";
import { short } from "../../shared/homes.ts";
import { SPACES } from "../../shared/spaces.ts";
import type { Cast } from "./cast.ts";
import { FolderKey } from "./folder-key.tsx";
import { HERE, PHONE } from "./device.ts";
import { Plus, SearchButton } from "./phone.tsx";
import { steps } from "./beside.tsx";
import { TodayPill } from "./today.tsx";
import { Cockpit, FlyButton } from "./fly.tsx";
import { ahead, leavePast, onPast, studio, picture } from "./past.ts";
import { luminance } from "../../shared/palette.ts";
import { WhereButton } from "./pickup.tsx";
import { BringBack, Picture } from "./picture.tsx";
import { PastHeading, Studio, TimeMachine } from "./time-machine.tsx";
import type { Step } from "./year.ts";
import { Year } from "./year.tsx";
import * as flight from "./flight.ts";
import { sounds } from "./sounds.ts";
import { api, count, detect, fail, filterBy, folderOf, get, go, importVault, isFiltered, matcher, num, onLit, open, set, setLook, stepBack, toast, useApp, useGroups, useShown, useTenants } from "./store.ts";
import { PeekTip, WayTip, useSize } from "./ui.tsx";
import { Answer, SightPanel, SlidersButton, Tour, ViewMenu } from "./view-menu.tsx";
import { tr } from "../../shared/lang.ts";

export function filterName(f: ReturnType<typeof useFilter>) {
  const names = f.folders?.map((id) => folderOf(id)?.name ?? tr("Unsorted"));
  const who = f.speaker === "me" ? tr("your words") : f.speaker === "ai" ? tr("AI words") : f.speaker === "other" ? tr("other people") : "";
  return [f.label ?? names?.join(` ${tr("and")} `), who, f.period?.label].filter(Boolean).join(", ");
}
const ALL: ReturnType<typeof useFilter> = {};
export const useFilter = () => useApp((a) => a.view.filter);

/** A record with some of its entries only. */
function only(d: BrainData, ids: Set<number>): BrainData {
  const keep = d.ids.map((_, i) => i).filter((i) => ids.has(d.ids[i])), of = (a: number[]) => keep.map((i) => a[i]);
  return { ...d, ids: of(d.ids), folder: of(d.folder), ts: of(d.ts), speaker: of(d.speaker), thread: of(d.thread), source: of(d.source), tags: of(d.tags), size: of(d.size) };
}
/** What every view is narrowed to, and the way out. */
export function Heading({ title, close, back, step, burst, explode, children }: { title?: string; close?: () => void; back?: boolean; step?: (by: number) => void; /** Whether the whole body is taken apart, if it can be. */ burst?: boolean; explode?: () => void; children?: ReactNode }) {
  const f = useFilter();
  const at = useApp((a) => a.space);
  const brain = useApp((a) => a.brain)!;
  const lit = useMemo(() => { const m = matcher(brain, f); return m ? brain.ids.reduce((n, _, i) => n + (m(i) ? 1 : 0), 0) : brain.ids.length; }, [brain, f]);
  const on = isFiltered(f), space = SPACES.find((s) => s.id === at);
  return (
    <div className={`heading ${back ? "close-up" : ""}`}>
      {back && <button className="line" onClick={stepBack}><svg width="14" height="10" viewBox="0 0 14 10" aria-hidden="true"><path d="M14 5H1.5M5.5 1l-4 4 4 4" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>{f.via ? tr(BODIES[f.via as BodyName]) : f.small ? f.label : tr("Whole body")}</button>}
      <h1>{f.small && back ? tr(BODIES[f.small as BodyName]) : on ? filterName(f) || tr("A selection") : title ?? (space?.hint ? tr(space.about) : tr("Everything"))}</h1>
      <span>{count(lit)}</span>
      {on && !back && <button className="line" onClick={() => filterBy({})}>{tr("Clear")}</button>}
      {on && lit > 0 && <><ReadThem /><WhereButton /></>}
      {burst !== undefined && !back && <Burst on={burst} explode={explode} />}
      {back && !f.small && step && <span className="turn-pages">
        <button className="line icon" aria-label={tr("Previous part")} title={tr("Previous part")} onClick={() => step(-1)}><svg width="8" height="12" viewBox="0 0 8 12"><path d="M7 1L2 6l5 5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg></button>
        <button className="line icon" aria-label={tr("Next part")} title={tr("Next part")} onClick={() => step(1)}><svg width="8" height="12" viewBox="0 0 8 12"><path d="M1 1l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg></button>
      </span>}
      {back && (f.small ? FURTHER[f.small] : SMALLER[f.part!])?.map((b) => <button key={b} className="line" title={tr("Look closer: {0}", tr(BODIES[b]))} onClick={() => filterBy({ ...f, small: b, via: f.small })}><svg width="13" height="13" viewBox="0 0 13 13" aria-hidden="true"><path d="M8.7 8.7L12.4 12.4M5.4 3.4v4M3.4 5.4h4" fill="none" stroke="currentColor" strokeWidth="1.3" /><circle cx="5.4" cy="5.4" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>{tr(BODIES[b])}</button>)}
      {back && !f.small && <Tenant />}
      {close && <button className="quiet icon shut" aria-label={tr("Close")} title={tr("Close")} onClick={close}><svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.4" /></svg></button>}
      {children}
    </div>
  );
}
const Burst = ({ on, explode }: { on: boolean; explode?: () => void }) => <button className="line burst" aria-pressed={on} title={PHONE ? undefined : on ? tr("Put the body back together (E)") : tr("See every organ on its own (E)")} onClick={explode}><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d={on ? "M1 1l4 4M5 1.8V5H1.8M13 1L9 5M9 1.8V5h3.2M1 13l4-4M5 12.2V9H1.8M13 13L9 9M9 12.2V9h3.2" : "M5 5L1 1M1 4.2V1h3.2M9 5l4-4M9.8 1H13v3.2M5 9l-4 4M1 9.8V13h3.2M9 9l4 4M9.8 13H13V9.8"} fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>{on ? tr("Put together") : tr("Exploded view")}{!PHONE && <kbd>E</kbd>}</button>;
const PULLED = "dotmind.pulled";
/** Says that the organs can be pulled, the first two times the body is taken apart. */
function PullLine({ done }: { done: boolean }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const seen = Number(localStorage.getItem(PULLED)) || 0; if (seen >= 2) return;
    const a = setTimeout(() => { setOn(true); localStorage.setItem(PULLED, String(seen + 1)); }, 1500), b = setTimeout(() => setOn(false), 11500);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);
  return <p className={`pull-line ${on && !done ? "on" : ""}`} aria-hidden={!on || done}>{PHONE ? tr("Rest a finger on an organ, then pull it. It finds its way back.") : tr("Pull an organ. It finds its way back.")}</p>;
}
/** Whose organ this is, and the way to all of that project. */
function Tenant() {
  const f = useFilter(), who = useTenants()?.[f.part ?? ""], { brain, inside } = useShown(), big = useGroups();
  const [here, all] = useMemo(() => { const own = new Set(f.ids), there = brain.folder.filter((_, i) => own.has(brain.ids[i])); return who && leads(there.map((_, i) => i), there, who.id) ? [there.filter((x) => x === who.id).length, brain.folder.filter((x) => x === who.id).length] : [0, 0]; }, [brain, f.ids, who?.id]);
  if (!who || !here) return null;
  return <><span className="tenant">{here * 2 > (f.ids?.length ?? 0) ? `${tr("Mostly")} ` : ""}<b>{short(who.name)}</b><i>{tr(", {0} of its {1}", num(here), num(all))}</i></span><button className="line tenant-all" title={tr("Every entry of {0}", who.name)} onClick={() => filterBy({ folders: inside(who.id), ...(big && { label: who.name }) })}>{PHONE ? tr("See all {0}", num(all)) : tr("All of {0}", short(who.name))}</button></>;
}
const ReadThem = () => { const s = useApp((a) => a.view.screen); return s === "timeline" ? null : <button className="line" onClick={() => go({ screen: "timeline" })}>{tr("Read them")}</button>; };

/** Keeps showing what it held when `still` began, and catches up once that ends. */
function useHeld<T>(now: T, still: boolean) { const kept = useRef(now); if (!still) kept.current = now; return kept.current; }

// Pointing at a dot redraws the stage. What lies around the picture has nothing to do with that.
const Key = memo(FolderKey), Machine = memo(TimeMachine), Head = memo(Heading), Panel = memo(SightPanel), Menu = memo(ViewMenu), Sliders = memo(SlidersButton), Search = memo(SearchButton), Fly = memo(FlyButton), Walk = memo(Tour), Past = memo(PastHeading), Film = memo(Studio);

/** Where the search window ends, from the left. The same as in style.css. */
const searchEnd = () => 14 + Math.min(620, innerWidth * 0.41);
/** On the way out to a table, or back from one. */
export type Trip = "out" | "back" | null;
interface Seen { awake: boolean; trip: Trip; landed: () => void }
/** Stays in place under the other pages, so coming back to the brain is instant. `awake` is whether it can be seen. */
export function Stage(p: Seen) { const [turn, setTurn] = useState(0); return <Shown key={turn} {...p} again={() => setTurn((n) => n + 1)} />; }
function Shown({ awake, trip, landed, again }: Seen & { again: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null), called = useRef<HTMLDivElement>(null), marks = useRef<HTMLDivElement>(null);
  const scene = useRef<BrainScene | null>(null);
  const [box, size] = useSize<HTMLElement>();
  // What is saved during a flight comes in after it, so nothing shifts around the person inside.
  const flying = useApp((a) => a.flying), brain = useHeld(useApp((a) => a.brain)!, flying), whole = useApp((a) => a.whole)!;
  const folders = useHeld(useApp((a) => a.server!.folders), flying);
  const entry = useApp((a) => a.view.entry), pick = useApp((a) => !!a.view.pickup), beside = !!entry || pick;
  const past = useApp((a) => !!a.past), filming = useApp((a) => !!a.past?.film), air = useRef<((a: Air) => void) | null>(null);
  const worn = useApp((a) => a.look), sight = useApp((a) => a.sight), shut = useApp((a) => a.shut), menu = useApp((a) => a.viewMenu);
  const own = useFilter(), filter = useApp((a) => !!a.year) ? ALL : own, chat = useApp((a) => PHONE && a.chatOpen);
  // An organ can be looked at even closer. Then only its own entries are there, in the shape of what it is made of.
  const small = filter.part && filter.small && worn.body === "grown" ? (filter.small as BodyName) : null, shot = useApp((a) => a.shot), year = useApp((a) => a.year), alone = useApp((a) => a.alone || (!!a.year && !a.shot));
  // A picture is on its own page and has its own names. Only the scene hears of it, the window stays as it is.
  const look = useMemo(() => {
    const l = small ? { ...worn, body: small } : year ? { ...worn, body: "brain" as const, turning: true, spin: 2, limit: false, glow: 0, tags: false, names: false } : worn; if (!shot) return l;
    const other = luminance(shot.page) > 0.3 !== luminance(l.page) > 0.3;
    return { ...l, page: shot.page, text: "", lines: "", links: shot.links, names: shot.names && (l.names || !shot.links), tags: shot.names, mixed: l.mixed && !l.names, ...(other && { nerveColor: "", pulseColor: "" }) };
  }, [worn, small, shot, !year]);
  const [hover, setHover] = useState<{ id: number; x: number; y: number; aim: number | null } | null>(null);
  const [way, setWay] = useState<{ label: string; color: number; ends: { label: string; ids: number[] }[]; x: number; y: number; of: unknown } | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [some, setSome] = useState<Set<number> | null>(null);
  const glow = useApp((a) => (a.year ? a.year.lit : a.glow));
  const [told, setTold] = useState({ ask: "", answer: "" });
  const [broken, setBroken] = useState(false), [lost, setLost] = useState(false);
  /** Whether the shape can be taken apart, and whether it is. The scene knows, since another shape puts it together again. */
  const [burst, setBurst] = useState({ can: false, on: false }), [tugged, setTugged] = useState(false);

  useEffect(() => {
    let s: BrainScene;
    try {
      s = new BrainScene(canvas.current!, labels.current!, called.current!, marks.current!, get().look, {
        hover: (id, x, y, aim) => {
          const box = canvas.current!.getBoundingClientRect();
          setHover((h) => (id === null ? (h ? null : h) : h && h.id === id && h.aim === aim && Math.abs(h.x - x - box.left) < 1 && Math.abs(h.y - y - box.top) < 1 ? h : { id, x: x + box.left, y: y + box.top, aim }));
        },
        pick: (id) => { if (!get().alone || (!PHONE && id !== null)) open(id ?? undefined); },
        told: setTold,
        air: (a) => air.current?.(a),
        lost: setLost,
        lacks: (name, shown) => {
          const f = get().view.filter; toast(tr("{0} could not be loaded. Try again in a moment.", tr(BODIES[name])));
          if (f.small === name) filterBy({ ids: f.ids, label: f.label, part: f.part }); else if (shown) setLook({ body: shown });
        },
        burst: (can, on) => setBurst((b) => (b.can === can && b.on === on ? b : { can, on })),
        pulled: () => setTugged(true),
        topic: (label, ids) => filterBy({ ids, label }),
        // A part that is still open only brings its notes along. It never comes back once something else was asked for.
        part: (key, label, ids, still) => { const f = get().view.filter; if (still && f.part !== key) return; if (f.part !== key || f.ids?.length !== ids.length || f.ids.some((id, i) => id !== ids[i])) filterBy({ ids, label, part: key }); },
        way: (w, x, y) => {
          const box = canvas.current!.getBoundingClientRect(), ids = get().brain!.ids;
          setWay((was) => (!w ? null : was?.of === w && was.x === x + box.left && was.y === y + box.top ? was : { label: w.label, color: typeof w.ink === "number" ? w.ink : -1, ends: was?.of === w ? was.ends : w.ends.map((e) => ({ label: e.label, ids: e.ids.map((i) => ids[i]) })), x: x + box.left, y: y + box.top, of: w }));
        },
        take: (w) => { const ids = get().brain!.ids; filterBy({ ids: w.ends.flatMap((e) => e.ids.map((i) => ids[i])), label: `${w.label}, ${w.ends.map((e) => e.label).join(` ${tr("to")} `)}` }); },
      });
    } catch (e) { console.error(e); setBroken(true); return; }
    scene.current = s;
    const off = onLit((ids) => s.pulse(ids));
    flight.brain.spots = () => s.spots(); flight.brain.away = (on) => s.away(on); flight.brain.back = (secs) => s.comeBack(secs);
    Object.assign(flight.door, { expect: () => s.expect(), letIn: (id?: number) => s.letIn(id), pulse: (id: number) => s.pulse([id]), tie: (id: number | null, others?: number[]) => s.tie(id, others), places: (ids: number[]) => s.homesOf(ids), spot: (id: number) => { const p = s.spots(id).get(id), at = canvas.current?.getBoundingClientRect(); return p && at && p.r ? { ...p, x: p.x + at.left, y: p.y + at.top } : undefined; } });
    flight.brain.tone = (c) => { const v = flight.parts(c), t = s.hueNow(v.map((x) => x / 255)); return `rgb(${t.map((x) => Math.round(x * 255)).join()})`; };
    const late = onPast((t, spark) => s.setUntil(t, spark));
    studio.open = (r) => s.film(r); studio.hand = (dx, dy, slide) => s.hand(dx, dy, slide); studio.closer = (by, x, y) => s.nearer(by, x, y); studio.rested = () => s.rested; ahead.of = (name) => s.prepare(name); picture.whole = () => s.stepOut();
    return () => { off(); late(); studio.open = studio.hand = studio.closer = studio.rested = null; ahead.of = null; picture.whole = () => false; s.dispose(); scene.current = null; };
  }, []);
  const seen = awake || trip === "out";
  useEffect(() => { scene.current?.setAwake(seen); if (!awake) { setHover(null); setWay(null); } }, [awake, seen]);
  // Coming back from a table, its dots fly to where they belong. The brain may well have turned by the time they land.
  useEffect(() => {
    if (trip !== "back") return;
    flight.brain.back(1.3);
    flight.fly({ from: flight.placed(), to: flight.brain.spots, ms: 1000, spread: 380, home: true, heard: true, land: () => { flight.brain.away(false); landed(); } });
  }, [trip]);
  useEffect(() => { scene.current?.setLook(look); }, [look]);
  useEffect(() => { sounds.setLoud(look.sounds ? look.soundLoud : 0); }, [look.sounds, look.soundLoud]);
  const picked = useApp((a) => a.picked);
  useEffect(() => { if (picked) scene.current?.stand(); }, [picked]);

  // An open note needs the room the menu takes in a small window. The menu folds away for it and comes back after.
  const crowded = beside && size.w < 1080, [asked, setAsked] = useState(false), closed = shut || (crowded && !asked);
  useEffect(() => { if (!crowded) setAsked(false); }, [crowded]);
  const [low, setLow] = useState(0), panel = sight.on && !closed, wide = size.w > 560, fold = !PHONE && size.w < (menu ? 1000 : 700);
  // Beside a search the brain makes room, so what is found can be seen. An arrangement stays where it was laid out.
  const search = useApp((a) => a.palette) && !PHONE && size.w > 0 && sight.mix < 0.5 && innerWidth > 900 ? searchEnd() + 26 - (box.current?.getBoundingClientRect().left ?? 0) : 0, aside = search > 0 && size.w - search >= 284 ? search : 0;
  // It sinks a little under the box for a quick thought, so whatever is kept there can be seen to land.
  const quick = useApp((a) => a.quick > 0), under = quick && !PHONE && size.h > 0 && sight.mix < 0.5 ? Math.min(size.h * 0.4, innerHeight * 0.13 + (window.desktop ? 32 : 0) + 98 - (box.current?.getBoundingClientRect().top ?? 0)) : 0;
  // A small stage has room for one of the two, so the one that opens closes the other.
  const slim = !PHONE && size.w > 0 && size.w < 900, both = useRef(false), had = useRef(false);
  useEffect(() => { if (slim && menu && panel && !both.current) set(had.current ? { viewMenu: false } : { shut: true }); both.current = slim && menu && panel; had.current = menu; }, [slim, menu, panel]);
  const card = beside ? Math.min(396, Math.round(size.w * 0.6)) + 16 : 0;
  // With only the brain left it gets the whole window. The canvas keeps that until everything is back, so nothing is cut off on the way.
  const [spread, setSpread] = useState(false); if (alone && !spread) setSpread(true);
  useEffect(() => { if (alone || !spread) return; const t = setTimeout(() => setSpread(false), 700); return () => clearTimeout(t); }, [alone, spread]);
  const flown = useRef(false); useLayoutEffect(() => { if (flown.current !== spread) scene.current?.rebox(); flown.current = spread; }, [spread]);
  useEffect(() => { if ((alone || shot) && (beside || flying || !seen)) set({ alone: false, shot: null, year: null }); }, [alone, !shot, beside, flying, seen]);
  useEffect(() => {
    const own: Edges = PHONE ? { l: 14, r: 14, t: Math.max(low, filter.part ? 138 : 78), b: chat ? size.h * 0.67 : entry ? size.h * 0.6 + 8 : menu || panel ? size.h * 0.56 + 8 : quick ? 140 : sight.on ? 203 : 108, card: !!entry } : flying ? { l: 0, r: beside ? card : 0, t: 0, b: 0 } : aside ? { l: aside, r: 24, t: 62, b: 62, wall: true } : { l: !wide ? 24 : panel ? 340 : crowded || fold ? 24 : 258, r: beside ? card : menu && wide ? 312 : 42, t: Math.max(low, 62, under), b: 62, wall: panel, card: beside };
    if (!spread) { scene.current?.setEdges(own); return; }
    if (year && alone) { scene.current?.setEdges(PHONE ? { l: 14, r: 14, t: 40, b: innerHeight * 0.36 } : { l: 40, r: 40, t: 40, b: 150 }); return; }
    const c = canvas.current!.getBoundingClientRect(), b = box.current!.getBoundingClientRect(), all = Math.max(28, Math.min(c.width, c.height) * 0.06);
    scene.current?.setEdges(alone ? { l: all, r: all, t: all, b: all } : { ...own, l: own.l + b.left - c.left, r: own.r + c.right - b.right, t: own.t + b.top - c.top, b: own.b + c.bottom - b.bottom, out: b.left - c.left });
  }, [low, flying, panel, wide, fold, menu, crowded, card, !entry, beside, chat, size.h, PHONE && !!filter.part, aside, under, PHONE && quick, PHONE && sight.on, spread, alone, !year, size.w]);

  // Colours and counts matter to the layout, names only to labels.
  const big = useHeld(useGroups(), flying), full = big?.brain ?? brain, sets = big?.folders ?? folders;
  const data = useMemo(() => (small ? only(full, new Set(filter.ids)) : full), [full, small, small && filter.ids]);
  const dots = useRef(data); dots.current = data;
  const lives = useHeld(useTenants(), flying), living = small ? "{}" : JSON.stringify(Object.fromEntries(Object.entries(lives ?? {}).map(([organ, f]) => [organ, f.id])));
  const shape = sets.map((f) => `${f.id}:${f.color}:${f.count}:${f.name}`).join();
  const paint = `${look.palette}${look.one}${look.oneAll}${JSON.stringify(look.own)}${look.page}${look.vivid}`;
  const tint = sight.tint, even = sight.size, newest = sight.newest;
  useEffect(() => { if (scene.current) scene.current.within = !!small; scene.current?.setData(data, sets, tinting(data, sets, tint), newest, even, JSON.parse(living)); }, [data, shape, paint, look.body, look.stem, look.back, look.whole, look.mixed && !look.names, tint, newest, even, living]);
  // A flight goes through what is showing. Halfway between the two there is nothing to fly through.
  const goal = flying ? Math.round(sight.mix) : year ? 0 : sight.mix;
  useEffect(() => { if (flying) scene.current?.setMix(goal); scene.current?.fly(flying); if (flying) { setHover(null); setWay(null); } }, [flying]);
  const plan = JSON.stringify([sight.kind, sight.mode, sight.first, sight.firstOrder, sight.then, sight.thenOrder, sight.counts, sight.scatter, sight.flat, sight.unsorted, sight.keep, sight.merge, sight.split]);
  useEffect(() => { scene.current?.setSight({ ...sight, mix: goal }, small ? null : matcher(brain, filter), data); }, [plan, filter, data, shape]);
  useEffect(() => { scene.current?.setMix(goal); }, [goal]);
  useEffect(() => {
    const m = over !== null ? (i: number) => data.folder[i] === over : glow ? (i: number) => glow.has(data.ids[i]) : some ? (i: number) => some.has(i) : small ? null : matcher(brain, filter);
    // A few stand out. When it is half of everything, that would only be a crowd.
    scene.current?.setFound(glow && over === null && (!year || glow.size < data.ids.length * 0.03) ? Math.max(0, Math.min(1, 1.3 - (2.4 * glow.size) / Math.max(1, data.ids.length))) : 0);
    scene.current?.setLit(m && ((i) => (m(i) ? 1 : glow && over === null ? (year ? (glow.size >= data.ids.length * 0.03 ? 0.22 : 0.5) : 0.3) : 0)), data);
  }, [data, shape, paint, look.body, look.stem, look.back, look.whole, look.mixed && !look.names, tint, newest, even, living, filter, over, some, glow]);
  useEffect(() => { scene.current?.point(over); }, [over, living]);
  // Only the growing body has parts to be close to. Any other shape is seen whole.
  const close = look.body === "grown" && goal < 0.5 && !flying && !past ? filter.part ?? null : null;
  useEffect(() => { if (!small) scene.current?.setPart(close); }, [close, small]);
  useEffect(() => { if (filter.part && worn.body !== "grown") filterBy({}); }, [worn.body, filter.part]);
  // What was written later than the day that shows brings you back to today.
  useEffect(() => { const p = get().past, i = entry && p && !p.film ? brain.ids.indexOf(entry) : -1; if (i >= 0 && brain.ts[i] > p!.t) leavePast(); }, [entry]);
  const known = useMemo(() => new Map<number, number[]>(), [brain]);
  useEffect(() => {
    if (!entry) { scene.current?.select(null); return; }
    let live = true;
    const turn = () => {
      const had = known.get(entry); if (had) scene.current?.select(entry, had);
      api<number[]>(`kin?id=${entry}`).then((ids) => { if (had?.join() === ids.join()) return; known.set(entry, ids); if (live) scene.current?.select(entry, ids); }).catch(() => {});
    }, late = steps.wait(), t = late ? setTimeout(turn, late) : void turn();
    return () => { live = false; clearTimeout(t); };
  }, [entry, brain]);
  const tiedTo = useRef<{ whole: unknown; from?: string } | null>(null);
  useEffect(() => {
    if (!look.links && !flying) return;
    // While entries keep coming in, the connections on the screen stay, and new ones are worked out once it is quiet.
    let live = true; const { whole, server } = get(), from = server?.record, was = tiedTo.current;
    const t = setTimeout(() => { tiedTo.current = { whole, from }; void Promise.all([api<number[]>("ties").catch(() => null), api<[string, number[]][]>("topics").catch(() => [])]).then(([pairs, topics]) => { if (live) { scene.current?.setTopics(topics); scene.current?.setTies(pairs); } }); }, was && was.whole !== whole && was.from === from ? 3000 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [look.links || flying, brain]);
  // Resting on a dot shows what it is connected to. Passing over one doesn't, so the picture stays calm under a moving hand.
  const rest = look.ties && hover ? hover.id : null;
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      if (rest === null) { scene.current?.tie(null); return; }
      const ids = known.get(rest) ?? await api<number[]>(`kin?id=${rest}`).catch(() => []);
      known.set(rest, ids);
      if (live) scene.current?.tie(rest, ids);
    }, rest === null ? 90 : 130);
    return () => { live = false; clearTimeout(t); };
  }, [rest, known]);
  const tied = useApp((a) => (a.view.filter.tied ? a.view.filter.ids : undefined));
  useEffect(() => { scene.current?.keepTied(tied ? [tied[0], tied[1]] : null); }, [tied]);
  // A row that goes away under the pointer never says that the pointer left it.
  useEffect(() => { setSome(null); }, [panel, sight.kind, goal > 0.5]);
  useEffect(() => { setOver(null); setSome(null); }, [flying, filming]);
  const onOver = useCallback((id: number | null) => setOver(id), []), step = useCallback((by: number) => scene.current?.next(by), []);
  // Only the whole body comes apart: not in an arrangement, not from inside, and not one organ.
  const bursts = burst.can && awake && look.body === "grown" && goal < 0.5 && !flying && !filming && (!past || burst.on) && !close && !small && !broken, explode = useCallback(() => scene.current?.explode(), []);
  useEffect(() => {
    if (!bursts) return;
    const key = (e: KeyboardEvent) => {
      const a = get();
      if (e.key.toLowerCase() !== "e" || e.ctrlKey || e.metaKey || e.altKey || e.repeat || a.palette || a.review || a.tour || (e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]")) return;
      e.preventDefault(); explode();
    };
    addEventListener("keydown", key); return () => removeEventListener("keydown", key);
  }, [bursts, explode]);
  const cast = useCallback<Cast>((el, of, wait) => scene.current?.cast(el, of, wait), []);
  const hand = useMemo(() => ({
    bolt: (el: HTMLElement | null, ids: Set<number>) => scene.current?.cast(el, (i) => ids.has(dots.current.ids[i]), 0, true),
    pulse: (ids: number[]) => scene.current?.pulse(ids), tie: (id: number | null, others?: number[]) => scene.current?.tie(id, others), film: (on: boolean) => { if (scene.current) scene.current.rolling = on; }, go: (steps: Step[], there?: (k: number) => void) => scene.current?.roam(steps, there), halt: (on: boolean) => { if (scene.current) scene.current.halt = on; },
  }), []);
  const flip = useCallback(() => (crowded && !shut ? setAsked((a) => !a) : set({ shut: !shut })), [crowded, shut]);
  // A graph says what it shows, with its panel open, folded or gone.
  const answering = !panel && !crowded && !flying && goal > 0.5, answer = useMemo(() => answering && <Answer {...told} />, [answering, told]);
  // The picture starts under the last line of it.
  useEffect(() => {
    const el = answering || PHONE ? box.current?.querySelector<HTMLElement>(".heading") : null; if (!el) return setLow(0);
    const look = () => setLow(el.offsetTop + el.offsetHeight + 14), o = new ResizeObserver(look); o.observe(el); look(); return () => o.disconnect();
  }, [answering, answer, past, filter, sight.on]);

  const empty = !whole.ids.length;
  return (
    <section className={`stage ${aside ? "searched" : ""} ${trip ? `trip-${trip}` : ""} ${panel ? "with-sight" : sight.on ? "with-shut" : ""} ${filming ? "filming" : flying ? "flying" : ""} ${slim ? "slim" : ""} ${spread ? "wide" : ""} ${alone ? "alone" : ""} ${card && !PHONE ? `carded ${size.w - card < 330 ? "narrow" : ""}` : ""}`} aria-label={tr("Your brain")} ref={box} hidden={!seen}>
      <canvas ref={canvas} role="img" aria-label={tr("Your brain: {0} in {1}", count(brain.ids.length), count(folders.filter((f) => f.count).length, tr("project"), tr("projects")))} />
      <div className="ball-names" ref={labels} aria-hidden="true" />
      <div className="ball-names parts" ref={called} aria-hidden="true" />
      <div className="ball-names marks" ref={marks} aria-hidden="true" />
      {broken && <p className="center soft">{tr("This window can't draw in 3D. The other views still work.")}</p>}
      {lost && !broken && <div className="center soft stopped"><span>{tr("The picture stopped. The rest still works.")}{" "}<button className="line" onClick={again}>{tr("Draw it again")}</button></span></div>}
      {!empty && <Film />}
      {empty ? <Welcome /> : flying ? <Cockpit hear={air} scene={() => scene.current} /> : filming ? null : (
        <>
          {past ? <Past>{bursts && <Burst on explode={explode} />}</Past> : <Head back={!!close || !!small} step={step} burst={bursts ? burst.on : undefined} explode={explode}>{answer}</Head>}
          {!brain.ids.length && <p className="center soft boxed"><span>{tr("No projects in this space yet. Choose them at the bottom of the menu.")}</span></p>}
          <div className="under" inert={panel || crowded}><Key onOver={onOver} cast={cast} fold={fold} /></div>
          {sight.on && <Panel told={told} onOver={setSome} cast={cast} shut={closed} flip={flip} />}
          <Machine />
          {bursts && burst.on && !past && <PullLine done={tugged} />}
        </>
      )}
      {!beside && !flying && !filming && <Sliders />}
      {PHONE && !beside && !filming && !broken && <><TodayPill /><Search /><Plus /></>}
      {!beside && !flying && !filming && !empty && !broken && !(sight.flat && sight.mix >= 0.5) && <Fly />}
      {menu && !beside && !flying && !filming && <Menu />}
      {!flying && !filming && !menu && !panel && !(PHONE && (beside || chat)) && <Walk />}
      {!flying && !spread && !shot && hover && hover.aim !== null && hover.aim !== entry && <PeekTip id={hover.aim} x={hover.x} y={hover.y} />}
      {way && !hover && !spread && !shot && <WayTip {...way} />}
      {alone && !year && <BringBack />}
      {year && seen && <Year key={`${year.period.from} ${year.period.to}`} hand={hand} />}
      {shot && !empty && <Picture />}
    </section>
  );
}

function Welcome() {
  const vault = useApp((a) => a.found?.vaults.filter((v) => v.notes).sort((a, b) => b.notes - a.notes)[0]);
  const found = useApp((a) => a.found);
  const imp = useApp((a) => a.server!.importing), notes = useApp((a) => a.server!.notes.length);
  useEffect(() => { void detect(); }, []);
  return (
    <div className="welcome">
      <h1>{notes ? tr("No dots yet") : tr("Nothing in here yet")}</h1>
      <p>{tr("{0}Every message and thought you bring in becomes a dot. Each project gets its own colour. It all stays on this {1}.", notes > 0 && `${tr("What you wrote is under Notes.")} `, HERE)}</p>
      {imp ? <p className="soft">{tr("Bringing in conversation {0} of {1}", num(imp.done), num(imp.total))}</p> : (
        <div className="row">
          {PHONE && <button className="solid" onClick={() => { set({ pairing: "join" }); go({ screen: "connections" }); }}>{tr("Connect your computer")}</button>}
          {!!found?.claudeCode && <button className="solid" onClick={() => api("setting", { key: "live:claude-code", value: "on" }).catch(fail)}>{tr("Bring in my {0} Claude Code sessions", num(found.claudeCode))}</button>}
          {vault && <button className={found?.claudeCode ? "line" : "solid"} onClick={() => importVault(vault.path)}>{tr("Import my Obsidian vault")}</button>}
          <button className="line" onClick={() => go({ screen: "bring-in" })}>{found?.claudeCode ? tr("Other sources") : tr("Bring something in")}</button>
          <button className="line" onClick={() => api("setting", { key: "sample", value: "on" }).catch(fail)}>{tr("Look around a sample")}</button>
        </div>
      )}
    </div>
  );
}
