import { place, tr } from "../../../shared/lang.ts";
import * as THREE from "three";
import { ARMS, BRAIN, HEART, PARTS, RIBS, SKULL, SPINE, opened, shut } from "./anatomy.ts";
import type { Body, V } from "./bodies.ts";
import type { BodyName } from "../../../shared/look.ts";
import type { Part } from "./grown.ts";
import { short } from "../../../shared/homes.ts";
import { helped, lookCloser } from "./maker.ts";
import { type Close, close, type Want } from "./work.ts";
import { fetchScan, ready } from "./scans.ts";
import { BURST, Burst } from "./burst.ts";
import { limbUni } from "./limbs.ts";

/** What the shaders need to know about the part that is open: which one it is, how far the rest has gone, and how far a hand has turned. */
export const CLOSER = /* glsl */ `
  ${BURST}
  attribute float zone; uniform float uPart, uPartOn, uDetail, uLift, uHotPart, uTwBy, uArmOn; uniform vec3 uTwAt, uTwDir, uElbow; uniform vec4 uSwing;
  float mine() { return step(abs(zone - uPart), .5); }
  vec3 spun(vec3 v, vec3 dir, float by) { float c = cos(by), s = sin(by); return v * c + cross(dir, v) * s + dir * dot(dir, v) * (1. - c); }
  // The arm of an opened hand turns along: the upper arm in its shoulder, and the inner bone of the forearm with it. The shoulder blade stays.
  float kin(vec3 p) { return uTwBy != 0. && abs(zone - ${ARMS}.) < .5 && p.x * uTwAt.x > 0. ? 1. : 0.; }
  // The outer bone of the forearm turns about the inner one, just like the hand.
  float outer() { return step(.2, zone - ${ARMS}.) * step(zone - ${ARMS}., .4); }
  float along(vec3 p) { vec3 way = uElbow - uSwing.xyz, d = p - uSwing.xyz; float t = dot(d, way) / dot(way, way), r = mix(.078, .132, clamp(t, 0., 1.)); return smoothstep(0., .3, t) * (1. - smoothstep(r, r + .042, length(d - way * t))); }
  vec3 swung(vec3 p, float by) { return spun(p - uSwing.xyz, vec3(0., 0., 1.), by) + uSwing.xyz; }
  vec3 arm(vec3 p) {
    float w = p.y > uElbow.y ? along(p) : 1.; vec3 to = p.y > uElbow.y ? uElbow - uSwing.xyz : uTwAt + uTwDir * .674 - uElbow;
    return swung(spun(p - uElbow, normalize(to), uTwBy * .5 * w) + uElbow, uSwing.w * w);
  }
  vec3 twist(vec3 p) { return zone < -9.5 ? posed(int(-zone - 9.5), p) : uTwBy == 0. ? p : mine() > .5 || kin(p) * outer() > .5 ? swung(spun(p - uTwAt, uTwDir, uTwBy) + uTwAt, uSwing.w) : kin(p) > .5 ? arm(p) : p; }
  /** The same for what a dot faces. */
  vec3 faced(vec3 v, vec3 p) { return zone < -9.5 ? poised(int(-zone - 9.5), v) : uTwBy == 0. ? v : mine() > .5 || kin(p) * outer() > .5 ? spun(v, uTwDir, uTwBy) : kin(p) > .5 ? spun(v, uTwDir, uTwBy * .5 * (p.y > uElbow.y ? along(p) : 1.)) : v; }
  /** How far what isn't open has gone. The arm stays until its hand has turned. */
  float fled(vec3 p) { return kin(p) > .5 ? uArmOn : uPartOn; }`;
export const closerUni = () => ({ ...limbUni(), uPart: { value: -9 }, uPartOn: { value: 0 }, uDetail: { value: 0 }, uLift: { value: 1 }, uHotPart: { value: -9 }, uTwBy: { value: 0 }, uArmOn: { value: 0 }, uSwing: { value: new THREE.Vector4() }, uElbow: { value: new THREE.Vector3() }, uTumble: { value: [] as THREE.Vector4[] }, uFling: { value: 0 }, uTwAt: { value: new THREE.Vector3() }, uTwDir: { value: new THREE.Vector3(0, 1, 0) }, uSelf: { value: 0 }, /** How far each part is from its place while the body is taken apart. */ uApart: { value: PARTS.map(() => new THREE.Vector4()) }, uMids: { value: PARTS.map(() => new THREE.Vector4()) }, /** Whether the connections go along with their parts. In an arrangement they are somewhere else. */ uCarry: { value: 1 }, /** Where the opened part ends at the top. */ uTop: { value: 9 } });

