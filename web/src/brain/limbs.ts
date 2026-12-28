import * as THREE from "three";
import { BONES } from "./anatomy.ts";

/**
 * What can move by itself on a shape that stands alone: the ball of the eye, and the bones of the skeleton.
 * The files say which bone each speck is part of (scans/bones.py). 0 is the ball, or the left upper arm. Then come the forearm, the hand, the thigh, the kneecap,
 * the shin and the foot, the same again for the right side, and the head.
 */
type V = [number, number, number];
export const JOINTS = 15, STILL = 255, HEAD = 14;
/** The middle of the ball in the file of the eye and how large it is. Its iris ends at `IRIS` from the axis, and the pupil at `HOLE`. */
const BALL = [0.00224, 0, 0.62525, 0.872] as const, IRIS = 0.492, HOLE = 0.186, SHELL = 0.83, RIM = 0.54;

/** A bone travels as a zone below −9: −10 for the first. In the connections it is 100 and up. */
export const zoneOf = (bone: number) => (bone === STILL ? -2 : -10 - bone);
export const POSED = /* glsl */ `
  uniform mat4 uJoint[${JOINTS}]; uniform vec4 uBall; uniform vec2 uLid;
  // The pupil opens and closes, and the skin round the iris closes over it like a lid.
  vec3 eyed(vec3 p) {
    vec3 d = p - uBall.xyz, q = p; float r = length(d.xy), l = length(d);
    if (uBall.w > 0. && d.z > 0.) {
      if (l < ${SHELL}) { if (r < ${IRIS}) { float w = r < ${HOLE} ? r * uLid.y : mix(${HOLE} * uLid.y, ${IRIS}, (r - ${HOLE}) / ${(IRIS - HOLE).toFixed(4)}); q.xy = uBall.xy + d.xy * w / max(r, .0001); } }
      else if (uLid.x > 0.) {
        // The two halves pass each other a little, so nothing shows between them.
        float x = abs(d.x), up = d.y < 0. ? -1. : 1., top = sqrt(max(l * l - x * x, .0001)), edge = sqrt(max(${(RIM * RIM).toFixed(4)} - x * x, 0.)), h = min(abs(d.y), top), t = clamp((h - edge) / max(top - edge, .0001), 0., 1.), meet = -.17 * (1. - smoothstep(.3, .86, x)) - up * .01;
        float y = mix(d.y, mix(meet, up * top, t), uLid.x * (1. - smoothstep(.8, .9, x))); q.y = uBall.y + y; q.z = uBall.z + sqrt(max(l * l - x * x - y * y, 0.));
      }
    }
    return q;
  }
  vec3 posed(int j, vec3 p) { return (uJoint[j] * vec4(eyed(p), 1.)).xyz; }
  vec3 poised(int j, vec3 v, vec3 p) { vec3 n = v; if (uLid.x > 0. && uBall.w > 0. && length(p - uBall.xyz) >= ${SHELL}) { vec3 q = eyed(p); if (distance(p, q) > .001) n = normalize(q - uBall.xyz); } return mat3(uJoint[j]) * n; }`;
export const limbUni = () => ({ uJoint: { value: Array.from({ length: JOINTS }, () => new THREE.Matrix4()) }, uBall: { value: new THREE.Vector4() }, uLid: { value: new THREE.Vector2(0, 1) } });

const at = (x: number, y: number, z: number): V => [(x - BONES.at[0]) / BONES.scale[0], (y - BONES.at[1]) / BONES.scale[1], (z - BONES.at[2]) / BONES.scale[2]];
/** The joints of the left side in millimetres, and where you take hold of it. */
const ARM = { root: at(162, 1316, 76), bend: at(211, 1042, 66), end: at(233, 812, 128), hold: at(222, 745, 150) }, LEG = { root: at(87, 811, 79), bend: at(75, 385, 80), end: at(78, -2, 75), hold: at(92, -38, 128) };
const NECK = at(0, 1478, 68), CROWN = at(0, 1598, 92);
/** In here is the trunk, which an arm can't go through. */
const TRUNK = { at: new THREE.Vector3(...at(0, 1150, 90)), size: new THREE.Vector3(190, 330, 130).divideScalar(BONES.scale[0]) };

