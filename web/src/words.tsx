import type { ReactNode } from "react";
import { boxesIn, nthBox } from "../../shared/boxes.ts";
import { Square } from "./square.tsx";

/** Bold, slanted words, code and links between notes. */
export function Inline({ text, link }: { text: string; link?: (title: string, key: number) => ReactNode }) {
  const parts = text.split(/(`[^`\n]+`|\*\*[^\s*](?:[^*\n]*[^\s*])?\*\*|(?<![\p{L}\p{N}*])\*[^\s*](?:[^*\n]*[^\s*])?\*(?![\p{L}\p{N}*])|\[\[[^\]\n]+\]\])/u);
  return <>{parts.map((p, i) => (i % 2 === 0 ? p : p[0] === "`" ? <code key={i}>{p.slice(1, -1)}</code> : p[0] === "[" ? link?.(p.slice(2, -2), i) ?? p : p.startsWith("**") ? <b key={i}>{p.slice(2, -2)}</b> : <i key={i}>{p.slice(1, -1)}</i>))}</>;
}

/** What happens when the square before a line is pressed. `nth` says which it is of the lines that say the same. */
export type Tick = (line: string, on: boolean, nth: number) => void;
export type Shape = { is: "head" | "li" | "quote" | "rule" | "text"; text: string; mark?: string; deep: number };
/** What one line is: a heading, a point, or just words. */
export function shape(line: string): Shape {
  const m = line.match(/^(\s*)(?:(#{1,6})\s+|([-*•]|\d{1,3}[.)])\s+(\[[ xX]\]\s+)?|(>)\s?|((?:-\s*){3,}|(?:\*\s*){3,}|_{3,})$)?(.*)$/su)!;
  const deep = Math.min(4, Math.floor(m[1].replaceAll("\t", "  ").length / 2)), text = m[7];
  if (m[2]) return { is: "head", text: text.replace(/\s+#+$/, ""), deep: 0 };
  if (m[3]) return { is: "li", text, deep, mark: m[4] ? /x/i.test(m[4]) ? "☑" : "☐" : /\d/.test(m[3]) ? m[3].replace(")", ".") : "" };
  if (m[5]) return { is: "quote", text, deep: 0 };
  return m[6] ? { is: "rule", text: "", deep: 0 } : { is: "text", text: line, deep: 0 };
}
export const Point = ({ it, tick, nth, children }: { it: Shape; tick?: Tick; nth?: () => number; children: ReactNode }) => {
  const box = !!tick && (it.mark === "☐" || it.mark === "☑"), on = it.mark === "☑";
  return <p className={`md-li ${it.mark ? "by" : ""} ${box ? "boxed" : ""}`} style={{ marginLeft: it.deep * 18 }}>{box ? <Square on={on} label={it.text} act={() => tick(it.text.trim(), !on, nth?.() ?? 0)} /> : it.mark && <span className="n">{it.mark}</span>}{children}</p>;
};

const cells = (row: string) => row.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
/** What somebody or an assistant wrote, with the marks of markdown drawn instead of shown. */
export function Words({ text, tick }: { text: string; tick?: Tick }) {
  const lines = text.split("\n"), out: ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const fence = lines[i].match(/^\s*(```|~~~)/)?.[1], key = i;
    if (fence) {
      const code: string[] = [];
      while (++i < lines.length && !lines[i].trim().startsWith(fence)) code.push(lines[i]);
      out.push(<pre key={key}>{code.join("\n")}</pre>);
      continue;
    }
    if (/^\s*\|.*\|/.test(lines[i]) && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] ?? "")) {
      const head = cells(lines[i]), rows: string[][] = [];
      for (i++; /^\s*\|.*\|/.test(lines[i + 1] ?? ""); i++) rows.push(cells(lines[i + 1]));
      out.push(<div className="md-table" key={key}><table><thead><tr>{head.map((c, x) => <th key={x}><Inline text={c} /></th>)}</tr></thead><tbody>{rows.map((r, y) => <tr key={y}>{head.map((_, x) => <td key={x}><Inline text={r[x] ?? ""} /></td>)}</tr>)}</tbody></table></div>);
      continue;
    }
    if (!lines[i].trim()) continue;
    const it = shape(lines[i]);
    if (it.is === "head") out.push(<h4 key={key}><Inline text={it.text} /></h4>);
    else if (it.is === "li") out.push(<Point key={key} it={it} tick={tick} nth={() => nthBox(boxesIn(text), key)}><Inline text={it.text} /></Point>);
    else if (it.is === "rule") out.push(<hr key={key} />);
    else {
      const some = [it.text];
      for (; i + 1 < lines.length && lines[i + 1].trim() && shape(lines[i + 1]).is === it.is && !/^\s*(```|~~~|\|.*\|)/.test(lines[i + 1]); i++) some.push(shape(lines[i + 1]).text);
      out.push(it.is === "quote" ? <blockquote key={key}><Inline text={some.join("\n")} /></blockquote> : <p key={key}><Inline text={some.join("\n")} /></p>);
    }
  }
  return <div className="md">{out}</div>;
}

/** The words alone, for a short look where nothing is drawn. */
export const bare = (text: string) => text.replace(/^\s*(?:```.*|~~~.*|\|?\s*:?-{3,}[-:| ]*)$\n?/gm, "").replace(/^(\s*)(?:#{1,6}|>)\s+/gm, "$1").replace(/\*\*([^*\n]+)\*\*/g, "$1").replace(/`([^`\n]+)`/g, "$1");
