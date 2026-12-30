import { PALETTES, type PaletteName, blend, contrast, luminance } from "./palette.ts";
import { key } from "./lang.ts";

/** What the dots are arranged into. */
export const BODIES = {
  brain: key("Brain"), spine: key("Brain and spine"), nerves: key("Nervous system"), grown: key("Growing body"),
  heart: key("Heart"), lungs: key("Lungs"), airways: key("Airways"), thyroid: key("Thyroid"),
  stomach: key("Stomach"), liver: key("Liver"), gallbladder: key("Gallbladder"), kidneys: key("Kidneys"), gut: key("Intestines"),
  skeleton: key("Skeleton"), skull: key("Skull"), hand: key("Hand"), foot: key("Foot"),
  eye: key("Eye"), ear: key("Inner ear"), neuron: key("Nerve cell"), net: key("Nerve network"),
  cell: key("Cell"), blood: key("Blood cells"), dna: key("DNA"), virus: key("Virus"),
} as const;
export type BodyName = keyof typeof BODIES;
/** Only shapes that really carry a beat or a signal have a pulse. */
export const PULSING: BodyName[] = ["spine", "nerves", "grown", "heart", "neuron", "net"];
export const FORMS = { round: key("Round"), square: key("Square"), diamond: key("Diamond"), ring: key("Ring") } as const;
export type DotForm = keyof typeof FORMS;
export const LINKS = { strands: key("Strands"), dots: key("Dots"), lightning: key("Lightning") } as const;
export type LinkStyle = keyof typeof LINKS;

/** Every setting in the look panel. An empty colour means "whatever reads best on its background". */
export interface Look {
  body: BodyName; stem: boolean;
  /** Notes all over the back of the nervous system, not only in the head and the spine. */
  back: boolean;
  /** The growing body with all of its bones and organs from the start, however few entries there are. */
  whole: boolean;
  /** Strings between related dots, without hovering. */
  links: boolean; linkStyle: LinkStyle; linkFaint: number;
  /** How many of the connections in the brain are drawn, from a few to all of them. */
  linkMany: number; ties: boolean;
  /** Small names where the strands of a topic meet. */
  tags: boolean;
  /** The name of every part, written beside it. */
  names: boolean;
  /** Projects run into each other instead of each having its own part. With the names on, each still has its part. */
  mixed: boolean;
  /** The project colours travel slowly round the colour wheel, and all of them lean towards one that travels too. */
  drift: boolean;
  /** How fast they travel. */
  shift: number;
  /** The eye looks at the mouse, or at the finger. */
  follow: boolean;
  /** Its pupil reacts to how bright the page is. */
  pupil: boolean;
  /** The skeleton has points to take hold of. */
  grab: boolean;
  /** What is worth knowing on opening, at the top of the chat. */
  today: boolean;
  turning: boolean; limit: boolean; nerveStyle: "dots" | "lines";
  /** The heart beats like a real one, twice and then a rest, out from its middle. */
  heartbeat: boolean; heartRate: number;
  /** Faster on a day you wrote a lot. */
  busy: boolean;
  /** It can be heard too. */
  heartSound: boolean; heartLoud: number;
  /** What moves can be heard too: the exploded view, the way down to the cells, dots that change places. */
  sounds: boolean; soundLoud: number;
  pulse: boolean; pulseSpeed: number; pulseEvery: number; nerveWidth: number; nerveFaint: number; nerveColor: string; pulseColor: string;
  dotSize: number; dotForm: DotForm; glow: number; depth: number; spare: number;
  spin: number; breathe: number;
  page: string; menu: string; chat: string; text: string; lines: string; mark: string;
  palette: PaletteName;
  /** One colour that every project is a shade of. Empty means each project has its own. */
  one: string;
  /** Gives the shapes, borders and markers that colour too. */
  oneAll: boolean;
  /** How strong the project colours are. */
  vivid: number;
  /** Colours chosen by hand, by folder colour slot. */
  own: Record<string, string>;
}
export const PLAIN: Look = {
  body: "brain", stem: true, back: true, whole: false,
  links: true, linkStyle: "dots", linkFaint: 0.3, linkMany: 0.5, ties: true, tags: true, names: false, mixed: true, drift: true, shift: 1.6,
  follow: true, pupil: true, grab: true, busy: true, today: true, turning: true, limit: false, nerveStyle: "dots",
  heartbeat: true, heartRate: 62, heartSound: true, heartLoud: 0.6, sounds: true, soundLoud: 0.6, pulse: true, pulseSpeed: 1, pulseEvery: 3.4, nerveWidth: 1, nerveFaint: 0.3, nerveColor: "", pulseColor: "",
  dotSize: 1, dotForm: "round", glow: 1, depth: 1, spare: 1,
  spin: 1, breathe: 1,
  page: "#000000", menu: "#000000", chat: "#000000", text: "", lines: "", mark: "#ff4b4b",
  palette: "dotmind", one: "", oneAll: true, vivid: 1, own: {},
};
export const RANGES = {
  heartRate: [35, 150], heartLoud: [0.05, 1], soundLoud: [0.05, 1], pulseSpeed: [0.2, 3], pulseEvery: [1, 8], nerveWidth: [0.4, 3], nerveFaint: [0, 1], linkFaint: [0.05, 1], linkMany: [0.1, 1], dotSize: [0.3, 3], glow: [0, 2], depth: [0, 1.6],
  spare: [0, 2], spin: [0.1, 4], shift: [0.3, 6], breathe: [0, 3], vivid: [0, 1],
} as const;

