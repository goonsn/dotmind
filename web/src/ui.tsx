import { LOGO_DOTS } from "./logo.ts";
import { type ComponentProps, type CSSProperties, type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SOURCE_NAMES } from "../../shared/types.ts";
import { colorOf } from "../../shared/palette.ts";
import { type Entry, api, clock, day, folderOf, tintOf, open, renumbered } from "./store.ts";
import { bare } from "./words.tsx";
import { PHONE } from "./device.ts";
import { place, tr } from "../../shared/lang.ts";

export const Dot = ({ color, size = 8 }: { color: number | null | undefined; size?: number }) => (
  <i className="dot" style={{ "--c": colorOf(color), background: colorOf(color), width: size, height: size } as CSSProperties} />
);

export const whoOf = (e: Entry) => (e.speaker === "me" ? tr("You") : e.author);
export const sourceOf = (e: Entry) => tr(SOURCE_NAMES[e.source] ?? e.source);
/** What follows the name of whoever wrote it. */
export const fromOf = (e: Entry) => (e.source === "written" ? tr(", written here") : ` ${tr("in {0}", sourceOf(e))}`);

const peeks = new Map<number, Entry | null>();
/** Fetches a short look at an entry once the pointer rests on it. */
export function usePeek(id: number | null) {
  const [entry, setEntry] = useState<Entry | null>(null);
  useEffect(() => {
    if (id === null) { setEntry(null); return; }
    const known = peeks.get(id);
    if (known) { setEntry(known); return; }
    let live = true;
    const t = setTimeout(() => api<Entry | null>(`peek?id=${id}`).then((e) => { peeks.set(id, e); if (peeks.size > 800) peeks.clear(); if (live) setEntry(e); }).catch(() => {}), 45);
    return () => { live = false; clearTimeout(t); };
  }, [id]);
  return entry && entry.id === id ? entry : null;
}
export const forgetPeeks = () => peeks.clear();
renumbered.add(forgetPeeks);

/** The entries an answer names, without those that are gone or kept private. */
export function useSources(ids: number[]) {
  const [found, setFound] = useState(() => new Map(ids.map((id) => [id, peeks.get(id)] as const))), want = ids.join();
  useEffect(() => {
    if (!want) return;
    let live = true;
    void Promise.all(want.split(",").map(async (s) => { const id = +s; if (!peeks.get(id)) peeks.set(id, await api<Entry | null>(`peek?id=${id}`).catch(() => null)); return [id, peeks.get(id)] as const; })).then((all) => { if (live) setFound(new Map(all)); });
    return () => { live = false; };
  }, [want]);
  return found;
}

/** A card that follows the pointer and stays inside the window. */
export function Tip({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const w = el.offsetWidth, h = el.offsetHeight;
    const left = x + 16 + w > innerWidth - 8 ? x - w - 14 : x + 16;
    const top = Math.max(8, Math.min(innerHeight - h - 8, y + 14));
    el.style.transform = `translate(${Math.max(8, left)}px, ${top}px)`;
  });
  return createPortal(<div className="tip" ref={ref} role="tooltip">{children}</div>, document.body);
}
export function PeekTip({ id, x, y }: { id: number | null; x: number; y: number }) {
  const e = usePeek(id);
  if (!e) return null;
  const f = folderOf(e.folderId);
  return (
    <Tip x={x} y={y}>
      <div className="tip-head"><Dot color={tintOf(e.folderId)} /> {f?.name ?? tr("Unsorted")} <span>{day(e.ts)}</span></div>
      <p>{e.text}</p>
      <div className="tip-foot">{whoOf(e)}{fromOf(e)}</div>
    </Tip>
  );
}

