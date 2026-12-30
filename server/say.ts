import { type Found, findPeriod as find } from "../shared/period.ts";
import { key, lang, place, tr } from "../shared/lang.ts";
import type { Period } from "../shared/types.ts";

const DAY = 86400000;
/** Stretches of time that have a name of their own. */
const NAMED: string[] = [key("today"), key("yesterday"), key("this week"), key("last week"), key("this month"), key("last month"), key("this year"), key("last year"), key("last quarter"), key("the last hour"), key("the past day"), key("the past week"), key("the past month"), key("the past year"),
  key("this morning"), key("this afternoon"), key("this evening"), key("tonight"), key("last night"), key("yesterday morning"), key("yesterday afternoon"), key("yesterday evening"), key("last weekend"), key("this weekend")];
const DATE = { day: "numeric", month: "long", year: "numeric" } as const;
const date = (t: number) => new Date(t).toLocaleDateString(place("en-GB"), DATE);

/** The name of a stretch of time in the language that was picked. In English it has one already. */
export function periodName({ from, to, label }: Period): string {
  if (lang === "en") return label;
  if (NAMED.includes(label)) return tr(label);
  if (/^(?:since|after) /.test(label)) return tr("since {0}", date(from));
  if (from <= 0) return tr("until {0}", date(to));
  const a = new Date(from), z = new Date(to + 1), whole = !a.getHours() && !z.getHours(), first = whole && a.getDate() === 1 && z.getDate() === 1, months = (z.getFullYear() - a.getFullYear()) * 12 + z.getMonth() - a.getMonth();
  if (first && months === 12 && !a.getMonth()) return String(a.getFullYear());
  if (first && months === 1) return a.toLocaleDateString(place("en-GB"), { month: "long", year: "numeric" });
  if (whole && to - from < 1.1 * DAY) return date(from);
  return new Intl.DateTimeFormat(place("en-GB"), first ? { month: "long", year: "numeric" } : whole ? DATE : { ...DATE, hour: "2-digit", minute: "2-digit" }).formatRange(from, to);
}
/** The same as in `shared/period.ts`, named the way the person reads it. */
export function findPeriod(input: string, now = Date.now()): Found | null {
  const f = find(input, now);
  return f && { ...f, period: { ...f.period, label: periodName(f.period) } };
}

/** A number with what is counted: `count(n, key("{0} note"), key("{0} notes"))`. */
export const count = (n: number, one: string, more: string, shown = n.toLocaleString(place("en"))) => tr(n === 1 ? one : more, shown);
