/** Reads the text file WhatsApp makes with "Export chat", from Android and from the iPhone, in any language. */
export interface Said { id: string; by: string; ts: number; text: string }
export interface Chat { with: string; people: string[]; said: Said[] }

/** A date, a time and what comes after. The iPhone puts the first two in brackets, Android puts a dash behind them. */
const HEAD = /^\[?(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})\.?,?\s+(?:[^\d\s]{1,6}\s+)?(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([ap])?\.?\s?(?:m\b\.?)?(?:\]\s?|\s+[-\u2013]\s+)(.*)$/i;
const UNSEEN = /[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
/** Pictures and voice messages are only named in the file. Which words it uses depends on the language, but not how they stand there. */
const only = (raw: string) => {
  const t = raw.replace(UNSEEN, "").trim();
  return !t || /^<[^<>\n]{3,60}>$/.test(t) || (/^\u200e/.test(raw.trimStart()) && !/\n/.test(t) && t.length < 90) || /^(?:IMG|VID|PTT|AUD|STK|DOC)-\d{8}-WA\d+\.\w{2,4}\b/.test(t);
};
const plain = (s: string) => s.replace(UNSEEN, "").replace(/[\u00a0\u202f]/g, " ").trim(), low = (s: string) => plain(s).toLowerCase().replace(/[\s_]+/g, " ");
const base = (name: string) => name.split(/[\\/]/).pop()!.replace(/(?:\.(?:txt|zip))+$/i, "").replace(/\s*\(\d+\)$/, "");
/** Said by one person within a few minutes is one thing, however often they pressed send. */
const TOGETHER = 5 * 60_000;

type Row = { n: [string, string, string]; h: number; m: number; s: number; pm: "" | "a" | "p"; rest: string };
/** Which of the three numbers is the day. The dates say so themselves as soon as one is past the twelfth, and else they only ever go forward one way. */
function order(rows: Row[]): (n: Row["n"]) => [number, number, number] {
  const full = (y: string) => (+y < 100 ? 2000 + +y : +y), dmy = (n: Row["n"]): [number, number, number] => [full(n[2]), +n[1], +n[0]], mdy = (n: Row["n"]): [number, number, number] => [full(n[2]), +n[0], +n[1]];
  if (rows[0].n[0].length === 4) return (n) => [+n[0], +n[1], +n[2]];
  if (rows.some((r) => +r.n[0] > 12)) return dmy;
  if (rows.some((r) => +r.n[1] > 12)) return mdy;
  const back = (f: typeof dmy) => { let was = 0, n = 0; for (const r of rows) { const [y, m, d] = f(r.n), at = y * 400 + m * 32 + d; if (at < was) n++; was = at; } return n; };
  const a = back(dmy), b = back(mdy);
  return a !== b ? (a < b ? dmy : mdy) : rows.some((r) => r.pm) ? mdy : dmy;
}

/** `name` is what the file is called, which says whom the chat is with. Gives nothing back for a text that is something else. */
export function readWhatsApp(name: string, text: string): Chat | null {
  const lines = text.replace(/\r\n?/g, "\n").split("\n"), rows: Row[] = [];
  let first = true;
  for (const line of lines) {
    const m = line.replace(/^[\u200e\u200f\ufeff]+/, "").replace(/[\u00a0\u202f]/g, " ").match(HEAD);
    if (first && line.trim()) { first = false; if (!m) return null; }
    if (m) rows.push({ n: [m[1], m[2], m[3]], h: +m[4], m: +m[5], s: +(m[6] ?? 0), pm: (m[7]?.toLowerCase() ?? "") as Row["pm"], rest: m[8] });
    else if (rows.length) rows.at(-1)!.rest += `\n${line}`;
  }
  // Notes with a date before each line look much the same. WhatsApp puts its own name on the file, and begins with a line nobody said.
  const says = (r: Row) => r.rest.match(/^([^:\n]{1,80}): ?([\s\S]*)$/);
  if (!rows.length || !(/whatsapp/i.test(name) || /(?:^|[\\/])_chat\.txt$/i.test(name) || /whatsapp/i.test(rows[0].rest))) return null;
  const day = order(rows), said: Said[] = [], people = new Set<string>(), used = new Map<string, number>();
  let last = 0;
  for (const r of rows) {
    const m = says(r);
    if (!m) continue;
    const by = plain(m[1]).replace(/^~\s*/, "");
    if (!by) continue;
    const words = plain(m[2]);
    people.add(by);
    if (only(m[2])) continue;
    const [y, mo, d] = day(r.n), h = r.pm ? (r.h % 12) + (r.pm === "p" ? 12 : 0) : r.h, ts = new Date(y, mo - 1, d, h, r.m, r.s).getTime(), prev = said.at(-1);
    if (!Number.isFinite(ts)) continue;
    if (prev?.by === by && ts - last >= 0 && ts - last <= TOGETHER) { prev.text += `\n${words}`; last = ts; continue; }
    const key = `${ts}:${by}`, n = used.get(key) ?? 0;
    used.set(key, n + 1); last = ts;
    said.push({ id: n ? `${key}:${n}` : key, by, ts, text: words });
  }
  if (!said.length) return null;
  const file = low(base(name)), all = [...people], other = all.filter((p) => file.endsWith(low(p))).sort((a, b) => b.length - a.length)[0];
  const title = other ?? (plain(base(name)).replace(/_/g, " ").match(/whatsapp.*?(?:\s[-\u2013]\s|\bwith\b|\bmit\b|\bcon\b|\bavec\b|\bcom\b|\bmet\b|\bz\b)\s*(.+)$/i)?.[1] ?? all.slice(0, 3).join(", "));
  return { with: title, people: all, said };
}
/** Whose phone it was. In a chat of two it is the one the file is not named after. That name then tells who they are in a group. */
export const ownName = (c: Chat, known: string) => (c.people.length === 2 && c.people.includes(c.with) ? c.people.find((p) => p !== c.with)! : c.people.includes(known) ? known : "");
