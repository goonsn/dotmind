import { ARMS, BONES, BRAIN, BRAIN_AT, BRAIN_SIZE, canalAt, LAYER_PART, LEGS, LEFT_FOOT, LEFT_HAND, PARTS, type Place, RIBS, RIGHT_FOOT, RIGHT_HAND, SKULL, SPINE, toBody, toReal, turnBy, shut, TURNS, TWIST, type Twist, twisted, opened } from "./anatomy.ts";
import { add, ball, bent, type Body, folds, keepWith, len, lerp, Line, mixV, scatter, soft, sub, trunkOf, type V, Wires } from "./bodies.ts";
import { inks, type ScanName, scanOf } from "./scans.ts";
import { brainCloud, growingBrain, noise, random } from "./shape.ts";
import { tr } from "../../../shared/lang.ts";

/** One part of the body, for a closer look: its middle and size as it will be seen. */
export interface Part { zone: number; key: string; name: string; mid: V; tall: number; wide: number; n: number; twist?: Twist }

/** A phone draws fewer specks. */
const PHONE_SPECKS = (typeof window !== "undefined" ? !!window.dotmindPhone || localStorage.getItem("dotmind.phone") === "1" : (globalThis as { name?: string }).name === "phone") ? 62000 : 1e6;

export const FULL = { brain: PARTS[BRAIN].room, cord: PARTS[SPINE].room };
/** What is built from the notes the brain and the spine have no room for, one step after the other. Left and right grow together. */
const STEPS: number[][] = [[RIBS], [ARMS], [LEFT_HAND, RIGHT_HAND], [LEGS], [LEFT_FOOT, RIGHT_FOOT], [SKULL], ...PARTS.slice(SKULL + 1).map((_, i) => [SKULL + 1 + i])];
const LATER = PARTS.reduce((s, p, i) => s + (i > SPINE ? p.room : 0), 0);
/** How many places a number of entries gets. In steps, so one more doesn't move all the others. */
const places = (n: number) => { const step = n < 500 ? 20 : n < 5000 ? 100 : 500; return Math.ceil(n / step) * step; };

/** How many places every part of the body gets, and how much of each part is there. */
export function shares(chats: number, notes: number, whole: boolean) {
  const n: number[] = PARTS.map(() => 0), till: number[] = PARTS.map(() => 0), sum = chats + notes;
  if (whole) {
    n[BRAIN] = places(Math.max(20, Math.min(chats, sum * 0.34))); n[SPINE] = places(Math.max(20, Math.min(notes, sum * 0.16)));
    const left = Math.max(0, sum - n[BRAIN] - n[SPINE]), all = PARTS.reduce((s, p) => s + p.share, 0);
    PARTS.forEach((p, i) => { if (i > SPINE) n[i] = places(Math.max(20, (left * p.share) / all)); till[i] = 1; });
    return { n, till };
  }
  n[BRAIN] = places(Math.min(chats, FULL.brain)); n[SPINE] = places(Math.min(notes, FULL.cord));
  let left = places(Math.max(0, chats - FULL.brain) + Math.max(0, notes - FULL.cord));
  // Once everything is there, more only makes it denser.
  const dense = Math.max(1, Math.floor((left / LATER) * 8) / 8);
  for (const step of STEPS) {
    const room = step.reduce((s, z) => s + Math.round(PARTS[z].room * dense), 0), many = Math.min(left, room); if (!many) break;
    left -= many; step.forEach((z, k) => { n[z] = Math.floor((many + k) / step.length); till[z] = Math.min(1, 0.03 + (0.97 * many) / room); });
  }
  if (left) n[RIBS] += left;
  return { n, till };
}
/** The models a body needs before it can be drawn. */
export const grownNeeds = (chats: number, notes: number, whole: boolean): ScanName[] => {
  const { n } = shares(chats, notes, whole); if (!n.some((k, z) => k && z > SPINE)) return ["folds"];
  return ["folds", "skeleton", PARTS[SPINE].model!.file, ...PARTS.flatMap((p, z) => (z > SKULL && n[z] ? [p.model!.file] : []))];
};

// ---- who lies where in the whole body ----

