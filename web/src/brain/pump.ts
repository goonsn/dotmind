// How a heart moves. The upper chambers squeeze first and fill the lower ones, those wring themselves out from the tip upwards,
// and what they push out runs up the great vessels as a bulge. It is one motion of the space the heart is in, so whatever is drawn there goes along.
type V = [number, number, number];

/** The middle of the ring between the upper and the lower chambers, and the way from there to the tip, in the units of the model. */
const M: V = [-0.18, -0.18, 0.05], A: V = [0.6, -0.698, 0.39];
/** The middles of the right and the left upper chamber. */
const RIGHT: V = [-0.6, -0.12, 0], LEFT: V = [0.12, 0, -0.35];
/** The vessels as bent lines: where one starts, where it ends, and how long the bulge takes to get there. */
const TUBES: [V, V, number][] = [[[-0.2, 0.15, 0.22], [-0.22, 0.72, 0.1], 0], [[-0.22, 0.72, 0.1], [-0.06, 0.84, -0.3], 0.05], [[-0.06, 0.84, -0.3], [0.03, 0.7, -0.75], 0.1], [[0.06, 0.15, 0.52], [0.1, 0.46, 0.27], 0.01], [[0.1, 0.46, 0.27], [0.1, 0.5, 0], 0.03]];

const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n)), v3 = (v: V) => `vec3(${v.map(f).join(", ")})`;
/** `pump(p, own, glow)` is where a point of the heart is now. uHeart holds the middle and the size of the model, uThump how strong it beats, how long a beat takes and how far it is. */
export const PUMP = /* glsl */ `
  uniform vec4 uHeart; uniform vec3 uThump; uniform float uHeartOf;
  float hump(float x, float a, float b, float c, float d) { return smoothstep(a, b, x) * (1. - smoothstep(c, d, x)); }
  float wring(float x) { return hump(x, .15, .34, .4, .6); }
  // Away from the line in the middle of a vessel. Where two of them meet, each has its share.
  vec4 tube(vec3 l, vec3 a, vec3 b, float late, float x) {
    vec3 d = b - a, o = l - a - d * clamp(dot(l - a, d) / dot(d, d), 0., 1.);
    float near = exp(-70. * dot(o, o)); return vec4(o * hump(x - late, .22, .36, .4, .66), 1.) * near;
  }
  vec3 pump(vec3 p, float own, out float glow) {
    glow = 0.; if (uThump.x < .001 || own < .001) return p;
    vec3 l = (p - uHeart.xyz) / uHeart.w, m = l - ${v3(M)}; float far = 1. - smoothstep(1.45, 1.8, length(l)); if (far <= 0.) return p;
    float x = uThump.z / min(1., uThump.y / .95), s = dot(m, ${v3(A)}), sn = clamp(s, 0., 1.), low = smoothstep(-.08, .2, s), up = smoothstep(.2, .5, l.y) * (1. - low), mid = (1. - low) * (1. - up);
    float k = wring(x - .045 * (1. - sn)), full = hump(x, .02, .13, .15, .26) + .75 * hump(x, .55, .68, .7, .94), a = hump(x, 0., .1, .12, .26), again = hump(x, .24, .42, .46, .7);
    // The lower chambers get narrower, turn a little further the nearer to the tip, and the ring above them comes down.
    vec3 r = m - ${v3(A)} * s; float by = -.17 * k * sn * low, c = cos(by), n = sin(by);
    vec3 d = (r * c + cross(${v3(A)}, r) * n) * (1. + (.045 * full - .085 * k) * low) - r;
    d += ${v3(A)} * (.05 * k - .018 * full) * (s > 0. ? 1. - sn : 1. - smoothstep(0., .95, -s));
    d += (l - mix(${v3(RIGHT)}, ${v3(LEFT)}, smoothstep(-.5, -.05, l.x))) * (.06 * again - .09 * a) * mid;
    vec4 t = ${TUBES.map(([a, b, late]) => `tube(l, ${v3(a)}, ${v3(b)}, ${f(late)}, x)`).join(" + ")}; d += t.xyz / (t.w + .025) * .24 * (1. - low);
    glow = far * uThump.x * (mid * a + low * hump(x - .1 * length(m), .13, .22, .24, .5) + .8 * up * hump(x - .08 * l.y, .2, .3, .33, .6));
    return p + d * uHeart.w * uThump.x * own * far;
  }`;

const step = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hump = (x: number, a: number, b: number, c: number, d: number) => step(a, b, x) * (1 - step(c, d, x));
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** The same for one point, for the pointer. */
export function pumped(p: V, heart: { x: number; y: number; z: number; w: number }, beat: { x: number; y: number; z: number }): V {
  if (beat.x < 0.001) return p;
  const l: V = [(p[0] - heart.x) / heart.w, (p[1] - heart.y) / heart.w, (p[2] - heart.z) / heart.w], far = 1 - step(1.45, 1.8, Math.hypot(...l)); if (far <= 0) return p;
  const m: V = [l[0] - M[0], l[1] - M[1], l[2] - M[2]], x = beat.z / Math.min(1, beat.y / 0.95), s = dot(m, A), sn = Math.max(0, Math.min(1, s)), low = step(-0.08, 0.2, s), up = step(0.2, 0.5, l[1]) * (1 - low), mid = (1 - low) * (1 - up);
  const k = hump(x - 0.045 * (1 - sn), 0.15, 0.34, 0.4, 0.6), full = hump(x, 0.02, 0.13, 0.15, 0.26) + 0.75 * hump(x, 0.55, 0.68, 0.7, 0.94), a = hump(x, 0, 0.1, 0.12, 0.26), again = hump(x, 0.24, 0.42, 0.46, 0.7);
  const r: V = [m[0] - A[0] * s, m[1] - A[1] * s, m[2] - A[2] * s], by = -0.17 * k * sn * low, c = Math.cos(by), n = Math.sin(by), g = 1 + (0.045 * full - 0.085 * k) * low, side = step(-0.5, -0.05, l[0]);
  const x3: V = [A[1] * r[2] - A[2] * r[1], A[2] * r[0] - A[0] * r[2], A[0] * r[1] - A[1] * r[0]], down = (0.05 * k - 0.018 * full) * (s > 0 ? 1 - sn : 1 - step(0, 0.95, -s)), out: V = [0, 0, 0];
  for (let i = 0; i < 3; i++) out[i] = (r[i] * c + x3[i] * n) * g - r[i] + A[i] * down + (l[i] - (RIGHT[i] + (LEFT[i] - RIGHT[i]) * side)) * (0.06 * again - 0.09 * a) * mid;
  const bulge: V = [0, 0, 0]; let all = 0.025;
  for (const [from, to, late] of TUBES) {
    const d: V = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], q: V = [l[0] - from[0], l[1] - from[1], l[2] - from[2]], t = Math.max(0, Math.min(1, dot(q, d) / dot(d, d))), o: V = [q[0] - d[0] * t, q[1] - d[1] * t, q[2] - d[2] * t];
    const near = Math.exp(-70 * dot(o, o)), w = hump(x - late, 0.22, 0.36, 0.4, 0.66) * near; all += near; for (let i = 0; i < 3; i++) bulge[i] += o[i] * w;
  }
  for (let i = 0; i < 3; i++) out[i] += (bulge[i] / all) * 0.24 * (1 - low);
  const w = heart.w * beat.x * far; return [p[0] + out[0] * w, p[1] + out[1] * w, p[2] + out[2] * w];
}
