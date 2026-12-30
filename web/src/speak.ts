import { type Lang, isLang, lang } from "../../shared/lang.ts";
import { PHONE } from "./device.ts";

const KEPT = "dotmind.lang", TRIED = "dotmind.spoke", GREETED = "dotmind.greeted-in";

/** Starts the page again when it speaks another language than the one that is picked. Its words are given to it before it begins, so it can't change halfway. */
export function respeak(to: Lang | undefined): boolean {
  if (!to || to === lang) { sessionStorage.removeItem(TRIED); return false; }
  // Once is enough: words that can't be read leave the app in English.
  if (sessionStorage.getItem(TRIED) === to) return false;
  sessionStorage.setItem(TRIED, to);
  if (PHONE) localStorage.setItem(KEPT, to);
  location.reload();
  return true;
}

/** The language someone new is greeted in: the one of their device, asked for only once. Everyone else stays with what they have. */
export function greetIn(): Lang | null {
  if (localStorage.getItem(GREETED)) return null;
  localStorage.setItem(GREETED, "1");
  const own = navigator.language.slice(0, 2);
  return isLang(own) && own !== lang ? own : null;
}
