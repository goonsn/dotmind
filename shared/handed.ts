/** What another app on the phone hands over with its Share button. */
export interface HandedFile { at: string; name: string; size: number }
export interface Handed { words: string; files: HandedFile[] }

const str = (v: unknown) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim() : "");

/** A browser gives the name of a page apart from its address. Both belong in the thought, but nothing twice. */
export const wordsOf = (title: unknown, text: unknown) => { const a = str(title), b = str(text); return !b || a.includes(b) ? a : !a || b.includes(a) ? b : `${a}\n${b}`; };

/** It was written by the phone, but the names and words in it come from any app there is. */
export function readHanded(json: string): Handed[] {
  let all: unknown; try { all = JSON.parse(json); } catch { return []; }
  if (!Array.isArray(all)) return [];
  return all.map((h: any) => ({
    words: wordsOf(h?.title, h?.text),
    files: (Array.isArray(h?.files) ? h.files : []).filter((f: any) => /^\/shared\/\d+$/.test(f?.at)).map((f: any) => ({ at: f.at, name: str(f.name).split(/[\\/]/).pop()!.slice(-120) || "A file", size: Number(f.size) > 0 ? Number(f.size) : 0 })),
  })).filter((h) => h.words || h.files.length);
}
