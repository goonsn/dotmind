import type { ScanName } from "./scans.ts";
import { key } from "../../../shared/lang.ts";

type V = [number, number, number];
/** Where a model lies in the real body. The table was measured from the same scan the models come from, in millimetres. */
export interface Place { file: ScanName; scale: V; at: V; turn?: [V, V, V] }
export interface PartSpec {
  key: string; name: string;
  /** How many entries it holds once it is full, and how much of a record it gets when all of the body is there at once. */
  room: number; share: number;
  /** The model to show up close. Without one the body's own specks stay. */
  model?: Place;
  /** The other half of a pair is the same model in a mirror. */
  flip?: boolean;
}
const all = (s: number): V => [s, s, s];
const HAND: Place = { file: "hand", scale: all(117.999866), at: [-271.4045, 776.966859, 140.313478], turn: [[-1, 0, 0], [0, -1, 0], [0, 0, 1]] };
const FOOT: Place = { file: "foot", scale: all(92.794527), at: [-97.405461, 4.204635, 134.251993], turn: [[0.581683, 0, -0.813416], [0, 1, 0], [0.813416, 0, 0.581683]] };
export const BONES: Place = { file: "skeleton", scale: all(696.632612), at: [0.252327, 782.89505, 109.0215] };
/** Every part of the grown body. The number of a part is its place in this list. */
export const PARTS: readonly PartSpec[] = [
  { key: "brain", name: key("Brain"), room: 10000, share: 0 },
  { key: "spine", name: key("Spine"), room: 10000, share: 0, model: { file: "backbone", scale: all(332.65), at: [-0.694, 1132.13, 54.7] } },
  { key: "ribs", name: key("Ribs"), room: 4000, share: 3 },
  { key: "arms", name: key("Arms"), room: 2200, share: 1.6 },
  { key: "legs", name: key("Legs"), room: 3400, share: 2.6 },
  { key: "lefthand", name: key("Left hand"), room: 700, share: 1.2, model: HAND, flip: true },
  { key: "righthand", name: key("Right hand"), room: 700, share: 1.2, model: HAND },
  { key: "leftfoot", name: key("Left foot"), room: 500, share: 1, model: FOOT, flip: true },
  { key: "rightfoot", name: key("Right foot"), room: 500, share: 1, model: FOOT },
  { key: "skull", name: key("Skull"), room: 2000, share: 1.6, model: { file: "skull", scale: all(104.702439), at: [-0.666, 1528.95, 86.416] } },
  { key: "heart", name: key("Heart"), room: 1400, share: 1.4, model: { file: "heart", scale: all(68.103215), at: [21.772362, 1245.581624, 113.607419] } },
  { key: "lungs", name: key("Lungs"), room: 1800, share: 1.8, model: { file: "lungs", scale: all(110), at: [4.446, 1266, 95] } },
  { key: "liver", name: key("Liver"), room: 1400, share: 1.4, model: { file: "liver", scale: all(97.334588), at: [-10.3486, 1105.54, 122.87085] } },
  { key: "stomach", name: key("Stomach"), room: 1000, share: 1, model: { file: "stomach", scale: all(108.110893), at: [19.94985, 1099.125438, 132.296438] } },
  { key: "kidneys", name: key("Kidneys"), room: 1000, share: 1, model: { file: "kidneys", scale: all(157.750238), at: [1.4038, 955.36975, 94.65065] } },
  { key: "gut", name: key("Intestines"), room: 1600, share: 1.6, model: { file: "gut", scale: all(152.277619), at: [-4.6505, 917.2185, 104.1059] } },
  { key: "thyroid", name: key("Thyroid"), room: 600, share: 0.6, model: { file: "thyroid", scale: all(41.7), at: [0, 1390.8, 102.7] } },
  { key: "gallbladder", name: key("Gallbladder"), room: 400, share: 0.4, model: { file: "gallbladder", scale: all(45.2998), at: [-29.0307, 1083.0786, 142.5066] } },
];
export const [BRAIN, SPINE, RIBS, ARMS, LEGS, LEFT_HAND, RIGHT_HAND, LEFT_FOOT, RIGHT_FOOT, SKULL, HEART] = PARTS.keys();
/** Which part each layer of the skeleton belongs to. Both bones of the forearm are the arm's. */
export const LAYER_PART = [RIBS, SKULL, -1, ARMS, LEGS, LEFT_HAND, RIGHT_HAND, ARMS, ARMS, LEFT_FOOT, RIGHT_FOOT];
/** The outer bone of the forearm turns round the inner one, just as far as the hand. */
export const TURNS = (layer: number) => layer === 7 || layer === 8;

