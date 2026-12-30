import type { Part } from "./grown.ts";
import { type Lang, speak } from "../../../shared/lang.ts";
import { arrange, warm } from "./arrange.ts";
import { bodyFor, close, gather, gatherPart, type Field, type Lay, made, shared, tied, type Ties, type Want } from "./work.ts";

export type Ask = { id: number; speak?: { lang: Lang; words: Record<string, string> }; stop?: number; body?: Want; part?: { part: Part; of: Want }; ties?: Ties; fields?: Field[]; lay?: Lay; warm?: boolean };
const page = self as unknown as { onmessage: (m: MessageEvent<Ask>) => void; postMessage(m: unknown, over?: Transferable[]): void };
/** Jobs nobody waits for any more. */
const off = new Set<number>();
let last = Promise.resolve();
// A breath between two pieces lets word through that a job is no longer wanted.
const pipe = new MessageChannel(), breath = () => new Promise<void>((r) => { pipe.port1.onmessage = () => r(); pipe.port2.postMessage(0); });
async function run<T>(id: number, job: Generator<unknown, T>): Promise<T | undefined> {
  for (let until = performance.now() + 25; ;) { const r = job.next(); if (r.done) return r.value; if (performance.now() > until) { await breath(); if (off.has(id)) return undefined; until = performance.now() + 25; } }
}
const buffers = (x: unknown, out = new Set<ArrayBuffer>()): Set<ArrayBuffer> => { if (ArrayBuffer.isView(x)) out.add(x.buffer as ArrayBuffer); else if (x && typeof x === "object") for (const v of Object.values(x)) buffers(v, out); return out; };
async function answer({ id, body, part, ties, fields, lay }: Ask) {
  if (off.has(id)) return;
  if (body) { await gather(body); page.postMessage({ id, done: await run(id, made(body)) }); }
  else if (part) { await gather(part.of); await gatherPart(part.part); const done = await run(id, close(part.part, bodyFor(part.of))); page.postMessage({ id, done }, done ? [...buffers(done)] : []); }
  else if (lay) {
    const a = arrange(lay.data, lay.folders, lay.sight, lay.pass && ((i) => lay.pass![i] > 0), lay.room), done = { ...a, grain: Float32Array.from(a.grain), grainFace: Float32Array.from(a.grainFace), grainOf: Int32Array.from(a.grainOf), solid: Float32Array.from(a.solid) };
    page.postMessage({ id, done }, [done.grain.buffer, done.grainFace.buffer, done.grainOf.buffer, done.solid.buffer]);
  } else if (fields) page.postMessage({ id, done: await run(id, shared(fields)) });
  else if (ties) { const done = await run(id, tied(ties)); if (done) page.postMessage({ id, done }, [...buffers(done)]); }
}
/** The planets are worked out a little at a time, so that whatever is asked for meanwhile comes first. */
const planets = () => { const until = performance.now() + 20; if (!warm(() => performance.now() < until)) setTimeout(planets, 8); };
page.onmessage = ({ data }) => {
  if (data.speak) { speak(data.speak.lang, data.speak.words); return; }
  if (data.warm) { planets(); return; }
  if (data.stop !== undefined) { off.add(data.stop); return; }
  last = last.then(() => answer(data)).catch((e) => page.postMessage({ id: data.id, error: String(e) })).then(() => void off.delete(data.id));
};