const v3 = (p: V, side = 1) => new THREE.Vector3(p[0] * side, p[1], p[2]), X = new THREE.Vector3(1, 0, 0);
const turnOf = (v: THREE.Vector3) => { const a = v.length(); return a < 1e-7 ? new THREE.Quaternion() : new THREE.Quaternion().setFromAxisAngle(v.clone().divideScalar(a), a); };
const axisOf = (q: THREE.Quaternion) => { const w = Math.min(1, Math.abs(q.w)), s = Math.sqrt(1 - w * w), a = 2 * Math.acos(w) * (q.w < 0 ? -1 : 1); return s < 1e-6 ? new THREE.Vector3() : new THREE.Vector3(q.x, q.y, q.z).multiplyScalar(a / s); };
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** An arm or a leg: how far it has turned in its shoulder or hip, how far it is bent, and how the hand or foot trails after it. */
class Limb {
  readonly turn = new THREE.Vector3(); readonly pace = new THREE.Vector3(); bent = 0; bending = 0; readonly trail = new THREE.Vector3(); readonly trailing = new THREE.Vector3();
  readonly want = new THREE.Vector3(); folded = 0;
  readonly root: THREE.Vector3; readonly bend: THREE.Vector3; readonly end: THREE.Vector3; readonly hold: THREE.Vector3; readonly arm: boolean; readonly side: number;
  constructor(arm: boolean, side: number) { const s = arm ? ARM : LEG; this.arm = arm; this.side = side; this.root = v3(s.root, side); this.bend = v3(s.bend, side); this.end = v3(s.end, side); this.hold = v3(s.hold, side); }
  /** An elbow folds to the front and a knee to the back. */
  fold(by: number) { return new THREE.Quaternion().setFromAxisAngle(X, this.arm ? -by : by); }
  /** From the shoulder to the hand while it is bent this far. */
  private span(by: number) { return this.hold.clone().sub(this.bend).applyQuaternion(this.fold(by)).add(this.bend).sub(this.root); }
  /** What turns are needed so that the hand, or only the elbow, is at a place. */
  reach(to: THREE.Vector3, whole: boolean) {
    const way = to.clone();
    if (this.arm) { const d = way.clone().sub(TRUNK.at).divide(TRUNK.size), l = d.length(); if (l < 1) way.copy(d.multiplyScalar(1 / Math.max(l, 0.05)).multiply(TRUNK.size).add(TRUNK.at)); }
    way.sub(this.root);
    let from = this.bend.clone().sub(this.root);
    if (whole) {
      const far = way.length(); let a = 0, b = this.arm ? 2.45 : 2.3;
      for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (this.span(m).length() > far) a = m; else b = m; }
      this.folded = a; from = this.span(a);
    } else this.folded = 0.12;
    this.want.copy(this.kept(axisOf(new THREE.Quaternion().setFromUnitVectors(from.normalize(), way.normalize()))));
  }
  /** No joint goes further than a real one. */
  private kept(v: THREE.Vector3) {
    const s = this.side, out = v.z * s;
    if (this.arm) { v.x = clamp(v.x, -2.9, 0.95); v.z = clamp(out, -0.55, 2.7) * s; v.y = clamp(v.y, -1.3, 1.3); } else { v.x = clamp(v.x, -2, 0.5); v.z = clamp(out, -0.3, 0.95) * s; v.y = clamp(v.y, -0.7, 0.7); }
    return v;
  }
  step(dt: number, held: boolean) {
    // Held, it follows the hand closely. Let go, it swings like something that hangs, the lower half a little faster than the whole.
    const k = held ? 260 : this.arm ? 34 : 27, c = held ? 30 : this.arm ? 2.5 : 2.4, goal = held ? this.want : new THREE.Vector3(), was = this.pace.clone();
    this.pace.addScaledVector(goal.clone().sub(this.turn).multiplyScalar(k).addScaledVector(this.pace, -c), dt); this.turn.addScaledVector(this.pace, dt);
    // It knocks softly against the body instead of going through it.
    if (!held) { const low = this.arm ? -0.035 : -0.05, out = this.turn.z * this.side; if (out < low) { this.turn.z = low * this.side; if (this.pace.z * this.side < 0) this.pace.z *= -0.35; } if (!this.arm && this.turn.x > 0.45) { this.turn.x = 0.45; if (this.pace.x > 0) this.pace.x *= -0.3; } }
    const swing = this.pace.clone().sub(was).divideScalar(Math.max(dt, 0.001)), push = held ? 0 : clamp((this.arm ? 1 : -1) * swing.x * 0.22, -14, 14);
    this.bending += ((held ? this.folded : 0) * (held ? 260 : 46) - this.bent * (held ? 260 : 46) - this.bending * (held ? 30 : 2.6) + push) * dt; this.bent += this.bending * dt;
    if (this.bent < 0) { this.bent = 0; if (this.bending < 0) this.bending *= -0.32; }
    // The hand hangs loose in the wrist and trails a little.
    this.trailing.addScaledVector(this.trail.clone().multiplyScalar(-120).addScaledVector(this.trailing, -9).addScaledVector(this.pace, -9), dt); this.trail.addScaledVector(this.trailing, dt).clampLength(0, 0.5);
  }
  get calm() { return this.turn.length() + this.pace.length() * 0.2 + this.bent + Math.abs(this.bending) * 0.2 + this.trail.length() < 0.004; }
  rest() { for (const v of [this.turn, this.pace, this.trail, this.trailing]) v.set(0, 0, 0); this.bent = this.bending = 0; }
  /** Writes the places of its bones: the upper one, the lower one, the hand or foot, and the kneecap halfway between the first two. */
  write(to: THREE.Matrix4[], first: number) {
    const about = (at: THREE.Vector3, q: THREE.Quaternion) => new THREE.Matrix4().makeRotationFromQuaternion(q).setPosition(at.clone().sub(at.clone().applyQuaternion(q)));
    const up = about(this.root, turnOf(this.turn)), low = up.clone().multiply(about(this.bend, this.fold(this.bent))), far = low.clone().multiply(about(this.end, turnOf(this.trail)));
    if (this.arm) { to[first].copy(up); to[first + 1].copy(low); to[first + 2].copy(far); } else { to[first + 3].copy(up); to[first + 4].copy(up).multiply(about(this.bend, this.fold(this.bent * 0.62))); to[first + 5].copy(low); to[first + 6].copy(far); }
  }
}

