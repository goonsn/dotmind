import { POSED } from "./limbs.ts";
import { Quaternion, Vector3, Vector4 } from "three";
import { ARMS, BRAIN, LEGS, PARTS, RIBS, SKULL, SPINE, spin } from "./anatomy.ts";
import type { V } from "./bodies.ts";

/**
 * The body taken apart: how far each part goes from its place, so that all of them can be seen at once.
 * The skeleton stays the middle, with the spine behind the ribs. The organs come out to both sides, the arms beyond them.
 * Everything keeps its true size, so the heart out there is the one that fits in the ribs.
 */
const TO: Record<string, V> = {
  brain: [1.12, 0.06, 0], skull: [0, 0.14, 0], spine: [0, 0.12, -0.92], ribs: [0, 0, 0.5], legs: [0, -0.16, 0], leftfoot: [0.04, -0.3, 0], rightfoot: [-0.04, -0.3, 0],
  arms: [1.36, 0, 0], lefthand: [1.36, -0.72, 0], righthand: [-1.36, -0.72, 0],
  thyroid: [-1.12, 0.52, 0], lungs: [-1.16, 0.24, 0], liver: [-1.12, -0.02, 0], gallbladder: [-1.04, -0.5, 0], kidneys: [-1.12, -1.02, 0],
  heart: [1.04, 0.16, 0], stomach: [1.06, -0.2, 0], gut: [1.12, -0.86, 0],
};
/** Both arms are one part, and each goes to its own side. */
const BOTH = new Set(["arms"]);
export const AWAY: readonly V[] = PARTS.map((p) => TO[p.key]);
/** What goes first, from 0 to 1. The limbs make room, and the small organs come out last. */
const LATE = PARTS.map((p) => ({ arms: 0, lefthand: 0, righthand: 0, legs: 0, leftfoot: 0, rightfoot: 0, skull: 0.15, brain: 0.35, ribs: 0.1, spine: 0.1, lungs: 0.4, gut: 0.45, liver: 0.55, stomach: 0.6, kidneys: 0.7, heart: 0.75, gallbladder: 0.9, thyroid: 1 } as Record<string, number>)[p.key] ?? 0);
/** The room it takes then, and the side it is best looked at from: a little from the side, where the spine comes out behind the ribs. */
export const OPENED = { tall: 5.75, wide: 4.2, deep: 1.6, front: 0.42 };

const soft = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * t * (t * (6 * t - 15) + 10); };

/**
 * `burst(zone, p)` is how far a point of a part is from its place now. `carried(note, p)` is the same for a point of a connection:
 * it goes along with the part its entry is in.
 */
export const BURST = /* glsl */ `${POSED}
  uniform float uCarry, uFling; uniform vec4 uApart[${PARTS.length}], uMids[${PARTS.length}], uTumble[${PARTS.length}];
  vec3 burst(float zone, vec3 p) {
    if (zone < -.5) return vec3(0.); int i = int(zone + .5); vec4 o = uApart[i], t = uTumble[i]; vec3 a = p - uMids[i].xyz, b = a;
    if (t.w != 0.) { float c = cos(t.w); b = a * c + cross(t.xyz, a) * sin(t.w) + t.xyz * dot(t.xyz, a) * (1. - c); }
    return vec3(p.x < 0. && o.w > .5 ? -o.x : o.x, o.yz) + b - a;
  }
  // When it goes off, every speck is flung away from the middle for a moment, most of them a little and a few of them far.
  vec3 flung(float zone, vec3 q) {
    if (zone < -.5 || uFling < .0005) return vec3(0.);
    vec3 h = fract(sin(vec3(dot(q, vec3(127.1, 311.7, 74.7)), dot(q, vec3(269.5, 183.3, 246.1)), dot(q, vec3(113.5, 271.9, 124.6)))) * 4375.85) * 2. - 1.; float far = fract(h.x * 17.3 + h.y * 9.7);
    return normalize(h + 1.3 * normalize(q * vec3(1., .6, 1.) + .001)) * uFling * (.12 + 1.5 * pow(far, 5.));
  }`;
export const CARRIED = /* glsl */ `${BURST}
  vec3 carried(float part, vec3 p) { float z = floor(part * 255. + .5) - 1.; return uCarry * (z > 99.5 ? posed(int(z - 99.5), p) - p : burst(z, p)); }
  // A line from one bone to another goes with the first at its start and with the second at its end.
  vec3 borne(float a, float b, float s, vec3 p) { return abs(a - b) < .002 ? carried(a, p) : mix(carried(a, p), carried(b, p), s); }`;

