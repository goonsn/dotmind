import { type Look, inkOn, legible, worn } from "../../shared/look.ts";
import { pointers } from "./pointer.ts";
import { blend, contrast, luminance, usePalette } from "../../shared/palette.ts";

let page = "#000000", ink = "#ffffff";
/** A step between the background and the text, for things drawn on a canvas. */
export const shade = (k: number) => blend(page, ink, k);

/** The chosen text colour, unless it can't be read on this background. */
const textOn = (bg: string, text: string) => (text && contrast(text, bg) >= 4.5 ? text : inkOn(bg));
function vars(bg: string, l: Look) {
  const t = textOn(bg, l.text), line = l.lines || t;
  return `--bg:${bg};--ink:${t};--ink2:${legible(bg, t, 0.7, 5.5)};--ink3:${legible(bg, t, 0.56, 4.5)};--rule:${blend(bg, line, l.lines ? 0.45 : 0.2)};--edge:${blend(bg, line, l.lines ? 1 : 0.46)};${pointers(luminance(bg) > 0.3)}`;
}

const sheet = document.head.appendChild(document.createElement("style"));
export function applyLook(look: Look) {
  const l = worn(look);
  page = l.page; ink = textOn(l.page, l.text);
  usePalette(l.palette, l.own, l.page, l.vivid, l.one);
  const light = luminance(l.page) > 0.3;
  sheet.textContent = `:root{${vars(l.page, l)};--here:${l.mark}${l.rest ? `;--one:${l.one}` : ""};color-scheme:${light ? "light" : "dark"}${light ? ";--ok:#15803d;--news:#1d5fd1;--bad:#c9261b;--on-bad:#fff" : ""}}
.nav{${vars(l.menu, l)}}
.chat{${vars(l.chat, l)}}`;
  window.desktop?.tint(l.page, ink);
  window.dotmindPhone?.tint(l.page, ink);
}