type Colours = Pick<Look, "page" | "menu" | "chat" | "text" | "lines" | "mark" | "nerveColor" | "pulseColor">;
const theme = (page: string, menu = page, chat = page, more: Partial<Colours> = {}): Colours => ({ page, menu, chat, text: "", lines: "", mark: "#ff4b4b", nerveColor: "", pulseColor: "", ...more });
export const THEMES: Record<string, Colours> = {
  Black: theme("#000000"),
  White: theme("#ffffff", "#ffffff", "#ffffff", { mark: "#e0201b" }),
  Paper: theme("#f4efe4", "#ebe4d5", "#f4efe4", { text: "#1d1a16", mark: "#c2371f" }),
  Midnight: theme("#070d1f", "#050917", "#0a1228", { text: "#e4ecff", mark: "#ffb02e", nerveColor: "#5b7cff" }),
  Wine: theme("#16060b", "#0f0307", "#1c080e", { text: "#ffe9e4", mark: "#ff7a45", nerveColor: "#ff5a72" }),
  Terminal: theme("#000000", "#000000", "#000000", { text: "#7dff9a", mark: "#7dff9a", nerveColor: "#22c55e", pulseColor: "#d9ffe2" }),
};

const HEX = /^#[0-9a-f]{6}$/i;
const NAMES: Record<string, string> = {
  black: "#000000", white: "#ffffff", red: "#ff3b30", "dark red": "#3a0a0c", green: "#34c759", "dark green": "#06200f", blue: "#2f7bff", "dark blue": "#081330", navy: "#081330",
  yellow: "#ffd60a", orange: "#ff9500", purple: "#a259ff", "dark purple": "#190a2e", violet: "#8f5bff", pink: "#ff5fa8", grey: "#808080", gray: "#808080", "dark grey": "#1c1c1c", "dark gray": "#1c1c1c",
  "light grey": "#d8d8d8", "light gray": "#d8d8d8", cream: "#f4efe4", beige: "#ece2cc", brown: "#6b4226", teal: "#14b8a6", cyan: "#22d3ee", gold: "#e6b422", silver: "#c0c0c0", lime: "#a3e635",
  magenta: "#ff2fd0", turquoise: "#2dd4bf", maroon: "#4a0e14", indigo: "#4338ca", mint: "#9dffd2", coral: "#ff7f61", lavender: "#c9b6ff", "light blue": "#9ccfff", "light green": "#a8f0b5",
};
/** Reads "#1a2b3c", "1a2b3c" or an everyday colour name. */
export function colour(text: unknown): string | null {
  const s = String(text ?? "").trim().toLowerCase().replace(/^(?:a |the )/, "");
  if (HEX.test(s)) return s;
  if (HEX.test(`#${s}`)) return `#${s}`;
  return NAMES[s] ?? null;
}

