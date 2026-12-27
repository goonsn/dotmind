import type { BodyName } from "../../../shared/look.ts";
import { type Body, type Rnd, type Strands, type V, random, scatter } from "./bodies.ts";

/**
 * Shapes made from models of a real body: BodyParts3D, (c) The Database Center for Life Science, CC Attribution 4.0 International.
 * A speck has a place, the way it faces, how much light reaches it (less in a fold, more on an edge), its layer and how far the pulse travels to it.
 * Layers: 0 the main part, 1 what lies inside or belongs to it, 2 its nerves.
 */
export interface Scan { n: number; nerves: number; pos: Float32Array; face: Float32Array; tone: Float32Array; along: Float32Array; layer: Uint8Array; core?: Float32Array; strands: Strands; tall: number; round: number; reach: number }

/** Shapes that come from a file. The first ones are made from the real body, the others are our own models. */
export const REAL: readonly BodyName[] = ["skull", "liver"], SCANNED: readonly BodyName[] = [...REAL, "thyroid", "ear"];
const kept = new Map<BodyName, Scan>(), coming = new Map<BodyName, Promise<void>>();

export const ready = (name: BodyName) => !SCANNED.includes(name) || kept.has(name);

export function read(file: ArrayBuffer): Scan {
  const [n, nerves, cv, ct, w] = new Uint32Array(file, 0, 6);
  let at = 24;
  const few = (many: number, by: number) => { const a = Float32Array.from(new Int16Array(file, at, many), (v) => v / by); at += many * 2; return a; };
  const pos = few(n * 3, 16000), along = few(n, 8000), corners = few(cv * 3, 16000);
  const tri = new Uint16Array(file, at, ct * 3); at += ct * 6;
  const way = few(w * 6, 16000), far = few(w * 2, 8000), thick = few(w * 2, 500000);
  const face = Float32Array.from(new Int8Array(file, at, n * 3), (v) => v / 127), tone = Float32Array.from(new Uint8Array(file, at + n * 3, n), (v) => v / 150), layer = new Uint8Array(file, at + n * 4, n);
  const strands: Strands = { n: w, a: new Float32Array(w * 3), b: new Float32Array(w * 3), m: new Float32Array(w * 4) };
  for (let i = 0; i < w; i++) { strands.a.set(way.subarray(i * 6, i * 6 + 3), i * 3); strands.b.set(way.subarray(i * 6 + 3, i * 6 + 6), i * 3); strands.m.set([far[i * 2], far[i * 2 + 1], thick[i * 2], thick[i * 2 + 1]], i * 4); }
  let core: Float32Array | undefined;
  if (ct) { core = new Float32Array(ct * 9); for (let i = 0; i < ct * 3; i++) core.set(corners.subarray(tri[i] * 3, tri[i] * 3 + 3), i * 3); }
  let low = Infinity, high = -Infinity, round = 0, reach = 0;
  for (let i = 0; i < n; i++) { low = Math.min(low, pos[i * 3 + 1]); high = Math.max(high, pos[i * 3 + 1]); round = Math.max(round, Math.hypot(pos[i * 3], pos[i * 3 + 2])); reach = Math.max(reach, along[i]); }
  return { n, nerves, pos, face, tone, along, layer, core, strands, tall: high - low, round, reach };
}

export const keep = (name: BodyName, scan: Scan) => void kept.set(name, scan);

/** Gets a shape's file once. If that fails, the next try starts over. */
export function fetchScan(name: BodyName): Promise<void> {
  let job = coming.get(name);
  if (!job) {
    job = fetch(`/scans/${name}.bin`).then((r) => { if (!r.ok) throw new Error(`The shape "${name}" could not be read.`); return r.arrayBuffer(); }).then((b) => keep(name, read(b)));
    job.catch(() => coming.delete(name));
    coming.set(name, job);
  }
  return job;
}

/** Where entries may lie: a share between 0 and 1 for every speck. */
const room = (name: BodyName, s: Scan) => (i: number) => name === "liver" ? (s.layer[i] ? 1 : 0.25) * (0.2 + s.tone[i]) : name === "skull" ? 0.12 + s.tone[i] : (0.12 + s.tone[i]) * [1, name === "ear" ? 0.8 : 0, 0.12][s.layer[i]];

/** Entries lie evenly between the specks, on the surface as well as on what is inside. */
export function scanned(name: BodyName, n: number): Body {
  const s = kept.get(name);
  if (!s) throw new Error(`${name} isn't here yet`);
  const share = room(name, s), rnd = random(17), from: number[] = [];
  const c = scatter(n, 23, (r: Rnd) => {
    const i = Math.floor(r() * s.n);
    if (r() > share(i)) return null;
    from.push(i);
    // A hair above the surface, so what hides the far side never hides these.
    return { p: [0, 1, 2].map((k) => s.pos[i * 3 + k] + s.face[i * 3 + k] * 0.006) as V, s: 1 };
  }, 2.4);
  const near = new Map(from.map((i) => [Math.fround(s.pos[i * 3] + s.face[i * 3] * 0.006), i]));
  const along = new Float32Array(n), lie = new Float32Array(n * 4);
  for (let j = 0; j < n; j++) {
    const i = near.get(c.pos[j * 3]) ?? 0;
    along[j] = s.along[i]; lie.set([s.face[i * 3], s.face[i * 3 + 1], s.face[i * 3 + 2], Math.max(0.15, s.tone[i])], j * 4);
  }
  const speck = new Float32Array(s.n * 3), kind = new Float32Array(s.n), skin = (i: number) => name === "liver" && s.layer[i] === 0;
  // All are lit from the side, and 3 also takes the colour of the notes nearby.
  for (let i = 0; i < s.n; i++) { speck.set([s.along[i], 0.55 + 0.35 * rnd(), s.tone[i] * (skin(i) ? 0.4 : 1)], i * 3); kind[i] = rnd() < (name === "skull" ? 0.62 : skin(i) ? 0.35 : name === "liver" ? 0.8 : [0.8, name === "ear" ? 0.75 : 0.06, 0.4][s.layer[i]]) ? 3 : 2; }
  // On the thyroid what connects two notes stays on the gland and doesn't cross the windpipe.
  const floor = name === "thyroid" ? s.pos.filter((_, i) => s.layer[Math.floor(i / 3)] === 0) : undefined;
  return { n, floor, pos: c.pos, shade: c.shade, gap: c.gap, along, reach: s.reach, strands: s.strands, dust: { n: s.n, pos: s.pos, speck, face: s.face, kind }, core: s.core, lay: null, lie, mirror: name === "liver" ? -1 : 0, gaps: true, tall: s.tall, wide: s.round * 2, deep: s.round, spare: s.nerves };
}
