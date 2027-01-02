/** Counts what a key spends and keeps it under the limits. Everything here happens in one go, so two requests can never both take the last of it. */
import { ORDER, SERVICES, type Service, dollars, isService } from "../shared/keyed.ts";
import { tr } from "../shared/lang.ts";

interface Book { month: number | null; day: number | null; /** What was spent on each day. */ days: Record<string, number>; /** What requests on their way could still cost, and the day they were sent. */ holds: Record<string, { day: string; most: number }>; /** The limits that were already spoken of. */ told: Record<string, string> }
export interface Notice { service: Service; of: "month" | "day"; spent: number; limit: number }
export const noticed = (n: Notice) => (n.of === "day" ? tr("Your key for {0} has used {1} of its {2} for today.", SERVICES[n.service].name, dollars(n.spent), dollars(n.limit)) : tr("Your key for {0} has used {1} of its {2} for this month.", SERVICES[n.service].name, dollars(n.spent), dollars(n.limit)));
/** A request that was not sent, because it could have gone over a limit. */
export class Over extends Error {
  limit: Service;
  /** It would fit once the requests on their way are through. */
  soon: boolean;
  constructor(text: string, limit: Service, soon = false) { super(text); this.limit = limit; this.soon = soon; }
}
const KEEP = 70, NEAR = 0.8;
const fine = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
/** A limit, or nothing where none is wanted. What is neither is never taken for no limit. */
export function amount(v: unknown): number | null {
  if (v === null || v === "") return null;
  if (!fine(v)) throw new Error(tr("Unknown setting."));
  return Math.min(Number.MAX_SAFE_INTEGER, Math.round(v));
}
/** A count from an older copy may have missed something, so the limits are asked for once more. What it does know stays counted. */
export const doubt = (text: string) => { try { return JSON.stringify({ ...JSON.parse(text), lost: ORDER }); } catch { return "-"; } };

export class Ledger {
  private books: Partial<Record<Service, Book>> = {};
  /** The count was there and can't be read, so nobody knows what is left. */
  private lost = new Set<Service>();
  private n = 0;
  private waiting = new Set<() => void>();
  private disk: { load(): string; save(text: string): void };
  private now: () => Date;

  constructor(disk: { load(): string; save(text: string): void }, now = () => new Date()) {
    this.disk = disk; this.now = now;
    let text = "";
    try {
      text = disk.load();
      const { lost, ...all } = text ? JSON.parse(text) : ({} as any);
      for (const s of Array.isArray(lost) ? lost : []) if (isService(s)) this.lost.add(s);
      for (const [s, b] of Object.entries(all as Record<string, Partial<Book>>)) if (isService(s)) {
        if (![...Object.values(b.days!), ...Object.values(b.holds!).map((h) => h.most)].every(fine)) throw new Error("That is no count.");
        this.books[s] = { month: amount(b.month), day: amount(b.day), days: { ...b.days }, holds: { ...b.holds }, told: { ...b.told } };
      }
    } catch { for (const s of ORDER) this.lost.add(s); }
    // Whatever was on its way when Mindspeck ended may have been answered and charged. It counts in full.
    let left = false;
    for (const b of Object.values(this.books)) for (const [id, h] of Object.entries(b.holds)) { b.days[h.day] = (b.days[h.day] ?? 0) + h.most; delete b.holds[id]; left = true; }
    if (left) this.save();
  }

  private book(s: Service): Book { return (this.books[s] ??= { month: null, day: null, days: {}, holds: {}, told: {} }); }
  private save() { this.disk.save(JSON.stringify({ ...this.books, ...(this.lost.size && { lost: [...this.lost] }) })); }
  private today() { const d = this.now(), two = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; }

  /** A key without a count is one whose count went missing, and then no limit would hold. */
  expect(s: Service) { if (!this.books[s]) this.lost.add(s); }
  spent(s: Service) {
    const b = this.book(s), day = this.today(), month = day.slice(0, 7);
    // When the clock was set back, what was spent on days still to come belongs to now.
    const since = (from: string) => Object.entries(b.days).reduce((n, [d, x]) => (d >= from ? n + x : n), 0);
    return { day: since(day), month: since(month), held: Object.values(b.holds).reduce((n, h) => n + h.most, 0) };
  }
  limits(s: Service) { const { month, day } = this.book(s); return { month, day }; }
  set(s: Service, to: { month: unknown; day: unknown }) {
    const b = this.book(s), month = amount(to.month), day = amount(to.day);
    b.month = month; b.day = day;
    this.lost.delete(s);
    this.save();
    this.wake();
  }

  /** Puts aside the most a request could cost, and says no when that is not there. It is on the disk before this is over. */
  hold(s: Service, most: number | null, model = ""): string {
    const b = this.book(s), { day, month, held } = this.spent(s);
    if (this.lost.has(s)) throw new Over(tr("What this key has spent can't be read any more. Set its limit again, and a new count begins."), s);
    if (most === null) {
      if (b.month !== null || b.day !== null) throw new Over(tr("Nobody told Mindspeck what {0} costs, so a limit in dollars can't hold. Pick another model, or take the limit away.", model), s);
      most = 0;
    }
    for (const [of, limit, spent] of [["day", b.day, day], ["month", b.month, month]] as const) {
      if (limit === null || spent + held + most <= limit) continue;
      const left = dollars(Math.max(0, limit - spent));
      throw new Over(of === "day" ? tr("This was not sent. It could cost up to {0}, and {1} of your {2} for today is left.", dollars(most), left, dollars(limit)) : tr("This was not sent. It could cost up to {0}, and {1} of your {2} for this month is left.", dollars(most), left, dollars(limit)), s, spent + most <= limit);
    }
    const id = `${s}:${this.now().getTime().toString(36)}${++this.n}`;
    b.holds[id] = { day: this.today(), most };
    try { this.save(); } catch (e) { delete b.holds[id]; throw e; }
    return id;
  }
  /** The same, and waits while only requests on their way are in the way. */
  async room(s: Service, most: number | null, model = "", stop?: AbortSignal): Promise<string> {
    for (;;) try { return this.hold(s, most, model); } catch (e) {
      if (!(e instanceof Over) || !e.soon || stop?.aborted) throw e;
      await new Promise<void>((ok) => { const go = () => { this.waiting.delete(go); stop?.removeEventListener("abort", go); ok(); }; this.waiting.add(go); stop?.addEventListener("abort", go); });
    }
  }
  private wake() { for (const go of [...this.waiting]) go(); }
  /** Puts what it really cost in the place of what was held. Without a cost nobody knows it, and all of it stays counted. */
  settle(id: string, cost?: number | null): Notice | null {
    const s = id.split(":")[0] as Service, b = this.book(s), h = b.holds[id];
    if (!h) return null;
    delete b.holds[id];
    b.days[h.day] = (b.days[h.day] ?? 0) + Math.max(0, Math.ceil(cost ?? h.most));
    for (const d of Object.keys(b.days).filter((d) => d < this.today()).sort().slice(0, -KEEP)) delete b.days[d];
    const { day, month } = this.spent(s);
    let notice: Notice | null = null;
    for (const [of, limit, spent, when] of [["day", b.day, day, this.today()], ["month", b.month, month, this.today().slice(0, 7)]] as const) {
      if (!limit || spent < limit * NEAR || b.told[of] === `${when} ${limit}`) continue;
      b.told[of] = `${when} ${limit}`;
      notice = { service: s, of, spent, limit };
    }
    // When this can't be written down, the disk still says what was held, and that is never less.
    try { this.save(); } catch (e) { console.error(e); }
    this.wake();
    return notice;
  }
}
