/** Asks the threads beside the page for shapes, close-ups and connections, so the picture never stands still while one is worked out. */
import { PHONE } from "../device.ts";
import { keepBody, known } from "./bodies.ts";
import { UNREAD } from "./scans.ts";
import { grownKnown, keepGrown, type Part } from "./grown.ts";
import type { Ask } from "./maker.worker.ts";
import type { Arrangement } from "./arrange.ts";
import type { Close, Field, Lay, Made, Tied, Ties, Want } from "./work.ts";

class Thread {
  private worker: Worker | null = null; private next = 1; private open = new Map<number, { done: (v: never) => void; fail: (e: Error) => void }>();
  works = typeof Worker !== "undefined";
  private start() {
    try {
      // Its name tells it that it runs on a phone, where shapes have fewer specks.
      const w = new Worker(new URL("./maker.worker.ts", import.meta.url), { type: "module", name: PHONE ? "phone" : "computer" });
      w.onmessage = ({ data }: MessageEvent<{ id: number; done: never; error?: string }>) => { const o = this.open.get(data.id); this.open.delete(data.id); if (data.error !== undefined) { if (!data.error.endsWith(UNREAD)) this.works = false; o?.fail(new Error(data.error)); } else o?.done(data.done); };
      w.onerror = (e) => { e.preventDefault(); this.broke(); };
      // Names on the shapes are written in there, so it speaks the same language as the page.
      const words = (globalThis as { words?: Ask["speak"] }).words; if (words) w.postMessage({ id: 0, speak: words });
      this.worker = w;
    } catch { this.broke(); }
  }
  private broke() { this.works = false; this.worker?.terminate(); this.worker = null; for (const o of this.open.values()) o.fail(new Error("no thread")); this.open.clear(); }
  ask<T>(what: Omit<Ask, "id">): { id: number; made: Promise<T> } {
    if (!this.worker && this.works) this.start(); if (!this.works) return { id: 0, made: Promise.reject(new Error("no thread")) };
    const id = this.next++;
    return { id, made: new Promise<T>((done, fail) => { if (!this.worker) { fail(new Error("no thread")); return; } this.open.set(id, { done: done as never, fail }); this.worker.postMessage({ id, ...what }); }) };
  }
  stop(id: number) { if (this.open.delete(id)) this.worker?.postMessage({ id: 0, stop: id }); }
}
const shapes = new Thread(), ways = new Thread(), forms = new Thread();
/** Whether there is a thread for it. If not, the page works everything out by itself, a piece at a time. */
export const helped = () => shapes.works && ways.works;

const coming = new Map<string, Promise<void>>();
export const here = (w: Want) => ("name" in w ? known(w.name, w.n, w.more) : grownKnown(w.chats, w.notes, w.whole));
/** Has a body made. It is known to bodies.ts afterwards. */
export function make(w: Want): Promise<void> {
  if (here(w)) return Promise.resolve();
  const key = JSON.stringify(w), had = coming.get(key); if (had) return had;
  const job = shapes.ask<Made>({ body: w }).made.then((m) => { if ("name" in w) keepBody(w.name, w.n, w.more, m); else keepGrown(w.chats, w.notes, w.whole, m); }).finally(() => coming.delete(key));
  coming.set(key, job); return job;
}
export const lookCloser = (part: Part, of: Want) => shapes.ask<Close | null>({ part: { part, of } }).made;
export const share = (fields: Field[]) => shapes.ask<Int16Array[]>({ fields }).made;
/** Lets the thread for arrangements get the planets ready. False without a thread. */
export const readyPlanets = () => { if (!forms.works) return false; forms.ask({ warm: true }).made.catch(() => undefined); return true; };
let laying = 0;
/** Works out an arrangement. Only the last one asked for counts. */
export function lay(l: Lay): Promise<Arrangement> { forms.stop(laying); const { id, made } = forms.ask<Arrangement>({ lay: l }); laying = id; return made; }
let busy = 0;
/** Works out all connections. The last ones asked for are given up. */
export function tie(t: Ties): Promise<Tied> { ways.stop(busy); const { id, made } = ways.ask<Tied>({ ties: t }); busy = id; return made; }
export function untie() { ways.stop(busy); }