/** What one line of a drawing joins, with the newest words from both ends. */
export function WayTip({ label, color, ends, x, y }: { label: string; color: number; ends: { label: string; ids: number[] }[]; x: number; y: number }) {
  const [some, setSome] = useState<Entry[]>([]);
  const want = ends.flatMap((e) => e.ids.slice(-2)).join();
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => Promise.all(want.split(",").map(async (id) => peeks.get(+id) ?? await api<Entry | null>(`peek?id=${id}`))).then((l) => { if (live) setSome(l.filter((e): e is Entry => !!e)); }).catch(() => {}), 90);
    return () => { live = false; clearTimeout(t); };
  }, [want]);
  return (
    <Tip x={x} y={y}>
      <div className="tip-head"><Dot color={color} /> {label}</div>
      <div className="tip-ways">{ends.map((e) => (
        <div key={e.label}>
          <div className="tip-row">{e.label}<b>{e.ids.length.toLocaleString(place("en"))}</b></div>
          {some.filter((s) => e.ids.includes(s.id)).map((s) => <p key={s.id}>{s.text}</p>)}
        </div>
      ))}</div>
      <div className="tip-foot">{tr("{0} the line to see them all", PHONE ? tr("Tap") : tr("Click"))}</div>
    </Tip>
  );
}

/** A numbered source mark after a line of a note, or in an answer, where `n` is its number. */
export function Cite({ id, entry, n }: { id: number; entry?: Entry; n?: number }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  return (
    <>
      <button className={n ? "cite no" : "cite"} aria-label={tr("Source: {0}", entry ? day(entry.ts) : tr("entry {0}", id))} onClick={() => open(id)}
        onMouseMove={(e) => setAt({ x: e.clientX, y: e.clientY })} onMouseLeave={() => setAt(null)}>
        {n ?? <Dot color={tintOf(entry?.folderId)} size={7} />}
      </button>
      {at && <PeekTip id={id} {...at} />}
    </>
  );
}

export function EntryRow({ e, active, showFolder = true }: { e: Entry; active?: boolean; showFolder?: boolean }) {
  const f = folderOf(e.folderId);
  return (
    <button className={`entry ${e.speaker} ${active ? "on" : ""}`} onClick={() => open(e.id)}>
      <span className="entry-head">
        <Dot color={tintOf(e.folderId)} />
        <b>{whoOf(e)}</b>
        {showFolder && <span>{f?.name ?? tr("Unsorted")}</span>}
        <time>{day(e.ts)}, {clock(e.ts)}</time>
      </span>
      <span className="entry-text" dir="auto">{bare(e.text)}</span>
    </button>
  );
}

export function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return <button role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)}><i /></button>;
}

/** Buttons that belong together: Tab stops at them once, at the chosen one, and the arrow keys go from one to the next. */
export function Together({ role = "toolbar", onBlur, ...rest }: ComponentProps<"div">) {
  const box = useRef<HTMLDivElement>(null), all = () => [...box.current!.querySelectorAll<HTMLElement>("button")];
  const settle = () => { if (!box.current) return; const of = all(), on = of.find((b) => b === document.activeElement) ?? of.find((b) => b.matches("[aria-pressed=true], [aria-selected=true]")) ?? of[0]; for (const b of of) b.tabIndex = b === on ? 0 : -1; };
  useLayoutEffect(settle);
  return <div {...rest} role={role} ref={box} onBlur={(e) => { onBlur?.(e); settle(); }} onKeyDown={(e) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: -99, End: 99 }[e.key], of = all(), at = of.indexOf(document.activeElement as HTMLElement);
    if (!by || at < 0 || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); e.stopPropagation();
    of[Math.abs(by) > 1 ? (by > 0 ? of.length - 1 : 0) : (at + by + of.length) % of.length].focus(); settle();
  }} />;
}

/** A list that saves what is picked. The arrow keys and letters only move the choice: it counts on Enter, or when the field is left. */
export function Select({ value, onPick, ...rest }: Omit<ComponentProps<"select">, "value" | "onChange"> & { value: string | number; onPick: (v: string) => void }) {
  const [at, setAt] = useState<string | null>(null), keyed = useRef(false);
  const take = (v: string | null) => { setAt(null); if (v !== null && v !== String(value)) onPick(v); };
  return <select {...rest} value={at ?? value} onPointerDown={() => { keyed.current = false; }} onBlur={() => take(at)}
    onKeyDown={(e) => { keyed.current = e.key !== "Enter"; if (e.key === "Enter") take(at); if (e.key === "Escape" && at !== null) { e.stopPropagation(); setAt(null); } }}
    onChange={(e) => (keyed.current ? setAt(e.target.value) : take(e.target.value))} />;
}

