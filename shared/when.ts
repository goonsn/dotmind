/** Moments in plain words, by the days of this device. */
import { place, tr } from "./lang.ts";
const DAY = 864e5;
export const dayOf = (t: number) => { const d = new Date(t); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };
export const dayAt = (k: number) => { const d = new Date(k * DAY); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime(); };

/** 2026-05-04 */
export const dayText = (t: number) => { const d = new Date(t), two = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };

const weekday = (t: number) => new Date(t).toLocaleDateString(place("en-GB"), { weekday: "long" });
const date = (t: number, now: number) => new Date(t).toLocaleDateString(place("en-GB"), { day: "numeric", month: "long", ...(new Date(t).getFullYear() !== new Date(now).getFullYear() && now - t > 200 * DAY && { year: "numeric" }) });
/** Tuesday, 29 December */
export const dated = (t: number) => `${weekday(t)}, ${date(t, t)}`;

/** yesterday evening, this morning, Tuesday, 3 June */
export function lately(t: number, now: number): string {
  const ago = dayOf(now) - dayOf(t), h = new Date(t).getHours();
  if (ago < 1) return h < 5 ? tr("last night") : h < 12 ? tr("this morning") : h < 18 ? tr("this afternoon") : tr("this evening");
  if (ago < 2) return tr("yesterday {0}", h < 12 ? tr("morning") : h < 18 ? tr("afternoon") : tr("evening"));
  return ago < 7 ? weekday(t) : date(t, now);
}
/** last night at 23:40, today at 09:12, on Tuesday at 14:00, on 3 June */
export function when(t: number, now: number): string {
  const ago = dayOf(now) - dayOf(t), h = new Date(t).getHours(), clock = new Date(t).toLocaleTimeString(place("en-GB"), { hour: "2-digit", minute: "2-digit" });
  if (now - t < 5 * 60_000) return tr("just now");
  if ((ago === 1 && h >= 21) || (ago < 1 && h < 5)) return tr("last night at {0}", clock);
  return ago < 1 ? tr("today at {0}", clock) : ago < 2 ? tr("yesterday at {0}", clock) : ago < 7 ? tr("on {0} at {1}", weekday(t), clock) : tr("on {0}", date(t, now));
}
/** a year ago, 3 months ago */
export function ago(t: number, now: number): string {
  const a = new Date(t), b = new Date(now), m = Math.max(1, (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0)), y = Math.floor(m / 12);
  return y > 1 ? tr("{0} years ago", y) : y ? tr("a year ago") : m > 1 ? tr("{0} months ago", m) : tr("a month ago");
}