/** The entries of a record, by number. `order` is how they fill a part, and 0 as a folder is none. */
export interface Crowd { folder: ArrayLike<number>; ts: ArrayLike<number>; talk: (e: number) => boolean; order: number[] }
/** What the head has room for: how many it should get, how many places its outline and stem have, and how many entries fit once so many have no project and so many extra ones go into the stem. */
export interface Head { want: number; line: number; seats: (bare: number, others: number, extra: number) => number }
/** Whether a project fills more of a part than any other. */
export function leads(list: number[], folder: ArrayLike<number>, id: number) { const many = new Map<number, number>(); for (const e of list) many.set(folder[e], (many.get(folder[e]) ?? 0) + 1); const own = many.get(id) ?? 0; return own > 0 && [...many.values()].every((n) => n <= own); }
/** So much of an organ is its own project. The rest comes from the others, so it looks alive. */
const OWN = 0.8;
/** Which entries lie in which part. The head and the spine show some of every project, each organ is mostly the project that lives there, and everything else lies along the bones, project by project. */
export function settle({ folder, ts, talk, order }: Crowd, room: number[], tenants: Record<string, number>, mixed: boolean, head: Head): { who: number[][]; bare: number[] } {
  const count = order.length, some = (list: number[], many: number) => { const step = Math.max(1, list.length / Math.max(1, many)); return Array.from({ length: Math.min(many, list.length) }, (_, i) => list[Math.floor(i * step)]); };
  const who: number[][] = PARTS.map(() => []), loose = order.filter((e) => !folder[e]).sort((a, b) => a - b).sort((a, b) => (talk(b) ? 1 : 0) - (talk(a) ? 1 : 0)), kept = new Set<number>();
  // A small project with an organ keeps half of itself for it, the newest, before the head and the spine take theirs.
  for (const id of new Set(Object.values(tenants))) { const all = order.filter((e) => folder[e] === id), need = PARTS.reduce((s, p, z) => s + (tenants[p.key] === id ? room[z] : 0), 0); if (all.length < need * 2) for (const e of all.sort((a, b) => ts[b] - ts[a] || b - a).slice(0, Math.ceil(all.length / 2))) kept.add(e); }
  const sorted = order.filter((e) => folder[e] && talk(e) && !kept.has(e));
  // What has no project yet goes to the head first, as many as its outline and its stem have room for, or more when there is little else.
  const bare = loose.slice(0, Math.min(head.want, Math.max(head.want >> 1 < head.line ? head.want >> 1 : head.line, head.want - sorted.length))), others = Math.min(sorted.length, Math.max(0, Math.min(head.want, head.seats(bare.length, sorted.length, 0)) - bare.length));
  who[BRAIN] = [...bare, ...some(sorted, others)];
  const gone = new Set(who[BRAIN]), back = some(order.filter((e) => !talk(e) && !gone.has(e) && !kept.has(e)).sort((a, b) => (folder[a] ? 1 : 0) - (folder[b] ? 1 : 0)), Math.min(room[SPINE], Math.floor(count * 0.16)));
  who[SPINE] = back; for (const e of back) gone.add(e);

  const rest = order.filter((e) => !gone.has(e)), organs = [...PARTS.keys()].filter((z) => z > SKULL), bones = [...PARTS.keys()].filter((z) => z > SPINE && z <= SKULL);
  const full = Math.min(1, rest.length / Math.max(1, [...organs, ...bones].reduce((s, z) => s + room[z], 0))), size = new Map<number, number>(), of = new Map<number, number[]>();
  for (const e of order) size.set(folder[e], (size.get(folder[e]) ?? 0) + 1);
  for (const e of rest) { const l = of.get(folder[e]); if (l) l.push(e); else of.set(folder[e], [e]); }
  const lives = organs.map((z) => ({ z, id: tenants[PARTS[z].key] ?? -1, want: Math.round(room[z] * full), own: 0 })), used = new Set<number>(), homed = new Set(lives.map((o) => o.id));
  for (const o of lives) o.own = o.id < 0 ? 0 : Math.ceil(o.want * (mixed && size.size > (size.has(0) ? 2 : 1) ? OWN : 1));
  // The newest of a project lie in its organ. With several organs each gets its part.
  for (const id of homed) {
    const mine = lives.filter((o) => o.id === id), list = [...(of.get(id) ?? [])].sort((a, b) => ts[b] - ts[a] || b - a), sum = mine.reduce((s, o) => s + o.own, 0), few = Math.min(1, list.length / Math.max(1, sum)); let at = 0;
    for (const o of mine) { who[o.z] = list.slice(at, Math.min(list.length, at + Math.round(o.own * few))); at += who[o.z].length; for (const e of who[o.z]) used.add(e); }
  }
  // A steady pick of the small projects goes in between, and where there are none, of the others.
  const turn = new Map([...of.keys()].sort((a, b) => (homed.has(a) ? 1 : a ? 0 : 2) - (homed.has(b) ? 1 : b ? 0 : 2) || size.get(b)! - size.get(a)! || a - b).map((id, i) => [id, i])), rank = new Int32Array(count), when = new Int32Array(count); order.forEach((e, i) => { rank[e] = turn.get(folder[e]) ?? 0; when[e] = i; });
  const left = rest.filter((e) => !used.has(e)).sort((a, b) => rank[a] - rank[b] || when[a] - when[b]);
  const small = left.filter((e) => !homed.has(folder[e]) && folder[e]), big = left.filter((e) => homed.has(folder[e])), need = lives.map((o) => (o.id < 0 ? o.want : Math.min(o.want - o.own, Math.ceil(who[o.z].length * (1 / OWN - 1))))), all = need.reduce((a, b) => a + b, 0);
  const take = (list: number[], many: number[]) => {
    const sum = many.reduce((a, b) => a + b, 0), pick = some(list, sum), open = lives.map((_, i) => many[i]);
    // Dealt round like cards, so every organ gets some of each.
    let i = 0; for (const e of pick) { for (let k = 0; k < lives.length && !(open[i] > 0 && lives[i].id !== folder[e]); k++) i = (i + 1) % lives.length; if (open[i] > 0 && lives[i].id !== folder[e]) { who[lives[i].z].push(e); used.add(e); open[i]--; } i = (i + 1) % lives.length; }
    return open;
  };
  if (all) { let open = need; for (const list of homed.has(-1) ? [left] : [small, big]) open = take(list, open); }
  // The bones, all filled to the same degree, with a stretch of one project after the other and a few of them on every bone. What they have no room for goes wherever there is some.
  const last = left.filter((e) => !used.has(e)).sort((a, b) => (folder[a] ? 0 : 1) - (folder[b] ? 0 : 1)), space = bones.reduce((s, z) => s + room[z], 0), fits = Math.min(last.length, space);
  if (mixed) {
    const runs = new Map<number, number[]>(), long = Math.max(8, fits / (bones.length * 4)), row: { at: number; list: number[] }[] = []; for (const e of last) { const l = runs.get(folder[e]); if (l) l.push(e); else runs.set(folder[e], [e]); }
    let k = 0; for (const [id, l] of runs) { const many = Math.max(1, Math.round(l.length / long)), shift = (++k * 0.618) % 1; for (let i = 0; i < many; i++) row.push({ at: id ? (i + shift) / many : 2, list: l.slice(Math.round((i * l.length) / many), Math.round(((i + 1) * l.length) / many)) }); }
    last.splice(0, last.length, ...row.sort((a, b) => a.at - b.at).flatMap((r) => r.list));
  }
  let done = 0, sum = 0; for (const z of bones) { sum += room[z]; const till = Math.round((fits * sum) / space); who[z] = last.slice(done, till); done = till; }
  const over = last.slice(done), free = organs.map((z) => room[z] - who[z].length), more = Math.min(1, over.length / Math.max(1, free.reduce((a, b) => a + b, 0)));
  organs.forEach((z, i) => { who[z].push(...over.splice(0, Math.min(free[i], Math.ceil(free[i] * more)))); });
  who[SPINE].push(...over.splice(0, room[SPINE] - who[SPINE].length));
  if (over.length) { who[BRAIN].push(...over); bare.push(...over.filter((e) => !folder[e])); head.seats(bare.length, who[BRAIN].length - bare.length, over.length); }
  for (const list of who) list.sort((a, b) => when[a] - when[b]);
  return { who, bare };
}

