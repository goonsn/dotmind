import type { Dim } from "./types.ts";

/** One way of laying the dots out. `first` and `then` are the axes it splits them by; "time" picks days, weeks, months or years to suit. */
export interface Kind { name: string; form?: true; ask: string; first?: [string, Dim | "time"]; then?: [string, Dim | "time"]; order?: [Order, Order]; /** Shows every one of them, however small. */ all?: true }
export type Order = "date" | "count" | "name";

export const KINDS = {
  grid: { name: "Grid", form: true, ask: "What did I put where, and when?", first: ["Rows", "folder"], then: ["Columns", "time"], order: ["count", "date"] },
  ribbon: { name: "Ribbon", form: true, ask: "What does the whole record look like, laid end to end?", first: ["Along", "time"], then: ["Then by", "folder"], order: ["date", "count"] },
  wheel: { name: "Wheel", form: true, ask: "What filled each stretch of time?", first: ["Around", "time"], then: ["Rings", "folder"], order: ["date", "count"] },
  spheres: { name: "Planets", form: true, ask: "How big is each part next to the others?", first: ["Planets by", "folder"], order: ["count", "date"], all: true },
  shells: { name: "Shells", form: true, ask: "What do I put the most into?", first: ["Balls", "folder"], order: ["count", "date"], all: true },
  galaxy: { name: "Galaxy", form: true, ask: "How has it all grown outwards since the start?", first: ["Arms by", "folder"], order: ["count", "date"], all: true },
  tree: { name: "Tree", form: true, ask: "Which limbs have grown the most?", first: ["Limbs", "folder"], order: ["count", "date"], all: true },
  clusters: { name: "Clusters", form: true, ask: "Which stretches of which project were the biggest?", first: ["Clusters by", "time"], then: ["Then by", "folder"], order: ["date", "count"] },
  folders: { name: "Folders", form: true, ask: "What is inside what?", first: ["Boxes", "folder"], then: ["Inside", "time"], order: ["count", "date"] },

  stream: { name: "Stream", ask: "How has my attention moved?", first: ["Along", "time"], then: ["Bands", "folder"], order: ["date", "count"] },
  flow: { name: "Flow", ask: "Where does it come from, and where does it end up?", first: ["From", "source"], then: ["Through", "folder"], order: ["count", "count"] },
  chord: { name: "Chord", ask: "Which topics come up on the same day?", then: ["Topics", "folder"], order: ["date", "count"] },
  clock: { name: "Clock", ask: "What time of day do I think?", then: ["Then by", "folder"], order: ["date", "count"] },
  calendar: { name: "Calendar", ask: "Which days was I here?", then: ["Then by", "folder"], order: ["date", "count"] },
  returns: { name: "Returns", ask: "What do I keep coming back to?", then: ["Topics", "folder"], order: ["date", "count"] },
  lifelines: { name: "Lifelines", ask: "How long does a topic live?", then: ["Topics", "folder"], order: ["date", "date"] },
  balance: { name: "Balance", ask: "Am I leaning on AI more or less than I used to?", then: ["Topics", "folder"], order: ["date", "count"] },
  waves: { name: "Waves", ask: "When was each topic at its height?", first: ["Along", "time"], then: ["Waves", "folder"], order: ["date", "count"] },
  columns: { name: "Columns", ask: "How much did I add, stretch by stretch?", first: ["Along", "time"], then: ["Stacked by", "folder"], order: ["date", "count"] },
  bars: { name: "Bars", ask: "Where does most of my thinking go?", then: ["Bars", "folder"], order: ["date", "count"] },
  ranks: { name: "Ranks", ask: "Which topics overtook which?", first: ["Along", "time"], then: ["Topics", "folder"], order: ["date", "count"] },
  quiet: { name: "Quiet", ask: "When did I go quiet?" },
  horizon: { name: "Horizon", ask: "Where are the peaks, side by side?", first: ["Along", "time"], then: ["Rows", "folder"], order: ["date", "count"] },
  transitions: { name: "Transitions", ask: "Which topics pull me away from which?", then: ["Topics", "folder"], order: ["date", "count"] },
  lanes: { name: "Lanes", ask: "What was I working on at the same time?", then: ["Lanes", "folder"], order: ["date", "count"] },
  ledger: { name: "Ledger", ask: "What came in lately, against the month before?", then: ["Topics", "folder"], order: ["date", "count"] },
  forgotten: { name: "Forgotten", ask: "What have I left behind?", then: ["Topics", "folder"], order: ["date", "date"] },
  together: { name: "Together", ask: "What do I think about alongside what?", then: ["Topics", "folder"], order: ["date", "count"] },
  sparkline: { name: "Sparkline", ask: "How is each topic doing on its own?", first: ["Along", "time"], then: ["Charts", "folder"], order: ["date", "count"] },
  candles: { name: "Candles", ask: "Is my pace going up or down?" },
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
