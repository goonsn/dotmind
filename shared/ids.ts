/** A device that follows another counts its own rows from here, far above any the main copy has given out. */
export const LOCAL = 2 ** 30;
export const isLocal = (n: unknown): n is number => typeof n === "number" && n >= LOCAL && n < 2 ** 31;

/** Puts the main copy's numbers where a change names the device's own. Whole rows keep their words as they are. */
export function rename(v: any, to: (id: number) => number | undefined, rows = false): any {
  if (isLocal(v)) return to(v) ?? v;
  if (typeof v === "string") return v.length < 400_000 && /\d{10}/.test(v) ? v.replace(/(?<!\d)(e?)(\d{10})(?!\d)/g, (all, e, n) => { const id = isLocal(+n) ? to(+n) : undefined; return id === undefined ? all : `${e}${id}`; }) : v;
  if (Array.isArray(v)) return v.map((x) => rename(x, to, rows));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "bytes" || (rows && (k === "text" || k === "past")) ? x : rename(x, to, rows)]));
  return v;
}
