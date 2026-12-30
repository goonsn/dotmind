import { inMemory, listZip } from "./zip.ts";
import { words as plainWords } from "./takeout.ts";
import { TAGS, terms } from "./words.ts";
import { tr } from "../shared/lang.ts";

/** Which letters old files were written in, by the language of the computer. */
const OLD: [RegExp, string][] = [
  [/^ja/, "shift_jis"], [/^ko/, "euc-kr"], [/^zh-(?:tw|hk|mo|hant)/, "big5"], [/^zh/, "gb18030"], [/^(?:ru|uk|bg|be|mk|sr)/, "windows-1251"], [/^(?:pl|cs|sk|hu|ro|sl|hr|bs|sq)/, "windows-1250"],
  [/^el/, "windows-1253"], [/^tr/, "windows-1254"], [/^he/, "windows-1255"], [/^(?:ar|fa|ur)/, "windows-1256"], [/^(?:lt|lv|et)/, "windows-1257"], [/^vi/, "windows-1258"], [/^th/, "windows-874"],
];
/** A text file's words, whatever letters it was saved in. */
export function decode(b: Uint8Array, language = Intl.DateTimeFormat().resolvedOptions().locale): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { /* damaged, or older */ }
  const t = new TextDecoder().decode(b);
  let bad = 0, good = 0;
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); if (c === 0xfffd) bad++; else if (c > 127) good++; }
  // One damaged letter doesn't make it an old file. Old files have next to nothing that reads well this way.
  if (good > bad) return t;
  return new TextDecoder(OLD.find(([re]) => re.test(language.toLowerCase()))?.[1] ?? "windows-1252").decode(b);
}

/** Never read: what tools keep beside the notes, the bin, and what a Mac adds to its zips. */
export const SKIP = /^(?:node_modules$|subagents$|__MACOSX$|\.)/;
export const NOTES = [".md", ".markdown", ".txt"];
const base = (p: string) => p.split(/[\\/]/).pop()!;
export const endOf = (name: string) => /\.[^.\\/]+$/.exec(base(name))?.[0].toLowerCase() ?? "";
/** Notion puts 32 letters behind every name. */
export const tidyName = (n: string) => n.replace(/ [0-9a-f]{32}(?:_all)?$/, "") || n;
export const titleOf = (path: string) => tidyName(base(path).slice(0, base(path).length - endOf(path).length) || base(path));

