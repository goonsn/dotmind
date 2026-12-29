/** A line with a square in it, like "- [ ] Call the bank". */
export const BOX = /^(\s*(?:[-*•]|\d{1,3}[.)])\s+\[)([ xX])(\]\s+)(\S.*?)\s*$/;
export interface Box { at: number; on: boolean; text: string }
/** Every line with a square, and where it stands. What stands in code is no square. */
export function boxesIn(text: string): Box[] {
  const out: Box[] = [];
  let fence = "";
  text.split("\n").forEach((l, at) => {
    if (fence) { if (l.trim().startsWith(fence)) fence = ""; return; }
    fence = l.match(/^\s*(```|~~~)/)?.[1] ?? "";
    const m = fence ? null : l.match(BOX);
    if (m) out.push({ at, on: m[2] !== " ", text: m[4] });
  });
  return out;
}
/** Which of the lines with the same words the one at this place is, counted from 0. */
export const nthBox = (all: Box[], at: number) => { const it = all.find((b) => b.at === at); return it ? all.filter((b) => b.at < at && b.text === it.text).length : 0; };