/** Where everyone lay a moment ago. */
export interface Seats { body: Body; key: string; ids: number[]; folder: number[]; of: ArrayLike<number>; labels: string[]; place: Int32Array; own: Int16Array; edge: number }
/** The same places for everyone who was there, so one more entry finds itself a seat and moves nobody. Null when too much is different for that. */
export function stay(was: Seats | null, now: Pick<Seats, "body" | "key" | "ids" | "folder" | "of" | "labels">, tenants: Record<string, number>, stem?: Set<number>, part?: (e: number) => number): Pick<Seats, "place" | "own" | "edge"> | null {
  if (!was || was.body !== now.body || was.key !== now.key) return null;
  const { ids, folder, of, body } = now, slot = new Map(now.labels.map((l, i) => [l, i])), turn = was.labels.map((l) => slot.get(l) ?? -1); if (turn.includes(-1)) return null;
  const at = new Map(was.ids.map((id, i) => [id, i])), place = new Int32Array(ids.length).fill(-1), lone: number[] = [], many = Math.max(24, ids.length * 0.004), taken = new Uint8Array(body.n);
  ids.forEach((id, e) => { const i = at.get(id); if (i !== undefined && was.folder[i] === folder[e] && turn[was.of[i]] === of[e] && was.place[i] >= 0) { place[e] = was.place[i]; taken[place[e]] = 1; } else lone.push(e); });
  if (lone.length > many || was.ids.length - (ids.length - lone.length) > many) return null;
  const own = was.own.map((g) => turn[g]), free: number[] = []; for (let w = 0; w < body.n; w++) if (!taken[w]) free.push(w);
  for (const e of lone) {
    // Into the organ of its project if there is a place, else next to one of its own. In any other shape into the patch of its project, and the stem is for what has none. A body that still grows says which `part` takes it.
    const home = (w: number) => (!body.zone ? (folder[e] || !stem?.size ? own[w] === of[e] && !stem?.has(w) : stem.has(w)) : part ? body.zone[w] === part(e) : folder[e] ? body.zone![w] > SPINE && tenants[PARTS[body.zone![w]].key] === folder[e] : body.zone![w] === BRAIN), near = free.filter(home), kin: number[] = []; let best = -1, low = Infinity;
    if (!near.length) for (let i = ids.length - 1; i >= 0 && kin.length < 60; i--) if (folder[i] === folder[e] && place[i] >= 0 && i !== e) kin.push(place[i]);
    for (const w of near.length ? near : free) {
      let d = kin.length ? Infinity : 0; for (const k of kin) d = Math.min(d, (body.pos[w * 3] - body.pos[k * 3]) ** 2 + (body.pos[w * 3 + 1] - body.pos[k * 3 + 1]) ** 2 + (body.pos[w * 3 + 2] - body.pos[k * 3 + 2]) ** 2);
      // Not in somebody else's organ or the stem, as long as there is room on the bones.
      d += near.length ? (own[w] === of[e] ? 0 : 1) : !body.zone ? (stem?.has(w) ? 9 : 0) : body.zone[w] === BRAIN ? 60 : tenants[PARTS[body.zone[w]].key] ? 30 : 0;
      if (d < low) { low = d; best = w; }
    }
    if (best < 0) return null;
    place[e] = best; own[best] = of[e]; free.splice(free.indexOf(best), 1);
  }
  return { place, own, edge: was.edge };
}

// ---- specks, ready to be put in ----

/** The specks of one part, where they lie in the body. `order` is when each one grows, from 0 to 1. */
interface Specks { n: number; pos: Float32Array; face: Float32Array; speck: Float32Array; kind: Float32Array; order: Float32Array; /** How likely an entry lies there. */ share: Float32Array; core: Float32Array; coreOrder: Float32Array; /** Whether it turns with the hand, and the same for each piece of the surface. */ turns: Uint8Array; coreTurns: Uint8Array }
let bones: Specks[] | null = null;
const organs = new Map<number, Specks>();
const blank = (n: number): Specks => ({ n, pos: new Float32Array(n * 3), face: new Float32Array(n * 3), speck: new Float32Array(n * 3), kind: new Float32Array(n), order: new Float32Array(n), share: new Float32Array(n), core: new Float32Array(0), coreOrder: new Float32Array(0), turns: new Uint8Array(n), coreTurns: new Uint8Array(0) });
/** When a place grows: bones from the body outwards, the skull from the jaw up, organs from the top down. */
const LOWEST: Record<number, [number, number]> = { [RIBS]: [1481, 783], [ARMS]: [1390, 790], [LEGS]: [1020, 0], [LEFT_HAND]: [820, 640], [RIGHT_HAND]: [820, 640], [LEFT_FOOT]: [90, -70], [RIGHT_FOOT]: [90, -70] };
const orderOf = (z: number, p: V) => {
  const [a, b] = LOWEST[z] ?? [0, 1], down = (a - p[1]) / (a - b), rough = 0.05 * noise(p[0] / 16, p[1] / 16, p[2] / 16);
  const t = z === SKULL ? (p[1] - 1415) / 225 : z === RIBS ? 0.5 * down + (0.5 * Math.abs(p[0])) / 137 : z === LEFT_FOOT || z === RIGHT_FOOT ? 0.4 * down + (0.6 * (p[2] - 20)) / 215 : down;
  return Math.max(0, Math.min(1, t + rough));
};

