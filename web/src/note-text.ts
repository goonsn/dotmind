import type { NoteLine } from "../../shared/types.ts";

/** A note as plain text you can type in: sources stand at the end of a line, like [e12, e40]. */
export const CITE = /\s*\[((?:e\d+)(?:,\s*e\d+)*)\]\s*$/;
export const toText = (lines: NoteLine[]) => lines.map((l) => l.text + (l.cites.length ? ` [${l.cites.map((c) => `e${c}`).join(", ")}]` : "")).join("\n");
export function fromText(text: string, before: NoteLine[] = []): NoteLine[] {
  const old = new Map(before.map((l) => [l.text, l.by]));
  return text.split("\n").map((s) => { const m = s.match(CITE), t = s.replace(CITE, ""); return { text: t, cites: m ? m[1].split(/,\s*/).map((c) => +c.slice(1)) : [], by: old.get(t) ?? "You" }; });
}
