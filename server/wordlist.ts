import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Lang } from "../shared/lang.ts";

/** The words of a language from the folder the app comes with. Without that file everything stays English. */
export function wordsOf(dir: string, lang: Lang): Record<string, string> {
  if (lang === "en") return {};
  try { const w = JSON.parse(readFileSync(join(dir, `${lang}.json`), "utf8")); return w && typeof w === "object" && !Array.isArray(w) ? w : {}; } catch { return {}; }
}

/** What a page runs first, so its words are there before anything else. */
export const pageWords = (lang: Lang, words: Record<string, string>) =>
  `globalThis.words = ${JSON.stringify({ lang, words }).replace(/[<\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`)};\n`;