/** The spine has a model of its own. Of the one in the skeleton only the stretch the ribs hang on stays, as part of the rib cage. 0 is a rib, 1 stays, 2 goes. */
const spinal = (z: number, p: V) => (z !== RIBS ? 0 : p[1] > 1420 || p[1] < 960 ? 2 : Math.abs(p[0]) > (p[1] < 1118 ? 66 : 36) || Math.abs(p[2] - canalAt(p[1])) > 66 ? 0 : p[1] > 1118 && p[1] < 1372 ? 1 : 2);
function layBones(): Specks[] {
  if (bones) return bones;
  const s = scanOf("skeleton"); if (!s) throw new Error(tr("skeleton isn't here yet"));
  const step = Math.max(1, Math.ceil(s.n / PHONE_SPECKS)), many = PARTS.map(() => 0), rnd = random(17), { tint, bright } = inks("skeleton");
  const real = (i: number) => toReal(BONES, [s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]]);
  for (let i = 0; i < s.n; i += step) { const z = LAYER_PART[s.layer[i]]; if (spinal(z, real(i)) < 2) many[z]++; }
  const out = PARTS.map((_, z) => blank(z > SPINE && z <= SKULL ? many[z] : 0)), at = PARTS.map(() => 0);
  // The model's hiding surface doesn't know its bones, so every piece of it goes with the speck that lies closest.
  const cell = 0.025, near = new Map<number, number[]>(), key = (x: number, y: number, z: number) => (Math.floor(x / cell) + 64) * 65536 + (Math.floor(y / cell) + 64) * 256 + Math.floor(z / cell) + 64;
  for (let i = 0; i < s.n; i += step) {
    const z = LAYER_PART[s.layer[i]], mm = real(i), back = spinal(z, mm); if (back === 2) continue;
    const o = out[z], j = at[z]++;
    o.pos.set(toBody(mm, z === SKULL), j * 3); o.face.set([s.face[i * 3], s.face[i * 3 + 1], s.face[i * 3 + 2]], j * 3);
    o.speck.set([0, 0.55 + 0.35 * rnd(), s.tone[i] * bright(i) * (back ? 0.5 : 1)], j * 3); o.kind[j] = rnd() < 0.3 + 0.7 * tint(i) ? 3 : 2; o.order[j] = orderOf(z, mm); o.share[j] = back ? 0 : 0.12 + s.tone[i];
    if (TURNS(s.layer[i])) o.turns[j] = 1;
    // A hand's entries lie where they are still in sight when it is open, not up on the forearm.
    if ((z === LEFT_HAND || z === RIGHT_HAND) && mm[1] > 806) o.share[j] = 0;
    if (i % (step * 3) === 0) { const k = key(s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]), l = near.get(k); if (l) l.push(i); else near.set(k, [i]); }
  }
  const cores: number[][] = PARTS.map(() => []), when: number[][] = PARTS.map(() => []), goes: number[][] = PARTS.map(() => []), c = s.core!;
  for (let t = 0; t < c.length; t += 9) {
    const m: V = [(c[t] + c[t + 3] + c[t + 6]) / 3, (c[t + 1] + c[t + 4] + c[t + 7]) / 3, (c[t + 2] + c[t + 5] + c[t + 8]) / 3], mm = toReal(BONES, m);
    let low = Infinity, best = -1;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) for (const i of near.get(key(m[0] + a * cell, m[1] + b * cell, m[2] + d * cell)) ?? []) { const far = (s.pos[i * 3] - m[0]) ** 2 + (s.pos[i * 3 + 1] - m[1]) ** 2 + (s.pos[i * 3 + 2] - m[2]) ** 2; if (far < low) { low = far; best = i; } }
    if (best < 0) continue;
    const z = LAYER_PART[s.layer[best]];
    // The spine brings its own, and the brain holds many of the notes. What would hide them is left out.
    if (spinal(z, mm)) continue;
    if (z === SKULL && mm[1] > 1556) continue;
    for (let k = 0; k < 3; k++) cores[z].push(...toBody(toReal(BONES, [c[t + k * 3], c[t + k * 3 + 1], c[t + k * 3 + 2]]), z === SKULL));
    when[z].push(orderOf(z, mm)); goes[z].push(TURNS(s.layer[best]) ? 1 : 0);
  }
  out.forEach((o, z) => { o.core = Float32Array.from(cores[z]); o.coreOrder = Float32Array.from(when[z]); o.coreTurns = Uint8Array.from(goes[z]); });
  return (bones = out);
}
const FEW = Math.min(8000, PHONE_SPECKS / 12);
function layOrgan(z: number): Specks {
  const known = organs.get(z); if (known) return known;
  const m = PARTS[z].model!, s = scanOf(m.file); if (!s) throw new Error(tr("{0} isn't here yet", m.file));
  const { room, tint, bright } = inks(m.file), rnd = random(40 + z), pick: number[] = [], thin = m.file === "thyroid", few = z === SPINE ? FEW * (PHONE_SPECKS < 1e6 ? 2 : 3) : FEW;
  for (let tries = 0; pick.length < few && tries < few * 40; tries++) { const i = Math.floor(rnd() * s.n); if (!thin || s.layer[i] === 0) pick.push(i); }
  const o = blank(pick.length); let top = -Infinity, low = Infinity;
  pick.forEach((i, j) => {
    const p = toBody(toReal(m, [s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]])); top = Math.max(top, p[1]); low = Math.min(low, p[1]);
    o.pos.set(p, j * 3); o.face.set(turnBy(m, [s.face[i * 3], s.face[i * 3 + 1], s.face[i * 3 + 2]]), j * 3);
    o.speck.set([0, 0.55 + 0.35 * rnd(), s.tone[i] * bright(i)], j * 3); o.kind[j] = rnd() < 0.3 + 0.7 * tint(i) ? 3 : 2; o.share[j] = room(i);
  });
  for (let j = 0; j < o.n; j++) o.order[j] = Math.max(0, Math.min(1, (top - o.pos[j * 3 + 1]) / (top - low) + 0.05 * noise(o.pos[j * 3] * 20, o.pos[j * 3 + 1] * 20, z)));
  if (s.core && !thin) { const c = s.core; o.core = new Float32Array(c.length); for (let i = 0; i < c.length; i += 3) o.core.set(toBody(toReal(m, [c[i], c[i + 1], c[i + 2]])), i); o.coreOrder = Float32Array.from({ length: c.length / 9 }, (_, t) => (top - o.core[t * 9 + 1]) / (top - low)); }
  organs.set(z, o);
  return o;
}