/** How far each part turns over while it flies, as an angle, and the axis it turns about. The large ones hardly do. */
const TURNS: Record<string, number> = { arms: 0, legs: 0.05, spine: 0.1, ribs: 0.14, skull: 0.4, brain: 0.5, lefthand: 0.5, righthand: 0.5, leftfoot: 0.45, rightfoot: 0.45 };
const AXES: readonly V[] = PARTS.map((_, z) => { const a = z * 2.4, up = Math.sin(z * 1.7) * 0.6, r = Math.sqrt(1 - up * up); return [r * Math.cos(a), up, r * Math.sin(a)]; });
/** How long everything draws together before it goes off, in seconds, and how far. */
export const FUSE = 0.2; const PULL = 0.1;

/** How firmly each part hangs in its place out there. The large ones swing slower. */
const FIRM = PARTS.map((_, z) => ([BRAIN, SPINE, RIBS, ARMS, LEGS].includes(z) ? 7 : 11));
/** How much of a part's swing dies away, the most it turns in a hand, and how quickly it follows one: 40 ms behind. */
const DAMP = 0.72, TILT = (25 * Math.PI) / 180, FOLLOW = 50;
/** From this far away it can be heard coming home: a third of the picture. */
const HEARD = OPENED.wide / 3;
/** Where a hand has pulled a part to from its place, how it is turned there, and how fast both change. */
interface Pulled { at: Vector3; pace: Vector3; turn: Vector3; spin: Vector3; still: boolean; /** Where it was let go. */ from: Vector3; back: boolean }
const A = new Vector3(), B = new Vector3(), Q = new Quaternion(), R = new Quaternion();

/**
 * Takes the body apart and puts it together again. It draws in for a moment, goes off, shoots a little past its place and swings back.
 * Every part hangs on a spring, so turning round halfway goes on from where it is.
 */
