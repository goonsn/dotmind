import { type ReactNode, useId } from "react";
import { Switch } from "./ui.tsx";

export const Toggle = ({ label, on, set }: { label: string; on: boolean; set: (on: boolean) => void }) => (
  <div className="set"><span>{label}</span><Switch on={on} label={label} onChange={set} /></div>
);
/** What belongs to a switch, dropping down from under it while it is on. */
export const Drop = ({ open, children }: { open: boolean; children: ReactNode }) => <div className="drops" data-open={open} inert={!open}><div>{children}</div></div>;
export function Slide({ label, value, range: [lo, hi], show, set }: { label: string; value: number; range: readonly [number, number]; show?: string; set: (v: number) => void }) {
  return (
    <label className="set"><span>{label}</span>
      <input type="range" min={lo} max={hi} step={(hi - lo) / 100} value={value} onChange={(e) => set(+e.target.value)} />
      <output>{show ?? `${Math.round(value * 100)}%`}</output>
    </label>
  );
}
export function Choose<T extends string>({ label, value, of, set }: { label: string; value: T; of: readonly (readonly [T, string])[]; set: (v: T) => void }) {
  return <label className="set"><span>{label}</span><select value={value} onChange={(e) => set(e.target.value as T)}>{of.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></label>;
}
export function Choices<T extends string>({ value, of, set, three, label }: { value: T; of: readonly (readonly [T, ReactNode])[]; set: (v: T) => void; three?: boolean; label: string }) {
  return <div className={`choices ${three ? "three" : ""}`} role="group" aria-label={label}>{of.map(([v, name]) => <button key={v} aria-pressed={v === value} onClick={() => set(v)}>{name}</button>)}</div>;
}
/** `auto` is the colour used while none is chosen. */
export function Colour({ label, value, auto, set }: { label: ReactNode; value: string; auto?: string; set: (c: string) => void }) {
  const id = useId();
  return (
    <div className="set"><label htmlFor={id} className="name">{label}</label>
      {auto && value && <button className="link" onClick={() => set("")}>Automatic</button>}
      <input id={id} type="color" value={value || auto || "#000000"} onChange={(e) => set(e.target.value)} />
    </div>
  );
}