/** Parts that are done stay as they are, so a new note only moves the part that is growing. */
const LAID = new Map<string, { at: Float32Array; from: Int32Array }>();
function strew(z: number, s: Specks, n: number, till: number) {
  const key = `${z}:${n}:${till.toFixed(3)}`, known = LAID.get(key); if (known) return known;
  const list: number[] = []; let most = 0, lo = Infinity, hi = -Infinity;
  for (let i = 0; i < s.n; i++) if (s.order[i] <= till) { list.push(i); most = Math.max(most, s.share[i]); lo = Math.min(lo, s.pos[i * 3 + 1]); hi = Math.max(hi, s.pos[i * 3 + 1]); }
  if (!list.length) list.push(0);
  const from: number[] = [];
  const c = scatter(n, 71 + z, (r) => { const i = list[Math.floor(r() * list.length)]; if (r() * most > s.share[i]) return null; from.push(i); return { p: [0, 1, 2].map((k) => s.pos[i * 3 + k] + s.face[i * 3 + k] * 0.0015) as V, s: 1 }; }, Math.max(0.12, hi - lo) * 1.3);
  const near = new Map(from.map((i) => [Math.fround(s.pos[i * 3] + s.face[i * 3] * 0.0015), i])), out = { at: c.pos, from: Int32Array.from({ length: n }, (_, j) => near.get(c.pos[j * 3]) ?? list[0]) };
  if (LAID.size > 40) LAID.delete(LAID.keys().next().value!);
  LAID.set(key, out);
  return out;
}

/** The surface the nerves run on, inside the ribs and the hips. `a` goes round it: 0 is the middle of the back. */
const SHELL = [[0.72, 0.1, 0.1, 0], [0.55, 0.15, 0.12, 0], [0.35, 0.3, 0.22, 0.06], [0.1, 0.38, 0.28, 0.1], [-0.2, 0.41, 0.3, 0.1], [-0.5, 0.4, 0.28, 0.08], [-0.8, 0.36, 0.22, 0.05], [-1.1, 0.4, 0.22, 0.03], [-1.6, 0.4, 0.22, 0.03]];
const shell = (y: number, a: number, k = 1): V => { const i = Math.max(1, SHELL.findIndex((q) => q[0] <= y)), [p, q] = [SHELL[i - 1], SHELL[i]], t = Math.min(1, Math.max(0, (p[0] - y) / (p[0] - q[0]))), at = (j: number) => lerp(p[j], q[j], t); return [at(1) * Math.sin(a) * k, y, at(3) - at(2) * Math.cos(a) * k]; };

const cache = new Map<string, Body>(), keyOf = (many: number[], whole: boolean) => `${whole}:${many.join(":")}`;
const store = (key: string, b: Body) => { cache.set(key, b); if (cache.size > 6) cache.delete(cache.keys().next().value!); };
/** The body for so many chats and notes, if it has been made already. */
export const grownKnown = (chats: number, notes: number, whole: boolean) => cache.get(keyOf(shares(chats, notes, whole).n, whole));
/** Takes in a body that was made in another thread. */
export function keepGrown(chats: number, notes: number, whole: boolean, m: Parameters<typeof keepWith>[0]) { store(keyOf(shares(chats, notes, whole).n, whole), m.body); keepWith(m); }
/**
 * A body that grows with the record. Chats fill the brain and make it bigger. Notes fill the stem, then the spinal cord, which gets longer and
 * sends out nerves. What neither has room for builds a skeleton from the ribs to the skull, and then the organs inside it.
 * With `whole` every part is there from the start and the entries are shared out. Every dot is an entry.
 */
