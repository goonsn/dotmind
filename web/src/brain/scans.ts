import type { BodyName } from "../../../shared/look.ts";
import { hasFolds, keepFolds } from "./shape.ts";
import { type Body, type Rnd, type Strands, type V, random, scatter } from "./bodies.ts";

/**
 * Shapes made from models of a real body: BodyParts3D, (c) The Database Center for Life Science, CC Attribution 4.0 International.
 * A speck has a place, the way it faces, how much light reaches it (less in a fold, more on an edge), its layer and how far the pulse travels to it.
 * Layers: 0 the main part, 1 what lies inside or belongs to it, 2 its nerves.
 */
export interface Scan { n: number; nerves: number; pos: Float32Array; face: Float32Array; tone: Float32Array; along: Float32Array; layer: Uint8Array; /** What can turn on its own: which bone a speck, or a corner of `core`, is part of. */ bone?: Uint8Array; boneCore?: Uint8Array; core?: Float32Array; strands: Strands; tall: number; round: number; reach: number }

/** Shapes that come from a file. The first ones are made from the real body, the others are our own models. */
export type ScanName = BodyName | "backbone" | "folds";
export const REAL: readonly BodyName[] = ["skull", "liver", "gallbladder", "heart", "kidneys", "stomach", "gut", "hand", "foot", "skeleton", "airways"], SCANNED: readonly ScanName[] = [...REAL, "backbone", "thyroid", "ear", "lungs", "eye", "neuron", "net", "cell", "dna", "blood", "virus"];
const kept = new Map<ScanName, Scan>(), coming = new Map<ScanName, Promise<void>>();

export const ready = (name: ScanName) => (name === "folds" ? hasFolds() : !SCANNED.includes(name) || kept.has(name));
/** The files a shape is made from. Everything with a brain needs its folds. */
export const needs = (name: BodyName): ScanName[] => (name === "spine" ? ["folds", "backbone"] : [["brain", "nerves", "grown"].includes(name) ? "folds" : name]);

export function read(file: ArrayBuffer): Scan {
  const [n, nerves, cv, ct, w] = new Uint32Array(file, 0, 6);
  let at = 24;
  // Plain loops: the ready-made ways to turn one list into another take several times as long.
  const over = (from: ArrayLike<number>, by: number) => { const many = from.length, a = new Float32Array(many); for (let i = 0; i < many; i++) a[i] = from[i] / by; return a; };
  const few = (many: number, by: number) => { const a = over(new Int16Array(file, at, many), by); at += many * 2; return a; };
  const pos = few(n * 3, 16000), along = few(n, 8000), corners = few(cv * 3, 16000);
  const tri = new Uint16Array(file, at, ct * 3); at += ct * 6;
  const way = few(w * 6, 16000), far = few(w * 2, 8000), thick = few(w * 2, 500000);
  const face = over(new Int8Array(file, at, n * 3), 127), tone = over(new Uint8Array(file, at + n * 3, n), 150), layer = new Uint8Array(file, at + n * 4, n), last = at + n * 5;
  const strands: Strands = { n: w, a: new Float32Array(w * 3), b: new Float32Array(w * 3), m: new Float32Array(w * 4) };
  for (let i = 0; i < w; i++) {
    for (let k = 0; k < 3; k++) { strands.a[i * 3 + k] = way[i * 6 + k]; strands.b[i * 3 + k] = way[i * 6 + 3 + k]; }
    for (let k = 0; k < 2; k++) { strands.m[i * 4 + k] = far[i * 2 + k]; strands.m[i * 4 + 2 + k] = thick[i * 2 + k]; }
  }
  let core: Float32Array | undefined;
  if (ct) { core = new Float32Array(ct * 9); for (let i = 0; i < ct * 3; i++) for (let k = 0, c = tri[i] * 3; k < 3; k++) core[i * 3 + k] = corners[c + k]; }
  // Only the skeleton and the eye have this at their end.
  const bone = file.byteLength >= last + n + cv ? new Uint8Array(file, last, n) : undefined, corner = bone && new Uint8Array(file, last + n, cv), boneCore = corner && core ? Uint8Array.from(tri, (i) => corner[i]) : undefined;
  let low = Infinity, high = -Infinity, round = 0, reach = 0;
  for (let i = 0; i < n; i++) { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], r = x * x + z * z; if (y < low) low = y; if (y > high) high = y; if (r > round) round = r; if (along[i] > reach) reach = along[i]; }
  round = Math.sqrt(round);
  return { n, nerves, pos, face, tone, along, layer, bone, boneCore, core, strands, tall: high - low, round, reach };
}

export const scanOf = (name: ScanName) => kept.get(name);
export const keep = (name: ScanName, scan: Scan) => void kept.set(name, scan);

/** A file that can't be read is asked for again after a moment, and a little later once more. */
async function read0(name: ScanName): Promise<ArrayBuffer> {
  for (const wait of [1, 3, 9, 0]) {
    try { const r = await fetch(`/scans/${name}.bin`); if (r.ok) return await r.arrayBuffer(); } catch { /* The next try may do better. */ }
    if (wait) await new Promise((r) => setTimeout(r, wait * 1000));
  }
  throw new Error(`The shape "${name}" ${UNREAD}`);
}
export const UNREAD = "could not be read.";
/** Gets a shape's file once. If that fails, the next try starts over. */
export function fetchScan(name: ScanName): Promise<void> {
  let job = coming.get(name);
  if (!job) {
    job = read0(name).then((b) => (name === "folds" ? keepFolds(b) : keep(name, read(b))));
    job.catch(() => coming.delete(name));
    coming.set(name, job);
  }
  return job;
}