/** A place on the skeleton you can take hold of. */
export interface Hold { name: string; bone: number; at: V }
const both = (name: string, bone: number, p: V): Hold[] => [{ name: `Left ${name}`, bone, at: p }, { name: `Right ${name}`, bone: bone + 7, at: [-p[0], p[1], p[2]] }];
export const HOLDS: readonly Hold[] = [{ name: "Head", bone: HEAD, at: CROWN }, ...both("elbow", 1, ARM.bend), ...both("hand", 2, ARM.hold), ...both("knee", 4, LEG.bend), ...both("foot", 6, LEG.hold)];

export class Limbs {
  readonly uni: ReturnType<typeof limbUni>;
  private limbs = [new Limb(true, 1), new Limb(false, 1), new Limb(true, -1), new Limb(false, -1)];
  private nod = new THREE.Vector3(); private nodding = new THREE.Vector3(); private look = new THREE.Vector3(); private neck = v3(NECK);
  /** The hold in your hand, as its number in HOLDS. */
  held = -1; moving = false;
  constructor(uni: ReturnType<typeof limbUni>) { this.uni = uni; }

  // ---- the eye ----

  private gaze = new THREE.Quaternion(); private blinkAt = 0; private pupil = 1; private wide = 0;
  /** `to` is where it looks, as a direction in its own space, `light` how bright the page is, from 0 to 1. */
  eye(dt: number, now: number, to: THREE.Vector3 | null, alive: boolean, light: number) {
    const ahead = new THREE.Vector3(0, 0, 1), dir = (to ?? ahead).clone().normalize(), off = ahead.angleTo(dir), most = 0.6;
    // It turns as far as a real eye does and no further.
    const goal = new THREE.Quaternion().setFromUnitVectors(ahead, off > most ? ahead.clone().applyAxisAngle(ahead.clone().cross(dir).normalize(), most) : dir);
    this.gaze.slerp(goal, 1 - Math.exp(-dt * (to ? 15 : 5)));
    const [x, y, z, w] = BALL, mid = new THREE.Vector3(x, y, z); this.uni.uBall.value.set(x, y, z, w);
    this.uni.uJoint.value[0].makeRotationFromQuaternion(this.gaze).setPosition(mid.clone().sub(mid.clone().applyQuaternion(this.gaze)));
    // Small in the light and wide in the dark. It overshoots a little, as a real one does.
    const size = alive ? 1.62 - 1.02 * light : 1; this.wide += ((size - this.pupil) * 30 - this.wide * 7) * dt; this.pupil = clamp(this.pupil + this.wide * dt, 0.45, 1.9);
    if (!this.blinkAt) this.blinkAt = now + 2600;
    const t = now - this.blinkAt; if (t > 300) this.blinkAt = now + (Math.random() < 0.14 ? 130 : 2600 + 4800 * Math.random());
    this.uni.uLid.value.set(alive ? lid(t) : 0, this.pupil);
  }
  blink(now: number) { if (now < this.blinkAt) this.blinkAt = now; }