export function grownBody(chats: number, notes: number, whole = false): Body {
  const { n: many, till } = shares(chats, notes, whole), key = keyOf(many, whole), known = cache.get(key); if (known) return known;
  const inBrain = many[BRAIN], inCord = many[SPINE], inBack = many.reduce((s, k, z) => s + (z > SPINE ? k : 0), 0), n = inBrain + inCord + inBack, rnd = random(9), START = 0.5;
  // Every ten times as many make about the same step, so it already shows with a few and never runs out of room. A skull is made to measure.
  const cap = many[SKULL] ? soft(till[SKULL] * 1.5) : 0, size = lerp(lerp(0.6, 1.06, Math.min(1, Math.log1p(inBrain / 120) / Math.log1p(FULL.brain / 120))), 1, cap), K = lerp(0.37 * size, BRAIN_SIZE, cap);
  const long = whole ? 1 : Math.max(lerp(0.12, 1, Math.min(1, Math.log1p(inCord / 60) / Math.log1p(FULL.cord / 60))), inBack ? lerp(0.45, 1, Math.min(1, inBack / 3000)) : 0), full = whole ? 0.8 : Math.sqrt(inCord / FULL.cord);
  // As soon as there are bones the spine gets its own, from the neck down, and the notes move from the cord and the nerves onto them.
  const laid = whole ? 1 : Math.min(1, Math.ceil(inBack / 75) / 20), onBone = Math.round(inCord * laid), inSoft = inCord - onBone; till[SPINE] = laid;
  const HEAD = mixV([0, 0.77 + K * 0.62, 0.02], BRAIN_AT, cap);
  const canal = [1440, 1400, 1346, 1300, 1247, 1190, 1133, 1060, 964, 900, 850].map((y) => toBody([0, y, canalAt(y)]));
  const mid = new Line(bent([[0, 0.92, -0.01], [0, 0.72, -0.026], ...canal], 120), 0, 0, START);
  const slim = lerp(0.72, 1, (size - 0.6) / 0.46) * lerp(0.62, 1, Math.min(1, inCord / 300)) * (inBack ? 0.5 : 1);
  const wide = (t: number) => slim * (0.05 + 0.016 * full) * (1 - 0.35 * t) * Math.min(1, soft((long - t) / Math.min(0.2, long * 0.55)) + 0.1) + slim * 0.022 * Math.exp(-((t / 0.11) ** 2));
  const pos = new Float32Array(n * 3), lay = new Float32Array(n * 3), lie = new Float32Array(n * 4), shade = new Float32Array(n).fill(1), zone = new Uint8Array(n), far = new Float32Array(n);
  let i = 0;
  const put = (p: V, z: number, d: number) => { pos.set(p, i * 3); lay.set(p, i * 3); zone[i] = z; far[i++] = d; };

  // It shows its outline and fills from one spot, like the brain on its own. With a body around it, it also has the stem it sits on.
  const inStem = whole ? Math.round(inBrain * 0.075) : 0, top = growingBrain(inBrain - inStem, whole ? undefined : Math.max(FULL.brain, inBrain)), crown: V = [0, HEAD[1] + K * 0.75, 0];
  for (let k = 0; k < top.n; k++) {
    const [x, y, z] = [top.pos[k * 3], top.pos[k * 3 + 1], top.pos[k * 3 + 2]], p: V = [z * K * 1.08, y * K * 1.05 + HEAD[1], x * K * 1.04 + HEAD[2] - 0.03 * K];
    put(p, BRAIN, len(sub(p, crown)) * 0.8); lay.set([x, y, z], (i - 1) * 3); shade[i - 1] = top.shade[k];
  }
  if (inStem) {
    const down = new Line(bent([[0, HEAD[1] - 0.24 * K, HEAD[2] + 0.12 * K], [0, HEAD[1] - 0.48 * K, HEAD[2] + 0.04 * K], [0, HEAD[1] - 0.74 * K, HEAD[2] - 0.1 * K], toBody([0, 1440, canalAt(1440)])], 40), 0, 0, 0);
    const thick = (t: number) => K * (lerp(0.14, 0.075, t) + 0.045 * Math.exp(-(((t - 0.36) / 0.15) ** 2)));
    const stem = scatter(inStem, 31, (r) => { const t = r(), s = down.at(t), a = r() * Math.PI * 2, R = thick(t) * Math.sqrt(r()); return { p: [R * Math.sin(a), s.p[1] + 0.03 * K * Math.cos(a), s.p[2] + R * Math.cos(a) * 1.05], s: 0.85 }; }, 0.9 * K);
    for (let k = 0; k < inStem; k++) { const p: V = [stem.pos[k * 3], stem.pos[k * 3 + 1], stem.pos[k * 3 + 2]]; put(p, BRAIN, len(sub(p, crown)) * 0.8); lay.set([(p[2] - HEAD[2]) / K, (p[1] - HEAD[1]) / K, p[0] / K], (i - 1) * 3); shade[i - 1] = 0.85; }
  }

  // A pair of nerves leaves the cord at every joint. In the neck they run to the shoulders, further down round the sides.
  const w = new Wires(), roots: { l: Line; many: number }[] = [];
  const branch = (from: V, d: number, a: number, y: number, turn: number, down: number, left: number, thick: number) => {
    const off = rnd() * 60, steps = Math.max(3, Math.ceil(left / 0.05)), pts: V[] = [from];
    for (let k = 1; k <= steps; k++) {
      a += (turn * (1 + 1.1 * noise(k * 0.22, off, 1)) * left) / steps; y -= (down * (1 + 1.3 * noise(k * 0.2, off, 9)) * left) / steps;
      pts.push(mixV(from, shell(y < -1.1 ? -1.1 - 0.5 * (1 - Math.exp((y + 1.1) / 0.5)) : y, a, 0.86 + 0.1 * noise(k * 0.15, off, 5)), d < 0 ? 1 : soft((k * 0.05) / 0.3)));
    }
    const l = w.run(pts, thick, thick * 0.35, Math.abs(d), 0.02); roots.push({ l, many: l.long * (0.5 + thick * 80) });
    // It splits on the way, and the ends keep getting finer.
    if (left > 0.16) for (const f of left > 0.4 ? [0.42, 0.72] : [0.55]) { const s = l.at(f), g = (at: number) => at * (0.55 + 0.9 * rnd()); branch(s.p, -s.d, a - (turn * left) * (1 - f), y + down * left * (1 - f), g(turn) * (rnd() < 0.3 ? -0.4 : 1), g(down) + 0.35 * (rnd() - 0.3), left * (0.4 + 0.2 * rnd()), thick * 0.62); }
  };
  for (let t = 0.13, step = 0.062; t < long - 0.03; t += step * (0.8 + 0.4 * rnd())) for (const s of [-1, 1]) {
    const o = mid.at(t), neck = 1 - soft((t - 0.16) / 0.2), last = soft((t - 0.72) / 0.2), grow = Math.min(1, 0.05 + full * (0.7 + 0.5 * rnd())) * Math.min(1, (long - t) / 0.16 + 0.25) * (1 - laid);
    if (grow > 0.02) branch([o.p[0] + s * wide(t) * 0.6, o.p[1] + (rnd() - 0.5) * 0.03, o.p[2]], o.d, s * 0.12, o.p[1], s * lerp(lerp(1.9, 0.7, last), 1.7, neck), lerp(lerp(0.42, 0.6, last), 0.75, neck), 0.62 * grow * (1 - 0.35 * last), 0.007);
  }
  const strands = w.all.length, out = Math.round(inSoft * (roots.length ? 0.62 * soft((inCord - 150) / 4000) : 0)), all = roots.reduce((x, r) => x + r.many, 0);
  // The cord itself, evenly filled from the stem down.
  const cord = scatter(inSoft - out, 31, (r) => {
    const t = r() * long, s = mid.at(t), a = r() * Math.PI * 2, R = wide(t), q = r() < 0.6 ? 1 : Math.sqrt(r());
    return r() * 0.085 > R ? null : { p: [s.p[0] + R * q * Math.cos(a), s.p[1], s.p[2] + R * q * Math.sin(a) * 0.9], s: t };
  }, 0.7);
  for (let k = 0; k < cord.shade.length; k++) put([cord.pos[k * 3], cord.pos[k * 3 + 1], cord.pos[k * 3 + 2]], SPINE, mid.at(cord.shade[k]).d);
  for (let k = 0, sum = 0, r = 0; k < out; k++) {
    const goal = ((k + rnd()) / out) * all; while (r < strands - 1 && sum + roots[r].many < goal) sum += roots[r++].many;
    const q = roots[r].l.at(rnd() ** 1.25);
    put(add(q.p, ball(rnd), 0.012 * rnd()), SPINE, q.d);
  }

  // The bones and the organs, each as far as it has grown.
  const turning: number[] = [], from: V = [0, 0.6, -0.05], built: { z: number; s: Specks; till: number; keep: Int32Array }[] = [];
  for (let z = SPINE; z < PARTS.length; z++) {
    const own = z === SPINE ? onBone : many[z]; if (!own) continue;
    const s = z > SPINE && z <= SKULL ? layBones()[z] : layOrgan(z), got = strew(z, s, own, till[z]), keep: number[] = [];
    for (let k = 0; k < own; k++) { const j = got.from[k]; lie.set([s.face[j * 3], s.face[j * 3 + 1], s.face[j * 3 + 2], Math.max(0.15, s.speck[j * 3 + 2])], i * 4); const p: V = [got.at[k * 3], got.at[k * 3 + 1], got.at[k * 3 + 2]]; if (s.turns[j]) turning.push(i); put(p, z, START + len(sub(p, from)) * 0.8); }
    for (let j = 0; j < s.n; j++) if (s.order[j] <= till[z]) keep.push(j);
    built.push({ z, s, till: till[z], keep: Int32Array.from(keep) });
  }
  // Of the cord's own fibres only a few, for when the nerves are drawn as lines.
  for (let k = 0; k < 9; k++) { const a = k * 2.4, pts: V[] = []; for (let j = 0; j <= 20; j++) { const t = (j / 20) * long, s = mid.at(t), R = wide(t) * (k % 3 ? 0.85 : 0.4), b = a + 0.5 * noise(t * 5, k * 7, 0); pts.push([s.p[0] + R * Math.cos(b), s.p[1], s.p[2] + R * Math.sin(b) * 0.9]); } w.run(pts, 0.005, 0.003, START, 0.02); }

  // A handful of chats can't draw a brain. Until there are enough, its folds lie there faintly, and they fade as it fills.
  const lines = whole || inBrain < 1500 ? folds(inBrain) : [];
  const still = built.reduce((s, b) => s + b.keep.length, 0), total = still + lines.length, dust = { still, n: total, pos: new Float32Array(total * 3), speck: new Float32Array(total * 3), face: new Float32Array(total * 3), kind: new Float32Array(total), zone: new Uint8Array(total) };
  const core: number[] = [], bent0 = new Uint8Array(total), bent1: number[] = [], cores: { zone: number; from: number; to: number }[] = [];
  let j = 0;
  // Once there are organs, the ribs become a cage you can look into.
  const open = many.some((k, z) => k && z > SKULL);
  for (const { z, s, till, keep } of built) {
    const thin = open && z === RIBS ? 0.42 : 1;
    for (const k of keep) { const p: V = [s.pos[k * 3], s.pos[k * 3 + 1], s.pos[k * 3 + 2]]; dust.pos.set(p, j * 3); dust.face.set(s.face.subarray(k * 3, k * 3 + 3), j * 3); dust.speck.set([START + len(sub(p, from)) * 0.8, s.speck[k * 3 + 1], s.speck[k * 3 + 2] * thin], j * 3); dust.kind[j] = s.kind[k]; bent0[j] = s.turns[k]; dust.zone[j++] = z; }
    const start = core.length / 3; if (thin === 1) for (let t = 0; t < s.coreOrder.length; t++) if (s.coreOrder[t] <= till) { for (let k = 0; k < 9; k++) core.push(s.core[t * 9 + k]); const on = s.coreTurns[t] ?? 0; bent1.push(on, on, on); }
    cores.push({ zone: z, from: start, to: core.length / 3 });
  }
  for (const [x, y, z, light] of lines) {
    const p: V = [z * K * 1.08, y * K * 1.05 + HEAD[1], x * K * 1.04 + HEAD[2] - 0.03 * K], far = Math.hypot(x, y, z) || 1;
    dust.pos.set(p, j * 3); dust.face.set([z / far, y / far, x / far], j * 3); dust.speck.set([len(sub(p, crown)) * 0.8, 0.3, whole ? Math.max(0.055, light) : light], j * 3); dust.kind[j] = 2; dust.zone[j++] = BRAIN;
  }

  // Everything is measured from its own middle, so it stays in frame from every side.
  const fibres = w.done(), hull = Float32Array.from(core), trunk = trunkOf(new Line(Array.from({ length: 61 }, (_, k) => mid.at((k / 60) * long).p), 0, 0, START), (t) => wide(t * long) * (inBack ? 0.8 : 1.15));
  let low = Infinity, high = -Infinity, front = -Infinity, back = Infinity;
  for (const a of [pos, dust.pos, fibres.a]) for (let k = 0; k < a.length; k += 3) { low = Math.min(low, a[k + 1]); high = Math.max(high, a[k + 1]); front = Math.max(front, a[k + 2]); back = Math.min(back, a[k + 2]); }
  const heart: V = [0, (low + high) / 2, (front + back) / 2]; let round = 0;
  for (const a of [pos, dust.pos, fibres.a, fibres.b, hull]) for (let k = 0; k < a.length; k += 3) { a[k + 1] -= heart[1]; a[k + 2] -= heart[2]; round = Math.max(round, Math.hypot(a[k], a[k + 2])); }
  for (let k = 0; k < trunk.length; k += 4) { trunk[k + 1] -= heart[1]; trunk[k + 2] -= heart[2]; }

  const parts: Part[] = [];
  for (let z = 0; z < PARTS.length && inBack; z++) {
    if (!many[z]) continue;
    const twist = TWIST[z] && { ...TWIST[z], at: sub(TWIST[z].at, heart), shoulder: sub(TWIST[z].shoulder, heart), elbow: sub(TWIST[z].elbow, heart) }, lo: V = [Infinity, Infinity, Infinity], hi: V = [-Infinity, -Infinity, -Infinity], own = built.find((b) => b.z === z);
    const see = (a: Float32Array, k: number) => { let p: V = [a[k * 3], a[k * 3 + 1], a[k * 3 + 2]]; if (twist) p = opened(p, twist); for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], p[c]); hi[c] = Math.max(hi[c], p[c]); } };
    if (own) { let at = 0; for (const b of built) { if (b === own) break; at += b.keep.length; } own.keep.forEach((_, q) => { see(dust.pos, at + q); }); } else for (let k = 0; k < n; k++) if (zone[k] === z) see(pos, k);
    parts.push({ zone: z, key: PARTS[z].key, name: PARTS[z].name, mid: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], tall: hi[1] - lo[1], wide: Math.max(hi[0] - lo[0], hi[2] - lo[2]), n: many[z], twist });
  }
  const turned = new Set(turning), crowd = Math.max(inBrain, inCord * 0.8, Math.min(inBack, 14000) * 0.5, 400);
  let reach = 0; for (const d of far) reach = Math.max(reach, d); for (let k = 0; k < fibres.n; k++) reach = Math.max(reach, fibres.m[k * 4 + 1]);
  const body: Body = { n, pos, shade, gap: Math.min(whole ? 0.021 : 0.014 * (high - low), (2.75 / Math.sqrt(crowd)) * 0.37 * 1.5), along: far, reach, strands: fibres, dust, core: hull.length ? hull : undefined, cores, trunk, lay, lie, mirror: 0, tall: high - low, wide: round * 2, deep: round, zone, turns: { at: Uint8Array.from({ length: n }, (_, k) => (turned.has(k) ? 1 : 0)), dust: bent0, core: Uint8Array.from(bent1) }, parts, heart, rim: top.rim, stalk: inStem ? [top.n, inBrain] : undefined };
  store(key, body);
  return body;
}

