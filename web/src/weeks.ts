/** Which bars of the period strip are chosen. A bar is known by the moment its week begins. */
import { weekEnd } from "../../shared/table.ts";

/** The first and the last week a period touches, or nothing when it lies before or after all of them. */
export function chosen(weeks: number[], p: { from: number; to: number }): [number, number] | null {
  const a = weeks.findIndex((t) => weekEnd(t) >= p.from), b = weeks.findLastIndex((t) => t <= p.to);
  return a < 0 || b < 0 ? null : [a, b];
}
/** The same number of weeks, one further. With nothing chosen it is four of the newest. */
export function moved(n: number, sel: [number, number] | null, by: number): [number, number] {
  const wide = sel ? sel[1] - sel[0] : 3, a = Math.max(0, Math.min(n - 1 - wide, (sel?.[0] ?? n - 5) + by));
  return [a, a + wide];
}