/** Closes on a click outside of what it hangs on. The button that opened it closes it by itself. */
export function Popover({ children, close, className = "", back = true }: { children: ReactNode; close: () => void; className?: string; /** Off where the focus never goes into it. */ back?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const out = (e: PointerEvent) => { if (!ref.current?.parentElement?.contains(e.target as Node)) close(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
    document.addEventListener("pointerdown", out, true);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", out, true); document.removeEventListener("keydown", esc, true); };
  }, [close]);
  useFocusBack(back);
  return <div className={`pop ${className}`} ref={ref}>{children}</div>;
}

/** Something that opened by itself or over the page: the focus goes back to where it was when it closes. */
export function useFocusBack(back = true) {
  const [from] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(() => () => { if (back) focusBack(from); }, []);
}
const lost = () => !document.activeElement || document.activeElement === document.body;
// A row that was drawn again, as after a change of its project, is found by its number.
const focusBack = (to: HTMLElement | null) => { setTimeout(() => { if (lost() && to) (to.isConnected ? to : to.dataset.id ? document.querySelector<HTMLElement>(`button[data-id="${to.dataset.id}"]`) : null)?.focus({ preventScroll: true }); }); };
/** The same for a panel beside the page. Opened with a key the focus goes into it, opened with the mouse it stays where it was. `at` is what the panel shows. */
export function useFocusIn(box: RefObject<HTMLElement | null>, at?: unknown) {
  const [from] = useState(() => { const el = document.activeElement as HTMLElement | null; return el?.matches("button:focus-visible, a:focus-visible, [tabindex]:focus-visible") ? el : null; }), first = useRef(true);
  useEffect(() => { if (from && (first.current || lost())) box.current?.focus({ preventScroll: true }); first.current = false; }, [at]);
  useEffect(() => () => { if (from) focusBack(from); }, []);
}
/** A button that came up under somebody's hand hears nothing for a moment. Gives back whether it is too early. */
export function useEarly(there: boolean) {
  const since = useRef(0);
  useEffect(() => { since.current = there ? performance.now() : 0; }, [there]);
  return () => !since.current || performance.now() - since.current < 600;
}

export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  // The element can come and go, as the time strip does in an empty space.
  const [el, setEl] = useState<T | null>(null);
  useLayoutEffect(() => setEl(ref.current));
  useLayoutEffect(() => {
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, [el]);
  return [ref, size] as const;
}

/** A brain from the side. Large, it is made of dots; at the size of a line of text dots would blur, so it is filled in. */
export const Mark = ({ size = 28 }: { size?: number }) => size > 90
  ? <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true"><path d={LOGO_DOTS} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
  : (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="currentColor" aria-hidden="true">
      <mask id="folds" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
        <rect width="64" height="64" fill="#fff" />
        <path d="M16 41C22 35 31 34 43 29M36 7C32 14 38 19 32 27C31 30 32 32 33 33M46 8C43 14 50 18 46 24C45 27 46 28 47 29M57 22C52 24 55 30 49 35" fill="none" stroke="#000" strokeWidth="2.6" strokeLinecap="round" />
      </mask>
      <path mask="url(#folds)" d="M6 34C2 27 6 18 14 15C18 8 28 5 35 7C43 4 53 9 55 16C62 20 63 31 58 36C56 40 51 41 46 40C42 44 36 47 30 46C24 48 16 46 16 41C11 42 7 39 6 34Z" />
      <path d="M45 43.5C50 43.5 55 42 58 40C60 44 57 50 51 51C47 51.5 44 49 43 46ZM36.5 48C38.5 47.5 40 46.5 41.3 45.5C42 50 43.5 54 46 58L40.5 59C39.5 55 38 51 36.5 48Z" />
    </svg>
  );