export class Burst {
  on = false; /** From 0, in one piece, to 1. The picture makes room by it. */ clock = 0;
  readonly now = PARTS.map((p) => new Vector4(0, 0, 0, BOTH.has(p.key) ? 1 : 0));
  /** The middle of each part, which it turns about. */
  readonly mids = PARTS.map(() => new Vector4());
  /** The axis each part turns about, and how far round it is. */
  readonly tumble = AXES.map((a) => new Vector4(...a, 0));
  /** How far the specks are flung off their parts, and how hard the picture shakes. */
  fling = 0; kick = 0; private flung = 0; private kicked = 0;
  /** Where the parts of this body are. */
  settleIn(parts: { zone: number; mid: V }[]) { for (const p of parts) this.mids[p.zone].set(...p.mid, 0); }
  /** The part you go up to returns to its place on the way, so there it is as if nothing had moved. */
  private home = PARTS.map(() => 0);
  /** How far out each part is, how fast it goes, and how fast it looks. */
  private out = PARTS.map(() => 0); private pace = PARTS.map(() => 0); private rush = PARTS.map(() => 0);
  /** Since it was last asked to go apart or together. */
  private since = 9; private was = false; private left = false;
  /** Which part a hand has hold of, the point under the hand, and that point seen from the middle of the part. `eye` is towards you. */
  held: { zone: number; at: Vector3; grip: Vector3; eye: Vector3; flip: number } | null = null;
  private hands: Pulled[] = PARTS.map(() => ({ at: new Vector3(), pace: new Vector3(), turn: new Vector3(), spin: new Vector3(), still: true, from: new Vector3(), back: true }));
  /** How hard a part has just come home, from 0 to 1. Whoever makes the sound sets it back. */
  landed = 0;
  /** How far a part has been pulled from its place, or null when it is there. */
  readonly pulled: (V | null)[] = PARTS.map(() => null);
  /** Whether a part is in a hand or on its way back from one. */
  get swinging() { return this.hands.some((h) => !h.still); }
  /** Takes hold of a part at a point of it, where it is now. The arms are one part, so pulling one pulls the other as in a mirror. */
  take(zone: number, p: V, eye: V) {
    const o = this.now[zone], m = this.mids[zone], t = this.tumble[zone], flip = o.w && p[0] < 0 ? -1 : 1, grip: V = [p[0] * flip - m.x - o.x, p[1] - m.y - o.y, p[2] - m.z - o.z];
    this.held = { zone, at: new Vector3(p[0] * flip, p[1], p[2]), grip: new Vector3(...(t.w ? spin(grip, [t.x, t.y, t.z], -t.w) : grip)), eye: new Vector3(...eye), flip }; this.hands[zone].still = false;
  }
  /** Moves the hand that holds a part. */
  drag(p: V) { this.held?.at.set(p[0] * this.held.flip, p[1], p[2]); }
  /** Lets go. A fling is given back only in part, so the way home stays calm. */
  letGo() {
    const z = this.held?.zone; this.held = null; if (z === undefined) return;
    const h = this.hands[z]; h.pace.clampLength(0, 0.5 * FIRM[z] * h.at.length()); h.from.copy(h.at); h.back = false;
  }
  /** Moves one part on in the hand, or on its way home. `o` is its place without the hand. */
  private swing(z: number, o: Vector4, dt: number, calm: boolean) {
    const h = this.hands[z], held = this.held?.zone === z ? this.held : null, m = this.mids[z], turns = !o.w, w = held ? FOLLOW : FIRM[z], damp = held ? 1 : DAMP;
    // The point under the hand stays under it, however the part is turned.
    const goal = () => { if (!held) return A.set(0, 0, 0); A.copy(held.grip); const a = h.turn.length(); if (a) A.applyAxisAngle(B.copy(h.turn).divideScalar(a), a); return A.set(held.at.x - m.x - o.x - A.x, held.at.y - m.y - o.y - A.y, held.at.z - m.z - o.z - A.z); };
    if (calm) { h.turn.set(0, 0, 0); h.spin.set(0, 0, 0); h.pace.set(0, 0, 0); h.at.copy(goal()); h.still = !held; return; }
    const secs = Math.min(dt, 3), n = Math.max(1, Math.ceil(secs * 240)), s = secs / n;
    for (let i = 0; i < n; i++) {
      h.pace.addScaledVector(goal().sub(h.at), w * w * s).addScaledVector(h.pace, -2 * damp * w * s); h.at.addScaledVector(h.pace, s);
      if (turns) {
        // What is pulled at its edge comes along with that edge first, and what is pulled in the middle leans into the way.
        A.set(0, 0, 0); if (held) { A.copy(held.grip).addScaledVector(held.eye, 0.3).cross(h.pace).multiplyScalar(0.35); const a = A.length(); if (a > 1e-6) A.multiplyScalar((TILT * Math.tanh(a / TILT)) / a); }
        const v = held ? 14 : w; h.spin.addScaledVector(A.sub(h.turn), v * v * s).addScaledVector(h.spin, -2 * (held ? 1 : damp) * v * s); h.turn.addScaledVector(h.spin, s).clampLength(0, TILT);
      }
      if (!held && !h.back && h.at.dot(h.from) <= 0) { h.back = true; const far = h.from.length(); if (this.on && far >= HEARD) this.landed = Math.min(1, far / OPENED.wide); }
    }
    if (!held && h.at.length() < 6e-4 && h.pace.length() < 0.01 && h.turn.length() < 1e-3 && h.spin.length() < 0.02) this.lay(h);
  }
  private lay(h: Pulled) { for (const v of [h.at, h.pace, h.turn, h.spin]) v.set(0, 0, 0); h.still = h.back = true; }
  /** Whether it is partly out already. Then it goes off without a run-up. */
  get apart() { return this.out[0] > 0.05; }
  get moving() { return this.clock !== (this.on ? 1 : 0); }
  /** How far the picture has made room for it. */
  get room() { return soft(this.clock); }
  /** From 1 while everything flies about to 0 when it has nearly come to rest. */
  get wild() { let v = this.fling * 5; for (const r of this.rush) v = Math.max(v, Math.abs(r) * 2.2); return Math.min(1, v); }
  /** Moves every spring on by a moment. */
  private tick(h: number) {
    const from = this.since; this.since += h; const on = this.on, gone = (t: number) => from < t && this.since >= t;
    // It goes off with a bang, and falls into place with a small one.
    if (on && gone(this.left ? 0.0001 : FUSE)) { this.flung += 13; this.kicked += 38; } else if (!on && gone(0.34)) { this.flung += 3.2; this.kicked += 13; }
    this.flung += (-60 * this.fling - 15.5 * this.flung) * h; this.fling += this.flung * h; this.kicked += (-196 * this.kick - 28 * this.kicked) * h; this.kick += this.kicked * h;
    for (let z = 0; z < this.out.length; z++) {
      const off = (this.left ? 0 : FUSE) + LATE[z] * 0.09, wait = on ? this.since < off : this.since < 0.1, to = on ? (wait ? -PULL : 1) : wait ? 1.05 : 0, w = wait ? 17 : on ? 11 : 12.5, damp = wait ? 1 : on ? 0.56 : 0.66;
      if (on && gone(off)) this.pace[z] += 7 * (1 - this.out[z]);
      this.pace[z] += (w * w * (to - this.out[z]) - 2 * damp * w * this.pace[z]) * h; this.out[z] += this.pace[z] * h;
      this.rush[z] += (Math.max(-1, Math.min(1, this.pace[z] / 10)) - this.rush[z]) * Math.min(1, h * 16);
    }
  }
  /** Everything where it belongs, without a move. */
  private rest() { this.out.fill(this.on ? 1 : 0); this.pace.fill(0); this.rush.fill(0); this.fling = this.flung = this.kick = this.kicked = 0; }
  step(dt: number, calm: boolean, parts: boolean, open: number) {
    const go = (v: number, to: number, secs: number) => (calm ? to : to > v ? Math.min(to, v + dt / secs) : Math.max(to, v - dt / secs)), to = this.on ? 1 : 0;
    // Asked again before it was done, it needs no run-up.
    if (this.on !== this.was) { this.was = this.on; this.since = 0; this.left = this.apart; }
    if (calm) this.rest(); else if (this.moving || this.since < 3) { const n = Math.max(1, Math.ceil(Math.min(dt, 3) * 240)); for (let i = 0; i < n; i++) this.tick(Math.min(dt, 3) / n); }
    if (!this.on) this.letGo();
    const still = !this.swinging && this.out.every((k, z) => Math.abs(k - to) < 0.002 && Math.abs(this.pace[z]) < 0.03), next = go(this.clock, to, 1.3);
    // In one piece only once the last part has come to rest.
    this.clock = next === 0 && !still ? Math.min(this.clock, 1e-4) : next; if (still && this.clock === to && this.fling < 5e-4) this.rest();
    this.now.forEach((o, z) => {
      this.home[z] = go(this.home[z], open === z ? 1 : 0, 1.25);
      const near = parts ? 1 - soft(this.home[z]) : 0, k = this.out[z] * near, fly = this.rush[z] * near, p = AWAY[z], key = PARTS[z].key;
      // On its way a part swings out towards you or away from you.
      o.x = p[0] * k; o.y = p[1] * k; o.z = p[2] * k + fly * (z > SKULL ? 0.45 * Math.cos(z * 2.1) : 0); const t = this.tumble[z].set(...AXES[z], (TURNS[key] ?? 0.95) * fly);
      const h = this.hands[z]; this.pulled[z] = null; if (h.still) return;
      this.swing(z, o, dt, calm); if (h.still) return;
      o.x += h.at.x * near; o.y += h.at.y * near; o.z += h.at.z * near; this.pulled[z] = [h.at.x * near, h.at.y * near, h.at.z * near];
      // The turn in the hand comes on top of the one it flies with. Together they are one turn again.
      const a = h.turn.length(); if (a < 1e-5) return;
      Q.setFromAxisAngle(A.set(t.x, t.y, t.z), t.w).premultiply(R.setFromAxisAngle(B.copy(h.turn).divideScalar(a), a * near)); if (Q.w < 0) Q.set(-Q.x, -Q.y, -Q.z, -Q.w);
      const u = Math.hypot(Q.x, Q.y, Q.z); if (u > 1e-6) t.set(Q.x / u, Q.y / u, Q.z / u, 2 * Math.atan2(u, Q.w));
    });
  }
  /** Is home at once, for a part that is entered from the inside. */
  settle(zone: number) { if (this.held?.zone === zone) this.held = null; this.lay(this.hands[zone]); this.pulled[zone] = null; this.home[zone] = 1; this.now[zone].set(0, 0, 0, this.now[zone].w); this.tumble[zone].w = 0; }
  /** In one piece at once, for another shape. */
  reset() { this.on = this.was = false; this.clock = 0; this.since = 9; this.rest(); this.home.fill(0); this.held = null; this.landed = 0; this.hands.forEach((h) => this.lay(h)); this.pulled.fill(null); for (const o of this.now) o.set(0, 0, 0, o.w); for (const t of this.tumble) t.w = 0; }
  /** How far a point of a part is from its place. The specks that are flung off it for a moment are left out. */
  of(zone: number | undefined, x: number, y: number, z: number): V {
    if (zone === undefined || zone < 0) return [0, 0, 0];
    const o = this.now[zone], m = this.mids[zone], t = this.tumble[zone], a: V = [x - m.x, y - m.y, z - m.z], b = t.w ? spin(a, [t.x, t.y, t.z], t.w) : a;
    return [(x < 0 && o.w ? -o.x : o.x) + b[0] - a[0], o.y + b[1] - a[1], o.z + b[2] - a[2]];
  }
}