  // ---- the skeleton ----

  bones(dt: number) {
    this.uni.uBall.value.w = 0;
    const h = this.held >= 0 ? HOLDS[this.held].bone : -1; let moving = this.held >= 0;
    for (let left = Math.min(dt, 0.05); left > 0; left -= 1 / 240) {
      const d = Math.min(left, 1 / 240); this.limbs.forEach((l, i) => { if (this.mine(i, h) || !l.calm) l.step(d, this.mine(i, h)); });
      const on = h === HEAD; this.nodding.addScaledVector((on ? this.look.clone() : new THREE.Vector3()).sub(this.nod).multiplyScalar(on ? 260 : 60).addScaledVector(this.nodding, on ? -30 : -3.4), d); this.nod.addScaledVector(this.nodding, d);
    }
    this.limbs.forEach((l, i) => { if (!this.mine(i, h) && l.calm) l.rest(); else moving = true; l.write(this.uni.uJoint.value, i < 2 ? 0 : 7); });
    if (this.nod.length() + this.nodding.length() * 0.2 < 0.004 && h !== HEAD) { this.nod.set(0, 0, 0); this.nodding.set(0, 0, 0); } else moving = true;
    const q = turnOf(this.nod); this.uni.uJoint.value[HEAD].makeRotationFromQuaternion(q).setPosition(this.neck.clone().sub(this.neck.clone().applyQuaternion(q)));
    this.moving = moving;
  }
  /** Limbs are kept as left arm, left leg, right arm, right leg. */
  private mine(i: number, bone: number) { return bone >= 0 && bone !== HEAD && (bone >= 7 ? 2 : 0) + (bone % 7 > 2 ? 1 : 0) === i; }
  /** Takes what is held to a place in the body's own space. */
  drag(to: THREE.Vector3) {
    if (this.held < 0) return; const { bone } = HOLDS[this.held];
    if (bone === HEAD) { this.look.copy(axisOf(new THREE.Quaternion().setFromUnitVectors(v3(CROWN).sub(this.neck).normalize(), to.clone().sub(this.neck).normalize()))).clampLength(0, 0.55); return; }
    this.limbs.find((_, i) => this.mine(i, bone))!.reach(to, bone % 7 === 2 || bone % 7 === 6);
  }
  /** Everything back to how it stands, at once. */
  still() { this.held = -1; this.moving = false; for (const l of this.limbs) l.rest(); this.nod.set(0, 0, 0); this.nodding.set(0, 0, 0); for (const m of this.uni.uJoint.value) m.identity(); this.gaze.identity(); this.uni.uBall.value.w = 0; this.uni.uLid.value.set(0, 1); this.pupil = 1; this.wide = 0; this.blinkAt = 0; }
  spot(i: number) { return this.of(HOLDS[i].bone, HOLDS[i].at); }
  /** Where a point of a bone is now. The pupil is part of it, a lid isn't: nobody points at anything during a blink. */
  of(bone: number, p: V): THREE.Vector3 {
    const v = new THREE.Vector3(...p), b = this.uni.uBall.value, q = this.uni.uLid.value.y;
    if (b.w > 0 && bone === 0 && p[2] > b.z) { const x = p[0] - b.x, y = p[1] - b.y, r = Math.hypot(x, y); if (r < IRIS && r > 1e-4 && Math.hypot(x, y, p[2] - b.z) < SHELL) { const w = (r < HOLE ? r * q : HOLE * q + ((IRIS - HOLE * q) * (r - HOLE)) / (IRIS - HOLE)) / r; v.x = b.x + x * w; v.y = b.y + y * w; } }
    return v.applyMatrix4(this.uni.uJoint.value[bone]);
  }
}
/** How far a lid is closed this long after a blink began. It falls faster than it rises. */
export const lid = (ms: number) => { const s = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); }; return ms <= 0 || ms >= 300 ? 0 : ms < 95 ? s(ms / 95) : ms < 125 ? 1 : 1 - s((ms - 125) / 175); };
/** How bright a colour looks, from 0 to 1. */
export const brightness = ([r, g, b]: readonly number[]) => clamp(0.3 * r + 0.59 * g + 0.11 * b, 0, 1);
