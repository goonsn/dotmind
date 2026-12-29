import type { NoteLine } from "../../shared/types.ts";

/** A note as plain text you can type in: sources stand at the end of a line, like [e12, e40]. */
export const CITE = /\s*\[((?:e\d+)(?:,\s*e\d+)*)\]\s*$/;

/** A piece of the text to put in place of what stands from `a` to `b`, and where the caret goes. */
export interface Edit { a: number; b: number; put: string; from: number; to: number }
const POINT = /^(\s*)([-*•]|\d{1,3}[.)])(\s+)(\[[ xX]\]\s+)?/;
const startOf = (text: string, at: number) => text.lastIndexOf("\n", at - 1) + 1, endOf = (text: string, at: number) => { const i = text.indexOf("\n", at); return i < 0 ? text.length : i; };
/** Enter in a list goes on with the next point, and on an empty point it ends the list. */
export function carryOn(text: string, at: number): Edit | null {
  const a = startOf(text, at), b = endOf(text, at), m = text.slice(a, at).match(POINT);
  if (!m) return null;
  if (!text.slice(a + m[0].length, b).trim()) return { a, b, put: "", from: a, to: a };
  const n = parseInt(m[2]), put = `\n${m[1]}${n >= 0 ? `${n + 1}${m[2].at(-1)}` : m[2]}${m[3]}${m[4] ? "[ ] " : ""}`;
  return { a: at, b: at, put, from: at + put.length, to: at + put.length };
}
/** Tab moves the chosen points in or out. Anywhere else it is left alone. */
export function indent(text: string, from: number, to: number, out: boolean): Edit | null {
  const a = startOf(text, from), b = endOf(text, Math.max(from, to - (to > from && text[to - 1] === "\n" ? 1 : 0))), lines = text.slice(a, b).split("\n");
  if (!lines.every((l) => POINT.test(l))) return null;
  const now = lines.map((l) => (out ? l.replace(/^(?: {1,2}|\t)/, "") : `  ${l}`)), put = now.join("\n");
  return { a, b, put, from: Math.max(a, from + now[0].length - lines[0].length), to: Math.max(a, to + put.length - (b - a)) };
}
/** Bold on, or off again. */
export function bold(text: string, from: number, to: number): Edit {
  if (text.slice(from - 2, from) === "**" && text.slice(to, to + 2) === "**") return { a: from - 2, b: to + 2, put: text.slice(from, to), from: from - 2, to: to - 2 };
  return { a: from, b: to, put: `**${text.slice(from, to)}**`, from: from + 2, to: to + 2 };
}
/** A note without a title is called by its first line. */
export const firstLine = (text: string) => (text.split("\n").find((l) => l.trim()) ?? "").replace(CITE, "").replace(/^\s*(?:#{1,6}|>|[-*•]|\d{1,3}[.)])\s+(?:\[[ xX]\]\s+)?/, "").replace(/\*\*|\[\[|\]\]|`/g, "").trim().replace(/^(.{40,79}\S)\s.*$/u, (all, a) => (all.length > 80 ? a : all)).slice(0, 80).trim();
export const toText = (lines: NoteLine[]) => lines.map((l) => l.text + (l.cites.length ? ` [${l.cites.map((c) => `e${c}`).join(", ")}]` : "")).join("\n");
export function fromText(text: string, before: NoteLine[] = []): NoteLine[] {
  const old = new Map(before.map((l) => [l.text, l.by]));
  return text.split("\n").map((s) => { const m = s.match(CITE), t = s.replace(CITE, ""); return { text: t, cites: m ? m[1].split(/,\s*/).map((c) => +c.slice(1)) : [], by: old.get(t) ?? "You" }; });
}
