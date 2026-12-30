import type { Dim } from "./types.ts";
import { key } from "./lang.ts";

/** One way of laying the dots out. `first` and `then` are the axes it splits them by; "time" picks days, weeks, months or years to suit. */
export interface Kind { name: string; form?: true; ask: string; first?: [string, Dim | "time"]; then?: [string, Dim | "time"]; order?: [Order, Order]; /** Shows every one of them, however small. */ all?: true }
export type Order = "date" | "count" | "name";

export const KINDS = {
  grid: { name: key("Grid"), form: true, ask: key("What did I put where, and when?"), first: [key("Rows"), "folder"], then: [key("Columns"), "time"], order: ["count", "date"] },
  ribbon: { name: key("Ribbon"), form: true, ask: key("What does the whole record look like, laid end to end?"), first: [key("Along"), "time"], then: [key("Then by"), "folder"], order: ["date", "count"] },
  wheel: { name: key("Wheel"), form: true, ask: key("What filled each stretch of time?"), first: [key("Around"), "time"], then: [key("Rings"), "folder"], order: ["date", "count"] },
  spheres: { name: key("Planets"), form: true, ask: key("How big is each part next to the others?"), first: [key("Planets by"), "folder"], order: ["count", "date"], all: true },
  shells: { name: key("Shells"), form: true, ask: key("What do I put the most into?"), first: [key("Balls"), "folder"], order: ["count", "date"], all: true },
  galaxy: { name: key("Galaxy"), form: true, ask: key("How has it all grown outwards since the start?"), first: [key("Arms by"), "folder"], order: ["count", "date"], all: true },
  tree: { name: key("Tree"), form: true, ask: key("Which limbs have grown the most?"), first: [key("Limbs"), "folder"], order: ["count", "date"], all: true },
  clusters: { name: key("Clusters"), form: true, ask: key("Which stretches of which project were the biggest?"), first: [key("Clusters by"), "time"], then: [key("Then by"), "folder"], order: ["date", "count"] },
  folders: { name: key("Folders"), form: true, ask: key("What is inside what?"), first: [key("Boxes"), "folder"], then: [key("Inside"), "time"], order: ["count", "date"] },

  stream: { name: key("Stream"), ask: key("How has my attention moved?"), first: [key("Along"), "time"], then: [key("Bands"), "folder"], order: ["date", "count"] },
  flow: { name: key("Flow"), ask: key("Where does it come from, and where does it end up?"), first: [key("From"), "source"], then: [key("Through"), "folder"], order: ["count", "count"] },
  chord: { name: key("Chord"), ask: key("Which topics come up on the same day?"), then: [key("Topics"), "folder"], order: ["date", "count"] },
  clock: { name: key("Clock"), ask: key("What time of day do I think?"), then: [key("Then by"), "folder"], order: ["date", "count"] },
  calendar: { name: key("Calendar"), ask: key("Which days was I here?"), then: [key("Then by"), "folder"], order: ["date", "count"] },
  returns: { name: key("Returns"), ask: key("What do I keep coming back to?"), then: [key("Topics"), "folder"], order: ["date", "count"] },
  lifelines: { name: key("Lifelines"), ask: key("How long does a topic live?"), then: [key("Topics"), "folder"], order: ["date", "date"] },
  balance: { name: key("Balance"), ask: key("Am I leaning on AI more or less than I used to?"), then: [key("Topics"), "folder"], order: ["date", "count"] },
  waves: { name: key("Waves"), ask: key("When was each topic at its height?"), first: [key("Along"), "time"], then: [key("Waves"), "folder"], order: ["date", "count"] },
  columns: { name: key("Columns"), ask: key("How much did I add, stretch by stretch?"), first: [key("Along"), "time"], then: [key("Stacked by"), "folder"], order: ["date", "count"] },
  bars: { name: key("Bars"), ask: key("Where does most of my thinking go?"), then: [key("Bars"), "folder"], order: ["date", "count"] },
  ranks: { name: key("Ranks"), ask: key("Which topics overtook which?"), first: [key("Along"), "time"], then: [key("Topics"), "folder"], order: ["date", "count"] },
  quiet: { name: key("Quiet"), ask: key("When did I go quiet?") },
  horizon: { name: key("Horizon"), ask: key("Where are the peaks, side by side?"), first: [key("Along"), "time"], then: [key("Rows"), "folder"], order: ["date", "count"] },
  transitions: { name: key("Transitions"), ask: key("Which topics pull me away from which?"), then: [key("Topics"), "folder"], order: ["date", "count"] },
  lanes: { name: key("Lanes"), ask: key("What was I working on at the same time?"), then: [key("Lanes"), "folder"], order: ["date", "count"] },
  ledger: { name: key("Ledger"), ask: key("What came in lately, against the month before?"), then: [key("Topics"), "folder"], order: ["date", "count"] },
  forgotten: { name: key("Forgotten"), ask: key("What have I left behind?"), then: [key("Topics"), "folder"], order: ["date", "date"] },
  together: { name: key("Together"), ask: key("What do I think about alongside what?"), then: [key("Topics"), "folder"], order: ["date", "count"] },
  sparkline: { name: key("Sparkline"), ask: key("How is each topic doing on its own?"), first: [key("Along"), "time"], then: [key("Charts"), "folder"], order: ["date", "count"] },
  candles: { name: key("Pace"), ask: key("Is my pace going up or down?") },
} as const satisfies Record<string, Kind>;
export type KindName = keyof typeof KINDS;
export const kindOf = (k: KindName): Kind => KINDS[k];