/** Per layer: how much of it entries may lie on, and which part of its specks takes the colour of the notes nearby. */
const LAYERS: Partial<Record<ScanName, { room: number[]; tint: number[] }>> = {
  skull: { room: [1, 1, 1], tint: [0.62, 0.62, 0.62] }, liver: { room: [0.25, 1, 1], tint: [0.35, 0.8, 0.8] }, thyroid: { room: [1, 0, 0.12], tint: [0.8, 0.06, 0.4] },
  gallbladder: { room: [1, 0.3, 0], tint: [0.8, 0.5, 0.4] },
  heart: { room: [1, 0.55, 0], tint: [0.78, 0.6, 0.4] }, kidneys: { room: [1, 0.35, 0], tint: [0.8, 0.45, 0.4] }, stomach: { room: [1, 0.7, 0], tint: [0.8, 0.7, 0.4] }, gut: { room: [1, 1, 0], tint: [0.8, 0.8, 0.4] },
  hand: { room: [1, 0.5, 0], tint: [0.66, 0.4, 0.4] }, foot: { room: [1, 0.5, 0], tint: [0.66, 0.4, 0.4] }, skeleton: { room: [1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1], tint: Array(11).fill(0.66) },
  backbone: { room: [1, 0.6, 0], tint: [0.66, 0.5, 0.4] }, lungs: { room: [0.75, 1, 0], tint: [0.7, 0.85, 0.4] }, eye: { room: [1, 0.35, 0], tint: [0.66, 0.4, 0.4] }, neuron: { room: [1, 0.5, 0], tint: [0.75, 0.75, 0.4] }, net: { room: [1, 0.5, 0], tint: [0.75, 0.75, 0.4] },
  cell: { room: [1, 0.3, 0], tint: [0.8, 0.6, 0.4] }, dna: { room: [1, 0.8, 0], tint: [0.8, 0.8, 0.4] }, blood: { room: [1, 0.2, 0], tint: [0.75, 0.5, 0.4] }, virus: { room: [1, 0.7, 0], tint: [0.8, 0.7, 0.4] },
};
/** Shapes without a left and a right half that match. */
const ONE_SIDED: readonly BodyName[] = ["liver", "gallbladder", "neuron", "net", "cell", "dna", "blood", "virus"];
/** Some models came out too dark for the light in the app. How much brighter each layer is. */
const BRIGHTER: Partial<Record<BodyName, number[]>> = { blood: [1.9, 1.8, 1.2], virus: [1.7, 1.9, 1], lungs: [1.1, 2, 1], eye: [1.25, 1.5, 1.3], foot: [1.3, 1.3, 1] };
/** Where entries may lie: a share between 0 and 1 for every speck. */
const room = (name: BodyName, s: Scan) => { const by = LAYERS[name]?.room ?? [1, 0.8, 0.12]; return (i: number) => (name === "liver" ? 0.2 : 0.12) * by[s.layer[i]] + s.tone[i] * by[s.layer[i]]; };

/** What a speck looks like: how likely an entry lies there, how likely it takes the colour of the notes nearby, and how bright its layer is. */
export function inks(name: ScanName) {
  const s = kept.get(name)!, tint = LAYERS[name]?.tint ?? [0.8, 0.75, 0.4], more = BRIGHTER[name as BodyName];
  return { room: room(name as BodyName, s), tint: (i: number) => tint[s.layer[i]], bright: (i: number) => (name === "liver" && s.layer[i] === 0 ? 0.6 : 1) * (more?.[s.layer[i]] ?? 1) };
}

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
  const along = new Float32Array(n), lie = new Float32Array(n * 4), own = s.bone ? new Uint8Array(n) : null;
  for (let j = 0; j < n; j++) {
    const i = near.get(c.pos[j * 3]) ?? 0;
    if (own) own[j] = s.bone![i];
    along[j] = s.along[i]; lie.set([s.face[i * 3], s.face[i * 3 + 1], s.face[i * 3 + 2], Math.max(0.15, s.tone[i])], j * 4);
  }
  const speck = new Float32Array(s.n * 3), kind = new Float32Array(s.n), more = BRIGHTER[name], tint = LAYERS[name]?.tint ?? [0.8, 0.75, 0.4], skin = (i: number) => name === "liver" && s.layer[i] === 0;
  // All are lit from the side, and 3 also takes the colour of the notes nearby.
  for (let i = 0; i < s.n; i++) { speck.set([s.along[i], 0.55 + 0.35 * rnd(), s.tone[i] * (skin(i) ? 0.6 : 1) * (more?.[s.layer[i]] ?? 1)], i * 3); kind[i] = rnd() < tint[s.layer[i]] ? 3 : 2; }
  // What connects two notes stays on the parts that hold notes, so on the thyroid it doesn't cross the windpipe.
  const floor = name === "thyroid" ? s.pos.filter((_, i) => s.layer[Math.floor(i / 3)] === 0) : undefined;
  return { n, floor, pos: c.pos, shade: c.shade, gap: c.gap, along, reach: s.reach || 1, strands: s.strands, dust: { n: s.n, pos: s.pos, speck, face: s.face, kind }, core: s.core, bones: own ? { at: own, dust: s.bone!, core: s.boneCore ?? new Uint8Array(0) } : undefined, lay: null, lie, mirror: ONE_SIDED.includes(name) ? -1 : 0, gaps: true, tall: s.tall, wide: s.round * 2, deep: s.round, spare: s.nerves };
}