/** The side each part is best looked at from. The brain is seen from the side, like the one that stands alone: its colours grow from the back. */
const FACE: Record<string, number> = { brain: Math.PI / 2 + 0.42, spine: Math.PI - 0.55, ribs: 0.3, arms: 0.14, legs: 0.2, lefthand: 0, righthand: 0, leftfoot: 0.35, rightfoot: -0.35, skull: 0.2, heart: 0, lungs: 0.04, gallbladder: -0.6 };
/** On which side of the body a name stands while it faces you: the right one is its own left. */
const RIGHT = new Set(["brain", "spine", "ribs", "arms", "heart", "stomach", "gut", "lefthand", "leftfoot"]);
/** Small parts, and the ones others lie over, are easier to hit. */
const EASY: Record<string, number> = { thyroid: 0.7, gallbladder: 0.6, heart: 0.42, stomach: 0.38, kidneys: 0.42 };
/** Parts with two halves are pointed at on the side of their name. */
/** Taken apart, these are named on the other side: the spine comes out behind the ribs, and beside the legs there is more room. */
const SWAPS = new Set(["spine", "legs"]), FEET = new Set(["leftfoot", "rightfoot"]);
/** On a phone there is no room beside the body taken apart, so each name is at its part: across and up, 1 being its edge. Under it unless it says otherwise here. */
const SPOTS: Record<string, [number, number]> = { brain: [0, 1.1], heart: [0, 1.12], arms: [0, 1.1], thyroid: [0, 1.3], spine: [0, 1.06], skull: [1.75, -0.3], legs: [1.5, -0.35], lungs: [-1.35, 1.02], liver: [-1.25, -1.06], gallbladder: [0, -1.1] };
/** There a project's name has less room at these, in pixels. */
const NARROW: Record<string, number> = { heart: 66, liver: 60 };
/** How far above its middle a part is pointed at. The middle of the kidneys is between them and the bladder. */
const LIFTS: Record<string, number> = { kidneys: 0.27 };
const HALVES: Record<string, number> = { arms: 0.42, legs: 0.3, lungs: 0.28, kidneys: 0.3, ribs: 0.4, spine: 0 };
const ease = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
/** Gets going, keeps one pace, and comes to a stop. */
const even = (x: number) => { const a = 0.38, t = Math.max(0, Math.min(1, x)), up = (v: number) => a * ((v / a) ** 3 - (v / a) ** 4 / 2); return (t < a ? up(t) : t > 1 - a ? 1 - a - up(1 - t) : t - a / 2) / (1 - a); };
/** Starts and stops without any jolt. */
const soft = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * t * (t * (6 * t - 15) + 10); };
/** Where the picture is: how large everything is drawn, the point it is drawn around, and the frame (height, width, depth, and the size of a dot as a logarithm). */
interface Stand { s: number; m: V; box: number[] | null }
/** How large a part stands in the window, next to a shape that is shown on its own. */
const SIZE = 1.75;
/** The same for the brain, which is seen from its long side. */
const SIDE = 1.36;

/** Which way the push of a part goes at this point of it. Both arms are one part. */
const sideOf = (x: number, both: number) => (both && x < 0 ? -1 : 1);

interface Tag { part: Part; el: HTMLButtonElement; who: HTMLElement; count: HTMLElement; line: SVGPolylineElement; dot: SVGCircleElement; y: number; go: number; goal: number; wait: number; way: string; ax: number; ay: number; wide: number[] | null }