const FRONT = /^\uFEFF?---[ \t]*\r?\n((?:[^\r\n]*\r?\n)*?)---[ \t]*(?:\r?\n|$)/;
/** The properties at the top of a note, and the rest. Anything else between two lines is text, and stays. */
export function front(text: string): { props: Record<string, string[]>; body: string } {
  const m = FRONT.exec(text), lines = m?.[1].split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#")) ?? [];
  const fits = m && (lines.length ? /^\w[^\s:]*(?: [^\s:]+){0,3}:(?:\s|$)/.test(lines[0]) && lines.every((l) => /^(?:[^\s:][^:]*:(?:\s|$)|\s*-\s|\s+\S)/.test(l)) : !m[1].trim());
  if (!fits) return { props: {}, body: text.replace(/^\uFEFF/, "") };
  const props: Record<string, string[]> = {}, bare = (s: string) => s.trim().replace(/^(["'])(.*)\1$/, "$2").trim();
  let key = "";
  for (const l of lines) {
    const p = /^([^\s:][^:]*):(?:\s+(.*))?$/.exec(l), v = p ? p[2] ?? "" : l.replace(/^\s*-\s*/, "");
    if (p) props[(key = p[1].trim().toLowerCase())] = [];
    if (key && bare(v)) props[key].push(...(/^\[(?!\[).*\]$/.test(v.trim()) ? v.trim().slice(1, -1).split(",") : [v]).map(bare).filter(Boolean));
  }
  return { props, body: text.slice(m[0].length) };
}
/** "2021-05-04", "2021-05-04 10:30" or the same with a zone. A day alone is its noon, so it is that day everywhere. */
function dayOf(s = ""): number | undefined {
  const m = /^\W*(\d{4})-?(\d{2})-?(\d{2})(?!\d)(?:[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?/.exec(s);
  if (!m || +m[1] < 1950 || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) return;
  const at = m[6] ? Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00${m[6]}`) : new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 12), +(m[5] ?? 0)).getTime();
  return at > 0 && at < Date.now() + 864e5 ? at : undefined;
}

export interface Paper { title: string; body: string; ts: number; tags: string[] }
/** One note, the same way whether its folder is followed, or it came by itself or in a zip. */
export function noteOf(name: string, text: string, at: number): Paper {
  const { props, body } = front(text), own = props.title?.[0], title = own || titleOf(name);
  const when = ["created", "date", "date created", "created_at", "creation date"].map((k) => dayOf(props[k]?.[0])).find(Boolean) ?? dayOf(titleOf(name)) ?? at;
  // Links read as plain words here.
  let rest = body.replace(/!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, to, as) => as ?? to).trim();
  const head = /^#\s+(.+?)\s*#*(?:\r?\n|$)/.exec(rest);
  if (head && head[1].trim().toLowerCase() === title.toLowerCase()) rest = rest.slice(head[0].length).trim();
  const tags = (props.tags ?? props.tag ?? []).flatMap((t) => t.split(/[,\s]+/)).map((t) => t.replace(/^#/, "").replace(/[-_]/g, " ").toLowerCase());
  return { title, body: rest, ts: when, tags: TAGS.filter((t) => tags.includes(t)) };
}

/** An export of one person's whole Evernote or Keep is many notes, everything else is one. */
export type Read = Paper & { /** Tells the notes of one file apart. */ part?: string };
const inside = (xml: string, tag: string) => new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(xml)?.[1] ?? "";
function word(b: Uint8Array): { body: string; at?: number } {
  const files = listZip(inMemory(b)), of = (n: string) => { const f = files.find((x) => x.name === n); if (f && f.size > 100e6) throw new Error(tr("is larger than Mindspeck can read. Save it as .txt and try again.")); return f ? new TextDecoder().decode(f.open()) : ""; };
  const xml = of("word/document.xml");
  if (!xml) throw new Error(tr("has no text in it that Mindspeck can read."));
  // Text boxes are in there twice, once for older versions of Word.
  const body = xml.replace(/\r?\n/g, "").replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, "").replace(/<w:(?:instrText|delText)[^>]*>[\s\S]*?<\/w:(?:instrText|delText)>/g, "")
    // Every cell holds paragraphs of its own. A row becomes one.
    .replace(/<w:tr[ >][\s\S]*?<\/w:tr>/g, (r) => `<w:p>${[...r.matchAll(/<w:tc[ >][\s\S]*?<\/w:tc>/g)].map(([c]) => c.replace(/<\/w:p>(?=[\s\S]*<w:p[ >])/g, " ").replace(/<\/?w:p(?: [^>]*)?>/g, "")).join(" | ")}</w:p>`)
    .replace(/<w:p[ >][\s\S]*?<\/w:p>/g, (p) => { const h = /<w:pStyle w:val="(?:Heading|berschrift|Titre|Titolo|Kop)(\d)"/i.exec(p)?.[1]; return `<p>${h ? `${"#".repeat(+h)} ` : /<w:numPr>/.test(p) ? "- " : ""}${p}</p>`; })
    .replace(/<w:tab\/>/g, "\t").replace(/<w:(?:br|cr)[^>]*\/>/g, "<br>");
  return { body: plainWords(body), at: dayOf(inside(of("docProps/core.xml"), "dcterms:created")) };
}
/** A table as lines, its cells kept apart. */
export function table(text: string): string {
  const head = text.split(/\r?\n/, 1)[0], sep = [",", ";", "\t"].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows: string[][] = [[]]; let cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++; } else quoted = false; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { rows.at(-1)!.push(cell); cell = ""; }
    else if (c === "\n") { rows.at(-1)!.push(cell); cell = ""; rows.push([]); }
    else if (c !== "\r") cell += c;
  }
  rows.at(-1)!.push(cell);
  return rows.map((r) => r.map((c) => c.replace(/\s+/g, " ").trim()).join(" | ")).filter((l) => /[^|\s]/.test(l)).join("\n");
}
/** Everything readable in one file that isn't a chat. Null for a kind of file it doesn't know. */
export function readPaper(name: string, bytes: Uint8Array, at: number): Read[] | null {
  const end = endOf(name), title = titleOf(name);
  if (NOTES.includes(end)) return [noteOf(name, decode(bytes), at)];
  if (end === ".docx") { const w = word(bytes); return [{ title, body: w.body, ts: w.at ?? at, tags: [] }]; }
  if (end === ".csv") return [{ title, body: table(decode(bytes).replace(/^\uFEFF/, "")), ts: at, tags: [] }];
  if (end === ".html" || end === ".htm") {
    const page = decode(bytes), body = plainWords(page.replace(/<head[ >][\s\S]*?<\/head>/i, "").replace(/<!--[\s\S]*?-->|<(svg|noscript|template|title)[ >][\s\S]*?<\/\1>/gi, "").replace(/<\/(?:header|footer|section|article|nav|aside|figure|figcaption|dt|dd|address)>/gi, "</p>")), own = plainWords(inside(page, "title"));
    return [noteOf(name, `---\ntitle: "${own.replace(/\s+/g, " ").trim() || title}"\n---\n${body}`, at)];
  }
  if (end === ".enex") return decode(bytes).split(/<note>/).slice(1).map((n) => {
    const t = plainWords(inside(n, "title")) || title, made = inside(n, "created");
    return { title: t, body: plainWords(inside(n, "content").replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<\?xml[^>]*>|<!DOCTYPE[^>]*>/g, "").replace(/<en-todo checked="true"[^>]*>/g, "[x] ").replace(/<en-todo[^>]*>/g, "[ ] ")), ts: dayOf(made.replace(/T(\d\d)(\d\d)(\d\d)Z/, "T$1:$2:$3Z")) ?? at, tags: [], part: `${t}${made}` };
  });
  return null;
}
/** A note of Google Keep, as Takeout hands it over. */
export function keepNote(name: string, j: any): Read | null {
  if (!j || Array.isArray(j) || !("isTrashed" in j) || !("userEditedTimestampUsec" in j) || j.isTrashed) return null;
  const list = (j.listContent ?? []).map((x: any) => `- [${x.isChecked ? "x" : " "}] ${x.text ?? ""}`).join("\n");
  return { title: String(j.title || "") || titleOf(name), body: [j.textContent, list].filter(Boolean).join("\n\n").trim(), ts: (j.createdTimestampUsec ?? j.userEditedTimestampUsec) / 1000, tags: [] };
}

export const MOST = 200_000;
/** A text too long for one entry, cut where a part of it ends. */
export function pieces(text: string, title = ""): string[] {
  // It walks along the text. Cutting the front off each time would copy the rest again for every piece, and that is gigabytes for a large file.
  const out: string[] = [], all = text.trim();
  let here = 0, lead = "";
  while (lead.length + all.length - here > MOST) {
    const head = lead + all.slice(here, here + MOST - lead.length), from = MOST / 2, after = (at: number) => (at > from ? at : 0);
    let at = after(head.lastIndexOf("\n#")) || after(head.lastIndexOf("\n\n")) || after(head.lastIndexOf("\n")) || after(head.lastIndexOf(" ")) || MOST;
    if (at === MOST && /[\ud800-\udbff]/.test(head[at - 1])) at--;
    out.push(head.slice(0, at).trim());
    here += at - lead.length; while (/\s/.test(all[here] ?? "")) here++;
    lead = title && `${title}, part ${out.length + 1}\n\n`;
  }
  return [...out, lead + all.slice(here)];
}

/** Whether two texts are the same file at two moments, by the lines they share. The titles are left out by the caller. */
export function related(a: string, b: string): boolean {
  const share = (x: string[], y: string[]) => { const s = new Set(x), t = new Set(y); let n = 0; for (const w of s) if (t.has(w)) n++; return n / Math.max(1, Math.min(s.size, t.size)); };
  const lines = (t: string) => t.split("\n").map((l) => l.trim().toLowerCase()).filter((l) => /[\p{L}\p{N}]/u.test(l));
  // Headings may come from a template that many files share, so they only count where there is little else.
  const own = [a, b].map((t) => t.replace(/^#+ .*$/gm, "")), few = own.some((t) => lines(t).length < 2), [x, y] = (few ? [a, b] : own).map(lines);
  if (!x.length || !y.length || share(x, y) >= (Math.min(x.length, y.length) < 6 ? 1 / 2 : 1 / 3)) return true;
  // In a few long lines a single changed word would make all of it look new.
  const [p, q] = (few ? [a, b] : own).map(terms);
  return Math.min(p.length, q.length) >= 5 && share(p, q) >= 0.6;
}
