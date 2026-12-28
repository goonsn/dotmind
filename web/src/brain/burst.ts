import { Vector4 } from "three";
import { BRAIN, PARTS, SPINE } from "./anatomy.ts";
import type { V } from "./bodies.ts";

/**
 * The body taken apart: how far each part goes from its place, so that all of them can be seen at once.
 * The skeleton stays the middle, with the spine behind the ribs. The organs come out to both sides, the arms beyond them.
 */
const TO: Record<string, V> = {
  brain: [0, 0.92, 0], skull: [0, 0.32, 0], spine: [0, 0, -0.85], ribs: [0, 0, 0.5], legs: [0, -0.42, 0], leftfoot: [0.04, -0.62, 0], rightfoot: [-0.04, -0.62, 0],
  arms: [1.62, 0, 0], lefthand: [1.62, -0.8, 0], righthand: [-1.62, -0.8, 0],
  thyroid: [-1.18, 0.68, 0], lungs: [-1.2, 0.4, 0], liver: [-1.14, -0.36, 0], gallbladder: [-1.06, -0.94, 0], kidneys: [-1.14, -1.46, 0],
  heart: [1.06, 0.46, 0], stomach: [1.12, -0.12, 0], gut: [1.12, -0.98, 0],
};
/** How much larger an organ is shown out there. The small ones would hardly be seen next to a whole skeleton. */
const SWELL: Record<string, number> = { brain: 1.3, skull: 1.1, thyroid: 2, lungs: 1.15, liver: 1.35, gallbladder: 1.9, kidneys: 1.2, heart: 1.8, stomach: 1.5, gut: 1.3 };
/** Both arms are one part, and each goes to its own side. */
const BOTH = new Set(["arms"]);
export const AWAY: readonly V[] = PARTS.map((p) => TO[p.key]);
/** What goes first, from 0 to 1. The limbs make room, and the small organs come out last. */
const LATE = PARTS.map((p) => ({ arms: 0, lefthand: 0, righthand: 0, legs: 0, leftfoot: 0, rightfoot: 0, skull: 0.15, brain: 0.35, ribs: 0.1, spine: 0.1, lungs: 0.4, gut: 0.45, liver: 0.55, stomach: 0.6, kidneys: 0.7, heart: 0.75, gallbladder: 0.9, thyroid: 1 } as Record<string, number>)[p.key] ?? 0);
/** The room it takes then, and the side it is best looked at from: a little from the side, where the spine comes out behind the ribs. */
export const OPENED = { tall: 6.9, wide: 4.85, deep: 1.6, front: 0.42 };

const soft = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * t * (t * (6 * t - 15) + 10); };

/**
 * `burst(zone, p)` is how far a point of a part is from its place now. `carried(note, p)` is the same for a point of a connection:
 * it goes along with the part its entry is in, and between the brain and the spine it stretches.
 */
export const BURST = /* glsl */ `
  uniform float uCarry; uniform vec4 uApart[${PARTS.length}], uSwell[${PARTS.length}];
  vec3 burst(float zone, vec3 p) { if (zone < -.5) return vec3(0.); int i = int(zone + .5); vec4 o = uApart[i], s = uSwell[i]; return vec3(p.x < 0. && o.w > .5 ? -o.x : o.x, o.yz) + (p - s.xyz) * s.w; }`;
export const CARRIED = /* glsl */ `${BURST}
  vec3 carried(float part, vec3 p) { float z = floor(part * 255. + .5) - 1.; return z > -.5 && z < 1.5 ? uCarry * mix(burst(${SPINE}., p), burst(${BRAIN}., p), smoothstep(1.95, 2.2, p.y)) : uCarry * burst(z, p); }`;

/** Takes the body apart and puts it together again. One clock for all, so turning round halfway goes back the same way. */
export class Burst {
  on = false; /** From 0, in one piece, to 1. */ clock = 0;
  readonly now = PARTS.map((p) => new Vector4(0, 0, 0, BOTH.has(p.key) ? 1 : 0));
  /** The middle of each part, and how much it has grown around it. */
  readonly swell = PARTS.map(() => new Vector4());
  /** Where the parts of this body are. */
  settleIn(parts: { zone: number; mid: V }[]) { for (const p of parts) { const s = this.swell[p.zone]; s.set(...p.mid, s.w); } }
  /** The part you go up to returns to its place on the way, so there it is as if nothing had moved. */
  private home = PARTS.map(() => 0);
  get moving() { return this.clock !== (this.on ? 1 : 0); }
  /** How far the picture has made room for it. */
  get room() { return soft(this.clock); }
  step(dt: number, calm: boolean, parts: boolean, open: number) {
    const go = (v: number, to: number, secs: number) => (calm ? to : to > v ? Math.min(to, v + dt / secs) : Math.max(to, v - dt / secs));
    this.clock = go(this.clock, this.on ? 1 : 0, 1.7);
    this.now.forEach((o, z) => {
      this.home[z] = go(this.home[z], open === z ? 1 : 0, 1.25);
      const k = parts ? soft((this.clock - LATE[z] * 0.32) / 0.68) * (1 - soft(this.home[z])) : 0, to = AWAY[z]; o.x = to[0] * k; o.y = to[1] * k; o.z = to[2] * k; this.swell[z].w = ((SWELL[PARTS[z].key] ?? 1) - 1) * k;
    });
  }
  /** Is home at once, for a part that is entered from the inside. */
  settle(zone: number) { this.home[zone] = 1; this.now[zone].set(0, 0, 0, this.now[zone].w); this.swell[zone].w = 0; }
  /** In one piece at once, for another shape. */
  reset() { this.on = false; this.clock = 0; this.home.fill(0); for (const o of this.now) o.set(0, 0, 0, o.w); for (const s of this.swell) s.w = 0; }
  /** How far a point of a part is from its place. */
  of(zone: number | undefined, x: number, y: number, z: number): V {
    if (zone === undefined || zone < 0) return [0, 0, 0];
    const o = this.now[zone], s = this.swell[zone]; return [(x < 0 && o.w ? -o.x : o.x) + (x - s.x) * s.w, o.y + (y - s.y) * s.w, o.z + (z - s.z) * s.w];
  }
}