/** One organ or bone in all its detail, placed exactly where its part of the body lies. */
export interface CloseUp { n: number; pos: Float32Array; face: Float32Array; speck: Float32Array; kind: Float32Array; core?: Float32Array }
export function closeUp(part: Part, body: Body): CloseUp | null { const job = closeUpJob(part, body); for (;;) { const r = job.next(); if (r.done) return r.value; } }
/** The same in small pieces, so the picture can go on moving in between. */
export function* closeUpJob(part: Part, body: Body): Generator<void, CloseUp | null> {
  const spec = PARTS[part.zone], m: Place | undefined = spec.model, s = m && scanOf(m.file); if (!m || !s || !body.heart) return null;
  const { tint, bright } = inks(m.file), rnd = random(17), k = part.zone === SKULL, side = spec.flip ? -1 : 1, rest = TWIST[part.zone], heart = body.heart;
  const step = Math.max(1, Math.ceil(s.n / PHONE_SPECKS)), list: number[] = []; for (let i = 0; i < s.n; i += step) if (!rest || s.layer[i] === 0) list.push(i);
  const many = list.length, out = { n: many, pos: new Float32Array(many * 3), face: new Float32Array(many * 3), speck: new Float32Array(many * 3), kind: new Float32Array(many), core: undefined as Float32Array | undefined };
  // The hand's own model shows the palm. Here it starts at rest, like the one in the body.
  const place = (x: number, y: number, z: number): V => { const mm = toReal(m, [x, y, z]); let p = toBody([mm[0] * side, mm[1], mm[2]], k); if (rest) p = twisted(p, rest, -rest.by); return sub(p, heart); };
  const way = (x: number, y: number, z: number): V => { const v = turnBy(m, [x, y, z]); v[0] *= side; return rest ? sub(twisted(add(rest.at, v), rest, -rest.by), rest.at) : v; };
  for (let j = 0; j < many; j++) {
    const i = list[j]; if (j % 1500 === 1499) yield;
    out.pos.set(place(s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]), j * 3); out.face.set(way(s.face[i * 3], s.face[i * 3 + 1], s.face[i * 3 + 2]), j * 3);
    out.speck.set([0, 0.55 + 0.35 * rnd(), s.tone[i] * bright(i) * (rest ? 1.45 : 1)], j * 3); out.kind[j] = rnd() < 0.3 + 0.7 * tint(i) ? 3 : 2;
  }
  // Its forearm belongs to the arm, so what hides things there is left out as well.
  if (s.core) {
    const c = s.core, keep: number[] = []; for (let i = 0; i < c.length; i += 9) if (!rest || [0, 3, 6].every((k) => toReal(m, [c[i + k], c[i + k + 1], c[i + k + 2]])[1] < 812)) keep.push(i);
    out.core = new Float32Array(keep.length * 9);
    for (let t = 0; t < keep.length; t++) { if (t % 1000 === 999) yield; for (let k = 0; k < 9; k += 3) out.core.set(place(c[keep[t] + k], c[keep[t] + k + 1], c[keep[t] + k + 2]), t * 9 + k); }
  }
  return out;
}
