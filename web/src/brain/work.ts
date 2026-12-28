/** The slow sums behind the picture. They run in a thread of their own (maker.worker.ts), so nothing here may touch the page. */
import type { BrainData, Folder } from "../../../shared/types.ts";
import type { Sight } from "../../../shared/sight.ts";
import type { Room } from "./arrange.ts";
import { bolts, type Bolts, strands } from "./bolts.ts";
import { type Body, bodyOf, finder, nearest, random } from "./bodies.ts";
import { type CloseUp, closeUpJob, grownBody, grownNeeds, type Part } from "./grown.ts";
import { ground } from "./ground.ts";
import { order } from "./pour.ts";
import { fetchScan, needs, ready } from "./scans.ts";
import { PARTS } from "./anatomy.ts";
import { ranks, streams, type Streams } from "./streams.ts";
import { direct, joined, tracts } from "./tracts.ts";
import { regions } from "./shape.ts";
import type { BodyName } from "../../../shared/look.ts";

/** Which body: one of the shapes with so many places, or the one that grows out of so many chats and notes. */
export type Want = { name: BodyName; n: number; more: boolean } | { chats: number; notes: number; whole: boolean };
/** Everything an arrangement is worked out from. */
export interface Lay { data: BrainData; folders: Folder[]; sight: Sight; pass: Uint8Array | null; room: Room }
export interface Made { body: Body; near: Int32Array | null; rows: Uint32Array | null }

/** Makes sure the files a body needs are here. */
export async function gather(w: Want) { await Promise.all(("name" in w ? needs(w.name) : grownNeeds(w.chats, w.notes, w.whole)).filter((k) => !ready(k)).map(fetchScan)); }
export const bodyFor = (w: Want) => ("name" in w ? bodyOf(w.name, w.n, w.more) : grownBody(w.chats, w.notes, w.whole));
export function* made(w: Want): Generator<void, Made> { const body = bodyFor(w); yield; const near = nearest(body); yield; return { body, near, rows: body.dust.n ? order(body.dust.pos) : null }; }

/** Places to be shared out among the projects, by how much each of them has. */
export interface Field { n: number; pos: Float32Array; mirror: number; whole: boolean; sizes: number[] }
export function* shared(of: Field[]): Generator<void, Int16Array[]> { const out: Int16Array[] = []; for (const { sizes, ...f } of of) { out.push(regions(f, sizes)); yield; } return out; }

/** One part of a body from close by, and which place of the body each of its specks lies at. */
export interface Close { made: CloseUp; near: Int32Array }
export async function gatherPart(part: Part) { const f = PARTS[part.zone].model?.file; if (f && !ready(f)) await fetchScan(f); }
export function* close(part: Part, body: Body): Generator<void, Close | null> {
  const made = yield* closeUpJob(part, body); if (!made) return null;
  const dots: number[] = [], near = new Int32Array(made.n).fill(-1); body.zone!.forEach((z, i) => { if (z === part.zone) dots.push(i); });
  if (dots.length) {
    // Colours run into each other where two projects meet, instead of ending at a border.
    const size = Math.max(part.tall, part.wide), blur = size / Math.sqrt(dots.length), rnd = random(23), loose = new Float32Array(made.pos.length);
    for (let i = 0; i < loose.length; i++) { if (i % 9000 === 8999) yield; loose[i] = made.pos[i] + (rnd() + rnd() + rnd() - 1.5) * blur * 1.5; }
    yield; const find = finder(body.pos, dots, loose, size * Math.max(0.03, 1.4 / Math.sqrt(dots.length)), near);
    for (let from = 0; from < made.n; from += 1500) { yield; find(Array.from({ length: Math.min(1500, made.n - from) }, (_, i) => from + i)); }
  }
  return { made, near };
}

/** All connections between entries, and what they need to be drawn. `run` is only there when they are drawn as dots. */
export interface Ties { at: Float32Array; pairs: number[]; sharp: boolean; plain: boolean; under: Float32Array | null; run: { folder: ArrayLike<number>; trunk?: Float32Array; many: number; growing: boolean; straight: boolean; rim?: Uint8Array; count: number; fans?: number } | null }
export interface Tied { bolts: Bolts | null; run: Streams | null; }
export function* tied({ at, pairs, sharp, plain, under, run }: Ties): Generator<null, Tied> {
  // The strands of the topics always go straight, whatever the other ones do.
  const cut = plain ? pairs.length : pairs.length - 2 * (run?.fans ?? 0), t = plain ? direct(at, pairs) : joined(yield* tracts(at, pairs.slice(0, cut), under ? ground(under) : undefined), direct(at, pairs.slice(cut))), b = sharp ? yield* bolts(t) : strands(t, plain || !!under);
  if (!run) return { bolts: b, run: null };
  yield null; return { bolts: null, run: streams(at, pairs, b, ranks(pairs, b.long, run.folder), run.trunk, run.count, run.many, run.growing, run.straight, run.rim, run.fans) };
}