/** Keeps what is valid and falls back to the plain look for the rest. */
export function cleanLook(raw: any, base: Look = PLAIN): Look {
  const out: any = { ...base, own: { ...base.own } };
  if (!raw || typeof raw !== "object") return out;
  if (Object.hasOwn(BODIES, raw.body)) out.body = raw.body;
  if (Object.hasOwn(FORMS, raw.dotForm)) out.dotForm = raw.dotForm;
  if (Object.hasOwn(LINKS, raw.linkStyle)) out.linkStyle = raw.linkStyle;
  if (Object.hasOwn(PALETTES, raw.palette)) out.palette = raw.palette;
  if (raw.nerveStyle === "dots" || raw.nerveStyle === "lines") out.nerveStyle = raw.nerveStyle;
  for (const k of ["pulse", "heartbeat", "heartSound", "sounds", "stem", "back", "whole", "links", "turning", "limit", "ties", "tags", "names", "mixed", "drift", "oneAll", "follow", "pupil", "grab", "busy", "today"]) if (typeof raw[k] === "boolean") out[k] = raw[k];
  for (const [k, [lo, hi]] of Object.entries(RANGES)) if (Number.isFinite(raw[k])) out[k] = Math.max(lo, Math.min(hi, raw[k]));
  for (const k of ["page", "menu", "chat", "mark"]) if (HEX.test(raw[k])) out[k] = raw[k].toLowerCase();
  for (const k of ["text", "lines", "nerveColor", "pulseColor", "one"]) if (raw[k] === "" || HEX.test(raw[k])) out[k] = raw[k].toLowerCase();
  if (raw.own && typeof raw.own === "object") out.own = Object.fromEntries(Object.entries(raw.own).filter(([k, v]) => /^-?\d{1,2}$/.test(k) && HEX.test(String(v))));
  return out;
}
/** A look saved before 0.7 knows nothing of mixed projects. It takes on the new connections once and keeps everything else. */
const renew = (raw: any) => (raw && typeof raw === "object" && !("mixed" in raw) ? { ...raw, stem: true, links: true, linkStyle: "dots", mixed: true } : raw);
export const parseLook = (text: string): Look => { try { return cleanLook(renew(JSON.parse(text))); } catch { return cleanLook(null); } };
/** The look as it is drawn. While one colour is on, it takes the place of the others, which come back when it goes off. */
export function worn(l: Look): Look & { rest: string } {
  if (!l.one) return { ...l, rest: "" };
  const ink = l.text || inkOn(l.page);
  return { ...l, own: {}, rest: l.oneAll ? blend(l.one, ink, 0.45) : "", ...(l.oneAll && { nerveColor: "", pulseColor: "", mark: l.one, lines: l.one }) };
}
/** Only the palettes that hold every colour travel. A ramp, one colour or colours picked by hand stay what you chose. */
export const drifting = (l: Look) => l.drift && !l.one && (l.palette === "dotmind" || l.palette === "neon") && !Object.keys(l.own).length;
/** Ready-made colours for "one colour". */
export const ONES: [string, string][] = [[key("Blue"), "#2f8bff"], [key("Teal"), "#14c8b4"], [key("Green"), "#3fd45a"], [key("Yellow"), "#ffd22e"], [key("Orange"), "#ff8a1f"], [key("Red"), "#ff4338"], [key("Pink"), "#ff5fb4"], [key("Purple"), "#9d6bff"], [key("Grey"), "#a0a0a0"]];
/** Black or white, whichever can be read on this background. */
export const inkOn = (bg: string) => (luminance(bg) > 0.3 ? "#000000" : "#ffffff");
/** A quieter tone of the text, never so quiet that it is hard to read on this background. */
export const legible = (bg: string, ink: string, k: number, least: number) => { while (k < 1 && contrast(blend(bg, ink, k), bg) < least) k += 0.04; return blend(bg, ink, Math.min(1, k)); };