export const TINTS = ["folder", "year", "month", "weekday", "hour", "source", "speaker"] as const;
export type Tint = (typeof TINTS)[number];

/** How the dots are arranged. An empty axis or order means "what suits this kind". */
export interface Sight {
  /** Whether the specksight menu is there. The picture stays as it is without it. */
  on: boolean;
  /** 0 is the body, 1 the arrangement. */
  mix: number;
  mode: "groups" | "table"; by: Dim;
  newest: boolean; split: boolean; notes: boolean; record: boolean; only: "" | "me" | "ai" | "other";
  kind: KindName; counts: boolean; scatter: boolean; /** Drawn flat, as on paper, instead of solid. */ flat: boolean;
  first: Dim | ""; firstOrder: Order | ""; then: Dim | ""; thenOrder: Order | "";
  tint: Tint; size: "even" | "length" | "recent"; unsorted: boolean;
  /** Keep this many of the largest and fold the rest together. 0 keeps all. */
  keep: number;
  /** Values folded into one, written as "folder:3". */
  merge: string[];
}
export const SIGHT: Sight = { on: false, mix: 0, mode: "table", by: "folder", newest: false, split: false, notes: true, record: true, only: "", merge: [], kind: "clusters", counts: false, scatter: true, flat: false, first: "", firstOrder: "", then: "", thenOrder: "", tint: "folder", size: "even", unsorted: true, keep: 12 };

export const DIMS: Dim[] = ["folder", "year", "month", "week", "day", "weekday", "hour", "source", "speaker", "tag"];
export function cleanSight(raw: any, base: Sight = SIGHT): Sight {
  const out: any = { ...base };
  if (!raw || typeof raw !== "object") return out;
  if (Object.hasOwn(KINDS, raw.kind)) out.kind = raw.kind;
  if (Number.isFinite(raw.mix)) out.mix = Math.max(0, Math.min(1, raw.mix));
  for (const k of ["on", "counts", "scatter", "flat", "unsorted", "newest", "split", "notes", "record"]) if (typeof raw[k] === "boolean") out[k] = raw[k];
  for (const k of ["first", "then"]) if (raw[k] === "" || DIMS.includes(raw[k])) out[k] = raw[k];
  for (const k of ["firstOrder", "thenOrder"]) if (["", "date", "count", "name"].includes(raw[k])) out[k] = raw[k];
  if (raw.mode === "groups" || raw.mode === "table") out.mode = raw.mode;
  if (DIMS.includes(raw.by)) out.by = raw.by;
  if (["", "me", "ai", "other"].includes(raw.only)) out.only = raw.only;
  if (Array.isArray(raw.merge)) out.merge = raw.merge.filter((x: unknown) => typeof x === "string").slice(0, 400);
  if (TINTS.includes(raw.tint)) out.tint = raw.tint;
  if (["even", "length", "recent"].includes(raw.size)) out.size = raw.size;
  if (Number.isInteger(raw.keep)) out.keep = Math.max(0, Math.min(100, raw.keep));
  return out;
}
/** Whether the entries specksight leaves out are left out now: with its menu there to change that, or for the picture it made. */
export const sifting = (s: Sight) => s.on || s.mix > 0.5;
export const parseSight = (text: string): Sight => { try { return cleanSight(JSON.parse(text)); } catch { return { ...SIGHT }; } };
