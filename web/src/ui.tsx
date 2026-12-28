import { LOGO_DOTS } from "./logo.ts";
import { type CSSProperties, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SOURCE_NAMES } from "../../shared/types.ts";
import { colorOf } from "../../shared/palette.ts";
import { type Entry, api, clock, day, folderOf, tintOf, open, renumbered } from "./store.ts";

export const Dot = ({ color, size = 8 }: { color: number | null | undefined; size?: number }) => (
  <i className="dot" style={{ "--c": colorOf(color), background: colorOf(color), width: size, height: size } as CSSProperties} />
);

export const whoOf = (e: Entry) => (e.speaker === "me" ? "You" : e.author);
export const sourceOf = (e: Entry) => SOURCE_NAMES[e.source] ?? e.source;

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
      <div className="tip-head"><Dot color={tintOf(e.folderId)} /> {f?.name ?? "Unsorted"} <span>{day(e.ts)}</span></div>
      <p>{e.text}</p>
      <div className="tip-foot">{whoOf(e)} in {sourceOf(e)}</div>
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
          <div className="tip-row">{e.label}<b>{e.ids.length.toLocaleString("en")}</b></div>
          {some.filter((s) => e.ids.includes(s.id)).map((s) => <p key={s.id}>{s.text}</p>)}
        </div>
      ))}</div>
      <div className="tip-foot">Click the line to see them all</div>
    </Tip>
  );
}

/** A numbered source mark after a line of a note. */
export function Cite({ id, entry }: { id: number; entry?: Entry }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  return (
    <>
      <button className="cite" aria-label={`Source: ${entry ? day(entry.ts) : `entry ${id}`}`} onClick={() => open(id)}
        onMouseMove={(e) => setAt({ x: e.clientX, y: e.clientY })} onMouseLeave={() => setAt(null)}>
        <Dot color={tintOf(entry?.folderId)} size={7} />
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
        {showFolder && <span>{f?.name ?? "Unsorted"}</span>}
        <time>{day(e.ts)}, {clock(e.ts)}</time>
      </span>
      <span className="entry-text">{e.text}</span>
    </button>
  );
}

export function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return <button role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)}><i /></button>;
}

/** Closes on a click outside of what it hangs on. The button that opened it closes it by itself. */
export function Popover({ children, close, className = "" }: { children: ReactNode; close: () => void; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const out = (e: PointerEvent) => { if (!ref.current?.parentElement?.contains(e.target as Node)) close(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
    document.addEventListener("pointerdown", out, true);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", out, true); document.removeEventListener("keydown", esc, true); };
  }, [close]);
  return <div className={`pop ${className}`} ref={ref}>{children}</div>;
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
