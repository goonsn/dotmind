import { type ChangeEvent, type PointerEvent, type ReactNode, useId, useRef, useState } from "react";
import { Switch, Together } from "./ui.tsx";
import { tr } from "../../shared/lang.ts";

export const Toggle = ({ label, on, set }: { label: string; on: boolean; set: (on: boolean) => void }) => (
  <div className="set"><span>{label}</span><Switch on={on} label={label} onChange={set} /></div>
);
/** What belongs to a switch, dropping down from under it while it is on. */
export const Drop = ({ open, children }: { open: boolean; children: ReactNode }) => <div className="drops" data-open={open} inert={!open}><div>{children}</div></div>;
/** A finger that only scrolls past a slider changes nothing: what it does counts once it goes sideways or lets go. */
export function useSlider(value: number, set: (v: number) => void) {
  const now = useRef<{ x: number; was: number; next: number | null; sure: boolean } | null>(null);
  return {
    value,
    onPointerDown: (e: PointerEvent) => { now.current = e.pointerType === "touch" ? { x: e.clientX, was: value, next: null, sure: false } : null; },
    onPointerMove: (e: PointerEvent) => { const n = now.current; if (n && Math.abs(e.clientX - n.x) > 6) n.sure = true; },
    onPointerUp: () => { const n = now.current; now.current = null; if (n && !n.sure && n.next !== null) set(n.next); },
    onPointerCancel: () => { const n = now.current; now.current = null; if (n?.sure) set(n.was); },
    onChange: (e: ChangeEvent<HTMLInputElement>) => { const n = now.current; if (n && !n.sure) n.next = +e.target.value; else set(+e.target.value); },
  };
}
export function Slide({ label, value, range: [lo, hi], show, set }: { label: string; value: number; range: readonly [number, number]; show?: string; set: (v: number) => void }) {
  return (
    <label className="set"><span>{label}</span>
      <input type="range" min={lo} max={hi} step={(hi - lo) / 100} {...useSlider(value, set)} />
      <output>{show ?? `${Math.round(value * 100)}%`}</output>
    </label>
  );
}
export function Choose<T extends string>({ label, value, of, set }: { label: string; value: T; of: readonly (readonly [T, string])[]; set: (v: T) => void }) {
  return <label className="set"><span>{label}</span><select value={value} onChange={(e) => set(e.target.value as T)}>{of.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></label>;
}
export function Choices<T extends string>({ value, of, set, three, label }: { value: T; of: readonly (readonly [T, ReactNode])[]; set: (v: T) => void; three?: boolean; label: string }) {
  return <Together className={`choices ${three ? "three" : ""}`} aria-label={label}>{of.map(([v, name]) => <button key={v} aria-pressed={v === value} onClick={() => set(v)}>{name}</button>)}</Together>;
}
/** `auto` is the colour used while none is chosen. */
export function Colour({ label, value, auto, set }: { label: ReactNode; value: string; auto?: string; set: (c: string) => void }) {
  const id = useId(), last = useRef(""), due = useRef(0), to = useRef(set); to.current = set;
  // A hand that drags sends more colours than there are pictures. Of those only the newest counts.
  const next = (c: string) => { last.current = c; due.current ||= requestAnimationFrame(() => { due.current = 0; to.current(last.current); }); };
  const [own, setOwn] = useState<string | null>(null);
  return (
    <div className="set"><label htmlFor={id} className="name">{label}</label>
      {auto && value && <button className="link" onClick={() => set("")}>{tr("Automatic")}</button>}
      <input id={id} type="color" value={own ?? (value || auto || "#000000")} onChange={(e) => { setOwn(e.target.value); next(e.target.value); }} onBlur={() => setOwn(null)} />
    </div>
  );
}