/** One part of the body, seen from close by. A hand turns its palm to you before you get there. */
export class Closer {
  part: Part | null = null; goal: Part | null = null;
  /** The whole body in one piece or taken apart. */
  readonly burst = new Burst();
  /** Where the list of projects begins, from the top. */
  private low = Infinity; private high = 0; private lookAgain = 0;
  /** The tab that opens the chat, at the right edge: how wide it is, and from where to where it reaches. */
  private tab = [0, 0, 0]; private lookOver = 0;
  /** How far in, and how far a hand has turned. Both go from 0 to 1 at an even pace. */
  near = 0; turn = 0; hot: number | null = null;
  private detail: THREE.Points; private core: THREE.Mesh; private names = document.createElement("div"); private svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); private tags: Tag[] = []; private shown = 0;
  private uni: ReturnType<typeof closerUni>; private pick: (p: Part) => void;
  constructor(rig: THREE.Object3D, uniforms: Record<string, { value: unknown }>, uni: ReturnType<typeof closerUni>, shader: { vertexShader: string; fragmentShader: string }, inside: THREE.ShaderMaterialParameters, beside: HTMLElement, pick: (p: Part) => void) {
    this.pick = pick;
    this.uni = uni; uni.uApart.value = this.burst.now; uni.uMids.value = this.burst.mids; uni.uTumble.value = this.burst.tumble;
    this.detail = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ ...shader, uniforms: { ...uniforms, uSelf: { value: 1 } }, transparent: true, depthWrite: false }));
    this.core = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ ...inside, uniforms: uniforms as Record<string, THREE.IUniform> }));
    this.detail.renderOrder = 1; this.core.renderOrder = -1;
    for (const o of [this.detail, this.core]) { o.frustumCulled = false; o.visible = false; rig.add(o); }
    this.names.className = "organs"; this.names.append(this.svg); beside.after(this.names);
  }
  dispose() { this.names.remove(); for (const o of [this.detail, this.core]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }

  /** Parts whose names are marked from elsewhere, such as the list of projects. */
  named = new Set<number>();
  /** The names around the whole body, with a thin line from each to its part. An organ also says which project lives in it. */
  label(parts: Part[], counts: Map<number, number>, lives = new Map<number, string>()) {
    this.burst.settleIn(parts);
    if (this.tags.map((t) => t.part.key).join() !== parts.map((p) => p.key).join()) {
      this.tags.forEach((t) => { t.el.remove(); t.line.remove(); t.dot.remove(); });
      this.tags = parts.map((part) => {
        const el = document.createElement("button"), who = document.createElement("b"), count = document.createElement("i"), line = document.createElementNS("http://www.w3.org/2000/svg", "polyline"), dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        el.append(tr(part.name), who, count); if (NARROW[part.key]) who.style.setProperty("--most", `${NARROW[part.key]}px`); el.type = "button"; dot.setAttribute("r", "2.5");
        const tag: Tag = { part, el, who, count, line, dot, y: NaN, go: 1, goal: 1, wait: 0, way: "", ax: 0, ay: 0, wide: null };
        el.onclick = () => this.pick(tag.part); el.onpointerenter = () => { this.hot = part.zone; this.held = true; }; el.onpointerleave = () => { this.hot = null; this.held = false; };
        this.names.append(el); this.svg.append(line, dot);
        return tag;
      });
    }
    this.tags.forEach((t, i) => { t.part = parts[i]; t.who.textContent = short(lives.get(parts[i].zone) ?? ""); t.count.textContent = (counts.get(parts[i].zone) ?? 0).toLocaleString(place("en")); t.wide = null; t.way = ""; });
  }
  /** Whether the pointer is on a name. Then the body under it doesn't count. */
  held = false;

  // One clock moves the picture, the frame and the turn towards you, so they set off together and arrive together.
  private now: Stand = { s: 1, m: [0, 0, 0], box: null }; private was: Stand = { s: 1, m: [0, 0, 0], box: null }; private clock = 1; private secs = 1; private wait = 0; private round: Part | null = null; private hop = false;
  /** How far the picture is on its way, from 0 to 1, and whether it is moving at all. */
  get way() { return this.even ? even(this.clock) : soft(this.clock); }
  /** On a long fall the pace is even in between. */
  private even = false;
  get moving() { return this.clock < 1; }
  private start(part: Part | null, secs: number, wait = 0) { this.was = { s: this.now.s, m: [...this.now.m], box: this.now.box && [...this.now.box] }; this.hop = !!part && !!this.part && part.key !== this.part.key; this.round = part ?? this.part ?? this.round; if (this.round) { const at = this.middle(this.round); this.from = at.map((v, c) => v * this.now.s - this.now.m[c]) as V; } this.clock = 0; this.even = false; this.secs = secs; this.wait = wait; }

  /** Where the part it is about stood in the window when it set off. */
  private from: V = [0, 0, 0];
  /** The middle of a part, where it is now. */
  middle(p: Part): V { const o = this.burst.now[p.zone]; return [p.mid[0] + (o.w ? 0 : o.x), p.mid[1] + o.y, p.mid[2] + o.z]; }
  /** Takes the whole body apart, or puts it together. The picture makes room for it in the same time. */
  explode(on: boolean) { this.burst.on = on; if (!this.goal) this.start(null, 1.4); }
  /** Goes to a part, or back out to the whole body. */
  go(part: Part | null, body: Body | null, paint: (near: Int32Array) => Uint8Array) {
    if (part?.key !== this.goal?.key) this.start(part, part ? (this.part ? 2.2 : 1.7) : 1.5, part?.twist && this.turn < 0.5 ? 0.42 : 0);
    this.goal = part;
    // The one that is open has to close before the next one opens.
    if (part && (!this.part || this.part.key === part.key)) this.open(part, body!, paint);
    this.paint = paint; this.body = body;
  }
  private paint: ((near: Int32Array) => Uint8Array) | null = null; private body: Body | null = null;
  private open(part: Part, body: Body, paint: (near: Int32Array) => Uint8Array) {
    this.part = part; this.job = null; this.uni.uPart.value = part.zone; this.uni.uLift.value = part.zone === RIBS ? 2.4 : 1;
    if (part.twist) { this.uni.uTwAt.value.set(...part.twist.at); this.uni.uTwDir.value.set(...part.twist.dir); this.uni.uSwing.value.set(...part.twist.shoulder, 0); this.uni.uElbow.value.set(...part.twist.elbow); }
    for (const o of [this.detail, this.core]) { o.geometry.dispose(); o.geometry = new THREE.BufferGeometry(); o.userData.on = false; }
    // The hands, the feet and the skull have a finer picture in a file of their own. It is read on the way there.
    const file = PARTS[part.zone].model?.file; if (!file) return;
    const fill = () => { if (this.part === part) this.fill(part, body, paint); }, here = () => { if (ready(file)) fill(); else fetchScan(file).then(fill, (e) => console.error(e)); };
    // The thread reads the file itself. If it couldn't finish, the page has yet to.
    if (this.ahead(part, body)) this.coming.get(part.zone)?.then(() => (this.known.has(part.zone) ? fill() : here())); else here();
  }
  private late = 1;
  /** What has been worked out for a body already, so a second visit starts at once. */
  private known = new Map<number, Close>(); private coming = new Map<number, Promise<void>>(); private knownOf: Body | null = null; private job: Generator<void> | null = null;
  private fill(part: Part, body: Body, paint: (near: Int32Array) => Uint8Array) {
    this.of(body);
    this.job = this.prepare(part, body, paint);
    if (this.known.has(part.zone)) this.work();
  }
  private of(body: Body) { if (this.knownOf !== body) { this.known.clear(); this.coming.clear(); this.knownOf = body; } }
  /** What the body was made from, so the thread can find it again. */
  want: Want | null = null;
  /** Has the thread work out a part, on its way there or already when the pointer rests on it. False if the page has to do it. */
  ahead(part: Part, body: Body) {
    if (!helped() || !this.want || !PARTS[part.zone].model) return false;
    this.of(body); const z = part.zone; if (this.known.has(z)) return false;
    if (!this.coming.has(z)) this.coming.set(z, lookCloser(part, this.want).then((c) => { if (c && this.knownOf === body) this.known.set(z, c); }, (e) => console.error(e)).finally(() => this.coming.delete(z)));
    return true;
  }
  /** A few milliseconds of it at a time, while the picture is already on its way. */
  private work(ms = 5) { const until = performance.now() + ms; while (this.job && performance.now() < until) if (this.job.next().done) this.job = null; }
  private *prepare(part: Part, body: Body, paint: (near: Int32Array) => Uint8Array): Generator<void> {
    let it = this.known.get(part.zone);
    if (!it) { const c = yield* close(part, body); if (!c) return; this.known.set(part.zone, (it = c)); yield; }
    if (this.part !== part) return;
    const { made, near } = it, g = this.detail.geometry, set = (name: string, a: Float32Array | Uint8Array, k: number, full = false) => g.setAttribute(name, new THREE.BufferAttribute(a, k, full));
    set("position", made.pos, 3); set("speck", made.speck, 3); set("face", made.face, 3); set("kind", made.kind, 1); set("zone", new Float32Array(made.n).fill(-5), 1);
    set("own", paint(near), 3, true); this.detail.userData.on = true; this.late = this.near > 0.15 && this.near < 1 ? 0 : 1;
    if (made.core) { this.core.geometry.setAttribute("position", new THREE.BufferAttribute(made.core, 3)); this.core.geometry.setAttribute("beats", new THREE.BufferAttribute(new Float32Array(made.core.length / 3).fill(part.zone === HEART ? 1 : 0), 1)); this.core.geometry.setAttribute("zone", new THREE.BufferAttribute(new Float32Array(made.core.length / 3).fill(-2), 1)); this.core.userData.on = true; }
  }
  /** Is in a part at once, coming back from what it is made of. */
  jump(part: Part, body: Body, paint: (near: Int32Array) => Uint8Array, secs: number) { this.goal = part; this.body = body; this.paint = paint; this.open(part, body, paint); this.burst.settle(part.zone); this.near = 1; this.turn = part.twist ? 1 : 0; this.late = 1; const s = this.scale; this.now.s = s; this.now.m = [part.mid[0] * s, part.mid[1] * s, part.mid[2] * s]; this.start(part, secs); this.even = true; }
  /** Where a point of the open part is in the window, as if it were a shape of its own, and the way back. */
  outward(p: V): V { const { m, s } = this.now, q = this.stand(p); return [q[0] * s - m[0], q[1] * s - m[1], q[2] * s - m[2]]; }
  get stands(): Readonly<Stand> { return this.now; }
  static inward(p: V, part: Part): V { const s = (part.zone === BRAIN ? SIDE : SIZE) / Math.max(part.tall, part.wide * 0.82); return [p[0] / s + part.mid[0], p[1] / s + part.mid[1], p[2] / s + part.mid[2]]; }
  /** Forgets the open part at once, when its body is gone. */
  drop(secs: number) { this.part = this.goal = null; this.near = this.turn = 0; this.now.s = 1; this.now.m = [0, 0, 0]; this.start(null, secs); this.even = true; this.round = null; }
  /** Turning round halfway carries on from where you are. */
  get spent() { return this.clock; }
  since(clock: number) { this.clock = clock; }
  /** Whoever doesn't want to wait gets there sooner. */
  hurry = false; private haste = 1;
  /** Hands over the picture of the open part, so it can be seen leaving while something else comes. */
  yield() { if (!this.detail.userData.on) return null; const g = this.detail.geometry; this.detail.geometry = new THREE.BufferGeometry(); this.detail.userData.on = false; return { geometry: g, turn: this.detail.quaternion.clone(), at: this.detail.position.clone() }; }
  /** The specks of the open part and the place each one belongs to, once it is there. */
  get skin() { const it = this.part && this.goal === this.part && this.detail.visible ? this.known.get(this.part.zone) : null; return it ? { pos: it.made.pos, n: it.made.n, near: it.near, at: this.detail.matrixWorld } : null; }
  /** The fine picture of a part, if it has been worked out for this body. */
  /** The open part's own specks take on new colours where they are. */
  repaint(coat: (g: THREE.BufferGeometry, near: Int32Array | null | undefined) => void, body: Body) { const it = this.part && this.knownOf === body ? this.known.get(this.part.zone) : null; if (it && this.detail.userData.on) coat(this.detail.geometry, it.near); }
  fine(zone: number, body: Body) { return this.knownOf === body ? this.known.get(zone) ?? null : null; }
  sizeOf(p: Part) { return (p.zone === BRAIN ? SIDE : SIZE) / Math.max(p.tall, p.wide * 0.82); }
  get scale() { return this.part ? this.sizeOf(this.part) : 1; }
  get face() { const p = this.goal; return p ? Closer.front(p) : null; }
  static front(p: Part) { return FACE[p.key] ?? 0.14; }
  /** Whether everything stands still: all the way in or all the way out. */
  get settled() { return this.goal ? this.part === this.goal && this.near === 1 && !this.moving : !this.part && !this.moving; }

  step(dt: number, calm: boolean, body: THREE.Mesh, cores: Body["cores"], parts: boolean) {
    this.burst.step(dt, calm, parts, this.goal?.zone ?? -1); this.uni.uFling.value = this.burst.fling;
    if (this.job) this.work(dt > 0.05 ? 30 : 5);
    const u = this.uni, p = this.part, inside = !!p && this.goal === p;
    if (calm) this.clock = 1; else if (this.wait > 0) this.wait -= dt; else { this.haste += ((this.hurry ? 4.5 : 1) - this.haste) * Math.min(1, dt * 6); this.clock = Math.min(1, this.clock + (dt * this.haste) / this.secs); if (this.clock === 1) { this.hurry = false; this.haste = 1; } }
    if (p) {
      const quick = calm ? 1e3 : 1, to = (v: number, goal: number, secs: number) => (goal > v ? Math.min(goal, v + (dt / secs) * quick) : Math.max(goal, v - (dt / secs) * quick));
      // First the hand turns, and it is already on its way when the picture starts to move. Going out, it turns back at the end.
      if (p.twist) this.turn = to(this.turn, inside || this.near > 0.45 ? 1 : 0, 0.95);
      this.near = to(this.near, inside && (!p.twist || this.turn > 0.62) ? 1 : 0, inside ? 1.55 : this.goal ? 0.85 : 1.3);
      if (!inside && this.near === 0 && (!p.twist || this.turn === 0)) { this.part = null; if (this.goal && this.paint) this.open(this.goal, this.body!, this.paint); }
    }
    const now = this.part, k = this.near, by = now?.twist ? now.twist.by * ease(this.turn) : 0; if (now?.twist) u.uSwing.value.w = now.twist.out * ease(this.turn); u.uArmOn.value = now ? ease(k / 0.6) : 0;
    u.uTop.value = now && now.zone !== BRAIN ? now.mid[1] + now.tall / 2 : 9;
    u.uPartOn.value = now ? Math.max(ease(k / 0.6), now.twist ? 0.72 * ease(this.turn * 1.6) : 0) : 0;
    u.uDetail.value = now && this.detail.userData.on ? ease((k - 0.15) / 0.5) * ease(this.late = Math.min(1, this.late + dt * 3)) : 0; u.uTwBy.value = by; if (!now) u.uPart.value = -9;
    u.uHotPart.value = !now && this.hot !== null ? this.hot : -9;
    this.detail.visible = u.uDetail.value > 0.004; this.core.visible = !!now && this.core.userData.on && k > 0.05 && body.visible;
    for (const o of [this.detail, this.core]) { o.position.set(0, 0, 0); this.twist(o); if (now) { const a = this.burst.of(now.zone, 0, 0, 0); o.position.x += a[0]; o.position.y += a[1]; o.position.z += a[2]; } }
    // What gives the rest of the body its depth would hide a part from behind once that is gone.
    const own = now && k > 0.05 ? cores?.filter((c) => c.zone === now.zone) ?? [] : null;
    body.geometry.setDrawRange(own ? own[0]?.from ?? 0 : 0, own ? (this.core.userData.on ? 0 : own.reduce((s, c) => s + c.to - c.from, 0)) : Infinity);
  }
  /** Turns something along with the hand. */
  twist(o: THREE.Object3D) {
    const by = this.uni.uTwBy.value;
    if (!by) { if (o.quaternion.w !== 1) { o.quaternion.identity(); o.position.set(0, 0, 0); } return; }
    const s = this.uni.uSwing.value, out = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), s.w), at = new THREE.Vector3(s.x, s.y, s.z);
    o.quaternion.setFromAxisAngle(this.uni.uTwDir.value, by); o.position.copy(this.uni.uTwAt.value).sub(this.uni.uTwAt.value.clone().applyQuaternion(o.quaternion));
    o.position.sub(at).applyQuaternion(out).add(at); o.quaternion.premultiply(out);
  }
  /** The same for one point of the open part. */
  turned(p: V): V { const t = this.part?.twist, by = this.uni.uTwBy.value; return t && by ? opened(p, t, by / t.by) : p; }
  /** The same, and moved along with the part while the body is apart. */
  stand(p: V): V { const q = this.turned(p), o = this.burst.of(this.part?.zone, ...p); return [q[0] + o[0], q[1] + o[1], q[2] + o[2]]; }
  /** How large everything is drawn now, and the point it is drawn around. The part keeps to a straight way to the middle while it grows. */
  view(mid: THREE.Vector3) {
    const k = this.way, g = this.goal, a = this.round, w = this.was, n = this.now, end = g ? this.sizeOf(g) : 1;
    if (!a) { n.s = 1; n.m = [0, 0, 0]; } else {
      // While it goes home into the body the picture stays with it.
      const at = this.middle(a), f = this.from;
      // From one part to the next it first draws back, so you see where you are going.
      const back = this.hop ? Math.min(1, 1.35 / Math.sqrt(w.s * end)) : 1;
      n.s = w.s ** (1 - k) * end ** k * back ** (Math.sin(Math.PI * k) ** 2);
      const over = soft((this.clock - 0.12) / 0.76);
      for (let c = 0; c < 3; c++) n.m[c] = this.hop ? n.s * (w.m[c] / w.s + (at[c] - w.m[c] / w.s) * over) : at[c] * n.s - (f[c] * (1 - k) + (g ? 0 : at[c]) * k);
    }
    mid.set(...n.m); return n.s;
  }
  /** The room the picture needs, on its way from what it was. */
  frame(to: number[]) { const k = this.way, w = this.was.box; return (this.now.box = k < 1 && w ? to.map((v, i) => w[i] + (v - w[i]) * k) : to); }

  /** The part under the pointer, from the specks of the body. What lies inside it is found through the ribs. */
  under(m: { x: number; y: number }, toScreen: THREE.Matrix4, w: number, h: number, body: Body, reach: number): Part | null {
    const e = toScreen.elements, best = new Map<number, number>(), off = this.burst.clock > 0 ? this.burst : null;
    const look = (a: ArrayLike<number>, n: number, zone: ArrayLike<number>, step: number) => { for (let i = 0; i < n; i += step) {
      let x = a[i * 3], y = a[i * 3 + 1], z = a[i * 3 + 2]; if (off) { const o = off.of(zone[i], x, y, z); x += o[0]; y += o[1]; z += o[2]; }
      const d = e[3] * x + e[7] * y + e[11] * z + e[15];
      const sx = ((e[0] * x + e[4] * y + e[8] * z + e[12]) / d * 0.5 + 0.5) * w - m.x; if (sx > reach || sx < -reach) continue;
      const sy = (0.5 - (e[1] * x + e[5] * y + e[9] * z + e[13]) / d * 0.5) * h - m.y; if (sx * sx + sy * sy > reach * reach) continue;
      const at = zone[i], c = d - (EASY[PARTS[at].key] ?? (at > SKULL ? 0.3 : at === BRAIN ? 0.12 : at === SPINE ? -0.1 : 0)) + Math.sqrt(sx * sx + sy * sy) * 0.012; if (c < (best.get(at) ?? Infinity)) best.set(at, c);
    } };
    look(body.dust.pos, body.dust.n, body.dust.zone!, 2); look(body.pos, body.n, body.zone!, 1);
    let found: number | null = null, low = Infinity; for (const [z, c] of best) if (c < low) { low = c; found = z; }
    return found === null ? null : body.parts!.find((p) => p.zone === found) ?? null;
  }

  /** Puts every name in its column, as close to its part as the ones above and below allow. */
  write(on: boolean, dt: number, rig: THREE.Object3D, cam: THREE.Camera, w: number, h: number, wide: number, facing: number, small: boolean, calm: boolean, free = w) {
    this.shown = Math.max(0, Math.min(1, this.shown + (on ? dt * 2.5 : -dt * 6)));
    const seen = this.shown > 0.01; this.names.style.visibility = seen ? "visible" : "hidden"; this.names.style.opacity = String(ease(this.shown)); this.names.classList.toggle("away", !on);
    if (!seen || !this.tags.length) return;
    this.names.classList.toggle("tight", w >= 560 && free < TIGHT); this.names.classList.toggle("at-parts", small && this.burst.on); this.names.classList.toggle("apart", this.burst.on);
    const v = new THREE.Vector3(), spot = (x: number, y: number, z: number) => { v.set(x, y, z).applyMatrix4(rig.matrixWorld).project(cam); return [(v.x + 1) * w / 2, (1 - v.y) * h / 2]; };
    const [cx, cy] = spot(0, 0, 0), unit = Math.max(1, Math.abs(spot(0, 1, 0)[1] - cy)), half = unit * wide / 2, tight = !small && free < TIGHT, gap = small || tight ? 21 : 27, out = half + (small ? 14 : tight ? Math.max(12, Math.min(58, free / 2 - half - BESIDE)) : 58 - 22 * this.burst.room), first = this.shown <= dt * 2.5 + 1e-6;
    // Past the side view the names change places, one after the other. A little further than halfway, so they never go back and forth.
    if (first) this.behind = facing < 0; else if (this.behind ? facing > 0.14 : facing < -0.14) this.behind = !this.behind;
    this.tags.forEach((t, i) => {
      const goal = (RIGHT.has(t.part.key) !== (this.burst.on && SWAPS.has(t.part.key))) !== this.behind ? 1 : -1;
      if (first || calm) { t.go = goal; t.wait = 0; } else if (goal !== t.goal) t.wait = (i % 6) * 0.045;
      t.goal = goal; if (t.wait > 0) t.wait -= dt; else t.go += Math.max(-dt * 3.4, Math.min(dt * 3.4, goal - t.go));
    });
    // Taken apart, the body reaches over the list of projects. The names beside it stay above that.
    if (this.burst.clock > 0 && !small) { if ((this.lookAgain -= dt) < 0) { this.lookAgain = 0.4; const key = this.names.parentElement?.querySelector<HTMLElement>(".key"), r = key?.getBoundingClientRect(), top = this.names.getBoundingClientRect().top; this.low = r && r.width ? r.top - top : Infinity; this.high = (document.querySelector(".stage .heading")?.getBoundingClientRect().bottom ?? top) - top + 10; } } else { this.low = Infinity; this.lookAgain = 0; }
    if (!small && (this.lookOver -= dt) < 0) { this.lookOver = 0.4; const r = document.querySelector(".chat-tab")?.getBoundingClientRect(), at = this.names.getBoundingClientRect(); this.tab = r?.width ? [Math.max(0, at.right - r.left + 2), r.top - at.top - 13, r.bottom - at.top + 13] : [0, 0, 0]; }
    for (const goal of [1, -1]) {
      const list = this.tags.filter((t) => t.goal === goal).map((t) => { const p = t.part, side = (RIGHT.has(p.key) ? 1 : -1) * p.wide * (HALVES[p.key] ?? 0), w = p.twist, up = p.tall * (LIFTS[p.key] ?? 0), m = w ? shut(p.mid, w) : p.mid, o = this.burst.of(p.zone, m[0] + side, m[1] + up, m[2]), [x, y] = spot(m[0] + side + o[0], m[1] + up + o[1], m[2] + o[2]);
        if (small && this.burst.room > 0) { const [a, b] = SPOTS[p.key] ?? [0, -1.06], q = this.burst.of(p.zone, m[0], m[1], m[2]), broad = p.key === "legs" || p.key === "skull" ? 0.36 : p.wide / 2, [ax, ay] = spot(m[0] + (p.key === "arms" ? side : 0) + (p.key === "arms" ? this.burst.of(p.zone, 1, m[1], m[2])[0] : q[0]) + a * broad, m[1] + q[1] + (b * p.tall) / 2, m[2] + q[2]); t.ax = ax; t.ay = ay - Math.sign(b) * (Math.abs(b) > 1 ? (t.who.textContent ? 13 : 7) : 0); }
        // In a hand a part has left its row. The name keeps its place among the others for when it comes back, and goes along by as much as the part does.
        const g = this.burst.pulled[p.zone]; if (!g) return { t, x, y, to: y, gx: 0, gy: 0 };
        const q = this.burst.now[p.zone], left = sideOf(m[0] + side, q.w), ax = m[0] + side + left * q.x, ay = m[1] + up + q.y, az = m[2] + q.z, a = spot(ax, ay, az), b = spot(ax - left * g[0], ay - g[1], az - g[2]);
        return { t, x, y, to: b[1], gx: a[0] - b[0], gy: a[1] - b[1] }; }).sort((a, b) => a.to - b.to);
      // Names that would touch push each other apart evenly.
      for (let r = 0; r < 60; r++) { let moved = 0; for (let i = 1; i < list.length; i++) { const less = gap - (list[i].to - list[i - 1].to); if (less > 0.05) { list[i].to += less / 2; list[i - 1].to -= less / 2; moved++; } } if (!moved) break; }
      const over = list.length ? Math.min(0, h - 20 - list[list.length - 1].to) : 0;
      // In a low window they stand closer together, so the topmost doesn't end up in the heading.
      if (goal < 0) for (let i = list.length - 1, cap = this.low - 16, near = Math.max(16, Math.min(gap, (cap - this.high) / Math.max(1, list.filter((q) => !FEET.has(q.t.part.key)).length - 1))); i >= 0; i--) if (!FEET.has(list[i].t.part.key)) { list[i].to = Math.min(list[i].to, cap); cap = list[i].to - near; }
      // While the parts fly about, their names step aside.
      const lull = 1 - ease(this.burst.wild);
      for (const { t, x, y, to, gx, gy } of list) {
        // Kept as a height on the body, so a name goes along at once when the body is moved or zoomed.
        const at = (to + over - cy) / unit; t.y = Number.isNaN(t.y) || first ? at : t.y + (at - t.y) * Math.min(1, dt * 8);
        const s = ease((t.go + 1) / 2) * 2 - 1, ex0 = cx + out * s * (FEET.has(t.part.key) ? 1 - 0.62 * this.burst.room : 1), ny0 = cy + t.y * unit, near = small ? this.burst.room : 0, px0 = ex0 + (t.ax - ex0) * near, py0 = ny0 + (t.ay - ny0) * near, hot = this.hot === t.part.zone || this.named.has(t.part.zone), seen = Math.max(near, ease((Math.abs(s) - 0.35) / 0.6)) * lull, side = s > 0 && py0 > this.tab[1] && py0 < this.tab[2] ? this.tab[0] : 0;
        let px = px0, py = py0, ex = ex0, ny = ny0; const gone = !!(gx || gy);
        if (gone) {
          // Whole and in the window, however far the part is pulled.
          const W = t.el.offsetWidth, lean = ((s - 1) * 0.5 * (1 - near) - 0.5 * near) * W, l = px0 + lean - gx * near, go = (v: number, by: number, low: number, high: number) => Math.max(Math.min(v, low), Math.min(Math.max(v, high), v + by));
          px = go(l, gx, 8, w - W - 8) - lean; py = go(py0 - gy * near, gy, 16, h - 16); ex += px - px0; ny += py - py0;
        }
        const way = `${side} ${px.toFixed(1)} ${py.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)} ${hot} ${gone} ${seen.toFixed(2)}`;
        if (way === t.way) continue; t.way = way;
        t.el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(${((s - 1) * 50 * (1 - near) - 50 * near).toFixed(1)}%, -50%)`;
        t.el.style.opacity = seen.toFixed(2); t.line.style.strokeOpacity = t.dot.style.fillOpacity = (seen * Math.max(0, 1 - near * 2.5)).toFixed(2); t.el.style.pointerEvents = seen < 0.5 || gone ? "none" : "";
        // The project gets the room there is up to the edge of the picture. When it is little, the number makes way.
        if (!t.wide) { const r = document.createRange(); r.selectNode(t.el.firstChild!); t.wide = [r.getBoundingClientRect().width + 15, t.who.textContent ? t.who.scrollWidth + 8 : 0, t.count.textContent!.length * 8 + 8]; }
        const [name, who, many] = t.wide, room = s < 0 ? px0 : w - px0 - side, brief = who > 0 && name + who + many > room; t.el.classList.toggle("brief", brief); t.el.classList.toggle("fits", who > 0 && this.burst.on && name + who <= room); t.who.style.setProperty("--fit", `${brief ? Math.max(0, Math.min(who, Math.floor(room - name - 7))) : who}px`);
        t.el.classList.toggle("gone", gone); t.el.classList.toggle("hot", hot); t.line.classList.toggle("hot", hot); t.dot.classList.toggle("hot", hot);
        let bend = ex - s * (small ? 6 : 22); if (gone) bend = s > 0 ? Math.min(ex, Math.max(bend, x)) : Math.max(ex, Math.min(bend, x));
        t.line.setAttribute("points", `${ex.toFixed(1)},${ny.toFixed(1)} ${bend.toFixed(1)},${ny.toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}`); t.dot.setAttribute("cx", x.toFixed(1)); t.dot.setAttribute("cy", y.toFixed(1));
      }
    }
  }
  private behind = false;
}
export const partOf = (body: Body | null, key: string | null) => (key && body?.parts?.find((p) => p.key === key)) || null;
/** Between two open panels there is less room than this. Then the names stand closer, without their numbers, and the body leaves them their place. */
export const TIGHT = 620, BESIDE = 86;
/** What a part is made of. */
/** What a small thing can be looked into from there. */
export const FURTHER: Record<string, BodyName[]> = { net: ["neuron"] };
export const SMALLER: Record<string, BodyName[]> = { brain: ["neuron", "net"], skull: ["eye", "ear"], heart: ["blood"], lungs: ["airways", "virus"], liver: ["cell", "dna"], thyroid: ["cell"], gallbladder: ["cell"], spine: ["neuron"], stomach: ["cell"], gut: ["cell"], kidneys: ["cell"] };