// ---- from millimetres to the space the body is drawn in ----

const UNIT = 334, NECK: V = [0, 1471, 66];
/** The head is drawn a touch larger than life, because the brain is what this is about. */
const HEAD = 1.08;
export const toBody = (p: V, head = false): V => {
  if (head) p = [NECK[0] + (p[0] - NECK[0]) * HEAD, NECK[1] + (p[1] - NECK[1]) * HEAD, NECK[2] + (p[2] - NECK[2]) * HEAD];
  return [p[0] / UNIT, 0.72 + (p[1] - 1471) / UNIT, (p[2] - 74.7) / UNIT];
};
export const turnBy = (m: Place, v: V): V => (m.turn ? (m.turn.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) as V) : v);
/** A point of a model, in millimetres. */
export const toReal = (m: Place, p: V): V => { const q = turnBy(m, [p[0] * m.scale[0], p[1] * m.scale[1], p[2] * m.scale[2]]); return [q[0] + m.at[0], q[1] + m.at[1], q[2] + m.at[2]]; };
/** The brain inside its skull: the middle of it and its size. */
export const BRAIN_AT = toBody([0, 1550, 79], true), BRAIN_SIZE = (0.5 * 166 * HEAD) / UNIT;

/** At rest the palms face the thighs. Turned back by this much about the forearm, they face you. */
export const REST = (82 * Math.PI) / 180;
const OUT = (6 * Math.PI) / 180;
/** A hand turns about the line from the elbow to the wrist. The arm goes with it: half as far round, and all of it a little away from the body, about the shoulder. */
export interface Twist { at: V; dir: V; by: number; shoulder: V; elbow: V; out: number }
const wrist = (a: V, b: V, by: number): Twist => { const p = toBody(a), q = toBody(b), d: V = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...d), side = Math.sign(a[0]); return { at: p, dir: [d[0] / l, d[1] / l, d[2] / l], by, shoulder: toBody([side * 172, 1322, 62]), elbow: toBody([side * 214, 1045, 64]), out: side * OUT }; };
export const TWIST: Record<number, Twist> = {
  [LEFT_HAND]: wrist([230.3727, 1031.0329, 73.088], [238.29, 809.6224, 113.4747], -REST),
  [RIGHT_HAND]: wrist([-230.6961, 1029.9354, 73.2978], [-238.1529, 809.9906, 113.657], REST),
};
export const spin = (v: V, k: V, by: number): V => {
  const c = Math.cos(by), s = Math.sin(by), d = (k[0] * v[0] + k[1] * v[1] + k[2] * v[2]) * (1 - c);
  return [v[0] * c + (k[1] * v[2] - k[2] * v[1]) * s + k[0] * d, v[1] * c + (k[2] * v[0] - k[0] * v[2]) * s + k[1] * d, v[2] * c + (k[0] * v[1] - k[1] * v[0]) * s + k[2] * d];
};
const about = (p: V, at: V, dir: V, by: number): V => { const q = spin([p[0] - at[0], p[1] - at[1], p[2] - at[2]], dir, by); return [q[0] + at[0], q[1] + at[1], q[2] + at[2]]; };
export const twisted = (p: V, t: Twist, by: number): V => about(p, t.at, t.dir, by);
/** Where a point of the hand is once it has turned this far, from 0 to 1, and the way back. */
export const opened = (p: V, t: Twist, far = 1): V => about(twisted(p, t, t.by * far), t.shoulder, [0, 0, 1], t.out * far);
export const shut = (p: V, t: Twist): V => twisted(about(p, t.shoulder, [0, 0, 1], -t.out), t, -t.by);

/** The middle of the canal in the spine, height and depth in millimetres. */
export const CANAL: readonly [number, number][] = [[1500, 66], [1471, 66], [1452, 62], [1421, 67], [1392, 69], [1362, 59], [1346, 54], [1325, 47], [1300, 54], [1275, 53], [1247, 52], [1218, 46], [1190, 34], [1164, 34], [1133, 40], [1108, 47], [964, 62], [934, 52], [900, 62], [871, 74], [840, 70]];
export const canalAt = (y: number) => { const i = Math.max(1, CANAL.findIndex((q) => q[0] <= y)), [a, b] = [CANAL[i - 1], CANAL[i]], t = Math.min(1, Math.max(0, (a[0] - y) / (a[0] - b[0]))); return a[1] + (b[1] - a[1]) * t; };
