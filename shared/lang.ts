/** The languages the app speaks. English is written in the code itself. Every other one is a list in web/public/words, from the English to its own words. */
export const LANGS = { en: "English", es: "Español", fr: "Français", de: "Deutsch", pt: "Português", it: "Italiano", tr: "Türkçe" };
export type Lang = keyof typeof LANGS;
/** What an assistant is told to answer in. */
const NAMES: Record<Lang, string> = { en: "English", es: "Spanish", fr: "French", de: "German", pt: "Brazilian Portuguese", it: "Italian", tr: "Turkish" };
export const isLang = (l: unknown): l is Lang => typeof l === "string" && Object.hasOwn(LANGS, l);

type Words = Record<string, string>;
// The page is given its words before anything else in it runs.
const given = (globalThis as { words?: { lang: string; words: Words } }).words;
export let lang: Lang = isLang(given?.lang) ? given.lang : "en";
let words: Words = given?.words ?? {};
let back: [RegExp, string, number[]][] | null = null;
export function speak(to: Lang, list: Words) { lang = to; words = to === "en" ? {} : list; back = null; }

const fill = (text: string, values: unknown[]) => (values.length ? text.replace(/\{(\d)\}/g, (whole, i) => (+i < values.length ? typeof values[+i] === "boolean" ? "" : String(values[+i] ?? "") : whole)) : text);
/** Says something in the language that was picked. `{0}` is where the first value goes, and what follows a `¦` only tells the translator which meaning it is. Words nobody translated stay English. */
export const tr = (english: string, ...values: unknown[]) => fill(words[english] ?? english.split("¦")[0], values);
/** Marks words that are kept in a list and said later, by `tr`. */
export const key = <T extends string>(english: T) => english;
/** A name inside a sentence starts small, except in German. */
export const small = (text: string) => (lang === "de" ? text : text.slice(0, 1).toLocaleLowerCase(place("en")) + text.slice(1));
/** The language for dates and numbers. English keeps the one it is given. */
export const place = (english: string) => (lang === "en" ? english : lang === "pt" ? "pt-BR" : lang);
/** One more line for an assistant, or none in English. */
export const inLanguage = (l: Lang = lang) => (l === "en" ? "" : `\n\nThe person reads ${NAMES[l]}. Write everything you say to them in ${NAMES[l]}, also when their entries, these instructions or a tool's answer are in English. Names of projects, titles and quotes from their entries stay exactly as they are.`);

/** A command the app itself offered in another language, back in the English that is understood. Anything else comes back unchanged. */
export function inEnglish(said: string, commands: readonly string[]) {
  if (lang === "en") return said;
  back ??= commands.map((c) => {
    const order: number[] = [], text = (words[c] ?? c.split("¦")[0]).replace(/[.*+?^$()|[\]\\]/g, "\\$&")
      // Turkish has two of them, and only there İ and i are the same letter.
      .replace(/[İiIı]/g, (x) => (lang !== "tr" ? x : "İi".includes(x) ? "[İi]" : "[Iı]")).replace(/\{(\d)\}/g, (_, i) => { order.push(+i); return "(.+?)"; });
    return [new RegExp(`^\\s*${text}[.!\\s]*$`, "iu"), c, order];
  });
  for (const [re, c, order] of back) { const m = said.match(re); if (m) return c.replace(/\{(\d)\}/g, (_, i) => m[order.indexOf(+i) + 1] ?? ""); }
  return said;
}
