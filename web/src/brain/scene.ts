import * as THREE from "three";
import { BESIDE, CLOSER, Closer, closerUni, partOf, SMALLER, TIGHT } from "./closer.ts";
import { around, between, field, HOPS, type Journey, JOURNEYS, lasts, measure, room, seeds, type Seeds, spot, type Stop, type Tissue, WIDTH } from "./tissue.ts";
import type { Part as BodyPart } from "./grown.ts";
import type { BodyName, Look } from "../../../shared/look.ts";
import { PULSING, drifting, inkOn, worn } from "../../../shared/look.ts";
import { luminance, paletteOf } from "../../../shared/palette.ts";
import { type Sight, kindOf } from "../../../shared/sight.ts";
import type { Step } from "../year.ts";
import { type BrainData, CHATS, type Folder } from "../../../shared/types.ts";
import { type Arrangement, type Ink, type Tinting, type Way, warm, arrange, strings } from "./arrange.ts";
import { charge } from "./charge.ts";
import { type Body, bodyOf, grownBody, nearest } from "./bodies.ts";
import { BRAIN, HEART, PARTS, SKULL, SPINE, toBody, toReal } from "./anatomy.ts";
import { grownNeeds, leads, type Seats, settle, stay } from "./grown.ts";
import { fetchScan, needs, ready, scanOf } from "./scans.ts";
import { gone, order as rows, pairs } from "./pour.ts";
import { type Sprout, sprout } from "./sprout.ts";
import { helped, here, make, share, tie, untie, lay, readyPlanets } from "./maker.ts";
import { bestTurn, random } from "./shape.ts";
import type { Bolts } from "./bolts.ts";
import { filled } from "./ground.ts";
import { hubs, KNOTS, rankOf, ranks, ROUND, type Streams, within } from "./streams.ts";
import { type Field, shared, tied, type Tied, type Ties, type Want } from "./work.ts";
import { PHONE } from "../device.ts";
import { PUMP, pumped } from "./pump.ts";
import { HOLDS, Limbs, STILL, brightness, zoneOf } from "./limbs.ts";
import { dayOf, days, rush } from "./pace.ts";
import { BURST, CARRIED, FUSE, OPENED } from "./burst.ts";
import { SOUNDS, sounds } from "../sounds.ts";
import { Thud } from "./thud.ts";
import { along, turned } from "./hue.ts";
import { faces, Signs } from "./signs.ts";
import { tr } from "../../../shared/lang.ts";
import { Veil } from "./veil.ts";

// The project colours travel round the colour wheel together, so they stay as far apart as they were. Greys stay grey.
const TURN = /* glsl */ `
  uniform float uTurn, uTurned, uLean;
  vec3 turned(vec3 c) {
    if (uTurned < .002) return c;
    vec3 l = mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c));
    vec3 m = pow(max(vec3(dot(l, vec3(.4122, .5363, .0515)), dot(l, vec3(.2119, .6807, .1074)), dot(l, vec3(.0883, .2817, .63))), 0.), vec3(1. / 3.));
    float L = dot(m, vec3(.21045, .79362, -.00407)), a = dot(m, vec3(1.978, -2.42859, .45059)), b = dot(m, vec3(.0259, .78277, -.80868)), C = length(vec2(a, b));
    if (C < .02) return c;
    // Yellow is only yellow when it is light, and blue may be darker.
    float h = atan(b, a), g = h + uTurn; g += .75 * sin(uLean - g); L += .09 * (cos(g - 1.75) - cos(h - 1.75)); a = C * cos(g); b = C * sin(g);
    m = vec3(L + .39634 * a + .21580 * b, L - .10556 * a - .06385 * b, L - .08948 * a - 1.29149 * b); m = m * m * m;
    l = clamp(vec3(dot(m, vec3(4.07674, -3.30771, .23097)), dot(m, vec3(-1.26844, 2.60976, -.34132)), dot(m, vec3(-.0042, -.70342, 1.70761))), 0., 1.);
    return mix(c, mix(l * 12.92, 1.055 * pow(l, vec3(1. / 2.4)) - .055, step(.0031308, l)), uTurned);
  }`;
/** The same colour family, turned round the wheel, deep and as strong as every other: no neon green, no pastel. x is how far colours may turn, y how strong they are, z is 1 for Neon: gold, teal and violet. up makes a colour lighter. */
const DEEP = /* glsl */ `
  uniform vec3 uRich;
  vec3 deep(vec3 c, float by, float up) {
    vec3 l = mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c));
    vec3 m = pow(max(vec3(dot(l, vec3(.4122, .5363, .0515)), dot(l, vec3(.2119, .6807, .1074)), dot(l, vec3(.0883, .2817, .63))), 0.), vec3(1. / 3.));
    float a = dot(m, vec3(1.978, -2.42859, .45059)), b = dot(m, vec3(.0259, .78277, -.80868)), C = length(vec2(a, b));
    if (C < .02) return c;
    float h = atan(b, a) + by * uRich.x, L; h -= .5 * uRich.x * exp(-pow(sin((h + .15) * .5) * 2.6, 2.)) * -sign(sin(h + .15)) * smoothstep(0., .25, abs(sin(h + .15))); h -= .24 * uRich.z * uRich.x * sin(3. * (h - 1.4)); L = .6 + .075 * cos(h - 1.75) + .02 * uRich.z + up * (.1 + .07 * uRich.z); C = mix(C, uRich.y, .85 * uRich.x) * (1. - .2 * max(0., cos(h - 2.5))); a = C * cos(h); b = C * sin(h);
    m = vec3(L + .39634 * a + .21580 * b, L - .10556 * a - .06385 * b, L - .08948 * a - 1.29149 * b); m = m * m * m;
    l = clamp(vec3(dot(m, vec3(4.07674, -3.30771, .23097)), dot(m, vec3(-1.26844, 2.60976, -.34132)), dot(m, vec3(-.0042, -.70342, 1.70761))), 0., 1.);
    return mix(l * 12.92, 1.055 * pow(l, vec3(1. / 2.4)) - .055, step(.0031308, l));
  }`;
// Where a dot is: on its way between two bodies, between two arrangements, or between the body and the arrangement.
const PLACE = /* glsl */ `
  attribute vec3 from, to, alt, was2, apart, tint; attribute vec3 fan; attribute vec4 kind; attribute vec3 part; attribute vec3 state;
  uniform float uTime, uGrow, uMove, uMix, uSwap, uSplit, uBreathe, uPx, uDist, uDepth, uFront, uGap, uBeat, uFan;
  uniform vec3 uPage, uInk, uPulse, uFromO; uniform float uFromS, uPlain; uniform mat3 uFromR;
  float beatAt(float d) { float x = mod(uFront - d, uGap); return exp(-x * 2.6) * smoothstep(0., .14, x); }
  vec3 place(out float k, out float mv, out float sw) {
    float turn = fract(kind.z * 7.31);
    k = smoothstep(0., 1., clamp(uMix * 1.5 - turn * .5, 0., 1.));
    mv = smoothstep(0., 1., clamp(uMove * 1.4 - turn * .4, 0., 1.));
    sw = smoothstep(0., 1., clamp(uSwap * 1.4 - turn * .4, 0., 1.));
    vec3 a = mix(uFromR * from * uFromS + uFromO, to, mv) + apart * uSplit;
    a *= 1. + .0035 * uBreathe * mix(min(uFromS, 1.), 1., mv) * sin(uTime * .9 + kind.z * 40.);
    // Dots travel on a slight arc instead of straight through each other.
    vec3 p = mix(a, mix(was2, alt + vec3(fan.xy * uFan, 0.), sw), k);
    return p + normalize(a + .001) * sin(k * 3.14159) * .22;
  }`;
/** How much of their colour the notes lose between the strands, on anything but a brain. */
const PALE = 0.4;
const VERT = /* glsl */ `
  ${TURN} ${PLACE} ${CLOSER} ${PUMP}
  uniform float uFold, uPeek, uNear, uClose, uDot, uAlt, uAltWas, uBare, uSpare, uDeep, uAway, uFly, uAlone, uThin, uFine, uPale, uPick, uMixed, uNote, uCss, uCome, uFound, uTied, uRoll; uniform bool uHalo; attribute float inner; attribute vec4 lie;
  // A dot can hold sixteen things and no more, so its shade in the fold travels with the way out of its clump.
  #define fold fan.z
  varying vec3 vCol; varying float vA, vPx;
  void main() {
    float k, mv, sw;
    vec3 p = place(k, mv, sw), tint = turned(tint), up = faced(lie.xyz, p); p = mix(mix(p, twist(p), mv), p, k); float thump; p = pump(p, (uHeartOf < -8. ? 1. : step(abs(zone - uHeartOf), .5)) * (1. - k) * (1. - sin(mv * 3.14159)), thump); p += (burst(zone, p) + flung(zone, to)) * (1. - k);
    float real = kind.x, was = kind.y;
    float born = smoothstep(0., 1., clamp((uGrow * 1.25 - kind.z) * 5., 0., 1.));
    float lit = clamp(state.x, 0., 1.), here = clamp(state.x + 1., 0., 1.), pulse = state.y, sel = state.z;
    vec4 view = modelViewMatrix * vec4(p, 1.);
    float depth = smoothstep(-uDist - .62, -uDist + .5, view.z);
    float beat = max(beatAt(kind.w) * uBeat * (1. - k), thump * .38);
    // The outline is what makes the shape clear, so none of its dots gets too small or too pale.
    float rim = step(1.5, fold) * uFold * real * (1. - k);
    float body = uDot * mix(mix(.15, .25, uBare) * uSpare, mix(.2, .35, lit) * mix(part.x, max(part.x, 1.), rim), real) * mix(was, 1., mv) * here * mix(1., .46, inner * uThin * (1. - uPeek) * (1. - state.z)) * mix(1., uNote, uMixed * real) * mix(1., mix(.62, 1.32, fold) * mix(.72, 1.28, depth), uFold * real);
    body *= 1. + .5 * uPick * uFine * lit * real;
    float laid = real * part.x * mix(uAltWas * part.z, uAlt * part.y, sw);
    float size = mix(body * 1.25 * uNear, laid * min(uClose, .85), k) * (1. + pulse * .9 + sel * 1.4 + beat * .5) * (1. + .8 * uAlone * lit * real * (1. - sel));
    // Those that have reached a cell still far too small for all of them wait inside it.
    float held = uCome > 0. ? mv : 1. - mv, few = uCome * uCome * 1.2, waits = mix(1., smoothstep(kind.z - .12, kind.z, few), held); size *= waits;
    // With a note open, what has nothing to do with it goes into the page.
    float gone = uAlone * (1. - lit * real);
    vec3 dim = mix(uPage, tint, .24);
    vec3 rest = mix(mix(uPage, uInk, mix(.2, .85, uBare)), tint, .12 * (1. - uBare));
    vec3 col = mix(rest, mix(dim, tint, lit), real);
    // Between strands full of colour the notes themselves are fine and pale. Close up they show their own colour.
    float pale = min(uPale, zone > .5 ? ${PALE} : 1.) * (1. - uPick) * uThin * real * (1. - k) * (1. - uPeek) * (1. - uFly); float star = step(.86, fract(sin(dot(to, vec3(12.99, 78.23, 37.72))) * 43758.5)); size *= 1. - pale * mix(mix(.5, .3, star), .42, rim); col = mix(col, mix(uPage, uInk, max(mix(mix(.2, .4, star), mix(.36, .92, star), depth), .7 * rim)), .9 * pale * lit);
    col = mix(col, uPulse, beat * .85);
    col = mix(col, mix(tint, uInk, .55), clamp(pulse + sel, 0., 1.));
    col = mix(col, uInk, uPlain * k * real * lit);
    col = mix(col, uPage, (1. - depth) * mix(mix(.45, .74, uFold * (1. - k)) * uDepth * (1. - k + k * uDeep) * mix(1., .4, step(1.5, fold) * uFold * (1. - k)), .86, uFly));
    // On a real shape a dot lies in light or in shadow, like the skin under it.
    if (lie.w > 0.) {
      vec3 out3 = normalize(normalMatrix * up); float to = dot(out3, normalize(-view.xyz));
      float shine = clamp(1.4 * lie.w * (.09 + 1.25 * pow(max(dot(out3, vec3(-.62, .62, .48)), 0.), 1.8) + .34 * max(dot(out3, vec3(.45, -.4, .8)), 0.) + .42 * pow(1. - clamp(to, 0., 1.), 3.)), .06, 1.) * smoothstep(-.1, .25, to);
      col = mix(col, uPage, (1. - shine) * (1. - k) * (1. - clamp(sel + pulse, 0., 1.)));
    }
    // What a search found keeps its whole colour, wherever it lies.
    float found = uFound * smoothstep(.5, 1., lit) * real * (1. - k); col = mix(col, tint, found);
    // What is still to come is a faint speck where it will be.
    col = mix(mix(uPage, uInk, .42), col, here);
    vCol = mix(col, uPage, gone);
    vA = (pulse * 2. + sel * 1.6 + beat * .5 * real) * (1. - gone);
    gl_Position = projectionMatrix * view;
    // Two that are joined stand clear: no light around them, and nothing in front.
    if (uTied * sel > .3) { vA = 0.; gl_Position.z = -.99 * gl_Position.w; }
    // With one part open the others are gone.
    float away = fled(to) * (1. - mine()) * (1. - k); size *= 1. - away; vCol = mix(vCol, uPage, away); vA *= 1. - away;
    gl_PointSize = size * born * uPx / -view.z * (uHalo ? 5.2 : 1.);
    if (!uHalo) gl_PointSize = max(gl_PointSize, mix(mix(1.9, 4.2 * step(.0001, body), here), 2.2 * step(.0001, laid), k) * real * born * waits);
    // The nearest ones never cover what is behind them.
    if (!uHalo) gl_PointSize = min(gl_PointSize, mix(uPx * uDot * mix(1.15, 9., uFly), mix(9999., uPx * uAlt * 5., uFly), k));
    // Mixed ones stay fine when you come close, so the connections between them can be seen.
    if (!uHalo) { float most = 4.6 * uCss * (1. + 1.4 * sel + uRoll * lit); gl_PointSize = mix(gl_PointSize, min(gl_PointSize, most) + max(0., gl_PointSize - most) * .2, uMixed * real * (1. - k) * (1. - uFly)); }
    if (!uHalo) gl_PointSize = max(gl_PointSize, uCss * max(4.4 * found, 14. * uTied * sel) * born);
    vPx = gl_PointSize;
    if (born <= 0. || waits < .02 || max(gone, away) > .97 || (size <= 0. && (real < .5 || k > .02)) || uAway * real * state.x > .5 || (uHalo && vA < .02)) gl_Position = vec4(2., 2., 2., 1.);
  }`;
const CORE = /* glsl */ `
  varying vec3 vCol; varying float vPx; uniform int uForm;
  void main() {
    vec2 q = abs(gl_PointCoord - .5) * 2.;
    float r = uForm == 1 ? max(q.x, q.y) * 1.12 : uForm == 2 ? q.x + q.y : length(q);
    float w = 2. / max(vPx, 1.);
    float a = 1. - smoothstep(max(.3, 1. - w * 1.5), 1., r);
    if (uForm == 3) a *= smoothstep(.62 - w, .62 + w * .5, r);
    if (a < .02) discard;
    gl_FragColor = vec4(vCol, a);
  }`;
const HALO = /* glsl */ `
  varying vec3 vCol; varying float vA; uniform float uGlow, uLight;
  void main() {
    float g = max(0., 1. - length(gl_PointCoord - .5) * 2.);
    // Light around a dot on a white page is only a smudge, so hardly any of it is left there.
    g = g * g * g * vA * uGlow * (1. - .88 * uLight);
    gl_FragColor = vec4(vCol * g, g * uLight);
  }`;
// Nerves are ribbons that always face the eye. A beat runs along them from where they start.
const NERVE = /* glsl */ `
  attribute vec3 a, b; attribute vec4 m;
  uniform float uPx, uWide, uFront, uGap, uTail, uDist, uDepth, uThick;
  varying float vV, vD, vHalf, vFar, vSeed, vMin;
  void main() {
    vec4 va = modelViewMatrix * vec4(a, 1.), vb = modelViewMatrix * vec4(b, 1.);
    vec2 d = vb.xy / -vb.z - va.xy / -va.z;
    d = length(d) > 1e-7 ? normalize(d) : vec2(1., 0.);
    vec4 p = mix(va, vb, position.x);
    float px = -p.z / uPx;
    vHalf = max(mix(m.z, m.w, position.x) * .5 * uWide, px * uThick);
    vMin = px;
    p.xy += vec2(-d.y, d.x) * position.y * vHalf;
    vV = position.y; vD = mix(m.x, m.y, position.x); vSeed = m.z * 91.7;
    vFar = 1. - smoothstep(-uDist - .62, -uDist + .5, p.z);
    gl_Position = projectionMatrix * p;
  }`;
const NERVE_FILL = /* glsl */ `
  varying float vV, vD, vHalf, vFar, vSeed, vMin;
  uniform float uFront, uGap, uFaint, uShow, uDepth, uBeatOn; uniform vec3 uNerve, uPulse;
  void main() {
    float x = mod(uFront - vD, uGap);
    float beat = exp(-x * 2.6) * smoothstep(0., .14, x) * uBeatOn;
    float a = 1. - smoothstep(.45, 1., abs(vV));
    a *= mix(uFaint, 1., beat) * (1. - vFar * .5 * uDepth) * uShow;
    if (a < .004) discard;
    gl_FragColor = vec4(mix(uNerve, uPulse, beat), a);
  }`;
// Specks of nerve. Faint at rest, white as the beat passes, then slowly faint again.
const DUST = /* glsl */ `
  ${TURN} ${CLOSER} ${PUMP}
  uniform float uSelf, uPour, uDye, uEbb, uSome, uKin, uLess; uniform vec3 uFromO; uniform float uFromS; uniform mat3 uFromR;
  attribute vec3 speck, face, own, wasAt, wasFace, wasOwn; attribute float kind; attribute vec2 seed; uniform float uOwn, uHush, uTied, uPx, uWide, uFront, uGap, uFaint, uShow, uDist, uDepth, uBeatOn, uSpeck, uStir; uniform vec3 uNerve, uPulse;
  varying vec3 vCol; varying float vA;
  void main() {
    // Coming from another shape, a speck starts where a dot of that one was and swings out a little on its way.
    float turn = fract(speck.y * 91.7 + speck.z * 37.3), mv = uSelf > .5 ? 1. : smoothstep(0., 1., clamp(uPour * 1.4 - turn * .4, 0., 1.));
    vec3 at = position, face = face, own = own; if (uDye < 1. && uSelf < .5) own = mix(wasOwn, own, uDye);
    if (mv < 1.) { at = mix(wasAt, at, mv); at += (normalize(at + .001) * .1 + .07 * sin(vec3(5.1, 6.3, 4.7) * at.yzx + turn * 1.5)) * sin(mv * 3.14159); face = mix(wasFace, face, mv); own = mix(wasOwn, own, mv); }
    // One cell of the network grows into the nerve cell: its specks move apart, and more and more come out of each.
    float bud = 1., far = uKin >= 0. ? smoothstep(0., 1., clamp(uKin * 1.3 - turn * .16 - .07, 0., 1.)) : 1.;
    if (uKin >= 0.) { vec3 old = uFromR * wasAt * uFromS + uFromO; at = mix(old, position, far); at += sin(vec3(3.1, 4.3, 3.7) * position.yzx + turn * 2.) * .035 * sin(far * 3.14159); face = mix(uFromR * wasFace, face, far); own = mix(wasOwn, own, far); bud = mix(seed.x, 1., smoothstep(.08 + .5 * turn, .3 + .6 * turn, uKin)); }
    float thump; at = pump(at, (uHeartOf < -8. ? 1. : max(step(abs(zone - uHeartOf), .5), step(.5, uSelf) * step(abs(uPart - uHeartOf), .5))) * mv, thump);
    float part = mine(); vec4 view = modelViewMatrix * vec4(twist(at) + burst(zone, at) + flung(zone, position), 1.); face = faced(face, at); vec3 speck = vec3(speck.xy, mix(uKin >= 0. ? seed.y : speck.z, speck.z, far) * mix(1., uLift, part * uPartOn));
    float x = mod(uFront - speck.x, uGap);
    // The signal runs through the cord. The bones round it only catch a little of its light.
    float bone = step(1.5, kind) * step(abs(mix(zone, uPart, step(.5, uSelf)) - 1.), .5);
    float beat = max(exp(-x * 2.6) * smoothstep(0., .14, x) * uBeatOn * mix(1., .1, bone), thump * .38);
    float depth = smoothstep(-uDist - .62, -uDist + .5, view.z);
    float lit = step(1.5, kind), rest = min(1., uFaint * (.4 + 1.5 * speck.z * speck.z));
    // A speck where notes are has the colour of their project, and dims when only some of the notes are lit.
    float mine = (kind - lit * 2.) * uOwn;
    vCol = mix(mix(uNerve, turned(own), mine), uPulse, beat);
    rest *= mix(1., mix(.3, 1., max(uHush, 0.)), mine);
    vec3 out3 = dot(face, face) > .1 ? normalize(normalMatrix * face) : vec3(0.);
    float to = dot(out3, normalize(-view.xyz));
    // A lamp from the upper left, a weak one from the lower right and a thin edge of light all round give a real shape its depth.
    if (lit > .5) rest = (1. - exp(-uFaint * 7. * speck.z * (.09 + 1.25 * pow(max(dot(out3, vec3(-.62, .62, .48)), 0.), 1.8) + .34 * max(dot(out3, vec3(.45, -.4, .8)), 0.) + .42 * pow(1. - clamp(to, 0., 1.), 3.)))) * mix(1., mix(.3, 1., max(uHush, 0.)), mine);
    else if (dot(face, face) > .1) rest = min(1., rest * 1.7);
    // Specks on a surface fade as they turn away, so you never see through a solid shape.
    float turned = dot(face, face) > .1 ? smoothstep(-.08, .32, to) : 1.;
    vA = mix(rest, min(1., .55 + .6 * speck.z), beat) * uShow * turned * mix(1., .45 + .55 * depth, uDepth);
    // Taken apart, an organ is seen on its own instead of against the others, and a larger one needs larger specks.
    int k = int(max(zone, 0.) + .5); float alone = step(9.5, zone) * min(1., length(uApart[k].xyz)); vA = 1. - pow(1. - min(vA, .999), 1. + 1.3 * alone);
    gl_Position = projectionMatrix * view;
    // The part under the pointer lights up. Of an open part its own fine picture takes over.
    float hot = step(abs(zone - uHotPart), .5); vA = min(1., vA * (1. + 1.1 * hot)); vCol = mix(vCol, vec3(1.) * dot(uNerve, vec3(.333)), .35 * hot);
    vA *= uSelf > .5 ? uDetail : mix(1. - fled(at), 1. - uDetail, part);
    // The cell that opens is drawn by what it turns into.
    vA *= bud * (1. - uLess * step(abs(zone + 3.), .5));
    // A small one is drawn with fewer specks, as many as it has room for.
    vA *= 1. - smoothstep(uSome, uSome * 1.3, turn);
    gl_PointSize = max(2., speck.y * .0082 * uWide * (1. + beat * .55) * uPx / -view.z * uSpeck) * (1. + .28 * uStir);
    vA = min(1., vA * (1. + .2 * uStir)) * (1. - uEbb * smoothstep(.45, 1., mv)) * (1. - .7 * uTied);
  }`;
/** What hides the far side of a shape is never seen itself, but it has to beat along, or it would cover what moves inwards. */
export const INSIDE = { vertexShader: `${PUMP}${CLOSER}\n  attribute float beats;\n  void main() { float glow; vec3 p = twist(pump(position, beats, glow)); gl_Position = projectionMatrix * modelViewMatrix * vec4(p + burst(zone, p), 1.); }`, fragmentShader: `void main() { gl_FragColor = vec4(0.); }`, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 4 };
const DUST_FILL = /* glsl */ `
  varying vec3 vCol; varying float vA; uniform float uStill;
  void main() { float r = length(gl_PointCoord - .5) * 2., a = (1. - smoothstep(mix(.55, max(.55, 1. - 1.4 * fwidth(r)), uStill), 1., r)) * vA; if (a < .004) discard; gl_FragColor = vec4(vCol, a); }`;
/** Copies of a cell all round you. Each gets more specks as it grows, so there are always about as many. */
const TISSUE = /* glsl */ `
  ${TURN}
  attribute vec3 face, hue, lies, how, tint; attribute float rank, glow; uniform mat3 uSheet; uniform float uFew, uZoom, uMid, uShow, uOpen, uSpread, uPx, uWide, uDist, uSpeck, uFaint, uOwn; uniform vec3 uNerve;
  varying vec3 vCol; varying float vA;
  void main() {
    // Each lies turned its own way within the sheet and tipped a little out of it.
    float ca = cos(how.x), sa = sin(how.x), ct = cos(how.y), st = sin(how.y); mat3 own = uSheet * mat3(ca, sa * ct, sa * st, -sa, ca * ct, ca * st, 0., -st, ct) * transpose(uSheet);
    vec3 face = own * face;
    // Each lies where a speck of the organ was. A deep fold may not come closer to the eye than the window is, and at the end the others make way.
    vec4 view = modelViewMatrix * vec4(uSheet * lies * uSpread, 1.); view.z = 1.6 * tanh((view.z + uDist) / 1.6) - uDist; view.xyz += mat3(modelViewMatrix) * (own * position); float far = max(.05, -view.z), large = uZoom * uDist / far;
    vec3 out3 = normalize(normalMatrix * face); float to = dot(out3, normalize(-view.xyz));
    float lit = .09 + 1.25 * pow(max(dot(out3, vec3(-.62, .62, .48)), 0.), 1.8) + .34 * max(dot(out3, vec3(.45, -.4, .8)), 0.) + .42 * pow(1. - clamp(to, 0., 1.), 3.);
    // A cell smaller than a few specks has no side in the shade.
    float body = smoothstep(.02, .09, large); lit = mix(.62, lit, body);
    vA = (1. - exp(-uFaint * 6. * lit)) * mix(1., smoothstep(-.08, .32, to), body) * (1. - smoothstep(uFew * .8, uFew * 1.25, rank + how.z * .999)) * (gl_InstanceID == 0 ? uMid : 1.);
    vA *= uShow * mix(glow, 1., uOpen) * smoothstep(.25, 1.6, far) * (1. - .75 * smoothstep(uDist + .4, uDist + 3.4, far));
    // From afar a cell is one speck, of the colour of one of its entries.
    vCol = mix(uNerve, turned(mix(tint, hue, smoothstep(.03, .5, large))), .82 * uOwn);
    gl_Position = projectionMatrix * view; gl_PointSize = clamp(.0068 * uWide * uPx / far * uSpeck, 2., 9.);
    if (vA < .004) gl_Position = vec4(2., 2., 2., 1.);
  }`;
/** Every connection, drawn as a fine jagged bolt. Each is as dim as the dimmer of the two dots it joins. Their shape holds still: only a strike runs along them. */
const STRING = /* glsl */ `
  ${TURN} ${PUMP} ${CARRIED}
  attribute vec4 fibre; attribute float force;
  uniform sampler2D uState, uTint; uniform float uDist, uDepth, uFly, uReach;
  varying float vA; varying vec3 vC;
  vec3 hue(float i) { int o = int(i + .5); return turned(texelFetch(uTint, ivec2(o & 1023, o >> 10), 0).rgb); }
  float home(float i) { int o = int(i + .5); return texelFetch(uTint, ivec2(o & 1023, o >> 10), 0).a; }
  float lit(float i) { int o = int(i + .5); return texelFetch(uState, ivec2(o & 1023, o >> 10), 0).r; }
  void main() {
    float glow; vec4 view = modelViewMatrix * vec4(pump(position, 1., glow) + borne(home(fibre.x), home(fibre.y), fibre.z, position), 1.);
    // In flight what counts is how far off a line is, so looking round doesn't change it.
    float depth = smoothstep(-uDist - .62, -uDist + .5, mix(view.z, -length(view.xyz), uFly)), on = min(lit(fibre.x), lit(fibre.y));
    // From afar only some of them are drawn. The others come in with the zoom.
    float here = smoothstep(fibre.w - .05, fibre.w, uReach);
    // Each end has the colour of its own project, and between two projects one runs into the other.
    vC = mix(hue(fibre.x), hue(fibre.y), smoothstep(.2, .8, fibre.z));
    vA = smoothstep(.2, 1., on) * here * force * mix(mix(1., .25 + .75 * depth, min(1., uDepth)) * (1. - .3 * sin(fibre.z * 3.14159)), depth * depth, uFly);
    // Drawn just behind their dots, so an end never shows on top of one.
    gl_Position = projectionMatrix * view;
    // Right at the eye that sum breaks down and would tear the line, so it fades out there.
    vec4 back = projectionMatrix * (view - vec4(0., 0., .035 * smoothstep(.04, .3, -view.z), 0.));
    if (view.z < -.04) gl_Position.z = back.z / back.w * gl_Position.w;
  }`;

/** Every connection as a fine strand. Thicker close by and at its ends, thinner far off and in the middle. */
const FIBRE = /* glsl */ `
  ${TURN} ${PUMP} ${CARRIED}
  attribute vec3 a, b; attribute vec4 fibre; attribute vec2 run;
  uniform sampler2D uState, uTint; uniform float uDist, uDepth, uFly, uReach, uPx, uThick;
  varying float vA, vV, vHalf; varying vec3 vC;
  vec3 hue(float i) { int o = int(i + .5); return turned(texelFetch(uTint, ivec2(o & 1023, o >> 10), 0).rgb); }
  float home(float i) { int o = int(i + .5); return texelFetch(uTint, ivec2(o & 1023, o >> 10), 0).a; }
  float lit(float i) { int o = int(i + .5); return texelFetch(uState, ivec2(o & 1023, o >> 10), 0).r; }
  void main() {
    float here = smoothstep(fibre.z - .05, fibre.z, uReach), on = min(lit(fibre.x), lit(fibre.y)), s = mix(run.x, run.y, position.x), glow;
    float part = home(fibre.x), other = home(fibre.y); vec4 va = modelViewMatrix * vec4(pump(a, 1., glow) + borne(part, other, run.x, a), 1.), vb = modelViewMatrix * vec4(pump(b, 1., glow) + borne(part, other, run.y, b), 1.);
    if (here < .01 || on < .21 || max(va.z, vb.z) > -.02) { gl_Position = vec4(2., 2., 2., 1.); return; }
    vec2 d = vb.xy / -vb.z - va.xy / -va.z; d = length(d) > 1e-7 ? normalize(d) : vec2(1., 0.);
    vec4 p = mix(va, vb, position.x);
    float depth = smoothstep(-uDist - .62, -uDist + .5, mix(p.z, -length(p.xyz), uFly)), end = pow(abs(s * 2. - 1.), 4.);
    float wide = mix(.34, .62, depth) * (1. + .55 * end) * uThick;
    // Thinner than a pixel is drawn as a fainter pixel, so a fine strand never breaks up into steps.
    vA = smoothstep(.2, 1., on) * here * min(1., wide * 2.) * mix(mix(1., .2 + .8 * depth, min(1., uDepth)) * mix(.62, 1., end), depth * depth, uFly);
    vHalf = max(.5, wide); vV = position.y * (vHalf + 1.); vC = mix(hue(fibre.x), hue(fibre.y), smoothstep(.15, .85, s));
    p.xy += vec2(-d.y, d.x) * vV * -p.z / uPx;
    gl_Position = projectionMatrix * p;
    vec4 back = projectionMatrix * (p - vec4(0., 0., .035 * smoothstep(.04, .3, -p.z), 0.));
    gl_Position.z = back.z / back.w * gl_Position.w;
  }`;
const FIBRE_FILL = /* glsl */ `
  varying float vA, vV, vHalf; varying vec3 vC; uniform float uOn;
  void main() {
    float a = clamp(vHalf - abs(vV) + .5, 0., 1.) * min(1., vA * uOn);
    if (a < .003) discard;
    gl_FragColor = vec4(vC, a);
  }`;
/** Lets most spots trade places, so the projects run into each other and only lean towards a part of their own. Where every organ has its project, fewer do. */
function mingled(own: Int16Array, zone?: Uint8Array, living = false) {
  const out = own.slice(), rnd = random(77);
  for (const z of zone ? new Set(zone) : [0]) {
    const go: number[] = [], many = !z ? 0.72 : !living || z === SPINE || z === SKULL ? 0.88 : z > SKULL ? 0.6 : 0.7;
    for (let i = 0; i < out.length; i++) if ((!zone || zone[i] === z) && rnd() < many) go.push(i);
    for (let k = go.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)), a = go[k], b = go[j], v = out[a]; out[a] = out[b]; out[b] = v; }
  }
  return out;
}
/** Rows of fine dots from entry to entry with now and then one on its way, and the signals in the stem. */
const STREAM = /* glsl */ `
  ${TURN} ${DEEP} ${PUMP} ${CARRIED}
  attribute float seed; attribute float tone; attribute vec2 ends, pass;
  uniform sampler2D uState, uTint; uniform highp sampler2D uWays; uniform float uHead, uFine, uPale, uPick, uFlow, uFew, uDist, uDepth, uFly, uPx, uThick, uOn, uCalm, uPeek, uPart, uPartOn, uTop; uniform vec3 uInk, uPage;
  varying vec3 vC; varying float vA, vPx, vCore, vGlow, vSoft;
  vec3 hue(float i) { int o = int(i + .5); return turned(texelFetch(uTint, ivec2(o & 1023, o >> 10), 0).rgb); }
  float home(float i) { int o = int(i + .5); return texelFetch(uTint, ivec2(o & 1023, o >> 10), 0).a; }
  float lit(float i) { int o = int(i + .5); return texelFetch(uState, ivec2(o & 1023, o >> 10), 0).r; }
  vec4 knot(int k) { int o = int(position.x + .5) * ${KNOTS} + clamp(k, 0, ${KNOTS - 1}); return texelFetch(uWays, ivec2(o & 1023, o >> 10), 0); }
  float odd(float n) { return fract(sin(seed * 917.3 + n * 78.233) * 43758.5453); }
  void main() {
    // How far the signal's own time has run: it is on its way up to pass.y, and then the tunnel rests.
    float fan = step(tone, -.5), turn = fract(pass.x + uFlow * position.z), every = ${ROUND.toFixed(1)} / max(1., position.z), stem = step(.5, tone) * step(tone, 2.7), head = step(1.5, tone);
    float s = mix(position.y, min(1., turn / max(.0001, pass.y)), head), on = min(lit(ends.x), lit(ends.y));
    float x = s * ${(KNOTS - 1).toFixed(1)}, f = fract(x); int k = int(x);
    vec4 a = knot(k - 1), b = knot(k), c = knot(k + 1), d = knot(k + 2);
    vec3 p = .5 * (2. * b.xyz + (c.xyz - a.xyz) * f + (2. * a.xyz - 5. * b.xyz + 4. * c.xyz - d.xyz) * f * f + (3. * b.xyz - a.xyz - 3. * c.xyz + d.xyz) * f * f * f);
    // Everyone keeps a little to one side, so dots with the same way never line up.
    p += (vec3(odd(1.), odd(2.), odd(3.)) - .5) * mix(.0016, 0., stem) * sin(s * 3.14159) * (1. - .7 * fan);
    // Most of what fills the stem is loose grey grain, as wide as the stem is there. The signals still shoot through it.
    float grain = stem * (1. - head) * uPale * step(odd(7.), .84); p += (vec3(odd(8.), odd(9.), odd(10.)) - .5) * vec3(.075, .06, .075) * min(1., b.w * 8.) * grain;
    float glow; vec4 view = modelViewMatrix * vec4(pump(p, 1., glow) + borne(mix(home(ends.x), ${SPINE + 1}. / 255., stem), mix(home(ends.y), ${SPINE + 1}. / 255., stem), s, p), 1.);
    float depth = smoothstep(-uDist - .62, -uDist + .5, mix(view.z, -length(view.xyz), uFly));
    // It comes up slowly, goes again and comes back, each in its own time.
    float wave = .5 + .5 * sin(6.28318 * (uFlow * floor(mix(.13, .42, odd(4.)) * ${ROUND.toFixed(1)}) + odd(5.))), seen = mix(smoothstep(.12, .8, wave), .75, uCalm);
    vA = smoothstep(.2, 1., on) * smoothstep(0., mix(.1, .03, fan), s) * smoothstep(1., mix(mix(.88, .95, stem), .98, fan), s) * mix(mix(1., .3 + .7 * depth, min(1., uDepth)), depth, uFly) * uOn;
    // What a signal leaves behind stays where it was, bright at first and then slowly going out.
    float ago = fract(turn - position.y * pass.y) * every, after = step(.5, position.z) * (1. - head) * mix(exp(-ago * .8), .62 * exp(-ago * 5.) + .38 * exp(-ago * 1.15), stem) * smoothstep(1., .8, ago / every); after *= 1. - grain;
    // Mixed colours keep their strength instead of going grey halfway.
    vec3 u = hue(ends.x), v = hue(ends.y), m = mix(u, v, smoothstep(.3, .7, s));
    vec3 G = vec3(.3, .59, .11); float g = dot(m, G), have = length(m - g), want = mix(length(u - dot(u, G)), length(v - dot(v, G)), smoothstep(.3, .7, s));
    m = clamp(g + (m - g) * min(2., want / max(have, .001)), 0., 1.);
    vC = mix(mix(m, uInk, .35 * head), mix(uPage, uInk, max(.62, max(head, exp(-ago * 7.)) * .92)), stem * step(fract(tone), .1));
    // Strands that run beside each other have nearly the same colour, and it changes slowly across the brain. Mixed dot by dot, all colours together look grey.
    float brainy = uFine * (1. - stem), along = s * distance(knot(0).xyz, knot(${KNOTS - 1}).xyz), spark = exp(-along * 6.5) * mix(.4, 1., fan) * brainy * (1. - head); vec3 far = mix(p, knot(${KNOTS - 1}).xyz, .6 * fan);
    float go = 1.9 * sin(dot(far, vec3(1.7, 2.3, 1.4)) + ends.x * mix(.37, .16, uRich.z) * fan) + .6 * sin(dot(p, vec3(-3.3, 1.9, 2.6)) + 1.3); vC = mix(vC, deep(vC, go, spark * uInk.g), brainy);
    // A connection starts in a lighter shade and falls back to its own colour along the way.
    vC = mix(vC, vec3(1.), .5 * spark * uInk.g);
    // Deep colours on the dark, only bright near the point where they meet.
    float close = exp(-s * 5.) * fan;
    float px = uThick / .6, big = mix(mix(.72, .9, odd(6.)), mix(.8, 1.35, odd(6.) * odd(6.)) * (.75 + .25 * seen), stem), near = uPx / max(.02, -view.z);
    vCore = big * clamp(.0044 * near, 1.35 * px * mix(.8, 1.12, depth), 2.7 * px);
    vCore = mix(vCore, clamp(.0088 * near, 2.6 * px, 5.4 * px) * mix(.8, 1.15, odd(6.)) * mix(.8, 1.08, depth), fan);
    vCore = mix(vCore, clamp(.0072 * near, 2.1 * px, 4.4 * px) * mix(.8, 1.15, odd(6.)), brainy * (1. - fan) * (1. - head)); vSoft = brainy * (1. - head) * .85;
    // The tunnel itself is thinner than anything in it and hardly there.
    vCore *= mix(.85, 1.45, max(after * .5, head));
    vCore = mix(vCore, clamp(.0026 * near, .8 * px, 1.7 * px) * (1. + .5 * after), stem);
    vCore = mix(vCore, clamp(.0072 * near, 2. * px, 4.6 * px), head * stem);
    vGlow = vA * stem * max(.06 * after, .14 * head * step(turn, pass.y));
    // Of the connections in the brain only some show, and those far behind hardly do. Otherwise they bury the notes.
    float mine = fract(sin(position.x * 12.9898) * 43758.5453), few = smoothstep(uFew, uFew - .06, mine * mix(1., .72, fan)) * mix(mix(.14, 1.2, depth * depth) * mix(1., .6, uFine), mix(.26, 1.22, depth), fan);
    // Once you picked something out, all of its strands show.
    few = mix(few, 1.7, fan * uPick);
    vA *= mix(mix(few, 1., head), 1., stem) * mix(1., mix(.5, mix(.44, 1.45, close), fan), brainy * (1. - head));
    vA *= mix(mix(.6 + .25 * seen + .7 * after, step(turn, pass.y) * 1.5, head), mix(.1 + .4 * after, step(turn, pass.y) * .95, head) * (1. - .45 * uPale * (1. - grain)), stem);
    vA *= mix(1., step(odd(12.), .5) * (.9 + 3.6 * odd(11.) * odd(11.)), grain); vCore *= 1. + .55 * grain;
    // The brain of a whole body, opened: its connections come forward with it.
    float open = uPartOn * step(abs(uPart), .5) * (1. - stem); vCore *= 1. - .25 * open; vA *= 1. + 1.1 * open;
    float under = uPartOn * step(abs(uPart), .5) * stem * uHead * step(home(ends.x), 1.5 / 255.); vCore *= 1. + .6 * under; vA *= 1. + 1.6 * under;
    // What leads out of an opened part would hang in the air.
    vA *= 1. - uPartOn * smoothstep(uTop - .05, uTop, p.y);
    // Close up the trunk is left alone, so its own dots can be seen.
    vA *= 1. - stem * uPeek; vGlow *= 1. - uPeek;
    vA *= 1. + .7 * spark;
    vPx = (vCore + 1.) * mix(1., mix(1. + 2.6 * smoothstep(.02, .2, after), 3.4, head), stem);
    gl_PointSize = vPx;
    gl_Position = projectionMatrix * view;
    if (vA < .01 || view.z > -.03) gl_Position = vec4(2., 2., 2., 1.);
  }`;
/** Dots, and round a signal and what it leaves behind a soft shine. */
const SIGNAL_FILL = /* glsl */ `
  varying vec3 vC; varying float vA, vPx, vCore, vGlow, vSoft; uniform float uStill;
  void main() {
    // On paper a dot has an edge.
    float r = length(gl_PointCoord - .5) * vPx, q = r / vPx, s = vSoft * uStill;
    float a = max(mix(clamp(vCore * .5 * (1. - .4 * s) + .5 - r, 0., 1.), 1. - smoothstep(.12, 1., r / (vCore * .5 + .5)), vSoft - s) * min(1., vA), vGlow * max(0., exp(-q * q * 18.) - .011));
    if (a < .004) discard;
    gl_FragColor = vec4(vC, a);
  }`;
/** What one entry is connected to: strong where it leaves the entry, finer towards the other end. */
const TIE = /* glsl */ `
  ${TURN} ${PUMP}
  attribute vec3 a, b, dye, dyed; attribute vec2 run; uniform float uPx, uThick; varying float vV, vHalf, vS; varying vec3 vC;
  void main() {
    float glow; vec4 va = modelViewMatrix * vec4(pump(a, 1., glow), 1.), vb = modelViewMatrix * vec4(pump(b, 1., glow), 1.);
    if (max(va.z, vb.z) > -.02) { gl_Position = vec4(2., 2., 2., 1.); return; }
    vec2 d = vb.xy / -vb.z - va.xy / -va.z; d = length(d) > 1e-7 ? normalize(d) : vec2(1., 0.);
    vec4 p = mix(va, vb, position.x);
    vS = mix(run.x, run.y, position.x); vC = turned(mix(dye, dyed, position.x));
    vHalf = max(.5, mix(1.05, .55, smoothstep(0., .9, vS)) * uThick); vV = position.y * (vHalf + 1.);
    p.xy += vec2(-d.y, d.x) * vV * -p.z / uPx;
    gl_Position = projectionMatrix * p;
  }`;
const TIE_FILL = /* glsl */ `
  varying float vV, vHalf, vS; varying vec3 vC; uniform float uOn; uniform vec3 uInk;
  void main() {
    float a = clamp(vHalf - abs(vV) + .5, 0., 1.) * smoothstep(0., .04, uOn - vS);
    if (a < .004) discard;
    // The end still on its way is bright, so you see where it is going.
    gl_FragColor = vec4(mix(vC, uInk, .75 * smoothstep(.22, 0., uOn - vS) * step(uOn, 1.)), a * .92);
  }`;
/** A box from one end of a short piece to the other, as wide as its shader says. */
/** When the pointer, the wheel or a key was last used. */
let touched = 0; for (const n of ["pointermove", "pointerdown", "wheel", "keydown"]) addEventListener(n, () => { touched = performance.now(); }, { passive: true, capture: true });
const boxes = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 0; return g; };

// The fine grain that fills an arrangement. Every speck belongs to an entry: it swells out of it, and dims with it.
const SAND = /* glsl */ `
  attribute vec3 seat, face, hue; attribute vec2 seed; attribute float owner;
  uniform sampler2D uState; uniform float uOn, uOut, uPx, uDist, uDepth, uDeep, uClose, uSift, uGrain, uHush, uStir, uFly; uniform vec3 uPage, uInk;
  varying vec3 vCol;
  void main() {
    int o = int(owner + .5);
    float lit = owner < 0. ? uHush : texelFetch(uState, ivec2(o & 1023, o >> 10), 0).r;
    vec4 view = modelViewMatrix * vec4(mix(seat, position, uOut), 1.);
    float near = mix(1., clamp((view.z + uDist + .75) / 1.35, 0., 1.), min(1., uDepth) * uDeep);
    vec3 n = normalMatrix * face; float m = dot(n, n);
    // A face one long is the skin of a solid. Two long is a ribbon, seen from both sides.
    // A bit longer than one is a planet, whose far side can not be seen at all. In between is a ball in softer light.
    float turned = m < .1 ? 1. : m > 1.15 && m < 1.35 ? smoothstep(.02, .3, n.z) * (.95 + .85 * pow(max(dot(n, vec3(-.496, .496, .384)), 0.), 1.2) + .4 * pow(1. - clamp(n.z * .89, 0., 1.), 3.)) : m > 1.3 && m < 1.9 ? smoothstep(.02, .3, n.z) * min(1., .24 + 1.05 * pow(max(dot(n, vec3(-.496, .496, .384)), 0.), 1.25) + .3 * pow(1. - clamp(n.z * .8, 0., 1.), 3.)) : m > 2. ? .2 + .8 * pow(abs(n.z) * .5, .8) : n.z > 0. ? .5 + .5 * n.z : .22;
    if (owner < -2.5 && m > 1.3 && m < 1.9) turned = min(1., turned * 1.5);
    float a = turned * (.5 + .5 * seed.x) * (.35 + .65 * near) * clamp(lit + 1., 0., 1.) * mix(.2, 1., clamp(lit, 0., 1.));
    // In flight the grain fades into the distance along with the dots, and out of the way right at the eye.
    a *= mix(1., smoothstep(-uDist - 1.9, -uDist + .3, view.z) * smoothstep(.02, .1, -view.z), uFly);
    a = min(1., a * (1. + .2 * uStir)) * uOn;
    vCol = mix(uPage, mix(hue, uInk, seed.x > .94 ? .44 : .04), a);
    gl_Position = a < .01 ? vec4(2., 2., 2., 1.) : projectionMatrix * view;
    gl_PointSize = max(2., (1.15 + .8 * seed.y * seed.y) * uGrain * uClose * uSift * uPx / -view.z) * (1. + .32 * uStir);
    gl_PointSize = min(gl_PointSize, mix(9999., uGrain * uPx * 4., uFly));
  }`;
const SAND_FILL = /* glsl */ `
  varying vec3 vCol; uniform vec3 uPage;
  void main() { float a = 1. - smoothstep(.72, 1., length(gl_PointCoord - .5) * 2.); if (a < .02) discard; gl_FragColor = vec4(mix(uPage, vCol, a), 1.); }`;
// The thin lines of an arrangement, a set number of pixels wide.
const STROKE = /* glsl */ `
  attribute vec3 a, b; attribute vec4 ink; attribute float thick;
  uniform float uPx, uThick, uDist, uDepth, uDeep, uHush; varying vec4 vInk;
  void main() {
    vec4 va = modelViewMatrix * vec4(a, 1.), vb = modelViewMatrix * vec4(b, 1.);
    // A line that runs past the eye ends just before it.
    if (va.z > -.01 && vb.z < -.01) va = mix(va, vb, (va.z + .01) / (va.z - vb.z)); else if (vb.z > -.01 && va.z < -.01) vb = mix(vb, va, (vb.z + .01) / (vb.z - va.z));
    vec2 d = vb.xy / -vb.z - va.xy / -va.z;
    d = length(d) > 1e-7 ? normalize(d) : vec2(1., 0.);
    vec4 p = mix(va, vb, position.x);
    float half_ = thick * uThick * -p.z / uPx;
    p.xy += vec2(-d.y, d.x) * position.y * half_ + d * (position.x - .5) * half_;
    vInk = vec4(ink.rgb, ink.a * (1. - max(0., -uHush)) * mix(1., .3 + .7 * clamp((p.z + uDist + .75) / 1.35, 0., 1.), min(1., uDepth) * uDeep));
    gl_Position = projectionMatrix * p;
  }`;

/** A connection that is struck: bright and thicker for a moment, running from one end to the other. */
const STRIKE = /* glsl */ `
  ${TURN} ${PUMP}
  attribute vec3 a, b; attribute vec4 hit; attribute vec2 force; attribute vec3 hue;
  uniform float uPx, uThick, uFly, uSoft; varying vec3 vC; varying float vA;
  void main() {
    float glow; vec4 va = modelViewMatrix * vec4(pump(a, 1., glow), 1.), vb = modelViewMatrix * vec4(pump(b, 1., glow), 1.), p = mix(va, vb, position.x);
    float s = mix(hit.x, hit.y, position.x), f = mix(force.x, force.y, position.x), age = hit.z;
    // It leaps across, flashes twice more on the same way, and is gone.
    float head = age / .16, lead = 1. - smoothstep(head - .02, head + .02, s), flash = age < .16 ? .85 : max(exp(-(age - .16) * 5.) * step(age, .8), max(.9 * exp(-abs(age - .32) * 24.), .7 * exp(-abs(age - .47) * 24.)));
    vA = lead * flash * f * hit.w; vC = turned(hue);
    // On a smooth strand it is a light that glides from one end to the other.
    if (uSoft > .5) { float at = age / .85 * 1.5 - .1, back = at - s; vA = smoothstep(-.03, .02, back) * exp(-max(back, 0.) * 5.) * hit.w; }
    vec2 d = vb.xy / -vb.z - va.xy / -va.z; d = length(d) > 1e-7 ? normalize(d) : vec2(1., 0.);
    float half_ = (f > .8 ? 1.05 : .7) * uThick * -p.z / uPx;
    p.xy += vec2(-d.y, d.x) * position.y * half_ + d * (position.x - .5) * half_;
    gl_Position = vA < .01 || va.z > -.05 || vb.z > -.05 ? vec4(2., 2., 2., 1.) : projectionMatrix * p;
  }`;

// The lightning that leaves a name while it is held: thin lines with a few wide bends. Each of them takes a new way every moment, with a flash that
// runs out along it, and trembles a little in between. Its ends hold on to the name and to the dots.
const CHARGE = /* glsl */ `
  ${PUMP}
  attribute vec3 a, b, sway; attribute vec4 run; uniform float uPx, uThick, uRan, uCalm, uFlat; varying vec4 vRun; varying vec2 vOff; varying vec2 vHit;
  float dice(float n) { return fract(sin(n * 91.345 + 4.7) * 4375.85); }
  vec3 toss(vec3 p, float n) { vec3 q = fract(sin(vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))) + n * vec3(1.7, 2.9, 4.3)) * 4375.85) * 2. - 1.; q.z *= uFlat; return q; }
  vec3 jump(vec3 p, float far, float hit, float beat) { return p + far * (toss(p, hit) * step(.5, hit) * 1.15 + toss(p, beat + 61.) * .16) * (1. - uCalm); }
  void main() {
    float T = uRan + dice(sway.z * 17.) * 1.1, turn = .55 + .75 * dice(sway.z * 31. + 2.), hit = uRan > 0. ? floor(T / turn) : 0., age = uRan > 0. ? T - hit * turn : 9., beat = floor(age * 15.) + hit * 23.;
    float glow; vec4 va = modelViewMatrix * vec4(pump(jump(a, sway.x, hit, beat), 1., glow), 1.), vb = modelViewMatrix * vec4(pump(jump(b, sway.y, hit, beat), 1., glow), 1.), p = mix(va, vb, position.x);
    vRun = vec4(mix(run.x, run.y, position.x), run.zw, 0.); vHit = mix(vec2(age / .3, exp(-age * 7.)), vec2(9., 0.), uCalm);
    vec2 d = vb.xy / -vb.z - va.xy / -va.z; d = length(d) > 1e-7 ? normalize(d) : vec2(1., 0.);
    // Thinner than a pixel is drawn as a fainter pixel, so a fine line never breaks up into steps.
    float wide = .62 * uThick; vOff = vec2(position.y * (wide + 1.), wide);
    p.xy += vec2(-d.y, d.x) * vOff.x * -p.z / uPx;
    gl_Position = va.z > -.05 || vb.z > -.05 ? vec4(2., 2., 2., 1.) : projectionMatrix * p;
  }`;
const CHARGE_FILL = /* glsl */ `
  uniform float uLead, uOn, uRan; uniform vec3 uInk; varying vec4 vRun; varying vec2 vOff; varying vec2 vHit;
  void main() {
    float way = vRun.x * vRun.y; if (way > uLead) discard;
    // The colours run once round between the name and the dot, and wander on while you hold it.
    vec3 hue = clamp(abs(fract(.36 + vRun.x * .74 + uRan * .13 + (vRun.z - .5) * .05 + vec3(0., 2., 1.) / 3.) * 6. - 3.) - 1., 0., 1.); hue = hue * hue * (3. - 2. * hue);
    float dark = step(.5, uInk.x), tip = exp(-max(uLead - way, 0.) * 9.) * step(uLead, 1.05), spark = max(tip, exp(-abs(vHit.x - vRun.x) * 7.) * step(vHit.x, 2.));
    vec3 c = mix(mix(hue * .72, mix(vec3(.24), vec3(1.), hue), dark), uInk, spark * .4 * dark);
    float a = clamp(vOff.y - abs(vOff.x) + .5, 0., 1.) * min(1., mix(.72, .36, smoothstep(0., .45, vRun.x)) + .2 * vHit.y + .5 * spark) * uOn;
    if (a < .004) discard;
    gl_FragColor = vec4(c, a);
  }`;

type RGB = [number, number, number];
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as RGB;
const ease = (t: number) => 1 - (1 - t) ** 3;
/** How small cells begin inside the organ they belong to. */
interface Sheet { points: THREE.Points; uni: { uShow: { value: number }; uZoom: { value: number }; uMid: { value: number }; uFew: { value: number }; uOpen: { value: number }; uSpread: { value: number }; uSheet: { value: THREE.Matrix3 } }; of: BodyName; size: number; last: boolean; full: number; cell: Tissue; seeds: Seeds | null; grew: number }
type V = RGB;
/** What the specks of one thing turn into: how many times smaller those are, and the spot of the middle one you go on to. */
interface Laid { seeds: Seeds; by: number; off: V }
/** One fall into an organ, or the way up. */
interface Dive { points: THREE.Points; inner: THREE.Points | null; glow: number; hold: THREE.Group; own: { uShow: { value: number }; uSome: { value: number }; uKin: { value: number }; uLess: { value: number }; uFromS: { value: number }; uFromO: { value: THREE.Vector3 }; uFromR: { value: THREE.Matrix3 } }; /** One of the two is a cell of the other. */ kin?: boolean; deep: number; dir: 1 | -1; size: number; show: number; trip: Journey; m: V; aim: V; turn: THREE.Quaternion; near: THREE.Group; stops: Sheet[]; wide: number; f?: number; organ?: number; out?: number; /** How what holds the place turns while you go in: from this to that, seen from how the rest ends up. */ sway?: { from: THREE.Quaternion; to: THREE.Quaternion; end: THREE.Quaternion; turn: THREE.Quaternion } }
const VIEW = 4.65, TALL = 2 * VIEW * Math.tan((27 * Math.PI) / 360);

export interface Hooks {
  hover: (id: number | null, x: number, y: number, aim: number | null) => void;
  pick: (id: number | null) => void;
  told: (a: { ask: string; answer: string }) => void;
  /** The line under the pointer, and a click on it. */
  way: (w: Way | null, x: number, y: number) => void;
  take: (w: Way) => void;
  /** A part of the body that was clicked, with every entry in it. */
  part?: (key: string, name: string, ids: number[], still: boolean) => void;
  /** Whether there is a body of parts that can be taken apart, and whether it is. */
  burst?: (can: boolean, on: boolean) => void;
  /** A part of the body taken apart was pulled. */
  pulled?: () => void;
  /** A topic that was clicked, with every entry it comes up in. */
  topic?: (name: string, ids: number[]) => void;
  /** The graphics card let go of the picture for more than a moment, or has it back. */
  lost?: (on: boolean) => void;
  /** A shape whose file can't be read, and the one that is there instead. */
  lacks?: (name: BodyName, shown: BodyName | null) => void;
  /** Where things are on screen during a flight. */
  air: (a: Air) => void;
}
/** What is close by in a flight. A folder's name floats in the middle of its part of the brain. */
export interface Air { near: { id: number; x: number; y: number; close: number }[]; names: { id: number; x: number; y: number; seen: number; close: number }[]; aim: number | null; inside: number | null; pace: number }
/** Words that belong to the picture, for a film of it. */
export interface Word { text: string; x: number; y: number; w: number; h: number; ax: number; turn: number; kind: string; color: string; seen: number; /** The colour of the dot before it. */ dot?: string; /** Where the line from it ends, in a name that stands outside. */ to?: [number, number]; /** Its colour was made for the page of the picture. */ own?: boolean }
/** A part of the body and the name beside it. */
interface Part extends Unfolds { el: HTMLElement; mid: THREE.Vector3; at: THREE.Vector3; pull: THREE.Vector3; own: number[]; color: string; w: number; h: number; on: number; seen: number; off: number; to: number; x: number; y: number; ink?: string }
const NOWHERE = new THREE.Vector3();
interface Reel { w: number; h: number; dpr: number; draw: (picture: HTMLCanvasElement, words: Word[]) => void; /** A still picture: where the shape goes in it. */ edges?: Edges }
interface Flight { p: THREE.Vector3; v: THREE.Vector3; yaw: number; pitch: number; toYaw: number; toPitch: number; roll: number; pace: number; keys: Set<string>; leaving: boolean; near: number[]; aim: number; at: number; inside: number; mid: { id: number; p: THREE.Vector3 }[]; press: number[] | null; size: THREE.Vector3; /** Through an arrangement instead of the body. */ laid: boolean }
export interface Edges { l: number; r: number; t: number; b: number; /** Whether what stands on the left is as tall as the window, so nothing can be seen behind it. */ wall?: boolean; /** An open entry lies over a part of it. */ card?: boolean; /** How much of the left lies outside the stage. */ out?: number }
/** A name that opens and closes: how far it is open, how long it still waits and how strong it is. */
interface Unfolds { el: HTMLElement; seen: number; here?: number; wait?: number; level?: number; drawn?: boolean; /** It is drawn elsewhere, and the element only listens. */ mute?: boolean }
interface Tag extends Unfolds { ids?: number[]; ink?: Ink; out: number; at?: number; el: HTMLElement; x: number; y: number; z: number; w: number; h: number; ax: number; ay: number; turn: number; seen: number; row?: string; clear?: boolean; color?: string; /** Something stands in front of it. */ hid?: boolean }
interface Sand { soft: boolean; points: THREE.Points; on: { value: number }; out: { value: number }; deep: { value: number } }

/** The height of one step of the outline, in pixels. */
const ROW = 12;
/** How many places a shape gets for so many entries. */
const placesFor = (name: BodyName, count: number) => (count > 0 && ["brain", "spine", "nerves", "grown"].includes(name) ? Math.ceil((count * 1.05) / 200) * 200 : Math.ceil((count * 1.12 + Math.max(count * 0.1, 2800 - count * 2)) / 400) * 400);

const TMP = new THREE.Vector3();
const OFF = new THREE.Vector3(), SWAY = new THREE.Quaternion(), UNDO = new THREE.Quaternion(), TURNED = new THREE.Matrix4();
/** How far a dot has come at `t`. Each has its own moment to start, the same sum as in PLACE. */
const come = (t: number, own: number) => { const x = Math.max(0, Math.min(1, t * 1.4 - ((own * 7.31) % 1) * 0.4)); return x * x * (3 - 2 * x); };
export class BrainScene {
  private gl: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(27, 1, 0.1, 60);
  private rig = new THREE.Group();
  private geo = new THREE.BufferGeometry();
  private uni = {
    ...closerUni(),
    uHeart: { value: new THREE.Vector4(0, 0, 0, 1) }, uThump: { value: new THREE.Vector3(0, 1, 0) }, uHeartOf: { value: -9 },
    uStill: { value: 0 }, uFromS: { value: 1 }, uFromO: { value: new THREE.Vector3() }, uFromR: { value: new THREE.Matrix3() }, uPour: { value: 1 }, uDye: { value: 1 }, uKin: { value: -1 }, uLess: { value: 0 }, uEbb: { value: 0 }, uSome: { value: 2 }, uCome: { value: 1 }, uFound: { value: 0 }, uTied: { value: 0 }, uTurn: { value: 0 }, uLean: { value: 0.5 }, uFew: { value: 0.5 }, uNote: { value: 0.95 }, uTurned: { value: 0 }, uFold: { value: 0 }, uHead: { value: 0 }, uTime: { value: 0 }, uThin: { value: 0 }, uFine: { value: 0 }, uPale: { value: 0 }, uPick: { value: 0 }, uRich: { value: new THREE.Vector3(1, 0.14, 0) }, uMixed: { value: 0 }, uCss: { value: 1 }, uGrow: { value: 0 }, uMove: { value: 1 }, uMix: { value: 0 }, uSwap: { value: 1 }, uSplit: { value: 0 }, uBreathe: { value: 1 }, uPx: { value: 1 }, uDist: { value: 5 }, uDepth: { value: 1 },
    uFront: { value: 0 }, uGap: { value: 3 }, uBeat: { value: 0 }, uPage: { value: new THREE.Vector3() }, uInk: { value: new THREE.Vector3(1, 1, 1) }, uPlain: { value: 0.42 }, uPulse: { value: new THREE.Vector3(1, 1, 1) },
    uNear: { value: 1 }, uRoll: { value: 0 }, uPeek: { value: 0 }, uClose: { value: 1 }, uSift: { value: 1 }, uFan: { value: 0 }, uFly: { value: 0 }, uReach: { value: 0.3 }, uFlow: { value: 0 }, uCalm: { value: 0 }, uWays: { value: null as THREE.DataTexture | null }, uSoft: { value: 0 }, uDot: { value: 0.03 }, uAlt: { value: 0.01 }, uAltWas: { value: 0.01 }, uBare: { value: 0 }, uSpare: { value: 1 }, uForm: { value: 0 }, uGlow: { value: 0.3 }, uLight: { value: 0 },
    uAway: { value: 0 }, uAlone: { value: 0 }, uWide: { value: 1 }, uThick: { value: 1 }, uDeep: { value: 0 }, uStir: { value: 0 }, uOwn: { value: 1 }, uGrain: { value: 0.0026 }, uHush: { value: 1 }, uState: { value: null as THREE.DataTexture | null }, uTint: { value: null as THREE.DataTexture | null }, uFaint: { value: 0.24 }, uShow: { value: 0 }, uSpeck: { value: 1 }, uBeatOn: { value: 1 }, uNerve: { value: new THREE.Vector3(1, 1, 1) },
  };
  private links: THREE.Mesh; private ties: THREE.Mesh; private fibres: THREE.Mesh;
  private wider = 0; private strings: THREE.LineSegments; private pairs: number[] | null = null;
  private nerves: THREE.Mesh | null = null;
  private dust: THREE.Points;
  private drawn: THREE.Mesh;
  private spare = 0; private core: THREE.Mesh;
  /** Lines take the place of the specks they are drawn from. */
  private drawAs() { const on = this.look.nerveStyle === "lines"; if (this.nerves) this.nerves.visible = on; this.dust.geometry.setDrawRange(on ? this.spare : 0, Infinity); }
  private quiet = false; private drew = ""; private stir = 0; private stood = [0, 0, 0, 0, 1];
  /** The grain now showing, and the grain of the arrangement before it, which fades away. */
  private sand: Sand | null = null;
  private gone: Sand[] = [];
  private linkFade = 0; private tieFade = 0; private kin: number[] = []; private mixed = 0;
  /** The line the pointer is on, how far it has lit up, and when it was last looked for. */
  private line: Way | null = null; private lineOn = 0; private lineWas: Way | null = null; private lineAt = 0; private heldAt = 0;
  /** The entry the pointer rests on and what it is connected to. */
  private hot: Set<number> | null = null; private hotAt = -1; private free = 1; private pointedAt = 0; private overAt = [0, 0];
  /** The dot under the pointer: the chosen one, or one it is connected to. */
  private aim: number | null = null; private ways: { id: number; at: THREE.Vector3[] }[] = [];
  private wishBy = [0, 0]; private wish: number | null = null; private wishAt = 0; private onWay = 0; private letGo = -1e9;
  private canvas: HTMLCanvasElement;
  private labels: HTMLElement;
  private hooks: Hooks;
  private raf = 0;
  private last = 0;
  private watch: ResizeObserver;

  private look: Look & { rest?: string };
  private data: BrainData | null = null;
  private folders: Folder[] = [];
  private body: Body | null = null;
  private ids: number[] = [];
  private at = new Map<number, number>();
  private home = new Map<number, RGB>();
  private placed = new Map<number, RGB>();
  private lit: Float32Array = new Float32Array();
  private queue: { i: number; t: number }[] = [];
  private selected = -1;
  private mixGoal = 0; private splitGoal = 0; private linksGoal = 0; private nerveIn = 0;
  private sight: { s: Sight; pass: ((i: number) => boolean) | null } | null = null;
  private layout: Arrangement | null = null;
  private late = 0;
  private tags: Tag[] = [];
  private lineIn = 0;

  /** Where it was last let go. */
  private faced: number | null = null;
  private rest = 1;
  /** The angle an arrangement or a body is first shown from, until it gets there or is turned by hand. */
  private goal: [number, number] | null = null;
  private far = 1;
  private yaw = 0.42; private pitch = 0.1; private zoom = 1; private front = 0; private swing = 0;
  private panX = 0; private panY = 0;
  /** The spot of a solid picture that sits in the middle and that it turns around, and whether it is on its way back there. */
  private lean = 0; private at0 = new THREE.Vector3(); private back = false; private stoodAt = new THREE.Vector3();
  private spin = 0; private tilt = 0; private movedAt = 0;
  private down: { x: number; y: number; moved: boolean; slide: boolean } | null = null;
  private mouse: { x: number; y: number } | null = null;
  private over: number | null = null;
  private still = matchMedia("(prefers-reduced-motion: reduce)"); private calm = this.still.matches; private onCalm = () => { this.calm = this.still.matches; };
  private size = { w: 1, h: 1 };
  private edges: Edges = { l: 24, r: 24, t: 60, b: 90 };
  private eased: Edges = { l: 24, r: 24, t: 60, b: 90 }; private wall = 0;
  /** The room the arrangement was laid out for, and how much smaller it is drawn since a panel took some of it. */
  private made = { w: 1, h: 1 }; private fit = 1;

  constructor(canvas: HTMLCanvasElement, labels: HTMLElement, called: HTMLElement, marks: HTMLElement, look: Look, hooks: Hooks) {
    this.canvas = canvas;
    this.labels = labels; this.marks = marks; this.called = called;
    this.hooks = hooks;
    this.look = worn(look);
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
    this.gl.outputColorSpace = THREE.LinearSRGBColorSpace;
    const uniforms = this.uni;
    const make = (halo: boolean) => new THREE.Points(this.geo, new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uHalo: { value: halo } }, vertexShader: VERT, fragmentShader: halo ? HALO : CORE,
      transparent: halo, depthWrite: !halo, alphaToCoverage: !halo, premultipliedAlpha: halo,
      ...(halo ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } : { blending: THREE.NoBlending }),
    }));
    const core = make(false), halo = make(true);
    halo.renderOrder = 4;
    this.strings = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { ...uniforms, uOn: { value: 0 } }, vertexShader: STRING,
      fragmentShader: "varying float vA; varying vec3 vC; uniform float uOn; void main(){ float a = min(1., vA * uOn); if (a < .003) discard; gl_FragColor = vec4(vC, a); }",
    }));
    this.strings.renderOrder = 1;
    this.struck = new THREE.Mesh(new THREE.InstancedBufferGeometry(), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms, vertexShader: STRIKE,
      fragmentShader: "varying vec3 vC; varying float vA; void main(){ gl_FragColor = vec4(vC, min(1., vA)); }",
    }));
    this.struck.renderOrder = 3; this.struck.visible = false;
    this.charged = new THREE.Mesh(boxes(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, uniforms: { ...uniforms, uHeart: this.heartAt, uOn: { value: 0 }, uLead: { value: 0 }, uRan: { value: 0 }, uFlat: { value: 1 } }, vertexShader: CHARGE, fragmentShader: CHARGE_FILL }));
    this.charged.renderOrder = 6; this.charged.visible = false;
    this.drawn = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...uniforms, uOn: { value: 0 } }, vertexShader: STROKE,
      fragmentShader: "varying vec4 vInk; uniform float uOn; void main(){ gl_FragColor = vec4(vInk.rgb, vInk.a * uOn); }",
    }));
    this.drawn.renderOrder = 2;
    this.fibres = new THREE.Mesh(boxes(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...uniforms, uOn: { value: 0 } }, vertexShader: FIBRE, fragmentShader: FIBRE_FILL }));
    this.fibres.renderOrder = 1; this.fibres.visible = false;
    this.flow = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...uniforms, uOn: { value: 0 } }, vertexShader: STREAM, fragmentShader: SIGNAL_FILL }));
    this.flow.renderOrder = 1; this.flow.visible = false;
    const tie = () => {
      const own = { ...uniforms, uOn: { value: 0 }, uHeart: this.heartAt }, line = new THREE.Mesh(boxes(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, uniforms: own, vertexShader: TIE, fragmentShader: TIE_FILL }));
      return line;
    };
    this.links = tie(); this.links.renderOrder = 5;
    this.ties = tie(); this.ties.renderOrder = 5; this.ties.visible = false;
    for (const o of [core, halo, this.strings, this.fibres, this.flow, this.struck, this.charged, this.drawn, this.links, this.ties]) { o.frustumCulled = false; this.rig.add(o); }
    this.dust = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms, vertexShader: DUST, fragmentShader: DUST_FILL, transparent: true, depthWrite: false }));
    this.dust.frustumCulled = false;
    this.closer = new Closer(this.rig, uniforms, this.uni, { vertexShader: DUST, fragmentShader: DUST_FILL }, INSIDE, called, (p) => this.enter(p));
    this.dust.renderOrder = 1;
    this.rig.add(this.dust);
    this.core = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ ...INSIDE, uniforms: this.uni }));
    this.core.frustumCulled = false; this.core.renderOrder = -1; this.core.visible = false;
    this.rig.add(this.core);
    this.scene.add(this.rig, this.outside); this.ruler.className = "ruler"; this.ruler.append(document.createElement("span")); called.after(this.ruler); this.grips.className = "grips"; called.after(this.grips);
    if (this.calm) this.uni.uGrow.value = 1;
    this.setLook(look);

    canvas.addEventListener("webglcontextlost", this.onLost); canvas.addEventListener("webglcontextrestored", this.onFound); this.still.addEventListener("change", this.onCalm);
    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("pointercancel", this.onDrop);
    canvas.addEventListener("pointerleave", this.onLeave);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    for (const n of ["pointerdown", "pointermove"] as const) window.addEventListener(n, this.onGaze);
    for (const n of ["pointerup", "pointercancel", "pointerout"] as const) window.addEventListener(n, this.onAway);
    canvas.addEventListener("contextmenu", this.onMenu);
    canvas.addEventListener("mousedown", this.onMiddle);
    for (const names of [this.labels, this.called, this.marks]) {
      names.addEventListener("pointerdown", this.onName);
      names.addEventListener("pointermove", this.onNameMove);
      for (const n of ["pointerup", "pointercancel", "lostpointercapture"] as const) names.addEventListener(n, this.onNameUp);
      names.addEventListener("wheel", this.onWheel, { passive: false });
      names.addEventListener("contextmenu", this.onMenu);
      names.addEventListener("mousedown", this.onMiddle);
    }
    this.gl.debug.checkShaderErrors = false;
    // Every program is made beside the window before the first picture, so none has to be waited for later.
    const soon = new THREE.Group(); soon.visible = false;
    soon.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: this.uni, vertexShader: NERVE, fragmentShader: NERVE_FILL, transparent: true, depthWrite: false, side: THREE.DoubleSide })), new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: this.uni, vertexShader: SAND, fragmentShader: SAND_FILL, transparent: true, depthWrite: false })));
    // Three counts a shape with places as another program than an empty one, so the empty ones get a place first.
    this.rig.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (g && !g.getAttribute("position")) g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3), 3)); });
    for (const o of soon.children) (o as THREE.Mesh).geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3), 3));
    this.scene.add(soon);
    // Should the graphics card let go in between, no answer comes. Then drawing starts all the same.
    const go = () => { if (this.ready || this.ended) return; this.ready = true; this.soon(); }; setTimeout(go, 3000);
    this.gl.compileAsync(this.scene, this.cam).then(go, go);
    this.watch = new ResizeObserver(() => { this.sized = true; });
    this.watch.observe(canvas.parentElement!);
    this.resize();
    this.raf = requestAnimationFrame(this.frame);
    // The planets take a moment to work out, so that happens while nothing else does.
    const idle = (t: IdleDeadline) => { if (readyPlanets()) return; if (!warm(() => t.timeRemaining() > 1)) this.idle = requestIdleCallback(idle); };
    this.idle = requestIdleCallback(idle);
  }
  private idle = 0;
  /** After a sleep or a new driver the graphics card may let go. It mostly comes back by itself, and then the dots come in as they did at the start. */
  private missing = 0;
  private sheets(shown: string) { for (const el of [this.canvas, this.labels, this.called, this.marks]) el.style.display = shown; }
  private onLost = () => { this.sheets("none"); clearTimeout(this.missing); this.missing = window.setTimeout(() => this.hooks.lost?.(true), 2000); };
  private onFound = () => { clearTimeout(this.missing); this.sheets(""); if (!this.calm) this.uni.uGrow.value = 0; this.hooks.lost?.(false); };

  dispose() {
    this.canvas.removeEventListener("webglcontextlost", this.onLost); this.canvas.removeEventListener("webglcontextrestored", this.onFound); clearTimeout(this.missing); this.sheets(""); this.still.removeEventListener("change", this.onCalm);
    this.ended = true; this.thud.dispose(); this.surface(); this.unlay(); this.ruler.remove(); this.closer.dispose();
    along(null);
    cancelIdleCallback(this.idle);
    cancelAnimationFrame(this.raf);
    clearTimeout(this.late); clearTimeout(this.wider); clearTimeout(this.spinTimer); clearTimeout(this.quietly); untie();
    this.watch.disconnect();
    for (const n of ["pointerdown", "pointermove"] as const) window.removeEventListener(n, this.onGaze);
    for (const n of ["pointerup", "pointercancel", "pointerout"] as const) window.removeEventListener(n, this.onAway);
    for (const [n, f] of [["pointerdown", this.onDown], ["pointermove", this.onMove], ["pointerup", this.onUp], ["pointercancel", this.onDrop], ["pointerleave", this.onLeave], ["wheel", this.onWheel], ["contextmenu", this.onMenu], ["mousedown", this.onMiddle]] as const) this.canvas.removeEventListener(n, f as EventListener);
    this.unhand();
    for (const names of [this.labels, this.called, this.marks]) {
      names.removeEventListener("pointerdown", this.onName);
      names.removeEventListener("pointermove", this.onNameMove);
      for (const n of ["pointerup", "pointercancel", "lostpointercapture"] as const) names.removeEventListener(n, this.onNameUp);
      names.removeEventListener("wheel", this.onWheel);
      names.removeEventListener("contextmenu", this.onMenu);
      names.removeEventListener("mousedown", this.onMiddle);
    }
    this.labels.replaceChildren(); this.called.replaceChildren(); this.marks.replaceChildren(); this.grips.remove();
    for (const g of [this.geo, this.strings.geometry, this.fibres.geometry, this.flow.geometry, this.struck.geometry, this.charged.geometry, this.drawn.geometry, this.links.geometry, this.ties.geometry, this.dust.geometry, this.stars?.geometry, this.nerves?.geometry, this.sand?.points.geometry, ...this.gone.map((x) => x.points.geometry)]) g?.dispose();
    this.uni.uState.value?.dispose(); this.uni.uTint.value?.dispose(); this.uni.uWays.value?.dispose();
    this.gl.dispose();
    this.gl.forceContextLoss();
  }

  /** Nothing is drawn while another page covers the brain. */
  setAwake(on: boolean) {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (on) { this.last = performance.now(); this.resize(); this.raf = requestAnimationFrame(this.frame); } else { this.thud.hear(0, 0, 1, 9); this.heard = null; sounds.letGo(); }
  }

  /** The colour of a project. A picture can be on another page than the window, so it has its own. */
  private shade = paletteOf("dotmind", {}, "#000000");
  setLook(raw: Look) {
    const l = worn(raw); this.shade = paletteOf(l.palette, l.own, l.page, l.vivid, l.one);
    const u = this.uni, ink = l.text || inkOn(l.page), pulse = l.pulseColor || ink;
    this.signs.stale(); const redraw = l.page !== this.look.page || l.text !== this.look.text || l.lines !== this.look.lines || l.palette !== this.look.palette || l.one !== this.look.one || l.rest !== this.look.rest || l.vivid !== this.look.vivid, restyled = l.linkStyle !== this.look.linkStyle;
    const other = l.body !== this.look.body, bare = this.bare; this.look = l; if (bare !== this.bare && this.layout) this.arrange(false, true); if (restyled && this.selected >= 0) this.refocus();
    // Another shape starts from its own best side, however far the last one had turned.
    if (other) this.wished = performance.now();
    if (other && this.mixGoal <= 0.5) { if (this.openKey && !this.calm) this.unstood = true; else this.stand(); }
    this.gl.setClearColor(new THREE.Color().setRGB(...rgb(l.page)), 1);
    u.uPage.value.set(...rgb(l.page)); u.uInk.value.set(...rgb(ink)); u.uPulse.value.set(...rgb(pulse)); this.tone();
    u.uLight.value = luminance(l.page) > 0.3 ? 1 : 0;
    u.uBreathe.value = l.breathe; u.uDepth.value = l.depth * (u.uLight.value ? 0.55 : 1); u.uSpare.value = Math.sqrt(l.spare); u.uGlow.value = 0.3 * l.glow;
    u.uForm.value = ["round", "square", "diamond", "ring"].indexOf(l.dotForm);
    u.uWide.value = l.nerveWidth; u.uFaint.value = l.nerveFaint;
    this.drawAs();
    u.uGap.value = l.pulseEvery * 0.9 * l.pulseSpeed;
    this.linksGoal = l.links ? l.linkFaint : 0; this.uni.uFew.value = l.linkMany * 1.06;
    u.uCss.value = this.gl.getPixelRatio(); u.uMixed.value = l.mixed && !l.names ? 1 : 0;
    u.uSoft.value = l.linkStyle === "lightning" ? 0 : 1;
    this.sizes();
    this.settle();
    // An arrangement nobody sees is painted when it is asked for.
    if (redraw && this.layout) { if (this.mixGoal > 0 || u.uMix.value > 0.001) this.tinge(); else this.due = true; }
  }
  /** Specks have the colour of the text or of the projects, until you choose one. */
  private tone() { this.uni.uOwn.value = this.look.nerveColor ? 0 : 1; this.uni.uNerve.value.set(...rgb(this.look.nerveColor || this.look.rest || this.look.text || inkOn(this.look.page))); }
  private sizes() {
    // A small record, or a pale page, gets bigger dots so it never looks washed out.
    const few = !this.ids.length ? 1 : Math.max(1, Math.min(2 + 0.8 * Math.max(0, 1 - this.ids.length / 60), Math.sqrt(1100 / Math.max(60, this.ids.length))));
    this.uni.uDot.value = (this.body?.gap ?? 0.03) * 0.9 * (this.look.body === "brain" ? 1.22 : 1) * this.look.dotSize * few * (this.uni.uLight.value ? 1.3 : 1);
    this.dotAt = this.uni.uDot.value;
    if (this.layout) this.uni.uAlt.value = this.speck(this.layout.dot);
    this.uni.uGrain.value = (1.3 * TALL / this.size.h) * this.look.dotSize;
  }
  /** A heart that beats for real has no other pulse. */
  private pulses() { const l = this.look; return l.pulse && PULSING.includes(l.body) && !(l.body === "heart" && l.heartbeat); }
  /** Where the heart is, in the shape that is showing. */
  private findHeart(body: Body) {
    const grown = !!body.parts?.length, u = this.uni; u.uHeartOf.value = grown ? HEART : -9; this.hearts = grown ? body.parts!.some((p) => p.zone === HEART) : this.look.body === "heart"; if (!this.hearts) return;
    const model = grown ? PARTS[HEART].model : undefined, o = body.heart, at = model ? toBody(toReal(model, [0, 0, 0])) : [0, 0, 0], top = model ? toBody(toReal(model, [0, 1, 0])) : [0, 1, 0];
    u.uHeart.value.set(at[0] - (model && o ? o[0] : 0), at[1] - (model && o ? o[1] : 0), at[2] - (model && o ? o[2] : 0), top[1] - at[1]);
  }
  /** The heart where it is now, for whatever is worked out there and not in its old place. */
  private heartAt = { value: new THREE.Vector4() };
  private veil = new Veil();
  /** From the front (0) to the back (1) of an arrangement. In between, edge on, a name glides over to the other side. */
  private get behind() { return !this.layout || this.layout.round ? 0 : this.rear; }
  private get rear() { const t = Math.max(0, Math.min(1, 0.5 - Math.cos(this.yaw) / 0.9)); return t * t * (3 - 2 * t); }
  private hearts = false; private thump = 0; private thumps = 0; private thud = new Thud(PHONE);

  /** Entries stay small in an arrangement, because the grain does the filling. */
  private speck = (dot: number) => Math.min(dot, (3.5 * TALL) / this.size.h) * this.look.dotSize;

  /** The names beside the parts of the body, each just outside its own part. */
  private called: HTMLElement; private parts: Part[] = []; private calling = 0; private countedAt = 0;
  private nameParts(t: Tinting) {
    const to = this.geo.getAttribute("to").array, ap = this.geo.getAttribute("apart").array, flip = this.body?.mirror ?? -1, n = t.of.length;
    const mids = t.keys.map(() => new THREE.Vector3()), all = new THREE.Vector3(), own: number[][] = t.keys.map(() => []);
    for (let i = 0; i < n; i++) { const v = new THREE.Vector3(to[i * 3], to[i * 3 + 1], to[i * 3 + 2]); mids[t.of[i]]?.add(v); all.add(v); own[t.of[i]]?.push(i); }
    all.divideScalar(Math.max(1, n));
    this.rehand(); this.farewell(this.called); this.parts = [];
    this.called.classList.toggle("many", t.keys.length > 12);
    t.keys.map((k, g) => ({ k, g })).filter(({ g }) => own[g].length).sort((a, b) => own[b.g].length - own[a.g].length).forEach(({ k, g }) => {
      const mid = mids[g].divideScalar(own[g].length), out = mid.clone().sub(all);
      // Both halves of a brain share one name, on the line between them, so it stays put while the brain turns.
      if (flip >= 0) { mid.setComponent(flip, 0); out.setComponent(flip, 0); }
      if (out.length() < 0.02) out.set(0, 1, 0);
      out.normalize();
      const reach = own[g].map((i) => (to[i * 3] - mid.x) * out.x + (to[i * 3 + 1] - mid.y) * out.y + (to[i * 3 + 2] - mid.z) * out.z).sort((a, b) => a - b);
      const pull = new THREE.Vector3(); for (const i of own[g]) pull.add(new THREE.Vector3(ap[i * 3], ap[i * 3 + 1], ap[i * 3 + 2])); pull.divideScalar(own[g].length); if (flip >= 0) pull.setComponent(flip, 0);
      const el = document.createElement("span"), dot = document.createElement("i"), color = this.shade(k.color);
      dot.className = "dot"; dot.style.setProperty("--c", color); dot.style.background = color; el.append(dot, k.label);
      { let on = false; el.onmousemove = (e) => { if (!on && !e.buttons && !this.touch && (e.movementX || e.movementY)) { on = true; this.cast(el, own[g], 320); } }; el.onmouseleave = () => { if (on) { on = false; if (this.grip?.rest) this.unhand(); } }; } el.style.opacity = "0"; this.called.append(el);
      this.parts.push({ el, mid: mid.clone(), at: mid.addScaledVector(out, reach[Math.floor((reach.length - 1) * 0.94)] + 0.03), pull, own: own[g], color, w: 0, h: 0, on: 1, seen: -1, off: 0, to: 0, x: 0, y: 0 });
    });
  }
  private callOut(dt: number, now: number, flat: number) {
    const near = (k: number) => 1 - Math.exp(-dt * k), want = this.look.names && !this.flight ? 1 : 0;
    this.calling += (want - this.calling) * near(6);
    // The names of a new shape come once its dots have nearly arrived.
    const shown = this.calling * Math.max(0, 1 - flat * 3) * (this.uni.uMove.value > 0.8 ? 1 : 0) * Math.min(1, this.uni.uGrow.value);
    this.called.style.visibility = shown > 0.01 ? "visible" : "hidden";
    if (shown <= 0.01) return;
    this.called.style.opacity = String(Math.round(shown * 100) / 100);
    // A part that is dimmed keeps a faint name. One with nothing in it yet has none.
    if (this.data && now - this.countedAt > 120) { this.countedAt = now; const ts = this.data.ts; for (const p of this.parts) { let born = 0, lit = 0; for (const i of p.own) if (ts[i] <= this.until) { born++; if (this.lit[i] >= 0.5) lit++; } p.on = !born ? 0 : lit ? 1 : 0.22; } }
    // Close up the edge of a part is out of the window, so its name moves to the middle of it.
    const { w, h } = this.size, e = this.eased, v = new THREE.Vector3(), close = ease(Math.max(0, Math.min(1, (this.zoom - 1.25) / 1.1))), c = new THREE.Vector3().applyMatrix4(this.rig.matrixWorld).project(this.cam), cx = (c.x * 0.5 + 0.5) * w, cy = (0.5 - c.y * 0.5) * h, taken: number[][] = [], top = PHONE || w < 700 ? 74 : 56;
    // Among big dots a name needs its own ground to stay readable.
    const boxed = this.zoom > 1.5; if (this.called.classList.contains("close") !== boxed) { this.called.classList.toggle("close", boxed); for (const p of this.parts) p.w = 0; }
    for (const p of this.parts) {
      if (!p.w) { p.w = p.el.offsetWidth; p.h = p.el.offsetHeight; }
      v.copy(p.at).lerp(p.mid, close).addScaledVector(p.pull, this.uni.uSplit.value).applyMatrix4(this.rig.matrixWorld).project(this.cam);
      const x = (v.x * 0.5 + 0.5) * w, y = (0.5 - v.y * 0.5) * h, lean = (d: number, over: number) => 0.5 - 0.5 * (1 - close) * Math.max(-1, Math.min(1, d / over));
      const x0 = Math.max(Math.max(8, e.l + 2), Math.min(w - Math.max(8, e.r + 2) - p.w, x - lean(x - cx, w * 0.12) * p.w)), y0 = Math.max(top, Math.min(h - 104 - p.h, y - lean(y - cy, h * 0.1) * p.h));
      // Names make way for each other, and stay where they went until their own place is well clear again.
      const fits = (d: number, room: number) => y0 + d >= top && !taken.some((q) => x0 < q[2] + 6 && x0 + p.w + 6 > q[0] && y0 + d < q[3] + room && y0 + d + p.h + room > q[1]);
      let to: number | null = p.on === 0 ? 0 : fits(0, p.to ? 7 : 1) ? 0 : fits(p.to, 1) ? p.to : null;
      for (let s = 1; to === null && s < 7; s++) { if (fits(s * (p.h + 2), 1)) to = s * (p.h + 2); else if (fits(-s * (p.h + 2), 1)) to = -s * (p.h + 2); }
      if (to !== null && p.on) taken.push([x0, y0 + to, x0 + p.w, y0 + to + p.h]);
      p.to = to ?? p.to; p.off += (p.to - p.off) * near(7);
      const off = x < -40 || x > w + 40 || y < 20 || y > h - 60, seen = to === null || off || this.focus ? 0 : p.on * (this.hot ? 0.3 : 1);
      this.unfold(p, seen, 0, dt);
      p.x = x0; p.y = y0 + p.off;
      p.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    }
  }

  /** Has a shape made before anyone asks for it, so it is there at once. */
  prepare(name: BodyName) {
    const d = this.data; if (!d || !helped() || this.ended) return;
    const count = d.ids.length, more = name === "nerves" ? this.look.back : name === "brain" && this.look.stem;
    make(name === "grown" && count ? this.grownFrom(d) : { name, n: placesFor(name, count), more }).catch(() => undefined);
  }
  private grownFrom(d: BrainData) { const said = d.sources.map((s) => CHATS.includes(s)), chats = d.source.reduce((x, s) => x + (said[s] ? 1 : 0), 0); return { chats, notes: d.ids.length - chats, whole: this.look.whole }; }
  private asked = 0; private ended = false; private warmed = ""; private after: (() => void) | null = null;
  private seats: Seats | null = null; private lives: Record<string, number> = {};
  /** Marks the names of the organs this project lives in. */
  point(folder: number | null) { this.closer.named = new Set(folder ? PARTS.flatMap((p, z) => (this.lives[p.key] === folder ? [z] : [])) : []); }
  /** Lays the record out over the body. Entries that were already there glide to their new place. `tenants` says which project lives in which organ of the whole body. */
  setData(d: BrainData, folders: Folder[], t: Tinting, newest: boolean, size: Sight["size"], tenants: Record<string, number> = {}) {
    const name = this.look.body, turn = ++this.asked;
    const lack = (e: unknown) => { console.error(e); if (turn === this.asked && !this.ended) this.hooks.lacks?.(name, this.body ? this.shown : null); };
    // A shape from a file: what is on screen stays until it has been read.
    if (!helped() && !needs(name).every(ready)) { Promise.all(needs(name).map(fetchScan)).then(() => { if (turn === this.asked && !this.ended) this.setData(d, folders, t, newest, size, tenants); }, lack); return; }
    // So does what you pass on the way down.
    const past = this.closer.part && name !== "grown" ? (JOURNEYS[name]?.stops ?? []).filter((s) => s.of !== name && !ready(s.of)) : [];
    if (past.length && !this.calm) { Promise.all(past.map((s) => fetchScan(s.of))).then(() => { if (turn === this.asked && !this.ended) this.setData(d, folders, t, newest, size, tenants); }, lack); return; }
    const count = d.ids.length, grown = count > 0 && name === "grown", whole = grown && this.look.whole;
    const said = d.sources.map((s) => CHATS.includes(s)), chats = grown ? d.source.reduce((x, s) => x + (said[s] ? 1 : 0), 0) : 0;
    const need = grown && !helped() ? grownNeeds(chats, count - chats, whole).filter((k) => !ready(k)) : [];
    if (need.length) { Promise.all(need.map(fetchScan)).then(() => { if (turn === this.asked && !this.ended) this.setData(d, folders, t, newest, size, tenants); }, lack); return; }
    // Spare dots keep the outline whole while the record is small. Steps keep the cloud steady as it grows.
    let n = placesFor(name, count);
    const more = name === "nerves" ? this.look.back : name === "brain" && this.look.stem, shaped = (many: number) => bodyOf(name, many, more);
    const again = () => { if (turn === this.asked && !this.ended) this.setData(d, folders, t, newest, size, tenants); };
    // Only the colours are different: every dot stays where it is.
    const like = [name, this.look.stem, this.look.back, this.look.whole, this.look.mixed && !this.look.names, newest, size, !!this.within, JSON.stringify(tenants)].join(), p = this.painted;
    if (p && p.like === like && d === this.data && folders === this.folders && this.body && !this.dive && !this.closer.moving && !this.after && this.uni.uPour.value >= 1 && t.keys.length === p.t.keys.length && t.keys.every((k, i) => k.n === p.t.keys[i].n && k.label === p.t.keys[i].label) && t.of.every((g, i) => g === p.t.of[i])) { this.repaint(t); return; }
    // A new entry or colour in the middle of a dive waits until it is over. Both ends of the way have to stay where they are.
    if (this.dive && name === this.shown) { this.after = again; return; }
    /** Shapes are made beside the page, and what is on screen keeps moving meanwhile. True while one is on its way. */
    const waits = (w: Want) => { if (!helped() || here(w)) return false; make(w).then(again, (e) => { if (helped()) lack(e); else again(); }); return true; };
    if (grown && waits({ chats, notes: count - chats, whole })) return;
    // Without a thread for it, another shape is made ready piece by piece.
    const kept = `${name}:${count}:${this.look.stem}:${this.look.back}:${this.look.whole}`;
    if (!helped() && this.body && name !== "grown" && this.warmed !== kept) {
      let made: Body;
      const steps = [() => { made = shaped(n); }, () => { nearest(made); }, () => { if (made.dust.n) rows(made.dust.pos); }, () => { this.warmed = kept; this.setData(d, folders, t, newest, size, tenants); }];
      // A picture is drawn between two steps. A window nobody sees draws none, so there it goes on by itself.
      const soon = () => { let on = false; const go = () => { if (!on) { on = true; step(); } }; requestAnimationFrame(() => window.setTimeout(go, 0)); window.setTimeout(go, 90); };
      const step = () => { if (turn !== this.asked || this.ended) return; steps.shift()!(); if (steps.length) soon(); };
      soon(); return;
    }
    this.warmed = kept;
    // In the brain every dot is an entry, so there it has about as many places as there are entries. Only an empty record shows the bare shape.
    const only = count > 0 && ["brain", "spine", "nerves", "grown"].includes(this.look.body);
    // The stem is for what has no project yet, with something else in between now and then.
    const loose = d.ids.map((_, i) => i).filter((i) => !d.folder[i]), deal = random(5);
    let body: Body, stem: number[] = [], room = 0, edge = 0, rims = 0, odd = 0, low = 0;
    /** How the stem and the outline are shared out among those without a project, and how many others are mixed in. */
    const plan = (bare: number, others: number, extra = 0) => {
      // The outline is for them as well. When there are too few for both, each gets half.
      rims = Math.min(edge, Math.max(bare - stem.length, bare >> 1));
      odd = stem.length ? Math.min(extra ? others : others >> 4, Math.max(extra, Math.min(Math.ceil(stem.length / 8), Math.max(3, Math.ceil(bare / 5))))) : 0;
      // The first thoughts have no project at all. They belong up in the brain, so the stem only takes its full share of a larger record.
      low = grown ? bare : Math.round((bare - rims) * Math.min(1, count / 300));
      room = Math.min(stem.length, Math.min(low, bare - rims) + odd);
    };
    for (;;) {
      if (grown) { body = grownBody(chats, count - chats, whole); n = body.n; break; }
      if (waits({ name, n, more })) return;
      body = shaped(n); if (!only) { n = body.n; break; }
      stem = body.trunk ? within(body.pos, n, body.trunk).map((q) => q.e) : [];
      edge = body.rim && count > body.rim * 2 ? body.rim : 0; plan(loose.length, count - loose.length);
      if (n - stem.length + room >= count) break;
      n += Math.max(200, Math.ceil((count - n + stem.length - room) * 1.2 / 200) * 200);
    }
    const mix = <T,>(a: T[]) => { for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(deal() * (k + 1)); [a[k], a[j]] = [a[j], a[k]]; } return a; };
    const early = new Map<number, number>(), held = new Set(stem);
    /** Gives the stem and the outline to `bare`, the entries without a project, out of all that go into the brain. */
    const line = (bare: number[], all: number[]) => {
      if (stem.length) {
        const others = mix(all.filter((i) => d.folder[i])), spread = mix([...stem]);
        mix(bare);
        for (const e of [...others.slice(0, odd), ...bare.slice(rims, rims + low)]) { const w = spread.pop(); if (w === undefined) break; early.set(e, w); }
      }
      // They stand evenly along the outline, and a few of every project close the gaps, so none of it stays open.
      if (rims) bare.filter((e) => !early.has(e)).slice(0, rims).forEach((e, i) => { const w = Math.floor((i * edge) / rims); if (!held.has(w)) { early.set(e, w); held.add(w); } });
      if (edge) { const some = mix(all.filter((i) => !early.has(i))); for (let w = 0; w < edge && some.length; w++) if (!held.has(w)) { early.set(some.pop()!, w); held.add(w); } }
    };
    const G = Math.max(1, t.keys.length);
    const sizes = Array.from({ length: G }, (_, k) => (t.keys[k]?.n ?? 0) + Math.max(12, count * 0.012));
    const melt = this.look.mixed && !this.look.names;

    // Each patch fills from the base outwards, oldest first unless asked the other way round.
    const order = d.ids.map((_, i) => i).sort((a, b) => (newest ? d.ts[b] - d.ts[a] : d.ts[a] - d.ts[b]));
    const place = new Int32Array(count).fill(-1);
    /** Entries, and the places they may have. */
    const parts: { who: number[]; where: number[]; mine?: number }[] = [];
    let own: Int16Array | null;
    // Whoever has a place already stays there, so one more entry moves nobody.
    const living = whole && !!Object.keys(tenants).length, seat = { body, key: like, ids: d.ids, folder: d.folder, of: t.of, labels: t.keys.map((k) => k.label) }, same0 = stay(this.seats, seat, tenants, held, grown && !whole ? (e) => (said[d.source[e]] ? BRAIN : SPINE) : undefined);
    if (same0) { own = same0.own; edge = same0.edge; place.set(same0.place); } else if (grown) {
      const at: number[][] = PARTS.map(() => []); body.zone!.forEach((z, i) => at[z].push(i));
      const talks = order.filter((e) => said[d.source[e]]), notes = order.filter((e) => !said[d.source[e]]).sort((a, b) => (d.folder[a] ? 1 : 0) - (d.folder[b] ? 1 : 0));
      if (whole) {
        // The head and the spine show some of every project. Each organ is mostly one of them, and the bones hold the rest.
        const want = Math.min(at[BRAIN].length, Math.floor(count * 0.34)), [a, b] = body.stalk ?? [0, 0]; stem = Array.from({ length: b - a }, (_, i) => a + i); for (const w of stem) held.add(w);
        edge = want > body.rim! * 1.5 ? body.rim! : 0;
        const { who, bare } = settle({ folder: d.folder, ts: d.ts, talk: (e) => said[d.source[e]], order }, at.map((l) => l.length), tenants, this.look.mixed, { want, line: edge + stem.length, seats: (bare, others, extra) => { plan(bare, others, extra); return at[BRAIN].length - stem.length + room; } });
        line([...bare], who[BRAIN]);
        const hue = new Map<number, number>(); d.folder.forEach((f, e) => { const g = hue.get(f); hue.set(f, g === undefined || g === t.of[e] ? t.of[e] : -1); });
        parts.push(...PARTS.map((p, z) => ({ who: who[z], where: at[z], ...(living && z > SPINE && { mine: z > SKULL && leads(who[z], d.folder, tenants[p.key]) ? hue.get(tenants[p.key]) ?? -1 : -1 }) })));
      } else {
      const inHead = talks.slice(0, at[0].length); edge = inHead.length > body.rim! * 1.5 ? body.rim! : 0;
      { const bare = inHead.filter((e) => !d.folder[e]); plan(bare.length, 0); line(bare, inHead); }
      const inCord = notes.slice(0, at[1].length), top = at[1].sort((a, b) => body.along[a] - body.along[b]);
      // Notes without a project stay highest, in the stem.
      const bare = inCord.filter((e) => !d.folder[e]), high = mix(top.slice(0, Math.min(top.length, Math.ceil(bare.length * 1.3))));
      for (const e of bare) early.set(e, high.pop()!);
      for (const w of early.values()) held.add(w);
      parts.push({ who: inHead, where: at[0] }, { who: inCord, where: at[1] });
      const over = [...talks.slice(at[0].length), ...notes.slice(at[1].length)].sort((a, b) => (newest ? d.ts[b] - d.ts[a] : d.ts[a] - d.ts[b])); let done = 0;
      for (let z = 2; z < PARTS.length; z++) { parts.push({ who: over.slice(done, done + at[z].length), where: at[z] }); done += at[z].length; }
      }
      own = this.patchParts(body, parts, t.of, G, again);
    } else { line(loose, d.ids.map((_, i) => i)); own = this.patch(body, n, sizes, again); parts.push({ who: order, where: Array.from({ length: n }, (_, i) => i) }); }
    if (!own) return;
    if (melt && !same0) own = mingled(own, body.zone, living);
    for (const [e, w] of early) place[e] = w;
    const free = new Set<number>(); if (same0 && !only) { const taken = new Set(place); for (let w = 0; w < n; w++) if (!taken.has(w)) free.add(w); }
    parts.forEach(({ who, where: open }, z) => {
      const spots: number[][] = Array.from({ length: G }, () => []), members: number[][] = Array.from({ length: G }, () => []), left = new Set<number>();
      for (const w of open) if (!held.has(w)) spots[own[w]].push(w);
      for (const e of who) if (!early.has(e)) members[t.of[e]].push(e);
      const spill: [number, number][] = [];
      members.forEach((list, g) => {
        // With room to spare, entries spread through the patch so its colour fills it.
        const where = spots[g].sort(body.rim === undefined || (grown && z !== BRAIN) ? (a, b) => body.along[a] - body.along[b] : (a, b) => a - b);
        const step = Math.max(1, where.length / Math.max(1, list.length));
        const used = new Set<number>();
        list.forEach((e, j) => {
          const w = where[Math.floor(j * step)];
          if (w === undefined || used.has(w)) spill.push([e, where[0] ?? 0]); else { place[e] = w; used.add(w); }
        });
        for (const w of where) if (!used.has(w)) left.add(w);
      });
      // Those of one project all look from the same place, so the free ones are put in order once for each project.
      let from0 = -1, queue: number[] = [], next = 0;
      for (const [e, near] of spill) {
        if (near !== from0) {
          from0 = near; next = 0; const x = body.pos[near * 3], y = body.pos[near * 3 + 1], all = [...left], far = new Float64Array(all.length);
          // How far, and which one, in one number, so the plain sort of numbers does it.
          all.forEach((w, k) => { far[k] = Math.round(((body.pos[w * 3] - x) ** 2 + (body.pos[w * 3 + 1] - y) ** 2) * 16777216) * 1048576 + k; });
          far.sort(); queue = Array.from(far, (v) => all[v % 1048576]);
        }
        const best = queue[next++]; if (best === undefined) break;
        left.delete(best); place[e] = best;
      }
      for (const w of left) free.add(w);
    });
    // Nobody is left without a place.
    if (grown) { const lost = order.filter((e) => place[e] < 0); if (lost.length) { const taken = new Set(place); for (let w = 0; w < n && lost.length; w++) if (!taken.has(w)) place[lost.pop()!] = w; } }
    this.seats = { ...seat, place, own, edge };

    // Split pulls the patches away from the middle.
    const mid = Array.from({ length: G }, () => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) { const m = mid[own[i]]; for (let k = 0; k < 3; k++) m[k] += body.pos[i * 3 + k]; m[3]++; }
    const pull = mid.map((m, g): RGB => {
      const v = [m[0] / (m[3] || 1), m[1] / (m[3] || 1), m[2] / (m[3] || 1)], l = Math.hypot(...v), a = g * 2.4;
      return l > 0.06 ? [v[0] / l * 0.34, v[1] / l * 0.34, v[2] / l * 0.34] : [Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0];
    });

    const ghosts = only ? [] : [...free], total = count + ghosts.length;
    const F = (k: number) => new Float32Array(total * k);
    const from = F(3), to = F(3), alt = F(3), was2 = F(3), apart = F(3), tint = F(3), fan = F(3), lie = F(4), kind = F(4), part = F(3), state = F(3);
    const colors = t.keys.map((g) => rgb(this.shade(g.color))), grey = rgb(this.shade(-1));
    const old0 = this.geo.getAttribute("state")?.array, rest0 = this.home, grew = !!this.body && this.shown === name && !this.dive && !this.closer.moving && this.ids.length > 0 && this.ids.length <= d.ids.length && this.ids.every((id, i) => d.ids[i] === id);
    // Dots that are still on their way go on from where they are, not from where they were going.
    this.arrived = null; if (this.uni.uMove.value < 1 && !this.dive && !this.calm && this.home.size) this.home = this.midway();
    // Going from an organ to its cells and back, every dot starts from where it was in the window.
    if (this.closer.part && !grown) {
      const z = this.closer.part.zone; this.home = new Map([...this.home].filter(([id]) => this.zones?.[this.at.get(id) ?? -1] === z).map(([id, p]) => { const q = this.closer.outward(p); return [id, [q[0], q[1], q[2]]]; }));
      const was = this.owns; this.home = this.leave(1, body, null, this.home, this.body!, (w) => was?.(w) ?? [200, 200, 200]);
    }
    // From the network straight into one of its cells, and back.
    else if (!grown && this.within && this.was && this.body && this.body !== body && (HOPS[`${this.shown}>${name}`] ?? HOPS[`${name}>${this.shown}`])) {
      const was = this.owns, down = HOPS[`${this.shown}>${name}`]; this.home = this.leave(down ? 1 : -1, body, null, this.home, this.body, (w) => (down ? was?.(w) : (colors[own[w]] ?? grey).map((v) => Math.round(v * 255)) as RGB) ?? [200, 200, 200], down ?? HOPS[`${name}>${this.shown}`]);
    }
    // Taken apart, everything sets off from where it is.
    else if (this.body?.parts && !body.parts && this.closer.burst.clock > 0) this.home = new Map([...this.home].map(([id, p]) => { const o = this.closer.burst.of(this.zones?.[this.at.get(id) ?? -1], ...p); return [id, [p[0] + o[0], p[1] + o[1], p[2] + o[2]]]; }));
    else if (this.joints && this.body !== body) this.home = new Map([...this.home].map(([id, p]) => { const b = this.joints![this.at.get(id) ?? -1] ?? STILL; return [id, b === STILL ? p : (this.limbs.of(b, p).toArray() as RGB)]; }));
    const into = grown && !this.body?.parts && this.body ? partOf(body, this.openKey) : null;
    if (into) this.home = this.calm ? new Map() : this.leave(-1, body, into, this.home, body, (w) => (colors[own[w]] ?? grey).map((v) => Math.round(v * 255)) as RGB);
    this.shown = name;
    const moved = this.home.size > 0, apartNow = body.parts && this.body?.parts && this.closer.burst.clock > 0 ? this.closer.burst : null;
    const home = new Map<number, RGB>();
    if (this.expects && d.ids.length - this.ids.length < 4) for (const id of d.ids) if (!this.at.has(id)) this.arriving.add(id);
    const now = Date.now(), wide = d.ts.reduce((lo, x) => Math.min(lo, x), now);
    const put = (i: number, w: number, g: number, e: number) => {
      const p: RGB = [body.pos[w * 3], body.pos[w * 3 + 1], body.pos[w * 3 + 2]];
      const real = e >= 0, id = real ? d.ids[e] : 0;
      let old = real ? this.home.get(id) : undefined;
      const side = body.mirror >= 0 && p[body.mirror] < 0 ? -1 : 1, q: RGB = [...pull[g]];
      if (body.mirror >= 0) q[body.mirror] = Math.abs(q[body.mirror]) * side;
      if (old && apartNow) { const a = apartNow.of(this.zones?.[this.at.get(id)!], ...old), b = apartNow.of(body.zone![w], ...p); old = [old[0] + a[0] - b[0], old[1] + a[1] - b[1], old[2] + a[2] - b[2]]; }
      to.set(p, i * 3); from.set(old ?? p, i * 3); alt.set(this.placed.get(id) ?? p, i * 3); was2.set(this.placed.get(id) ?? p, i * 3); apart.set(q, i * 3);
      tint.set(colors[g] ?? grey, i * 3); fan[i * 3 + 2] = body.shade[w]; if (body.lie) lie.set(body.lie.subarray(w * 4, w * 4 + 4), i * 4);
      const scale = !real || size === "even" ? 1 : size === "length" ? Math.min(1.9, 0.5 + 0.19 * Math.log2(1 + d.size[e] / 12)) : 0.55 + 1.1 * ((d.ts[e] - wide) / Math.max(1, now - wide)) ** 2;
      kind.set([real ? 1 : 0, !moved ? 1 : old ? this.arrived?.get(id) ?? 1 : 0, Math.min(1, Math.max(0, body.along[w] / body.reach)), body.along[w]], i * 4);
      part.set([scale, real && this.placed.has(id) ? 1 : 0, 0], i * 3);
      const w0 = real ? this.at.get(id) : undefined; state[i * 3] = w0 !== undefined && old0 && w0 * 3 < old0.length ? old0[w0 * 3] : !real ? 1 : d.ts[e] > this.until || this.arriving.has(id) ? -1 : this.focus ? 0 : 1;
      if (real) home.set(id, p);
    };
    // Dots keep the order of the record, so an index means the same everywhere.
    for (let e = 0; e < count; e++) put(e, Math.max(0, place[e]), t.of[e], e);
    ghosts.forEach((w, k) => put(count + k, w, own![w], -1));

    const other = this.body !== body && !!this.body && !this.dive && !this.calm && moved && this.uni.uMix.value < 0.5 && this.wornAs !== `${name}${whole}`, came = other ? this.cloud() : null; if (other) this.grew = body.parts?.length ? { ...this.span } : { ...this.span, ...this.roomy() }; this.wornAs = `${name}${whole}`; this.dressed = name;
    // Another shape is whole again. An organ that is left for its cells and come back to is still among the others.
    if (this.body !== body && !this.within && !(body.parts?.length && (this.was || this.body?.parts?.length))) this.closer.burst.reset();
    this.was = this.within;
    this.geo.dispose();
    const set = (name: string, a: Float32Array, k: number) => { const b = new THREE.BufferAttribute(a, k); this.geo.setAttribute(name, b); return b; };
    set("position", to, 3); set("from", from, 3); set("to", to, 3); set("alt", alt, 3); set("was2", was2, 3); set("fan", fan, 3); set("apart", apart, 3); set("tint", tint, 3); set("lie", lie, 4); set("kind", kind, 4); set("part", part, 3);
    set("zone", Float32Array.from({ length: total }, (_, i) => (i < count && body.parts?.length ? body.zone![Math.max(0, place[i])] + 0.25 * (body.turns?.at[Math.max(0, place[i])] ?? 0) : i < count && body.bones ? zoneOf(body.bones.at[Math.max(0, place[i])]) : -2)), 1);
    set("state", state, 3).setUsage(THREE.DynamicDrawUsage);

    // Specks still on their way to a body that is gone have nowhere to go.
    if (this.body !== body) { this.faced = null; if (!came) { this.dry(); this.uni.uPour.value = 1; } this.wire(body); }
    const close = nearest(body);
    if (close) {
      const paint = new Uint8Array(close.length * 3), ink = rgb(this.look.rest || this.look.text || inkOn(this.look.page)), bytes = [...colors, ink].map((c) => c.map((v) => Math.round(v * 255)));
      for (let j = 0; j < close.length; j++) { const w = close[j]; if (w < 0) continue; const c = bytes[own[w]] ?? bytes[colors.length]; paint[j * 3] = c[0]; paint[j * 3 + 1] = c[1]; paint[j * 3 + 2] = c[2]; }
      // When the organs change hands, their colour runs over with the dots.
      const had = this.dust.geometry.getAttribute("own"), eased = whole && this.body === body && moved && !this.calm && !this.dive && had?.array.length === paint.length; if (eased) this.dust.geometry.setAttribute("wasOwn", had);
      this.dust.geometry.setAttribute("own", new THREE.BufferAttribute(paint, 3, true)); this.uni.uDye.value = eased ? 0 : 1;
    }
    if (this.dive?.dir === 1 && !grown) { const own = this.dust.geometry.getAttribute("own"); this.sow(this.dive, name, body, own ? (own.array as Uint8Array) : null, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, this.front0(), 0, "XYZ"))); }
    if (this.dive?.trip.spots) this.bud(this.dive);
    if (came) this.pourIn(came, body, to.subarray(0, count * 3));
    this.painted = { like, t, own, ghosts };
    const picked = this.selected >= 0 ? this.ids[this.selected] : this.wants ?? -1; this.wants = null;
    // New colours alone leave the fibres where they are.
    const still = this.body === body && rest0.size === home.size && d.ids.every((id) => { const a = rest0.get(id), b = home.get(id)!; return !!a && a[0] === b[0] && a[1] === b[1] && a[2] === b[2]; }) && d.ids.every((id, i) => this.ids[i] === id);
    const first = !this.body; if (this.body !== body) this.limbs.still(); this.body = body; this.findHeart(body);
    // While nearly everything is outline, the outline has the connections too.
    this.zones = body.parts?.length ? Uint8Array.from(place, (w) => body.zone![Math.max(0, w)]) : undefined;
    this.joints = body.bones ? Uint8Array.from(place, (w) => body.bones!.at[Math.max(0, w)]) : undefined;
    this.stalk = body.stalk ? Uint8Array.from(place, (w) => (w >= body.stalk![0] && w < body.stalk![1] ? 1 : 0)) : undefined;
    this.rim = edge ? Uint8Array.from(place, (w) => (w >= 0 && w < body.rim! ? 1 : 0)) : undefined;
    const inks = colors.map((c) => c.map((v) => Math.round(v * 255)) as RGB), plain = rgb(this.look.rest || this.look.text || inkOn(this.look.page)).map((v) => Math.round(v * 255)) as RGB;
    const whose = own; this.owns = (w) => inks[whose[w]] ?? plain;
    this.holds = new Int32Array(n).fill(-1); place.forEach((w, e) => { if (w >= 0) this.holds[w] = e; }); this.felt.of = null;
    this.tone();
    const same = this.data?.ids === d.ids; this.data = d;
    this.folders = folders;
    // Only where nearly every dot stays can its connections stay too. Otherwise they would hang in the air while the dots travel.
    let gone = 0; if (grew) for (const [id, a] of rest0) { const b = home.get(id)!; if ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 > 0.01) gone++; }
    const steady = grew && gone < rest0.size * 0.4;
    this.home = home;
    this.ids = d.ids;
    this.at = new Map(d.ids.map((id, i) => [id, i]));
    // Fibres begun for places that are gone are given up, also when the shape's name already matched.
    if (!still) { this.stays = steady && (!!this.spun || this.stays); this.fading = !!this.spun && (same || grew); this.spun = ""; this.places++; }
    this.selected = this.at.get(picked) ?? -1;
    this.lit = new Float32Array(count).fill(1); if (this.toLight?.by === d) { this.base = this.toLight.of; this.toLight = null; } if (this.base) this.hint(null);
    this.refocus();
    this.uni.uState.value?.dispose();
    const lanes = Math.max(1, Math.ceil(count / 1024));
    this.uni.uState.value = new THREE.DataTexture(new Float32Array(lanes * 1024).fill(1), 1024, lanes, THREE.RedFormat, THREE.FloatType);
    this.uni.uState.value.needsUpdate = true;
    const dye = new Uint8Array(lanes * 4096);
    for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) dye[i * 4 + k] = Math.round(tint[i * 3 + k] * 255);
    // What it is part of travels in the same picture, for the connections.
    if (this.zones) for (let i = 0; i < count; i++) dye[i * 4 + 3] = this.zones[i] + 1;
    else if (this.joints) for (let i = 0; i < count; i++) dye[i * 4 + 3] = this.joints[i] === STILL ? 0 : 101 + this.joints[i];
    this.uni.uTint.value?.dispose();
    this.uni.uTint.value = new THREE.DataTexture(dye, 1024, lanes);
    this.uni.uTint.value.needsUpdate = true;
    this.queue = [];
    this.nameParts(t);
    const many = new Map<number, number>(); this.zones?.forEach((z) => many.set(z, (many.get(z) ?? 0) + 1));
    this.closer.want = grown ? { chats, notes: count - chats, whole } : null;
    this.tellBurst(); this.lives = tenants; this.closer.label(body.parts ?? [], many, new Map(PARTS.flatMap((p, z) => { const f = whole && z > SKULL && leads(d.ids.flatMap((_, e) => (this.zones![e] === z ? [e] : [])), d.folder, tenants[p.key]) ? folders.find((f) => f.id === tenants[p.key]) : null; return f ? [[z, f.name] as const] : []; }))); { const open = this.openKey; if (!into || this.calm) this.closer.goal = null; if (open && partOf(body, open)) { if (into && this.calm) this.closer.jump(into, body, this.dye, 0.01); this.setPart(open, true); if (into) this.closer.go(into, body, this.dye); this.enter(partOf(body, open)!, true); } else if (this.closer.part && !partOf(body, this.closer.part.key)) this.closer.drop(0.01); }
    this.uni.uBare.value = count ? Math.max(0, 0.55 - count / 500) : 1;
    this.small = steady; this.uni.uMove.value = moved && !this.calm ? 0 : 1; this.flown = came ? 1.9 : 1.3; if (came) this.patter(1.9);
    if (this.unstood) { this.unstood = false; if (this.dive) { const yaw = this.closer.face ?? this.front0(), pitch = into ? 0.04 : 0.1; this.yaw = yaw; this.pitch = pitch; this.sweep(yaw, pitch); } else this.stand(); }
    // Nothing has been seen yet, so there is nothing to turn away from.
    if (first && this.mixGoal <= 0.5) { this.toward = this.front0(); this.yaw = this.closer.face ?? this.toward; this.pitch = into ? 0.04 : 0.1; this.goal = null; }
    else if (this.toward !== this.front0() && this.mixGoal <= 0.5 && this.faced === null && !into && !this.dive && !this.flight) this.stand();
    this.sizes();
    // The arrangement usually changes along with the record, so it is made once, after both are known.
    this.owed = true;
    queueMicrotask(() => {
      if (!this.owed || !this.sight) return;
      // While a shape is all you see, the arrangement can wait for a quiet moment.
      if (this.mixGoal > 0 || this.uni.uMix.value > 0.001) { this.arrange(grew && !this.calm, grew); return; }
      this.owed = false; this.due = true; clearTimeout(this.quietly);
      const quiet = () => { this.idle = requestIdleCallback(() => { if (this.dive || this.closer.moving) { this.quietly = window.setTimeout(quiet, 900); return; } if (this.due && !this.ended && this.selected < 0 && !this.hot && this.mixGoal <= 0) this.arrange(false, true); }); };
      this.quietly = window.setTimeout(quiet, 2600);
    });
  }
  /** Where every dot is on its way to a new place, and how large the new ones are by now. */
  private midway() {
    const a = (k: string) => this.geo.getAttribute(k).array, from = a("from"), to = a("to"), kind = a("kind"), home = new Map<number, RGB>(), size = new Map<number, number>();
    this.ids.forEach((id, i) => { const k = come(this.uni.uMove.value, kind[i * 4 + 2]), was = kind[i * 4 + 1]; home.set(id, [0, 1, 2].map((c) => from[i * 3 + c] + (to[i * 3 + c] - from[i * 3 + c]) * k) as RGB); if (was < 1) size.set(id, was + (1 - was) * k); });
    this.arrived = size; return home;
  }
  private arrived: Map<number, number> | null = null;
  /** One entry more in the same shape. Its connections and its solid inside stay until the new ones are there. */
  private stays = false; private small = false;
  /** What the dots were painted by. */
  private painted: { like: string; t: Tinting; own: Int16Array; ghosts: number[] } | null = null;
  /** New colours on dots that stay where they are. Quick enough to follow a hand that drags through the colours. */
  private repaint(t: Tinting) {
    const { own, ghosts } = this.painted!, count = this.ids.length, bytes = (c: RGB) => c.map((v) => Math.round(v * 255)) as RGB; this.painted!.t = t;
    const colors = t.keys.map((g) => rgb(this.shade(g.color))), grey = rgb(this.shade(-1)), inks = colors.map(bytes), plain = bytes(rgb(this.look.rest || this.look.text || inkOn(this.look.page)));
    const tint = this.geo.getAttribute("tint") as THREE.BufferAttribute, dye = this.uni.uTint.value!.image.data as Uint8Array;
    for (let i = 0; i < count + ghosts.length; i++) { const g = i < count ? t.of[i] : own[ghosts[i - count]], c = colors[g] ?? grey; tint.setXYZ(i, c[0], c[1], c[2]); if (i < count) for (let k = 0; k < 3; k++) dye[i * 4 + k] = Math.round(c[k] * 255); }
    tint.needsUpdate = true; this.uni.uTint.value!.needsUpdate = true; this.owns = (w) => inks[own[w]] ?? plain;
    const coat = (g: THREE.BufferGeometry, near: Int32Array | null | undefined) => { const a = g.getAttribute("own") as THREE.BufferAttribute | undefined; if (!a || !near) return; const to = a.array as Uint8Array; for (let j = 0; j < near.length; j++) { if (near[j] < 0) continue; const c = inks[own[near[j]]] ?? plain; to[j * 3] = c[0]; to[j * 3 + 1] = c[1]; to[j * 3 + 2] = c[2]; } a.needsUpdate = true; };
    coat(this.dust.geometry, nearest(this.body!)); this.closer.repaint(coat, this.body!);
    for (const p of this.parts) { const color = this.shade(t.keys[t.of[p.own[0]]].color), dot = p.el.firstElementChild as HTMLElement; p.color = color; dot.style.setProperty("--c", color); dot.style.background = color; }
    if (this.layout && !this.due) this.tinge(); else this.due = true;
    if (this.selected >= 0) this.string(this.links, this.selected, this.near);
  }
  private quietly = 0; private wornAs = ""; /** The shape the dots are in, and when another one was asked for. */ private dressed = ""; private wished = -1e9; private ebb: THREE.Points | null = null; private flown = 1.3;
  /** Every dot on screen: where it is now, which way it faces and its colour. */
  private cloud() {
    // What was still on its way into a brain turns round where it is.
    const g = (this.ebb && this.uni.uPour.value < 0.6 && this.dust.geometry.getAttribute("position").count < 500 ? this.ebb : this.dust).geometry, at = (n: string) => g.getAttribute(n)?.array as Float32Array | undefined, p = at("position"), face = at("face"), own = at("own"), speck = at("speck"), was = at("wasAt"), n = p ? p.length / 3 : 0, t = this.uni.uPour.value;
    // Entries find their own way. Only where there is hardly anything else do specks come out of them.
    const real = n < 500 ? [...this.home.values()] : [], ink = this.geo.getAttribute("tint")?.array, all = n + real.length, pos = new Float32Array(all * 3), turn = new Float32Array(all * 3), dye = new Uint8Array(all * 3);
    if (p) { pos.set(p); const z = at("zone"); if (z && this.joints && (this.limbs.moving || this.look.follow)) for (let i = 0; i < n; i++) if (z[i] < -9.5) this.limbs.of(-10 - z[i], [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]).toArray(pos, i * 3); if (z && this.body?.parts && this.closer.burst.clock > 0) for (let i = 0; i < n; i++) { const o = this.closer.burst.of(Math.round(z[i]), p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); for (let c = 0; c < 3; c++) pos[i * 3 + c] += o[c]; } if (face) turn.set(face); if (own) dye.set(own); }
    if (p && was && t < 1) for (let i = 0; i < n; i++) { const a = speck![i * 3 + 1] * 91.7 + speck![i * 3 + 2] * 37.3, k = gone(t, a - Math.floor(a)); for (let c = 0; c < 3; c++) pos[i * 3 + c] = was[i * 3 + c] + (p[i * 3 + c] - was[i * 3 + c]) * k; }
    real.forEach((q, i) => { pos.set(q, (n + i) * 3); if (ink) for (let c = 0; c < 3; c++) dye[(n + i) * 3 + c] = ink[i * 3 + c] * 255; });
    return { n, pos, turn, dye, order: p && !real.length ? rows(p) : rows(pos), speck: speck?.slice(0, n * 3), kind: at("kind")?.slice(0, n) };
  }
  /** Lets the dots of the last shape flow into the new one. What there is no room for goes along and fades. */
  private pourIn(from: ReturnType<BrainScene["cloud"]>, body: Body, dots: Float32Array) {
    const pick = (a: Float32Array | Uint8Array, by: Uint32Array) => { const out = a instanceof Uint8Array ? new Uint8Array(by.length * 3) : new Float32Array(by.length * 3); for (let j = 0; j < by.length; j++) { const i = by[j] * 3; out[j * 3] = a[i]; out[j * 3 + 1] = a[i + 1]; out[j * 3 + 2] = a[i + 2]; } return out; };
    const come = (g: THREE.BufferGeometry, by: Uint32Array) => { g.setAttribute("wasAt", new THREE.BufferAttribute(pick(from.pos, by), 3)); g.setAttribute("wasFace", new THREE.BufferAttribute(pick(from.turn, by), 3)); g.setAttribute("wasOwn", new THREE.BufferAttribute(pick(from.dye, by), 3, true)); };
    this.dry(); this.uni.uPour.value = 0; this.nerveIn = 0;
    if (body.dust.n) come(this.dust.geometry, pairs(from.order, rows(body.dust.pos)));
    if (from.n < 500 || body.dust.n > from.n * 0.4 || !dots.length) return;
    // A brain is made of entries alone. The specks of what was there before run into them.
    const g = new THREE.BufferGeometry(), to = pairs(rows(dots), from.order), end = pick(dots, to) as Float32Array, self = Uint32Array.from({ length: from.n }, (_, i) => i);
    g.setAttribute("position", new THREE.BufferAttribute(end, 3)); come(g, self); g.setAttribute("face", g.getAttribute("wasFace")); g.setAttribute("own", g.getAttribute("wasOwn"));
    g.setAttribute("speck", new THREE.BufferAttribute(from.speck!, 3)); g.setAttribute("kind", new THREE.BufferAttribute(from.kind!, 1)); g.setAttribute("zone", new THREE.BufferAttribute(new Float32Array(from.n).fill(-2), 1));
    this.ebb = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...this.uni, uEbb: { value: 1 } }, vertexShader: DUST, fragmentShader: DUST_FILL, transparent: true, depthWrite: false }));
    this.ebb.frustumCulled = false; this.ebb.renderOrder = 1; this.rig.add(this.ebb);
  }
  private dry() { if (!this.ebb) return; this.rig.remove(this.ebb); this.ebb.geometry.dispose(); (this.ebb.material as THREE.Material).dispose(); this.ebb = null; }
  /** Which entries draw the outline of the brain. */
  private rim: Uint8Array | undefined; private stalk: Uint8Array | undefined;
  private owed = false; private patches: { body: Body; key: string; own: Int16Array }[] = [];
  /** Has the places shared out beside the page if it can, and then `again` is called. */
  private deal(body: Body, key: string, fields: Field[], join: (own: Int16Array[]) => Int16Array, again: () => void) {
    const keep = (own: Int16Array[]) => { const all = join(own); this.patches = [{ body, key, own: all }, ...this.patches].slice(0, 12); return all; }, here = () => { const job = shared(fields); for (;;) { const r = job.next(); if (r.done) return keep(r.value); } };
    if (!helped()) return here();
    share(fields).then(keep, (e) => { console.error(e); here(); }).then(again); return null;
  }
  /** Which patch of the body each spot belongs to. The last few are kept, so switching back is instant. */
  private patch(body: Body, n: number, sizes: number[], again: () => void) {
    const key = sizes.join(), known = this.patches.find((p) => p.body === body && p.key === key);
    if (known) return known.own;
    return this.deal(body, key, [{ n, pos: body.lay ?? body.pos, mirror: body.mirror === 0 && body.lay ? 2 : body.mirror, whole: !["brain", "spine", "nerves"].includes(this.look.body), sizes }], (own) => own[0], again);
  }

  /** The same for the body that grows, where the brain, the cord and the bones each have entries of their own. */
  private patchParts(body: Body, parts: { who: number[]; where: number[]; mine?: number }[], of: ArrayLike<number>, G: number, again: () => void) {
    // An organ is mostly the colour of its project, also when there is little of it to go round.
    const sizes = parts.map(({ who, mine }) => { const s = new Array<number>(G).fill(mine === undefined ? who.length * 0.004 + 1 : 0); for (const e of who) s[of[e]]++; if (mine !== undefined && mine >= 0) s[mine] = Math.max(1, s[mine], (who.length - s[mine]) * 4); else if (mine !== undefined && !who.length) s[0] = 1; return s; }), key = sizes.map((s) => s.join()).join("|"), known = this.patches.find((p) => p.body === body && p.key === key);
    if (known) return known.own;
    const used = parts.map((_, z) => z).filter((z) => parts[z].where.length), kinds = sizes.map((s) => s.flatMap((v, g) => (v ? [g] : [])));
    const fields = used.map((z): Field => { const { where } = parts[z], pos = new Float32Array(where.length * 3); where.forEach((w, i) => { for (let k = 0; k < 3; k++) pos[i * 3 + k] = body.lay![w * 3 + k]; }); return { n: where.length, pos, mirror: z ? 0 : 2, whole: z > 0, sizes: kinds[z].map((g) => sizes[z][g]) }; });
    return this.deal(body, key, fields, (all) => { const own = new Int16Array(body.n); used.forEach((z, k) => all[k].forEach((g, i) => { own[parts[z].where[i]] = kinds[z][g]; })); return own; }, again);
  }

  /** The nerves that belong to this body. */
  private wire(body: Body) {
    if (this.nerves) { this.rig.remove(this.nerves); this.nerves.geometry.dispose(); (this.nerves.material as THREE.Material).dispose(); this.nerves = null; }
    this.nerveIn = 0;
    this.dust.geometry.dispose();
    this.dust.geometry = new THREE.BufferGeometry();
    this.dust.geometry.setAttribute("position", new THREE.BufferAttribute(body.dust.pos, 3)); this.dust.geometry.setAttribute("speck", new THREE.BufferAttribute(body.dust.speck, 3)); this.dust.geometry.setAttribute("face", new THREE.BufferAttribute(body.dust.face, 3)); this.dust.geometry.setAttribute("kind", new THREE.BufferAttribute(body.dust.kind, 1));
    this.dust.geometry.setAttribute("zone", new THREE.BufferAttribute(body.bones ? Float32Array.from(body.bones.dust, zoneOf) : body.dust.zone ? Float32Array.from(body.dust.zone, (z, i) => z + 0.25 * (body.turns?.dust[i] ?? 0)) : new Float32Array(body.dust.n).fill(-2), 1));
    this.dust.visible = body.dust.n > 0;
    this.core.geometry.dispose(); this.core.geometry = new THREE.BufferGeometry();
    this.back = true;
    if (body.core) {
      this.core.geometry.setAttribute("position", new THREE.BufferAttribute(body.core, 3));
      const beats = new Float32Array(body.core.length / 3); if (!body.parts) beats.fill(1); else for (const c of body.cores ?? []) if (c.zone === HEART) beats.fill(1, c.from, c.to);
      const zone = body.bones?.core.length ? Float32Array.from(body.bones.core, zoneOf) : new Float32Array(beats.length).fill(-2); if (body.parts) for (const c of body.cores ?? []) zone.fill(c.zone, c.from, c.to); body.turns?.core.forEach((on, i) => { if (on) zone[i] += 0.25; }); this.core.geometry.setAttribute("zone", new THREE.BufferAttribute(zone, 1));
      this.core.geometry.setAttribute("beats", new THREE.BufferAttribute(beats, 1));
    }
    this.spare = body.spare ?? 0; this.drawAs();
    const s = body.strands;
    if (!s.n) return;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("a", new THREE.InstancedBufferAttribute(s.a, 3)); g.setAttribute("b", new THREE.InstancedBufferAttribute(s.b, 3)); g.setAttribute("m", new THREE.InstancedBufferAttribute(s.m, 4));
    g.instanceCount = s.n;
    this.nerves = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.uni, vertexShader: NERVE, fragmentShader: NERVE_FILL, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.nerves.frustumCulled = false;
    this.nerves.renderOrder = 1;
    this.nerves.visible = this.look.nerveStyle === "lines";
    this.rig.add(this.nerves);
  }

  /** `of` is the record the filter counts in. The one on screen can still be the one before it. */
  setSight(s: Sight, pass: ((i: number) => boolean) | null, of = this.data) {
    const fresh = !this.sight || this.sight.s.kind !== s.kind || this.sight.s.mode !== s.mode || this.sight.s.flat !== s.flat;
    this.sight = { s, pass }; this.passOf = pass && of;
    this.splitGoal = s.split && !(this.flight && !this.flight.leaving) ? 1 : 0;
    this.setMix(s.mix);
    if (fresh) { this.faced = null; this.back = true; this.wheeled = { z: s.mix > 0.5 ? 1 : this.wheeled?.z ?? this.zoom, by: null }; }
    // Nobody sees the arrangement while the body is there, so it waits until it is asked for.
    if (this.mixGoal <= 0 && this.uni.uMix.value < 0.001) this.due = true; else this.arrange(true, true);
    if (fresh) this.stand();
  }
  private apart = 0; private due = false; private took = 0.016; private passOf: BrainData | null = null;
  setMix(v: number) { const was = this.mixGoal > 0.5; if (was !== v > 0.5) this.patter(1); this.mixGoal = v; if ((this.due || !this.layout) && v > 0) this.arrange(true, true); if (was !== v > 0.5) { this.back = true; this.stand(); } }
  /** Turns to the side a drawing or a body is best seen from. */
  stand() {
    this.unfaced = !!this.awaited && this.mixGoal > 0.5;
    this.faced = null; this.spin = this.tilt = this.swing = this.rest = 0;
    this.goal = this.mixGoal > 0.5 ? (this.layout?.face ?? null) : [this.toward = this.front0(), 0.1];
  }
  /** The side it was last turned to. A body with bones is seen from the other one, and that is only known once it is here. */
  private toward = 0;
  /** The dots can be heard as they take their places, but not when they are first put there. */
  private patter(secs: number) { if (this.raf && !this.calm && !this.reel && !this.flight && !this.homing && this.data?.ids.length && this.uni.uGrow.value >= 1) this.heard = { secs, wait: 1 }; }
  /** It starts when they do. Working out another shape can take a moment, and so can its first frame. */
  private heard: { secs: number; wait: number } | null = null;
  private front0() { const b = this.look.body; return b === "nerves" ? Math.PI : b === "spine" ? 2.55 : b === "grown" ? (this.closer?.burst.on ? OPENED.front : this.look.whole || this.body?.parts?.length ? 0.3 : 2.55) : b === "lungs" ? 0.04 : b === "eye" ? 0.2 : b === "ear" || b === "heart" ? 0 : b === "foot" ? 0.95 : b === "skull" ? 0.2 : b === "skeleton" ? 0.3 : b === "gallbladder" ? -0.6 : b === "hand" || b === "gut" || b === "liver" || b === "stomach" || b === "kidneys" || b === "thyroid" || b === "airways" ? 0.14 : 0.42; }
  /** Whether what is shown now are the cells of an organ in the whole body. */
  within = false; private was = false;
  setEdges(e: Edges) {
    if (this.reel) { this.set!.edges = e; return; }
    if (JSON.stringify(e) === JSON.stringify(this.edges)) return;
    this.edges = e;
    // With a panel gone there can be far more room than the picture was laid out for. Then it spreads out into it. On a phone a sheet takes half the height, so there it is laid out for both.
    clearTimeout(this.wider);
    this.wider = window.setTimeout(() => { if (this.flight) return; const now = this.room(), w = this.made.w / now.w, h = this.made.h / now.h; if (this.layout && (PHONE ? !e.card && Math.abs(Math.log(w / h)) > 0.12 : Math.max(w, h) < 0.85)) this.arrange(true); }, 260);
  }
  /** The picture only scales when a panel or the window changes. It is laid out again once a window of another shape has settled, in one step. */
  private soon() {
    clearTimeout(this.late);
    this.late = window.setTimeout(() => {
      // Nothing moves around the person inside.
      if (this.flight) return;
      const now = this.room(), a = this.made.w / this.made.h, b = now.w / now.h;
      if (this.layout && Math.abs(Math.log(a / b)) > 0.12) this.arrange(false, true);
    }, 220);
  }
  /** Where the picture may go. In a narrow window the panels lie over it. */
  /** What the names next to a whole body need when the window is narrow. */
  private beside = 0;
  private clear(): Edges { const e = this.edges; return this.size.w - e.l - e.r < 260 ? { ...e, l: Math.min(e.l, 20), r: e.card ? e.r : 20 } : e; }
  private get bare() { return !!this.reel?.edges && !this.look.tags; }
  private room() { const { w, h } = this.size, e = this.clear(), px = TALL / h; return { w: Math.max(260, w - e.l - e.r - (e === this.edges ? 24 : 0)) * px, h: Math.max(180, h - e.t - e.b - 16) * px, px, grit: PHONE ? px * 0.6 : px, ...(this.bare && { bare: true }) }; }

  private laid: { data: BrainData; folders: Folder[]; pass: unknown; like: string; a: ReturnType<typeof arrange> } | null = null;
  /** The arrangement a thread is working out, and whether it is to be turned to its best side then. */
  private awaited: object | null = null; private unfaced = false;
  private arrange(glide: boolean, later = false) {
    // With nothing left to show, what was drawn goes too.
    if (!this.data || !this.sight || (!this.ids.length && !this.layout)) return;
    // The record this filter is for is still on its way, and asks again when it is there.
    if (this.passOf && this.passOf !== this.data) { this.due = true; return; }
    this.owed = this.due = false;
    const s = this.sight.s, room = this.room();
    // Another shape leaves the arrangement as it is.
    const like = JSON.stringify([s, room, Math.floor(Date.now() / 36e5)]), was = this.laid;
    const kept = was && was.data === this.data && was.folders === this.folders && was.pass === this.sight.pass && was.like === like;
    // A thread works it out while the picture goes on moving. What is there stays until then.
    if (!kept && later && (this.layout || this.mixGoal <= 0) && helped() && this.ids.length > 400) {
      const { data, folders } = this, pass = this.sight.pass, mine = (this.awaited = {});
      lay({ data, folders, sight: s, pass: pass && Uint8Array.from(data.ids, (_, i) => (pass(i) ? 1 : 0)), room }).then((a) => { if (this.awaited !== mine || this.ended) return; this.laid = { data, folders, pass, like, a }; this.arrange(glide); if (this.unfaced) this.stand(); }, () => { if (this.awaited === mine && !this.ended) { this.arrange(glide); if (this.unfaced) this.stand(); } });
      return;
    }
    this.awaited = null;
    const a = kept ? was.a : arrange(this.data, this.folders, s, this.sight.pass, room);
    this.laid = { data: this.data, folders: this.folders, pass: this.sight.pass, like, a };
    // Laid out for another shape of window, it starts at the size it was drawn at.
    this.made = room; if (!glide || !this.layout) this.fit = 1;
    this.mark(null); this.lineWas = null; this.lineOn = 0;
    // The card of the entry that was pointed at closes before the dots set off.
    if (this.over !== null || this.aim !== null) { this.over = this.aim = this.wish = null; this.hooks.hover(null, 0, 0, null); }
    const old = this.layout;
    const alt = this.geo.getAttribute("alt") as THREE.BufferAttribute, was2 = this.geo.getAttribute("was2") as THREE.BufferAttribute, part = this.geo.getAttribute("part") as THREE.BufferAttribute, fan = this.geo.getAttribute("fan") as THREE.BufferAttribute, to = this.geo.getAttribute("to").array;
    const n = this.ids.length, own = this.geo.getAttribute("kind").array;
    for (let i = 0; i < n; i++) {
      const sw = come(this.uni.uSwap.value, own[i * 4 + 2]);
      if (glide && old) {
        for (let k = 0; k < 3; k++) was2.array[i * 3 + k] += (alt.array[i * 3 + k] + (k < 2 ? fan.array[i * 3 + k] * this.uni.uFan.value : 0) - was2.array[i * 3 + k]) * sw;
        part.array[i * 3 + 2] += (part.array[i * 3 + 1] - part.array[i * 3 + 2]) * sw;
      } else if (old) part.array[i * 3 + 2] = 1;
      part.array[i * 3 + 1] = a.on[i];
      for (let k = 0; k < 3; k++) alt.array[i * 3 + k] = a.on[i] ? a.pos[i * 3 + k] : old ? was2.array[i * 3 + k] : to[i * 3 + k];
      this.placed.set(this.ids[i], [alt.array[i * 3], alt.array[i * 3 + 1], alt.array[i * 3 + 2]]);
    }
    for (let i = 0; i < n; i++) { fan.array[i * 3] = a.fan?.[i * 2] ?? 0; fan.array[i * 3 + 1] = a.fan?.[i * 2 + 1] ?? 0; }
    alt.needsUpdate = was2.needsUpdate = part.needsUpdate = fan.needsUpdate = true;
    this.uni.uAltWas.value = old ? this.uni.uAltWas.value + (this.uni.uAlt.value - this.uni.uAltWas.value) * come(this.uni.uSwap.value, 0) : this.speck(a.dot);
    this.uni.uAlt.value = this.speck(a.dot);
    // The same graph with newer entries or in a new space: the old specks melt into the new ones, and nothing goes dark.
    const key = JSON.stringify([s.kind, s.mode, s.first, s.firstOrder, s.then, s.thenOrder, s.counts, s.scatter, s.flat, s.unsorted, s.keep, s.merge]);
    this.quiet = !!old && !this.calm && key === this.drew && this.mixGoal > 0.5 && (this.quiet || this.uni.uSwap.value >= 1);
    const other = key !== this.drew; this.drew = key;
    const move = glide && !!old && !this.calm;
    if (move && other && this.mixGoal > 0.5) this.patter(1.1);
    this.uni.uSwap.value = move ? 0 : 1;
    this.layout = a;
    // At the start the choice of form can come before the entries do. Then this is the first moment its best side is known.
    if (!old && this.mixGoal > 0.5) this.stand();
    if (!this.quiet && move) this.lineIn = 0;
    this.pour(move);
    this.draw();
    this.hooks.told({ ask: a.ask, answer: a.answer });
    if (this.selected >= 0) { this.refocus(); this.linkFade = 0; }
    this.tie(null);
  }

  /** New colours for an arrangement that stays as it is. */
  private tinge() {
    const a = this.layout!, l = this.look, ink = rgb(l.rest || l.lines || l.text || inkOn(l.page)), c = this.drawn.geometry.getAttribute("ink") as THREE.BufferAttribute | undefined;
    if (c) { a.inks.forEach((k, i) => { const [r, g, b] = this.inkOf(k, ink); c.setXYZ(i, r, g, b); }); c.needsUpdate = true; }
    for (const t of this.tags) { t.color = undefined; if (t.ink !== undefined) t.el.style.color = this.wordOf(t.ink, ink); }
    const hue = this.sand?.points.geometry.getAttribute("hue") as THREE.BufferAttribute | undefined, tint = this.geo.getAttribute("tint")?.array, line = this.uni.uInk.value.toArray(), dim = this.dim();
    if (hue && tint && hue.count === a.grainOf.length) { for (let j = 0; j < hue.count; j++) { const i = a.grainOf[j]; if (i === -1 || i === -2) continue; for (let k = 0; k < 3; k++) hue.array[j * 3 + k] = Math.round((i < 0 ? (i === -4 ? dim : line)[k] : tint[i * 3 + k]) * 255); } hue.needsUpdate = true; }
  }
  /** The colour of what only stands behind the entries. */
  private dim() { const page = this.uni.uPage.value.toArray(); return this.uni.uInk.value.toArray().map((v, k) => v * 0.4 + page[k] * 0.6); }
  private inkOf(k: Ink, ink: RGB): RGB { return k === "ink" ? ink : k === "up" ? rgb("#2fd07a") : k === "down" ? rgb("#ff5a4e") : rgb(this.shade(k)); }
  private wordOf(k: Ink, ink: RGB) { const [r, g, b] = this.inkOf(k, ink).map((v) => Math.round((v + (ink[0] - v) * 0.25) * 255)); return `rgb(${r}, ${g}, ${b})`; }
  /** The thin lines and the words of an arrangement. */
  private draw() {
    const a = this.layout!, l = this.look, ink = rgb(l.rest || l.lines || l.text || inkOn(l.page));
    const n = a.strength.length, c = new Float32Array(n * 4), g = new THREE.InstancedBufferGeometry();
    a.strength.forEach((v, i) => c.set([...this.inkOf(a.inks[i], ink), Math.min(1, v)], i * 4));
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const ends = new THREE.InstancedInterleavedBuffer(new Float32Array(a.lines), 6);
    g.setAttribute("a", new THREE.InterleavedBufferAttribute(ends, 3, 0)); g.setAttribute("b", new THREE.InterleavedBufferAttribute(ends, 3, 3));
    g.setAttribute("ink", new THREE.InstancedBufferAttribute(c, 4)); g.setAttribute("thick", new THREE.InstancedBufferAttribute(Float32Array.from(a.strength, (v) => (v > 1 ? 2.5 : v > 0.7 ? 1.35 : 0.9)), 1));
    g.instanceCount = n;
    this.drawn.geometry.dispose();
    this.drawn.geometry = g;

    this.rehand(); if (this.told) { this.told = false; this.hint(null); }
    this.tags = [];
    this.farewell(this.labels);
    // In order of weight: where two labels would overlap, the one for more entries stays.
    for (const t of [...a.labels].sort((x, y) => y.rank - x.rank).slice(0, 160)) {
      const el = document.createElement("span");
      el.className = t.kind;
      el.textContent = t.text; if (t.full) el.title = t.full;
      if (t.ink !== undefined && t.ink !== "ink") el.style.color = this.wordOf(t.ink, ink);
      if (t.ids) { const own = new Set(t.ids); 
        // Only a hand that points at a name counts, not a name that drifts under a resting one.
        let on = false;
        el.onmousemove = (e) => { if (!on && !e.buttons && (e.movementX || e.movementY)) { on = this.told = true; this.hint(own); if (!this.touch) this.cast(el, own, 320); } };
        el.onmouseleave = () => { if (on) { on = this.told = false; if (this.grip?.rest) this.unhand(); if (!this.grip?.on) this.hint(null); } };
      }
      this.labels.append(el);
      this.tags.push({ el, ink: t.ink === "ink" ? undefined : t.ink, ids: t.ids, x: t.x, y: t.y, z: t.z, out: t.out, w: 0, h: 0, ax: t.a === 0 ? 0.5 : t.a < 0 ? 1 : 0, ay: t.up === 1 ? 1 : t.up === -1 ? 0 : 0.5, turn: t.turn, seen: -1, row: t.row, clear: t.clear });
    }
    for (const t of this.tags) { t.w = t.el.offsetWidth; t.h = t.el.offsetHeight; }
    this.veil.clear();
  }

  /** Fills the arrangement with its grain. The grain that was there fades out. */
  private pour(glide: boolean) {
    const a = this.layout!, n = a.grainOf.length, tint = this.geo.getAttribute("tint").array, ink = this.uni.uInk.value.toArray(), up = rgb("#2fd07a"), down = rgb("#ff5a4e"), dim = this.dim();
    const seat = new Float32Array(n * 3), hue = new Uint8Array(n * 3), seed = new Uint8Array(n * 2);
    let r = 7;
    const rnd = () => (r = (r * 48271) % 2147483647) & 255;
    for (let j = 0; j < n; j++) {
      const i = a.grainOf[j], c = i === -1 ? up : i === -2 ? down : i === -4 ? dim : ink;
      for (let k = 0; k < 3; k++) { seat[j * 3 + k] = i < 0 ? a.grain[j * 3 + k] : a.pos[i * 3 + k]; hue[j * 3 + k] = Math.round((i < 0 ? c[k] : tint[i * 3 + k]) * 255); }
      seed[j * 2] = rnd(); seed[j * 2 + 1] = rnd();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(a.grain, 3)); g.setAttribute("seat", new THREE.BufferAttribute(seat, 3)); g.setAttribute("face", new THREE.Float32BufferAttribute(a.grainFace, 3));
    g.setAttribute("hue", new THREE.BufferAttribute(hue, 3, true)); g.setAttribute("seed", new THREE.BufferAttribute(seed, 2, true)); g.setAttribute("owner", new THREE.Float32BufferAttribute(a.grainOf, 1));
    if (this.sand) { if (glide && !this.calm) this.gone.push(this.sand); else this.empty(this.sand); }
    const on = { value: 0 }, out = { value: 0 }, deep = { value: a.round ? 1 : 0.3 };
    const points = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...this.uni, uOn: on, uOut: out, uDeep: deep }, vertexShader: SAND, fragmentShader: SAND_FILL, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
    points.frustumCulled = false;
    points.renderOrder = 1;
    if (a.balls.length) {
      const ball = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 40, 28), new THREE.MeshBasicMaterial({ colorWrite: false }), a.balls.length / 4), m = new THREE.Matrix4();
      for (let i = 0; i < a.balls.length / 4; i++) { const [x, y, z, r] = a.balls.slice(i * 4); ball.setMatrixAt(i, m.makeScale(r, r, r).setPosition(x, y, z)); }
      ball.frustumCulled = false; ball.renderOrder = -1; ball.visible = false; points.add(ball);
    }
    if (a.solid.length) {
      const body = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 6 }));
      body.geometry.setAttribute("position", new THREE.Float32BufferAttribute(a.solid, 3));
      body.frustumCulled = false; body.renderOrder = -1; body.visible = false; points.add(body);
    }
    this.sand = { points, on, out, deep, soft: this.quiet };
    this.rig.add(points);
    this.settle();
  }
  /** Overlapping specks never add up to white: the strongest one wins, on a dark page or a light one. */
  private settle() { for (const x of [this.sand, ...this.gone]) if (x) (x.points.material as THREE.ShaderMaterial).blendEquation = this.uni.uLight.value ? THREE.MinEquation : THREE.MaxEquation; }
  private empty(x: Sand) { for (const c of x.points.children) { const b = c as THREE.InstancedMesh; b.geometry.dispose(); (b.material as THREE.Material).dispose(); b.dispose?.(); } this.rig.remove(x.points); x.points.geometry.dispose(); (x.points.material as THREE.Material).dispose(); }

  private base: ((i: number) => number) | null = null;
  private hushed = false;
  /** 1 is bright, 0 is dimmed, -1 is hidden altogether. */
  /** The moment the brain is shown at. What came later isn't there yet. */
  private until = Infinity; private share = 1;
  setUntil(t: number | null, spark = false) {
    const v = t ?? Infinity, ts = this.data?.ts;
    if (ts) {
      const a = this.geo.getAttribute("state")?.array as Float32Array | undefined, fresh: number[] = [];
      let n = 0;
      for (let i = 0; i < ts.length; i++) if (ts[i] <= v) { n++; if (ts[i] > this.until && this.lit[i] >= 0.5) fresh.push(i); }
      this.share = ts.length ? n / ts.length : 1;
      if (spark && a && fresh.length < 500) for (const i of fresh) a[i * 3 + 1] = 0.85;
    }
    this.until = v;
  }
  /** Whether an entry can be seen and pointed at. */
  private there(i: number) { return (!this.closer.part || (this.zones?.[i] === this.closer.part.zone && this.closer.goal !== null)) && (this.focus ? this.focus.has(i) : this.lit[i] >= 0.5) && this.data!.ts[i] <= this.until; }
  /** The open entry and what it is connected to. While there is one, nothing else shows. */
  private focus: Set<number> | null = null; private near: number[] = [];
  private refocus() {
    const flat = this.uni.uMix.value > 0.5, part = this.geo.getAttribute("part")?.array, on = this.selected >= 0;
    this.near = this.kin.filter((o) => { const j = this.at.get(o); return j !== undefined && (!this.closer.goal || this.zones?.[j] === this.closer.goal.zone) && this.data!.ts[j] <= this.until && (!flat || !!part[j * 3 + 1]); });
    this.focus = on ? new Set([this.selected, ...this.near.map((o) => this.at.get(o)!)]) : null;
    if (on) this.hot = null;
    this.string(this.links, this.selected, this.near);
  }
  /** Draws for a film instead of for the window, and hands over every picture. */
  private reel: Reel | null = null; private set: { edges: Edges; zoom: number; pan: number[]; pose?: [number, number, number | null, number, [number, number] | null, THREE.Vector3] } | null = null;
  film(reel: Reel | null) {
    // A still that only changes its size goes on as it is.
    if (reel?.edges && this.reel) { this.reel = reel; this.edges = reel.edges; this.resize(); return; }
    if (reel && !this.reel) this.set = { edges: this.edges, zoom: this.zoom, pan: [this.panX, this.panY], ...(reel.edges && { pose: [this.yaw, this.pitch, this.faced, this.swing, this.goal, this.at0.clone()] }) };
    this.reel = reel; this.uni.uStill.value = reel?.edges ? 1 : 0;
    if (reel?.edges) { this.mouse = this.down = null; this.spin = this.tilt = 0; this.back = false; }
    const pose = this.set?.pose; if (!reel && pose) { [this.yaw, this.pitch, this.faced, this.swing, this.goal] = pose; this.at0.copy(pose[5]); this.spin = this.tilt = this.rest = 0; this.wheeled = null; this.back = false; }
    if (reel) { this.edges = reel.edges ?? { l: 40, r: 40, t: 56, b: 132 }; this.wheeled = null; this.zoom = 1; this.panX = this.panY = 0; this.at0.set(0, 0, 0); this.tie(null); this.mark(null); }
    else if (this.set) { this.edges = this.set.edges; this.zoom = this.set.zoom; [this.panX, this.panY] = this.set.pan; this.set = null; }
    this.resize();
    this.eased = { ...this.edges }; this.outer = this.edges.out ?? 0;
    this.arrange(true);
    const r = this.room(); this.fit = Math.max(0.8, this.made.w / r.w, this.made.h / r.h);
  }

  /** Turns or moves what a still picture shows, as a hand in the window would. */
  hand(dx: number, dy: number, slide: boolean) { if (slide || (this.mixGoal > 0.5 && !this.solid())) { this.wheeled = null; this.shift(dx, dy); } else this.turnBy(dx, dy); }
  /** Comes closer to a point of the picture, or goes back from it. */
  nearer(by: number, x: number, y: number) {
    if (this.glide) this.glide.zooms = false;
    const was = this.wheeled?.z ?? this.zoom, z = Math.max(0.5, Math.min(8, was * by));
    // All the way out, the whole picture is wanted again.
    if (z < was && z <= 1) this.back = true;
    this.wheeled = { z, by: z < was && z <= 1 ? null : [x, y] };
  }
  /** Whether everything has come to rest, so a picture of it is whole. */
  get rested() { return this.idling() && this.slack < 0.004; }
  private slack = 1; private boxAt: DOMRect | null = null;
  /** The canvas has another size from this moment on. What it shows stays where it is, and eases over to its new place from there. */
  rebox() {
    const a = this.boxAt, b = this.canvas.getBoundingClientRect(), e = this.eased; if (!a || b.width < 2 || this.reel) return;
    e.l += a.left - b.left; this.outer += a.left - b.left; e.r += b.right - a.right; e.t += a.top - b.top; e.b += b.bottom - a.bottom; this.fit *= b.height / a.height;
    this.resize(); if (this.raf) { cancelAnimationFrame(this.raf); this.frame(performance.now()); }
  }
  private outer = 0;

  /** A flight through what is showing: the pointer looks around, keys move. */
  private flight: Flight | null = null; private airborne = 0; private stars: THREE.Points | null = null;
  fly(on: boolean) {
    this.splitGoal = this.sight?.s.split && !on ? 1 : 0;
    if (!on) { if (this.flight) { this.flight.leaving = true; this.flight.keys.clear(); } return; }
    const laid = this.mixGoal >= 0.5 && !!this.layout; if (this.flight && (!this.flight.leaving || this.flight.laid === laid)) { this.flight.leaving = false; return; }
    this.mouse = null; this.down = null; this.tie(null); this.mark(null); this.back = true; this.closer.burst.on = false; this.tellBurst();
    const to = this.geo.getAttribute("to")?.array, sum = new Map<number, { p: THREE.Vector3; n: number }>();
    const size = new THREE.Vector3(0.4, 0.4, 0.4), start = new THREE.Vector3(0, 0.02, Math.max(0.5, (this.body?.deep ?? 1) * 0.42));
    if (laid) {
      // Around a flat chart there is room to fly in front of it and behind it.
      const { grain, pos, on: there } = this.layout!, most = (x: number, y: number, z: number) => size.set(Math.max(size.x, Math.abs(x)), Math.max(size.y, Math.abs(y)), Math.max(size.z, Math.abs(z)));
      for (let i = 0; i < there.length; i++) if (there[i]) most(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      for (let i = 0; i < grain.length; i += 3) most(grain[i], grain[i + 1], grain[i + 2]);
      size.multiplyScalar(1.25); size.z = Math.max(size.z, 0.9);
      const out = new THREE.Vector3(0, 0, 1).applyQuaternion(this.rig.quaternion.clone().invert());
      start.z = 0.86 / out.divide(size).length();
    } else if (to && this.data) for (let i = 0; i < this.ids.length; i++) {
      size.set(Math.max(size.x, Math.abs(to[i * 3])), Math.max(size.y, Math.abs(to[i * 3 + 1])), Math.max(size.z, Math.abs(to[i * 3 + 2])));
      const f = this.data.folder[i], s = sum.get(f) ?? { p: new THREE.Vector3(), n: 0 };
      s.p.x += to[i * 3]; s.p.y += to[i * 3 + 1]; s.p.z += to[i * 3 + 2]; s.n++; sum.set(f, s);
    }
    this.flight = {
      p: start, laid, v: new THREE.Vector3(), yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, roll: 0, pace: 1, keys: new Set(), leaving: false, near: [], aim: -1, at: 0, inside: -1, press: null, size,
      mid: [...sum].filter(([, s]) => s.n > 2).map(([id, s]) => ({ id, p: s.p.multiplyScalar(1 / s.n) })),
    };
  }
  /** A key held or let go in flight. */
  steer(key: string, held: boolean) { if (held) this.flight?.keys.add(key); else this.flight?.keys.delete(key); }
  letGoKeys() { this.flight?.keys.clear(); }
  private gaze = (e: PointerEvent) => {
    const f = this.flight!; if (f.leaving || !(document.pointerLockElement === this.canvas || e.buttons & 1)) return;
    // A jump is the pointer being caught, not a hand.
    if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
    f.toYaw -= e.movementX * 0.0019; f.toPitch = Math.max(-1.5, Math.min(1.5, f.toPitch - e.movementY * 0.0019));
  };
  /** Moves the eye one step, on top of where it would be from outside. */
  private soar(dt: number, near: (rate: number) => number) {
    const f = this.flight!, u = this.uni, has = (...k: string[]) => (k.some((x) => f.keys.has(x)) ? 1 : 0);
    this.airborne = Math.max(0, Math.min(1, this.airborne + (f.leaving ? -dt / (this.calm ? 0.01 : 1.1) : dt / (this.calm ? 0.01 : 2.4))));
    const t = this.airborne, w = t * t * (3 - 2 * t);
    f.yaw += (f.toYaw - f.yaw) * near(22); f.pitch += (f.toPitch - f.pitch) * near(22);
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(f.pitch, f.yaw, 0, "YXZ"));
    const want = new THREE.Vector3(has("KeyD", "ArrowRight") - has("KeyA", "ArrowLeft"), has("Space", "KeyE") - has("KeyC", "KeyQ"), has("KeyS", "ArrowDown") - has("KeyW", "ArrowUp"));
    f.roll += (-want.x * 0.07 - f.roll) * near(3);
    if (want.lengthSq()) want.normalize().applyQuaternion(turn).multiplyScalar(0.2 * f.pace * (has("ShiftLeft", "ShiftRight") ? 3 : 1));
    const push = want.clone();
    f.v.addScaledVector(want.sub(f.v), near(3.5));
    f.p.addScaledVector(f.v, dt);
    // The skin of the body gives way a little and then brings you back, so nobody gets lost outside.
    const home = f.p.clone().applyQuaternion(this.rig.quaternion.clone().invert()), along = home.clone().divide(f.size).length();
    if (along > 1.08) f.p.multiplyScalar(1 - (1 - 1.08 / along) * near(6));
    const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(turn);
    if (along > (f.laid ? 0.7 : 0.98) && push.dot(ahead) > 0.01 && ahead.dot(f.p) > 0) {
      const d = f.p.clone().normalize().negate(), goal = Math.atan2(-d.x, -d.z), off = Math.atan2(Math.sin(goal - f.toYaw), Math.cos(goal - f.toYaw));
      f.toYaw += off * near(1.3); f.toPitch += (Math.asin(d.y) * 0.6 - f.toPitch) * near(1.3);
    }
    if (!this.stars) {
      const at = new Float32Array(2700); for (let i = 0; i < 900; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(4 + Math.random() * 4); at.set([v.x, v.y, v.z], i * 3); }
      this.stars = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(at, 3)), new THREE.PointsMaterial({ size: 2.4, sizeAttenuation: false, transparent: true, depthWrite: false }));
      this.stars.frustumCulled = false; this.stars.renderOrder = -2; this.scene.add(this.stars);
    }
    const star = this.stars.material as THREE.PointsMaterial; star.color.setRGB(u.uInk.value.x, u.uInk.value.y, u.uInk.value.z); star.opacity = 0.34 * w * (1 - u.uAlone.value); this.stars.visible = w > 0.02;
    const cam = this.cam, out = cam.position.clone();
    turn.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), f.roll));
    cam.position.lerpVectors(out, f.p, w);
    cam.quaternion.identity().slerp(turn, w);
    cam.fov = 27 + 37 * w; cam.near = 0.1 - 0.094 * w; this.lens();
    // Dots stop breathing, so every line keeps meeting its two dots.
    u.uBreathe.value = this.look.breathe * (1 - w);
    u.uDist.value += (0.85 - u.uDist.value) * w; u.uNear.value += (0.5 - u.uNear.value) * w; u.uFly.value = w;
    if (f.leaving && this.airborne <= 0) { this.flight = null; this.stars.visible = false; cam.quaternion.identity(); cam.fov = 27; cam.near = 0.1; this.lens(); u.uFly.value = 0; this.rest = 0; this.soon(); }
  }
  /** What is around the eye right now. */
  private around(now: number) {
    const f = this.flight; if (!f || f.leaving || !this.data) return;
    const m = new THREE.Matrix4().multiplyMatrices(this.cam.matrixWorldInverse, this.rig.matrixWorld).elements, to = this.geo.getAttribute(f.laid ? "alt" : "to").array, there = f.laid ? this.layout!.on : null, { w, h } = this.size;
    const s = h / 2 / Math.tan((this.cam.fov * Math.PI) / 360);
    const see = (x: number, y: number, z: number) => { const d = -(m[2] * x + m[6] * y + m[10] * z + m[14]); return { x: w / 2 + ((m[0] * x + m[4] * y + m[8] * z + m[12]) / d) * s, y: h / 2 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / d) * s, d }; };
    const spot = (i: number) => see(to[i * 3], to[i * 3 + 1], to[i * 3 + 2]);
    // What to show is worked out ten times a second, where it goes every time.
    if (now - f.at > 100 && this.airborne > 0.75) {
      f.at = now;
      const cards: { i: number; x: number; y: number; q: number }[] = [], round: { f: number; d: number }[] = [];
      let aim = -1, low = Infinity;
      for (let i = 0; i < this.ids.length; i++) {
        if (!this.there(i) || (there && !there[i])) continue;
        const x = to[i * 3], y = to[i * 3 + 1], z = to[i * 3 + 2], cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], d = -(m[2] * x + m[6] * y + m[10] * z + m[14]), far = Math.hypot(cx, cy, d);
        if (far < 0.3) round.push({ f: this.data.folder[i], d: far });
        if (d < 0.02 || d > 1.1) continue;
        const off = Math.hypot(cx, cy) / d;
        if (off < 0.035 + 0.008 / d) { const q = off + d * 0.12 - (f.aim === i ? 0.02 : 0); if (q < low) { low = q; aim = i; } }
        const p = { x: w / 2 + (cx / d) * s, y: h / 2 - (cy / d) * s };
        if (d < 0.5 && p.x > 30 && p.x < w - 290 && p.y > 90 && p.y < h - 190) cards.push({ i, ...p, q: far * (f.near.includes(i) ? 0.62 : 1) + off * 0.12 });
      }
      cards.sort((a, b) => a.q - b.q);
      const kept: typeof cards = [];
      for (const c of cards) { if (kept.length > 2) break; if (!kept.some((k) => Math.abs(k.x - c.x) < 290 && Math.abs(k.y - c.y) < 150)) kept.push(c); }
      f.near = kept.map((c) => c.i); f.aim = aim;
      round.sort((a, b) => a.d - b.d);
      const tally = new Map<number, number>(); for (const r of round.slice(0, 14)) tally.set(r.f, (tally.get(r.f) ?? 0) + 1);
      f.inside = [...tally].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1;
    }
    this.hooks.air({
      near: f.near.map((i) => { const p = spot(i); return { id: this.ids[i], x: p.x, y: p.y, close: p.d <= 0.01 ? 0 : Math.max(0, Math.min(1, (0.56 - p.d) / 0.3)) }; }),
      names: f.mid.map(({ id, p }) => { const q = see(p.x, p.y, p.z); return { id, x: q.x, y: q.y, close: Math.max(0, Math.min(1, 1.3 - q.d * 0.6)), seen: q.d < 0.16 ? 0 : Math.min(1, (q.d - 0.16) * 6) * Math.max(0, Math.min(1, 2.2 - q.d)) }; }),
      aim: f.aim >= 0 ? this.ids[f.aim] : null, inside: f.inside >= 0 ? f.inside : null, pace: f.pace,
    });
  }

  /** How much what is lit stands out, while a search is open. */
  setFound(much: number) { this.foundGoal = much; } private foundGoal = 0;
  setLit(of: ((i: number) => number) | null, by = this.data) { this.toLight = null; if (of && by !== this.data) { this.toLight = { of, by }; return; } this.base = of; this.hint(null); }
  private toLight: { of: (i: number) => number; by: BrainData | null } | null = null;
  /** What the light of the dots was last worked out from, whether it is still easing there, and whether the connections have yet to hear of it. */
  private lights: unknown[] = []; private easing = true; private stale = true; private staleFor: unknown = null; private litAt = 0;
  private hint(only: Set<number> | null) { this.litAt++; this.hushed = !!only || !!this.base; for (let i = 0; i < this.lit.length; i++) this.lit[i] = only && !only.has(i) ? Math.min(0, this.base?.(i) ?? 0) : this.base ? this.base(i) : 1; }

  /** Entries whose dots are still on their way from where they were typed. Their places stay empty until then. */
  private arriving = new Set<number>(); private expects = false;
  /** What comes in from now on is brought here by hand, until it is let in. */
  expect() { this.expects = true; }
  letIn(id?: number) { if (id === undefined) { this.expects = false; this.arriving.clear(); } else this.arriving.delete(id); this.litAt++; }

  /** Nothing holds it while a film plays. */
  rolling = false;
  /** The camera of the film: where it goes, one step after the other, and what it left. It keeps drifting a little, so nothing ever stands still. */
  private ride: { steps: Step[]; k: number; t: number; at: THREE.Vector3; to: THREE.Vector3 | null; yaw: number; pitch: number; zoom: number; was: number; there: boolean; arrive: (k: number) => void } | null = null;
  /** The film waits, and its camera with it. */
  halt = false;
  roam(steps: Step[], arrive: (k: number) => void = () => {}) {
    if (!steps.length || this.calm) { if (this.ride) { this.ride = null; this.back = true; this.wheeled = { z: 1, by: null }; this.goal = [this.front0(), 0.1]; } return; }
    this.ride = { steps, k: -1, t: 0, at: this.at0.clone(), to: null, yaw: this.yaw, pitch: this.pitch, zoom: this.zoom, was: this.ride ? this.pan1 : 0, there: false, arrive };
    this.leg(0);
  }
  private pan1 = 0; private litFor = -1; private litMany = 0;
  private leg(k: number) { const c = this.ride!; c.k = k; c.t = 0; c.there = false; c.at.copy(this.at0); c.yaw = this.yaw; c.pitch = this.pitch; c.zoom = this.zoom; c.to = null; }
  /** The spot where most of these lie close together. */
  private thick(ids: number[]): THREE.Vector3 | null {
    const own = ids.map((id) => this.at.get(id)).filter((i): i is number => i !== undefined); if (!own.length) return null;
    const step = Math.ceil(own.length / 1500), cells = new Map<string, THREE.Vector3[]>(); let best: THREE.Vector3[] = [];
    for (let k = 0; k < own.length; k += step) { const p = this.where(own[k]), key = [p.x, p.y, p.z].map((x) => Math.round(x / 0.3)).join(), l = cells.get(key) ?? []; l.push(p); cells.set(key, l); if (l.length > best.length) best = l; }
    return best.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(best.length);
  }
  private ridden(dt: number) {
    const c = this.ride; if (!c || this.reel || this.flight || !this.data) return;
    this.rest = this.spin = this.tilt = this.swing = 0; this.goal = this.faced = this.glide = this.wheeled = null; this.back = false; this.panX = this.panY = 0;
    const s = c.steps[c.k]; if (!this.halt) c.t += dt;
    // The dots may still be on their way to the brain. Where they will lie is known before they are there.
    if (!c.to) c.to = s.at?.length ? this.thick(s.at) ?? new THREE.Vector3() : new THREE.Vector3();
    const p = c.to, far = Math.hypot(p.x, p.z), aimed = !!s.at?.length && p.length() > 0.12, x = s.secs ? Math.min(1, c.t / s.secs) : 1, k = x * x * x * (x * (x * 6 - 15) + 10), slow = s.turn ?? 0.05;
    let yaw = aimed ? -Math.atan2(p.x, p.z) - 0.35 * Math.sign(p.x || 1) * Math.min(1, far) : c.yaw; yaw += Math.round((c.yaw - yaw) / (2 * Math.PI)) * 2 * Math.PI;
    const pitch = aimed ? Math.max(-0.5, Math.min(0.75, 0.7 * Math.atan2(p.y, Math.max(0.2, far)))) : 0.1;
    // Between two places it rises a little and comes down again, the way you would look up from one page to the next.
    const hop = c.zoom > 1.7 && s.near > 1.7 ? 0.5 * Math.min(1, c.at.distanceTo(p) / 0.7) : 0;
    this.yaw = c.yaw + c.was * c.t * (1 - k) + (yaw - c.yaw) * k + slow * c.t * k; this.pan1 = slow * k + c.was * (1 - k);
    this.pitch = c.pitch + (pitch - c.pitch) * k;
    // The closer it is, the larger the dots it came for. Many at once stay the size they are, or they become balls.
    if (this.litFor !== this.litAt) { this.litFor = this.litAt; this.litMany = this.lit.reduce((n, v) => n + (v >= 0.5 ? 1 : 0), 0); }
    const few = Math.max(0, Math.min(1, 1 - Math.log(Math.max(1, this.litMany) / 25) / Math.log(20)));
    this.uni.uRoll.value += (Math.max(0, Math.min(1, (this.zoom - 1.2) / 2)) * 0.8 * few - this.uni.uRoll.value) * Math.min(1, dt * 5);
    this.zoom = Math.exp(Math.log(c.zoom) + (Math.log(s.near) - Math.log(c.zoom)) * k - hop * Math.sin(Math.PI * k) + 0.012 * c.t * k);
    this.at0.lerpVectors(c.at, aimed ? p : NOWHERE, k);
    if (x >= 1 && !c.there) { c.there = true; c.arrive(c.k); }
    if (this.ride === c && c.there && c.t >= s.secs + (s.stay ?? 0) && c.k < c.steps.length - 1) { c.was = this.pan1; this.leg(c.k + 1); }
  }
  /** Entries an assistant is reading flash one after another. */
  pulse(ids: number[]) {
    const gap = Math.min(70, 1800 / Math.max(1, ids.length));
    const now = performance.now();
    ids.forEach((id, k) => { const i = this.at.get(id); if (i !== undefined) this.queue.push({ i, t: now + k * gap }); });
  }

  /** Every connection there is, as pairs of entries. */
  private marks: HTMLElement; private marked: { here?: number; wait?: number; level?: number; drawn?: boolean; el: HTMLElement; name: string; hub: number; own: number[]; w: number; h: number; seen: number; side: number; at?: number; far: boolean; x: number; y: number; mute: boolean; /** Where its element stands. */ put?: [number, number]; led?: [number, number, number]; thin?: number; hush?: boolean; back?: number; lit?: number; out?: number; to?: [number, number] }[] = []; private signs = new Signs(); private faces = 0; private putAt = 0; private strayed = false; private marking = 0; private aside = 0; private unmarked = 0;
  /** Writes the name of a topic where its strands meet. The ones that say most go first, and come closer for more. */
  private label(dt: number, flat: number) {
    const l = this.look; let want = l.tags && l.links && !l.names && !this.flight && !this.focus && (!this.closer.part || (this.closer.part.zone === BRAIN && this.closer.settled)) && !this.dive && (this.stays || (!this.fading && this.spun && (this.small || this.uni.uMove.value >= 0.98))) && !(this.whole() && !this.reading()) ? 1 : 0;
    // Between two shapes there is a moment when everything seems ready. The names wait until it is over.
    const now = performance.now(); if (!want) this.unmarked = now; else if (now - this.unmarked < 450) want = 0;
    this.marking = this.calm ? want : Math.max(0, Math.min(1, this.marking + (want ? dt * 8 : -dt * 5)));
    const shown = this.marking * Math.max(0, 1 - flat * 8) * Math.min(1, this.uni.uGrow.value);
    this.marks.style.visibility = shown > 0.01 ? "visible" : "hidden";
    if (shown <= 0.01) { for (const m of this.marked) if (m.here) { m.here = 0; m.seen = -1; m.drawn = false; } return; }
    this.marks.style.opacity = String(Math.round(shown * 100) / 100);
    // On the way out they stay where they were.
    if (!want) return;
    // On an organ the names stand outside its outline, so they never cover what it looks like. A brain is all outline, and up close there is no outside.
    const bare = ["brain", "grown", "nerves"].includes(l.body) || !!this.closer.part, goal = !bare && this.zoom < 1.5 ? 1 : 0; this.aside = this.marking < 0.1 || this.calm ? goal : this.aside + (goal - this.aside) * (1 - Math.exp(-dt * 6));
    if (this.marked.length !== this.knot.length || this.marked.some((m, i) => m.name !== this.knot[i].name)) {
      // A name that was there already stays where it is and doesn't open again.
      const had = new Map(this.marked.filter((m) => m.name).map((m) => [m.name, m])); if (!this.signs.canvas.isConnected) this.marks.replaceChildren(this.signs.canvas);
      const next = this.knot.map((k) => { const old = had.get(k.name); if (old?.hub === k.hub) { had.delete(k.name); return Object.assign(old, k); } const el = document.createElement("span"); el.className = "box"; el.textContent = k.name; el.style.opacity = "0"; this.marks.append(el); return { ...k, el, w: 0, h: 0, seen: -1, side: 1, far: false, x: 0, y: 0, mute: true }; });
      const stay = new Set(next); for (const m of this.marked) if (!stay.has(m)) m.el.remove(); this.marked = next;
    } else this.marked.forEach((m, i) => { m.hub = this.knot[i].hub; m.own = this.knot[i].own; });
    const { w, h } = this.size, e = this.eased, v = new THREE.Vector3(), taken: number[][] = [], ts = this.data!.ts, small = PHONE || w < 700, room = Math.round((this.aside > 0.5 ? (small ? 5 : 9) : small ? 7 : 15) * Math.max(1, this.zoom) ** 1.3), rows = this.aside > 0.01 ? this.outline(w, h) : null;
    // The elements only have to be where a hand would find them, so they follow once a name has gone a little way.
    const grip = this.grip, hush = this.marks.classList.contains("charged"), put = !!grip || now - this.putAt > (this.strayed || now - this.gazeAt < 1200 ? 90 : 700); if (put) { this.putAt = now; this.strayed = false; }
    if (this.faces !== faces) { this.faces = faces; for (const m of this.marked) m.w = 0; }
    let out = 0; const part = this.closer.part, half = part ? v.set(...part.mid).applyMatrix4(this.rig.matrixWorld).z : 0;
    for (const m of this.marked) {
      if (!m.w) { m.w = m.el.offsetWidth; m.h = m.el.offsetHeight; }
      v.copy(this.where(m.hub)).applyMatrix4(this.rig.matrixWorld); const deep = v.z - half; v.project(this.cam);
      const x = (v.x * 0.5 + 0.5) * w, y = (0.5 - v.y * 0.5) * h, mid = (w + e.l - e.r) / 2;
      // It stands beside the point, on the outside. In the middle it stays on the side it is on, so it never jumps back and forth.
      if (Math.abs(x - mid) > 40) m.side = x < mid ? -1 : 1;
      m.at = (m.at ?? (m.side < 0 ? 1 : 0)) + ((m.side < 0 ? 1 : 0) - (m.at ?? 0)) * (1 - Math.exp(-dt * 6));
      const y0 = y - m.h / 2; let x0 = x + 9 - m.at * (m.w + 18), deepIn = false;
      if (rows) {
        // As far out as the shape reaches at the height of the name. What lies in the middle has no name.
        let lo = Infinity, hi = -Infinity; for (let r = Math.max(0, Math.floor((y0 - 6) / ROW)); r <= Math.min(rows.length / 2 - 1, Math.floor((y0 + m.h + 6) / ROW)); r++) { lo = Math.min(lo, rows[r * 2]); hi = Math.max(hi, rows[r * 2 + 1]); }
        if (hi > lo) {
          if (Math.abs(x - (lo + hi) / 2) > 0.04 * (hi - lo)) m.side = x < (lo + hi) / 2 ? -1 : 1;
          const off = Math.max(14, (m.side < 0 ? x - lo : hi - x) + 16); m.out = m.out === undefined || !(m.here! > 0) ? off : m.out + (off - m.out) * (1 - Math.exp(-dt * 7));
          deepIn = off > Math.max(70, (m.seen > 0 ? 0.42 : 0.36) * (hi - lo) + 16); x0 += (m.out - 9) * (1 - 2 * m.at) * this.aside;
        }
      }
      const gap = m.seen > 0 ? 3 : 9, there = ts[m.hub] <= this.until && this.lit[m.hub] >= 0.5;
      const ok = !!m.name && there && !(deepIn && this.aside > 0.5) && (!this.closer.part || this.zones?.[m.hub] === this.closer.part.zone) && out < room + (m.seen > 0 ? 2 : 0) && x0 > e.l + 4 && x0 + m.w < w - e.r - 4 && y0 > 58 && y0 + m.h < h - 24 && !taken.some((q) => x0 < q[2] + gap && x0 + m.w + gap > q[0] && y0 < q[3] + gap && y0 + m.h + gap > q[1]);
      if (ok) { taken.push([x0, y0, x0 + m.w, y0 + m.h]); out++; }
      const far = deep < (m.far ? 0.12 : -0.02); if (far !== m.far) { m.far = far; m.el.classList.toggle("far", far); }
      const seen = !ok ? 0 : this.hot ? 0.25 : 1;
      const fresh = !(m.seen > 0); this.unfold(m, seen, m.at, dt);
      m.x = x0; m.y = y0; m.hush = hush && grip?.el !== m.el;
      if (ok && (put || fresh)) { m.el.style.transform = `translate(${x0.toFixed(1)}px, ${y0.toFixed(1)}px)`; m.put = [x0, y0]; } else if (ok && m.put && Math.abs(x0 - m.put[0]) + Math.abs(y0 - m.put[1]) > 8) this.strayed = true;
      const end = x0 + m.at * m.w, led = rows && m.here! > 0 && Math.abs(end - x) > 12; m.to = led ? [x, y] : undefined; m.led = led ? [end, x, y] : undefined; m.thin = m.here! * (m.level ?? 0) * this.aside * (m.far ? 0.5 : 1);
    }
    this.signs.draw(this.marked, w, h, dt);
  }
  /** How far the shape reaches to the left and the right on the screen, for every few pixels of height. */
  private outline(w: number, h: number): Float32Array {
    const b = this.body!, n = Math.ceil(h / ROW), out = this.reaches?.length === n * 2 ? this.reaches : (this.reaches = new Float32Array(n * 2)), p = b.dust.n ? b.dust.pos : b.pos, step = Math.max(1, Math.floor(p.length / 3 / 1500)) * 3, v = new THREE.Vector3();
    for (let r = 0; r < n; r++) { out[r * 2] = Infinity; out[r * 2 + 1] = -Infinity; }
    for (let i = 0; i < p.length; i += step) { v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(this.rig.matrixWorld).project(this.cam); const r = Math.floor(((0.5 - v.y * 0.5) * h) / ROW), x = (v.x * 0.5 + 0.5) * w; if (r >= 0 && r < n) { out[r * 2] = Math.min(out[r * 2], x); out[r * 2 + 1] = Math.max(out[r * 2 + 1], x); } }
    return out;
  }
  private reaches: Float32Array | null = null;
  private topics: [name: string, ids: number[]][] = [];
  /** A name opens out of its dot and closes back into it. Several at once come one after another. `from` is the side its dot is on: 0 left, 1 right. */
  private unfold(n: Unfolds, seen: number, from: number, dt: number) {
    if (seen !== n.seen) { if (seen > 0 && !((n.here ?? 0) > 0)) { n.wait = this.calm ? 0 : Math.min(0.45, 0.03 * this.coming++); n.level = seen; } n.seen = seen; n.el.style.pointerEvents = seen ? "" : "none"; }
    const was = n.here ?? 0, level = n.level ?? 0;
    if (seen > 0 && (n.wait ?? 0) > 0) { n.wait! -= dt; this.waiting++; }
    else n.here = this.calm ? (seen ? 1 : 0) : Math.max(0, Math.min(1, was + (seen > 0 ? dt / 0.42 : -dt / 0.18)));
    if (seen > 0) n.level = this.calm || Math.abs(seen - level) < 0.01 ? seen : level + (seen - level) * (1 - Math.exp(-dt * 10));
    if (n.mute || (n.here === was && n.level === level && n.drawn)) return;
    n.drawn = true; const k = 1 - (1 - n.here!) ** 3, shut = ((1 - k) * 100).toFixed(1);
    n.el.style.opacity = String(Math.round(k * (n.level ?? 0) * 100) / 100);
    n.el.style.clipPath = n.here! >= 1 ? "" : from <= 0.25 ? `inset(-4px ${shut}% -4px -4px)` : from >= 0.75 ? `inset(-4px -4px -4px ${shut}%)` : `inset(-4px ${((1 - k) * 50).toFixed(1)}%)`;
  }
  /** How many names are waiting for their turn. */
  private coming = 0; private waiting = 0;
  /** Names of a picture that is gone go out where they are. */
  private farewell(box: HTMLElement) {
    if (!this.calm && box.style.visibility !== "hidden") for (const el of [...box.children] as HTMLElement[]) {
      if (!(+el.style.opacity > 0.02) || el.classList.contains("gone")) continue;
      const last = el.cloneNode(true) as HTMLElement; last.classList.remove("live"); last.classList.add("gone"); last.style.pointerEvents = "none"; box.after(last);
      const lid = document.createElement("div"); lid.className = box.className; lid.style.opacity = box.style.opacity; lid.style.pointerEvents = "none"; last.replaceWith(lid); lid.append(last);
      last.animate([{ opacity: last.style.opacity }, { opacity: 0 }], { duration: 200, easing: "ease-out", fill: "forwards" }).finished.catch(() => {}).then(() => lid.remove());
    }
    box.replaceChildren();
  }
  /** The topics on screen, and the entry each of them hangs on. */
  private knot: { name: string; hub: number; own: number[] }[] = [];
  setTopics(list: [name: string, ids: number[]][]) { const same = (t: typeof list) => t.map(([n, ids]) => n + ids.length + ids[0]).join(); if (same(list) !== same(this.topics)) { this.topics = list; this.stays ||= !!this.spun; this.spun = ""; this.spinning = ""; } }
  setTies(pairs: number[] | null) {
    // The same ones again leave the fibres as they are. Without an answer the lines from entry to entry still show.
    if (!pairs && this.pairs) return;
    const now = pairs ?? [], was = this.pairs;
    if (was && was.length === now.length && was.every((v, i) => v === now[i])) return;
    this.pairs = now; this.stays ||= !!this.spun; this.spun = "";
  }
  /** What the fibres were gathered for, and what they are being gathered for now. */
  /** The connections of the last shape go out before the new ones come. */
  private fading = false; private spun = ""; private spinning = ""; private places = 0; private crowd = 1;
  /** Whether connections belong on what is showing. A wheel has its own, and a chart is no place for them. */
  private tied() { return this.uni.uMix.value < 0.01 ? this.uni.uSplit.value < 0.01 && (this.small || this.uni.uMove.value >= 0.8) : this.uni.uMix.value > 0.99 && !!this.layout?.round && this.sight?.s.kind !== "wheel" && this.uni.uSwap.value >= 1; }
  /** Gathers every connection there is into fibres, a little at a time: along each conversation, from one conversation of a project to the next, and all that was found besides. */
  private gather() {
    const flat = this.uni.uMix.value > 0.5, key = `${flat ? this.drew + this.made.w.toFixed(2) + this.made.h.toFixed(2) : this.look.body + this.look.stem + this.look.back + this.look.whole}${this.look.linkStyle}${this.places}`;
    const ties = this.pairs;
    if (!this.data || !ties || this.spun === key || this.spinning === key || (!flat && this.dressed !== this.look.body)) return;
    this.spinning = key; this.spun = "";
    const all = strings(this.data).flat(), part = this.geo.getAttribute("part").array;
    for (let k = 0; k + 1 < ties.length; k += 2) { const a = this.at.get(ties[k]), b = this.at.get(ties[k + 1]); if (a !== undefined && b !== undefined) all.push(a, b); }
    const rim = !flat ? this.rim : undefined, zone = !flat ? this.zones : undefined;
    const side = this.geo.getAttribute("to").array;
    // Bones have no lines, and organs only their own. On the backbone they stay short, or they would cut across its bends. The tunnels in it go all the way.
    const apart = (a: number, b: number) => !!zone && (zone[a] !== zone[b] || (zone[a] === SPINE ? Math.abs(side[a * 3 + 1] - side[b * 3 + 1]) > 0.22 : zone[a] > SPINE && (zone[a] < HEART || side[a * 3] * side[b * 3] < 0)));
    const pairs: number[] = [];
    for (let k = 0; k < all.length; k += 2) if (rim && (rim[all[k]] || rim[all[k + 1]])) continue; else if (apart(all[k], all[k + 1])) continue; else if (!flat || (part[all[k] * 3 + 1] && part[all[k + 1] * 3 + 1])) pairs.push(all[k], all[k + 1]);
    const pos = this.geo.getAttribute("to").array, trunk = this.body?.trunk;
    // Every topic hangs on one of its entries, and from there a strand goes out to each of the others.
    let fans = 0; this.knot = [];
    if (!flat && this.topics.length) {
      const brain = this.look.body === "brain", small = this.look.body === "grown" ? 0.27 : 1, clear = brain ? null : filled(this.body!.dust.n && this.body!.dust.still !== 0 ? this.body!.dust.pos : pos);
      const low = trunk ? new Set(within(pos, this.ids.length, trunk).map((x) => x.e)) : null;
      const lists = this.topics.map(([name, ids]) => ({ name, ids: ids.map((id) => this.at.get(id)).filter((i): i is number => i !== undefined && !rim?.[i] && !low?.has(i) && !(!flat && this.stalk?.[i])) })).filter((t) => t.ids.length > 2);
      // In a whole body a topic keeps to the one organ that holds most of it.
      if (zone) for (const t of lists) {
        const many = new Map<number, number[]>(); for (const i of t.ids) { const z = zone[i]; if (z === BRAIN || z >= HEART) many.set(z, [...many.get(z) ?? [], i]); }
        t.ids = [...many.values()].sort((a, b) => b.length - a.length)[0] ?? [];
      }
      // In the nervous system every other topic hangs in the head, so the brain has as many as the back.
      if (trunk && this.look.body === "nerves") lists.forEach((t, k) => { const head = t.ids.filter((i) => pos[i * 3 + 1] > trunk[1] - 0.1), back = t.ids.filter((i) => pos[i * 3 + 1] <= trunk[1] - 0.1); t.ids = (k % 2 ? back.length > 4 : head.length < 5) ? back : head; });
      hubs(pos, lists.map((t) => t.ids)).forEach((h, k) => {
        if (h < 0) return;
        // A strand goes straight, so it may cross the inside of a body but not the air beside it.
        const own = lists[k].ids.filter((e) => e !== h && !apart(h, e) && (!clear || clear(pos, h, e))); if (own.length < (brain ? 1 : 3)) return;
        const long = own.reduce((a, e) => a + Math.hypot(pos[e * 3] - pos[h * 3], pos[e * 3 + 1] - pos[h * 3 + 1], pos[e * 3 + 2] - pos[h * 3 + 2]), 0);
        // A name where nothing much meets would only be in the way.
        this.knot.push({ name: brain || long > (zone?.[h] === BRAIN ? 0.9 * small : 0.9) ? lists[k].name : "", hub: h, own: lists[k].ids }); for (const e of own) { pairs.push(h, e); fans++; }
      });
    }
    const data = this.data, at = (this.geo.getAttribute(flat ? "alt" : "to").array as Float32Array).slice(), sharp = this.look.linkStyle === "lightning", under = !flat && this.body?.gaps ? this.body.floor ?? this.body.dust.pos : null, plain = !flat && this.look.body === "brain";
    const ask: Ties = { at, pairs, sharp, plain, under, run: this.look.linkStyle === "dots" ? { folder: data.folder, trunk: flat ? undefined : this.body?.trunk, count: this.ids.length, many: PHONE ? 22000 : 64000, growing: !flat && this.look.body === "grown", straight: plain, rim: flat ? undefined : this.rim, fans } : null };
    const stale = () => { if (this.spinning === key && this.data === data && this.pairs === ties && !this.ended) return false; if (this.spinning === key) this.spinning = ""; return true; };
    const show = (made: Tied) => { if (stale()) return; this.spinning = ""; this.spun = key; this.fading = false; if (made.run) this.send(made.run); else this.lay(made.bolts!, pairs, sharp); this.stays = false; };
    if (helped()) { tie(ask).then(show, (e) => { console.error(e); if (!stale()) this.spinning = ""; }); return; }
    const job = tied(ask);
    const go = () => {
      if (stale()) return;
      const until = performance.now() + 7; let r = job.next();
      while (!r.done && performance.now() < until) r = job.next();
      if (!r.done) { this.spinTimer = window.setTimeout(go, 4); return; }
      const made = r.value; this.spinTimer = window.setTimeout(() => show(made), 4);
    };
    this.spinTimer = window.setTimeout(go, 4);
  }
  private spinTimer = 0; private turnedAt = 0;
  private lately: number[] = []; private drawnAt = 0;
  /** Whether anything on the picture is different from the last one that was drawn. With turning and drifting off, or less motion, nothing is for hours. Twice a second it is drawn all the same. */
  private stirs(now: number): boolean {
    const is = this.lately, u = this.uni; let k = 0, other = now - this.drawnAt > 500;
    // Clocks that run on while nothing follows them. In a graph no dot breathes.
    const met = new Set<unknown>([u.uBreathe.value && u.uMix.value < 1 ? 0 : u.uTime, u.uBeat.value > 1e-4 ? 0 : u.uFront, u.uThump.value.x > 1e-4 ? 0 : u.uThump, this.flow.visible ? 0 : u.uFlow]);
    const see = (v: number) => { if (v !== is[k] && !(Math.abs(v - is[k]) < 1e-6)) { other = true; is[k] = v; } k++; }, all = (l: ArrayLike<number>) => { for (let i = 0; i < l.length; i++) see(l[i]); };
    const look = (v: any) => { if (typeof v === "number" || typeof v === "boolean") see(+v); else if (v?.elements) all(v.elements); else if (v?.isColor) { see(v.r); see(v.g); see(v.b); } else if (v?.isTexture) { see(v.id); see(v.version); } else if (v?.toArray) all(v.toArray()); else if (Array.isArray(v) || ArrayBuffer.isView(v)) for (const x of v as ArrayLike<unknown> & Iterable<unknown>) look(x); };
    const dive = (o: THREE.Object3D) => {
      see(o.id); see(+o.visible); if (!o.visible) return;
      look(o.matrixWorld); const { geometry: g, material: m } = o as THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
      if (g) { see(g.id); see(g.drawRange.start); see(g.drawRange.count); see(Number.isFinite(g.instanceCount) ? g.instanceCount : 0); see(g.index?.version ?? 0); for (const n in g.attributes) { const a = g.attributes[n]; see((a as THREE.BufferAttribute).version ?? (a as unknown as THREE.InterleavedBufferAttribute).data.version); see(a.count); } }
      if (m) for (const l of [m].flat() as THREE.ShaderMaterial[]) { see(l.id); see(l.version); see(l.opacity); if (!l.uniforms || met.has(l.uniforms)) continue; met.add(l.uniforms); for (const n in l.uniforms) { const w = l.uniforms[n]; if (!met.has(w)) { met.add(w); look(w.value); } } }
      for (const c of o.children) dive(c);
    };
    this.scene.updateMatrixWorld(); dive(this.scene); look(this.cam.matrixWorld); look(this.cam.projectionMatrix); see(this.canvas.width); see(this.canvas.height);
    if (is.length !== k) { is.length = k; other = true; }
    if (other) this.drawnAt = now;
    return other;
  }
  /** Takes the colours a little further round. Arrangements keep them still, since there they are read. */
  private travel(dt: number, now: number) {
    const u = this.uni, l = this.look, on = drifting(l) && !this.calm;
    // With every colour in the picture at once a mere turn would not show, so they also gather around a hue that wanders.
    if (on && !u.uAway.value) { u.uTurn.value = (u.uTurn.value + (dt * l.shift * 2 * Math.PI) / 75) % (2 * Math.PI); u.uLean.value = (u.uLean.value + (dt * l.shift * 2 * Math.PI) / 40) % (2 * Math.PI); }
    u.uTurned.value = Math.max(0, Math.min(1, u.uTurned.value + (on ? dt : -dt) / 1.5, 1 - u.uMix.value * 1.6));
    u.uHead.value = l.body === "grown" ? 1 : 0;
    u.uFold.value += ((l.body === "brain" || l.body === "grown" || l.body === "nerves" ? 1 : 0) - u.uFold.value) * (1 - Math.exp(-dt * 5));
    // The key beside it goes along.
    if (now - this.turnedAt < 200) return;
    this.turnedAt = now; along(u.uTurned.value > 0.5 ? [u.uTurn.value, u.uLean.value] : null);
  }
  private worded = 1; private closer!: Closer; private openKey: string | null = null; private dotAt = 0.02; private middle = new THREE.Vector3(); private unstood = false;
  /** The turn towards a part, and the way back to the middle. It runs on the same clock as the zoom. */
  private glide: { yaw: number; pitch: number; to: [number, number]; zoom: number; pan: [number, number]; at: THREE.Vector3; turns: boolean; zooms: boolean } | null = null;
  private sweep(yaw: number, pitch: number) {
    const turn = Math.round((this.yaw - yaw) / (2 * Math.PI)) * 2 * Math.PI;
    this.faced = null; this.goal = null; this.back = false; this.wheeled = null; this.spin = this.tilt = this.swing = this.rest = 0;
    this.glide = { yaw: this.yaw, pitch: this.pitch, to: [yaw + turn, pitch], zoom: this.zoom, pan: [this.panX, this.panY], at: this.at0.clone(), turns: true, zooms: true };
  }
  /**
   * From an organ to what it is made of you fall a long way, and nothing is swapped for something else: the specks of the organ move apart, every one
   * of them opens up into a cell where it was, and one of those comes up until it is all you see. The entries gather in the spot you go down to and
   * open up with it. Coming back it is the other way round.
   */
  private dive: Dive | null = null;
  /** What was built for the last way down, for the way back. */
  private sown: { of: Body; key: string; stops: Sheet[] } | null = null;
  /** Begins one, with everything as it is in the window now. `here` is where the entries are there. */
  private leave(dir: 1 | -1, to: Body, into: BodyPart | null, here: Map<number, RGB>, all: Body, ink: (w: number) => RGB, hop?: Journey): Map<number, RGB> {
    const small = dir > 0 ? this.look.body : this.shown, trip = hop ?? JOURNEYS[small] ?? { deep: 5, secs: 2.4, real: 0.05, stops: [] }, c = this.closer, part = c.part, half = this.dive ? 1 - c.spent : 0, aim0 = this.dive?.aim, kept = this.dive?.trip === trip && this.sown ? this.dive.deep : 0;
    this.surface(); if (this.calm) { c.drop(0.01); return here; }
    // The cells already have the colours of the organ you come back to.
    if (dir < 0) this.owns = ink;
    const fine = part ? c.yield() : null, u = this.uni, held = <T,>(v: T) => ({ value: v }), size = part ? c.stands.s : 1, m = part ? c.stands.m : [0, 0, 0];
    const own = { ...u, uShow: held(u.uShow.value), uPour: held(1), uKin: held(-1), uLess: held(0), uFromS: held(1), uFromO: held(new THREE.Vector3()), uFromR: held(new THREE.Matrix3()), uHotPart: held(-9), uPart: held(part ? u.uPart.value : -9), uPartOn: held(part ? 1 : 0), uDetail: held(fine ? 1 : 0), uSelf: held(fine ? 1 : 0), uLift: held(u.uLift.value), uTwBy: held(u.uTwBy.value), uArmOn: held(part ? 1 : 0), uSwing: held(u.uSwing.value.clone()), uSome: held(2), uJoint: held(u.uJoint.value.map((m) => m.clone())), uBall: held(u.uBall.value.clone()), uPupil: held(u.uPupil.value) };
    const points = new THREE.Points(fine?.geometry ?? this.dust.geometry, new THREE.ShaderMaterial({ uniforms: own, vertexShader: DUST, fragmentShader: DUST_FILL, transparent: true, depthWrite: false })), hold = new THREE.Group();
    const skin = this.dust.geometry.getAttribute("own"), paint = skin ? (skin.array as Uint8Array) : null, zones = this.dust.geometry.getAttribute("zone");
    if (!fine) this.dust.geometry = new THREE.BufferGeometry();
    points.frustumCulled = false; points.renderOrder = 1; hold.add(points);
    if (fine) { points.quaternion.copy(fine.turn); points.position.copy(fine.at); }
    // The signals inside a brain go out along with it.
    let inner: THREE.Points | null = null;
    if (this.flow.visible && this.spun) {
      const f = this.flow.material as THREE.ShaderMaterial, web = { ...f.uniforms, uOn: held(f.uniforms.uOn.value), uPart: own.uPart, uPartOn: own.uPartOn, uTop: held(u.uTop.value), uState: held(u.uState.value), uTint: held(u.uTint.value), uWays: held(f.uniforms.uWays.value) };
      // Out of an opened part only its own go along: the others are about to be lit again.
      const ends = this.flow.geometry.getAttribute("ends"), z = u.uPart.value;
      if (part && this.zones && ends) { const own: number[] = []; for (let i = 0; i < ends.count; i++) if (this.zones[ends.getX(i)] === z && this.zones[ends.getY(i)] === z) own.push(i); this.flow.geometry.setIndex(own); }
      inner = new THREE.Points(this.flow.geometry, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: web, vertexShader: f.vertexShader, fragmentShader: f.fragmentShader }));
      this.flow.geometry = new THREE.BufferGeometry(); this.flow.visible = false; this.spun = ""; f.uniforms.uOn.value = 0; inner.frustumCulled = false; inner.renderOrder = 1; hold.add(inner);
    }
    // What comes already stands the way it will, and what goes keeps the way it stood.
    const from = this.rig.quaternion.clone(), end = new THREE.Quaternion().setFromEuler(new THREE.Euler(into ? 0.04 : 0.1, into ? Closer.front(into) : this.front0(), 0, "XYZ")), turn = end.clone().invert().multiply(from), v = new THREE.Vector3();
    let aim: V = [0, 0, 0], deep = kept || trip.deep; const laid: Laid[] = [];
    if (trip.place) {
      const p = into ?? part, k = into ? c.sizeOf(into) : size, a = into ? into.mid.map((x) => x * k) : m, q = p ? toBody(toReal(PARTS[p.zone].model!, trip.place), p.zone === SKULL) : trip.place;
      const h = (p && all.heart) || [0, 0, 0]; aim = [(q[0] - h[0]) * k - a[0], (q[1] - h[1]) * k - a[1], (q[2] - h[2]) * k - a[2]];
    } else if (trip.stops.length || trip.deep > 2) {
      const way = dir > 0 ? from : end, tip = (p: V): V => { v.set(p[0], p[1], p[2]).applyQuaternion(way); return [v.x, v.y, v.z]; };
      // The specks of the organ, and how each of them stands in front of you.
      let src: Parameters<typeof seeds>[0], put: (p: V) => V, turned = tip, only: ((i: number) => boolean) | undefined;
      if (dir > 0 || !into) {
        const g = points.geometry, at = g.getAttribute("position"), z = u.uPart.value, w = new THREE.Vector3(), skins = g.getAttribute("own");
        put = (p) => { w.set(p[0], p[1], p[2]).applyQuaternion(points.quaternion).add(points.position); return tip([w.x * size - m[0], w.y * size - m[1], w.z * size - m[2]]); };
        turned = (p) => { w.set(p[0], p[1], p[2]).applyQuaternion(points.quaternion); return tip([w.x, w.y, w.z]); };
        src = { n: at?.count ?? 0, pos: at?.array ?? [], face: g.getAttribute("face")?.array, own: skins?.array }; if (!fine && zones) only = (i) => Math.abs(zones.array[i] - z) < 0.5;
      } else {
        const k = c.sizeOf(into), a = into.mid, zone = to.dust.zone!, had = c.fine(into.zone, to), own = had && this.dye(had.near);
        put = (p) => tip([(p[0] - a[0]) * k, (p[1] - a[1]) * k, (p[2] - a[2]) * k]);
        src = had ? { n: had.made.n, pos: had.made.pos, face: had.made.face, own } : { n: to.dust.n, pos: to.dust.pos, face: to.dust.face }; if (!had) only = (i) => zone[i] === into.zone;
        const close = had ? null : nearest(to); if (close) { const dyed = new Uint8Array(close.length * 3); for (let i = 0; i < close.length; i++) if (zone[i] === into.zone) dyed.set(close[i] < 0 ? [200, 200, 200] : ink(close[i]), i * 3); src.own = dyed; }
      }
      // A brain is hardly more than its notes: there each of those opens up.
      const wanted = into?.zone ?? part?.zone; let some = 0; for (let i = 0; i < src.n && some < 400; i++) if (!only || only(i)) some++;
      if (some < 400 && all.zone && wanted !== undefined) {
        const z = all.zone, k = into ? c.sizeOf(into) : size, a = into ? into.mid.map((x) => x * k) : m, own = new Uint8Array(all.n * 3); for (let i = 0; i < all.n; i++) if (z[i] === wanted) own.set(ink(i), i * 3);
        src = { n: all.n, pos: all.pos, own }; only = (i) => z[i] === wanted; put = (p) => tip([p[0] * k - a[0], p[1] * k - a[1], p[2] * k - a[2]]);
      }
      const seen: V = aim0 ? tip(aim0) : spot(src.pos, src.n, put, trip.at, only);
      if (aim0) aim = aim0; else { v.set(...seen).applyQuaternion(way.clone().invert()); aim = [v.x, v.y, v.z]; }
      if (trip.stops.length && !kept) {
        const most = window.dotmindPhone ? 7000 : 16000, stand = dir > 0 ? end : from; let s = seeds(src, put, turned, seen, { finest: trip.stops[0].apart / 260, most, only }); deep = 1;
        trip.stops.forEach((stop, i) => {
          const by = stop.apart / s.gap, now: Laid = { seeds: s, by, off: [0, 0, 0] }; laid.push(now); deep *= by;
          // You go down to a speck of the cell in the middle as well.
          const next = trip.stops[i + 1], cell = next && scanOf(stop.of); if (!cell) return;
          const face = (p: V): V => { v.set(p[0], p[1], p[2]).applyQuaternion(stand); return [v.x, v.y, v.z]; }; now.off = spot(cell.pos, cell.n, face); s = seeds({ n: cell.n, pos: cell.pos, face: cell.face }, face, face, now.off, { finest: next.apart / 120, most });
        });
      }
    }
    const d: Dive = { points, inner, glow: inner ? (inner.material as THREE.ShaderMaterial).uniforms.uOn.value : 0, hold, own, dir, size, show: Math.max(0.6, u.uShow.value), trip, deep, m: m as V, aim, turn, near: new THREE.Group(), stops: [], wide: (into ? WIDTH[into.key] : part && WIDTH[part.key]) || trip.wide || 0.2 };
    if (trip.face) d.sway = { from: dir > 0 ? from.clone() : end.clone(), to: new THREE.Quaternion().setFromEuler(new THREE.Euler(trip.face[0], trip.face[1], 0, "XYZ")), end: end.clone().invert(), turn: turn.clone() };
    this.dive = d; this.outside.add(hold); this.scene.add(d.near); this.strewn = laid; const secs = trip.stops.length ? lasts(deep) : trip.secs;
    if (into) c.jump(into, to, this.dye, secs); else c.drop(secs);
    c.since(half); if (this.raf) if (hop) sounds.play(dir > 0 ? "into" : "out", { secs: secs * 0.85 }); else sounds.play(dir > 0 ? "down" : "up", { secs, from: half * SOUNDS.down.lasts });
    if (dir < 0 && this.body) this.sow(d, small, this.body, paint, from);
    // From here on they are counted in how what comes is turned.
    return new Map([...here].map(([id, p]) => { v.set(...p).applyQuaternion(turn); return [id, [v.x, v.y, v.z] as RGB]; }));
  }
  private sprouted: { net: ArrayLike<number>; cell: ArrayLike<number>; as: Sprout } | null = null;
  /** Gives every speck of the nerve cell the place in the network it comes out of, or goes back into. */
  private bud(d: Dive) {
    const [net, cell] = d.dir > 0 ? [d.points.geometry, this.dust.geometry] : [this.dust.geometry, d.points.geometry], at = (g: THREE.BufferGeometry, n: string) => g.getAttribute(n)?.array as Float32Array | undefined, a = at(net, "position"), b = at(cell, "position"); if (!a || !b) return;
    if (this.sprouted?.net !== a || this.sprouted.cell !== b) this.sprouted = { net: a, cell: b, as: sprout(a, b, d.trip.spots!, d.trip.at0 ?? 0, d.trip.core ?? [0, 0, 0]) };
    const { own, from, first } = this.sprouted.as, n = from.length, pick = (l: ArrayLike<number> | undefined, out: Float32Array | Uint8Array) => { if (l) for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = l[from[i] * 3 + c]; return out; };
    // Going down, places are counted in how the network stood. On the way back the frame works that out.
    const was = pick(a, new Float32Array(n * 3)) as Float32Array, face = pick(at(net, "face"), new Float32Array(n * 3)) as Float32Array, speck = at(net, "speck")!, seed = new Float32Array(n * 2), v = new THREE.Vector3();
    if (d.dir > 0) for (const l of [was, face]) for (let i = 0; i < n; i++) { v.set(l[i * 3], l[i * 3 + 1], l[i * 3 + 2]).applyQuaternion(d.turn); l[i * 3] = v.x; l[i * 3 + 1] = v.y; l[i * 3 + 2] = v.z; }
    for (let i = 0; i < n; i++) { seed[i * 2] = first[i]; seed[i * 2 + 1] = speck[from[i] * 3 + 2]; }
    cell.setAttribute("wasAt", new THREE.BufferAttribute(was, 3)); cell.setAttribute("wasFace", new THREE.BufferAttribute(face, 3)); cell.setAttribute("seed", new THREE.BufferAttribute(seed, 2)); cell.setAttribute("wasOwn", new THREE.BufferAttribute(pick(at(net, "own"), new Uint8Array(n * 3)), 3, true));
    net.setAttribute("zone", new THREE.BufferAttribute(Float32Array.from(own, (o) => (o ? -3 : -2)), 1));
    d.kin = true;
  }
  private strewn: Laid[] = [];
  /** The cells for a way down, or the ones that are still there from it, each where a speck was. */
  private sow(d: Dive, small: BodyName, body: Body, paint: Uint8Array | null, stand: THREE.Quaternion) {
    if (!d.trip.stops.length) return;
    if (this.sown?.of !== body) {
      this.unlay(); const less = window.dotmindPhone ? 0.45 : 1; this.sown = { of: body, key: small, stops: [] };
      for (const s of d.trip.stops) {
        const last = s.of === small, dust = last ? body.dust : scanOf(s.of); if (!dust) continue;
        const f = field(dust, last ? paint : null, 42000 * less, paint ?? []);
        const g = new THREE.InstancedBufferGeometry(), set = (n: string, a: THREE.BufferAttribute) => g.setAttribute(n, a); set("position", new THREE.BufferAttribute(f.pos, 3)); set("face", new THREE.BufferAttribute(f.face, 3)); set("hue", new THREE.BufferAttribute(f.hue, 3, true)); set("rank", new THREE.BufferAttribute(Float32Array.from({ length: f.specks }, (_, i) => i), 1)); g.instanceCount = 0;
        const uni = { ...this.uni, uShow: { value: 0 }, uZoom: { value: 0 }, uMid: { value: 1 }, uFew: { value: 1 }, uOpen: { value: 0 }, uSpread: { value: 1 }, uSheet: { value: new THREE.Matrix3() } }, points = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: uni, vertexShader: TISSUE, fragmentShader: DUST_FILL, transparent: true, depthWrite: false }));
        points.frustumCulled = false; points.renderOrder = 1; this.sown.stops.push({ points, uni, of: s.of, size: 1, last, full: 20000 * less, cell: f, seeds: null, grew: 1 });
      }
    }
    d.stops = this.sown!.stops; for (const s of d.stops) d.near.add(s.points);
    // Turned round halfway, everything goes on from where it is.
    if (!this.strewn.length) return; const facing = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(stand.clone().invert())), many = paint ? Math.floor(paint.length / 3) : 0;
    d.stops.forEach((s, i) => {
      const l = this.strewn[i]; if (!l) return; s.points.geometry.dispose(); const { n, at, how, tint, glow } = l.seeds, lies = new Float32Array(n * 3), set = (k: string, a: Float32Array | Uint8Array, by: number, full = false) => (s.points.geometry as THREE.InstancedBufferGeometry).setAttribute(k, new THREE.InstancedBufferAttribute(a, by, full));
      for (let k = 0; k < n * 3; k++) lies[k] = at[k] * l.by - l.off[k % 3];
      if (i && many) for (let k = 0; k < n; k++) { const c = Math.floor(how[k * 3 + 2] * many) * 3; for (let q = 0; q < 3; q++) tint[k * 3 + q] = paint![c + q]; }
      set("lies", lies, 3); set("how", how, 3); set("tint", tint, 3, true); set("glow", glow, 1); s.seeds = l.seeds; s.grew = l.by; s.uni.uSheet.value.copy(facing);
    });
    // How large each kind is next to the last one.
    let size = 1; for (let i = d.stops.length - 1; i >= 0; i--) { d.stops[i].size = size; size *= d.stops[i].grew; }
  }
  private unlay() { for (const s of this.sown?.stops ?? []) { s.points.removeFromParent(); s.points.geometry.dispose(); (s.points.material as THREE.Material).dispose(); } this.sown = null; }
  /** Moves the whole fall one step on, and says how much larger or smaller than it will be the shape that comes is drawn. */
  private fall(d: Dive, flat: number) {
    const u = this.uni, w = this.closer.way, { deep, stops } = d, all = Math.log(deep);
    // Everything grows at the same pace, as many times a second at the start as at the end. `cell` and `organ` are how large those two are drawn.
    const cell = Math.exp(all * (d.dir > 0 ? w - 1 : -w)), organ = cell * deep, big = organ ** (d.trip.rush ?? 1), long = d.trip.stops.length > 0;
    // Next to an organ of nearly the same size there is no time to lose: the two overlap all the way.
    const near = deep < 3, thick = 1 - (long ? between(organ, 2.2, 10) : near ? between(organ, deep ** 0.3, deep ** 0.95) : between(organ, 1 + (deep - 1) * 0.3, deep * 0.9)), seen = long ? between(cell, 0.3, 0.8) : near ? between(organ, deep ** 0.08, deep ** 0.7) : between(organ, 1 + (deep - 1) * 0.06, deep * 0.5), sees = Math.max(0, 1 - flat * 2.4) * (1 - u.uAlone.value);
    const leaves = d.dir > 0 ? thick : seen, comes = d.dir > 0 ? seen : thick, out = d.dir > 0 ? big : cell, into = d.dir > 0 ? cell : big;
    // The nerve cell was one of the network all along, so it is there from the first moment to the last.
    const grows = d.kin ? (d.dir > 0 ? this.uni : d.own) : null, stays = d.kin ? (d.dir > 0 ? d.own : this.uni) : null;
    d.own.uShow.value = d.show * (grows === d.own ? 1 : leaves); d.points.visible = d.own.uShow.value > 0.004;
    if (d.inner) { (d.inner.material as THREE.ShaderMaterial).uniforms.uOn.value = d.glow * leaves; d.inner.visible = leaves > 0.004; }
    u.uShow.value = sees * (grows === u ? 1 : comes);
    // The one in the middle has as many specks as its neighbours, until it is all there is.
    const some = long ? 1.05 * cell * cell : 2; if (d.dir > 0) { u.uSome.value = some; d.own.uSome.value = 2; } else { d.own.uSome.value = some; u.uSome.value = 2; } u.uCome.value = long ? d.dir * cell : 1;
    // First the spot you go down to comes to the middle.
    const f = between(organ, 1, d.trip.place && near ? deep : Math.min(6, deep * 0.8)), a = d.aim;
    d.f = f; d.organ = big; const g = d.dir > 0 ? f : 0; d.hold.position.set(-(d.m[0] + a[0] * g) / d.size, -(d.m[1] + a[1] * g) / d.size, -(d.m[2] + a[2] * g) / d.size); this.outside.scale.setScalar(d.size * out);
    stops.forEach((s, i) => {
      // `from` is how large what it grows out of is drawn.
      const z = cell * s.size, from = z * s.grew; s.uni.uZoom.value = z; s.points.scale.setScalar(z);
      s.uni.uShow.value = sees * between(from, 1.05, 3.4) * (1 - (s.last ? between(cell, 0.62, 1) : between(z, 2.2, 10))); s.uni.uOpen.value = between(from, 3, 20); s.uni.uSpread.value = s.last ? 1 + 1.1 * between(cell, 0.3, 1) : 1;
      // Only those that can be in the window, each with as many specks as it has room for.
      const few = room(z, s.full), g = s.points.geometry as THREE.InstancedBufferGeometry, n = s.seeds ? around(s.seeds, 3.4 / from) : 0;
      s.uni.uFew.value = few; g.instanceCount = n; g.setDrawRange(0, Math.max(1, Math.min(s.cell.specks, Math.ceil(few * 1.3))));
      s.uni.uMid.value = s.last ? 1 - seen : 1; s.points.visible = n > 0 && s.uni.uShow.value > 0.004;
    });
    const m = long ? between(organ, 1.3, 11) : Math.min(1, Math.log(organ) / Math.log(Math.min(22, deep))); u.uMove.value = d.dir > 0 ? m : 1 - m; d.out = out;
    if (grows && stays) { grows.uKin.value = m; stays.uLess.value = 1; }
    return into;
  }
  /** What leaves is drawn on its own, turned like the rest but not zoomed with it. */
  private outside = new THREE.Group();
  private surface() {
    const d = this.dive; if (!d) return; this.outside.remove(d.hold); d.near.removeFromParent(); for (const p of [d.points, d.inner]) if (p) { p.geometry.dispose(); (p.material as THREE.Material).dispose(); } this.dive = null;
    this.uni.uFromS.value = 1; this.uni.uFromO.value.set(0, 0, 0); this.uni.uFromR.value.identity(); this.uni.uMove.value = 1; this.uni.uSome.value = 2; this.uni.uCome.value = 1; this.uni.uKin.value = -1; this.uni.uLess.value = 0; this.nerveIn = 1;
  }
  /** How long things are in the window, while you are down among the cells. */
  private ruler = document.createElement("div"); private ruled = ""; private shown: BodyName = "brain";
  private rule() {
    const d = this.dive, trip = this.closer.part || !this.openKey ? null : JOURNEYS[this.shown], on = (d?.trip ?? trip) && !this.flight && !this.reel && this.uni.uMix.value < 0.1 ? 1 : 0;
    let said = "";
    if (on) {
      const real = (d?.trip ?? trip)!.real, w = d ? (d.dir > 0 ? this.closer.way : 1 - this.closer.way) : 1, wide = d ? d.wide ** (1 - w) * real ** w : real;
      // A window is about 2.3 of the units everything is measured in.
      const px = this.uni.uPx.value / this.gl.getPixelRatio() / this.cam.position.z, one = wide / 2.3, { long, text } = measure((150 / px) * one);
      said = `${text}|${((long / one) * px).toFixed(0)}`;
    }
    if (said === this.ruled) return; this.ruled = said; this.ruler.classList.toggle("on", !!on); if (!said) return;
    const [text, px] = said.split("|"); this.ruler.style.setProperty("--long", `${px}px`); this.ruler.firstElementChild!.textContent = text;
  }
  /** The entries in one part of the body. */
  idsOf(key: string) { const p = partOf(this.body, key); return p && this.zones ? this.ids.filter((_, i) => this.zones![i] === p.zone) : null; }
  /** Opens the part above or below this one. */
  next(by: number) { const all = [...(this.body?.parts ?? [])].sort((a, b) => b.mid[1] - a.mid[1] || a.zone - b.zone), i = all.findIndex((p) => p.key === this.openKey); if (i >= 0) this.enter(all[(i + by + all.length) % all.length]); }
  private enter(p: BodyPart, still = false) { this.hooks.part?.(p.key, tr(p.name), this.idsOf(p.key) ?? [], still); }
  private tellBurst() { this.hooks.burst?.(!!this.body?.parts?.length, this.closer.burst.on); }
  /** Takes the whole body apart, so every organ can be seen, or puts it together again. */
  explode(on = !this.closer.burst.on) {
    if (this.closer.burst.on === on || !this.body?.parts?.length || this.flight) return;
    if (!this.calm && this.raf) sounds.play(on ? "apart" : "together", { from: on && this.closer.burst.apart ? FUSE : 0 });
    this.over = this.aim = null; this.tie(null); this.closer.explode(on); this.tellBurst(); if (this.closer.goal) return;
    if (this.mixGoal < 0.5 && !this.flight && !this.calm) this.sweep(this.front0(), 0.1); else { this.faced = null; if (this.mixGoal < 0.5) this.goal = [this.front0(), 0.1]; }
  }
  /** One step back from what somebody came close to or took apart. Says no when the picture is whole. */
  stepOut() {
    if (this.closer.burst.on) this.explode(false); else if ((this.wheeled?.z ?? this.zoom) > 1.05) this.wheeled = { z: 1, by: null }; else return false;
    return true;
  }
  /** Goes up close to one part of the body, or back out. */
  setPart(key: string | null, still = false) {
    this.openKey = key;
    const p = this.look.body === "grown" ? partOf(this.body, key) : null, was = this.closer.goal;
    if (was?.key === p?.key && (!p || was === p)) return;
    this.closer.go(p, this.body, this.dye);
    if (was?.key === p?.key) return;
    if (!still && !this.calm && this.raf && !this.dive && this.look.body === "grown" && this.mixGoal < 0.5) sounds.play(!p ? "out" : this.closer.part && this.closer.part.key !== p.key ? "across" : "into", { secs: !p ? 1.3 : this.closer.part && this.closer.part.key !== p.key ? 1.1 : 1.55 });
    this.over = this.aim = null; this.tie(null);
    // What the part is made of is read ahead, so looking closer starts without a wait.
    if (p) window.setTimeout(() => { if (this.openKey === key && !this.ended) for (const b of SMALLER[key!] ?? []) for (const s of JOURNEYS[b]?.stops ?? []) { if (s.of !== b && !ready(s.of)) fetchScan(s.of).catch(() => undefined); } }, 2200);
    if (p) window.setTimeout(() => { if (this.openKey === key && !this.ended) for (const b of SMALLER[key!] ?? []) if (helped()) this.prepare(b); else if (!ready(b)) fetchScan(b).catch(() => undefined); }, 2300);
    if (this.mixGoal < 0.5 && !this.flight && !this.calm) this.sweep(this.closer.face ?? this.front0(), p ? 0.04 : 0.1);
    else { this.back = true; this.faced = null; this.spin = this.tilt = this.swing = this.rest = 0; this.wheeled = { z: 1, by: null }; if (this.mixGoal < 0.5 && !this.flight) this.goal = [this.closer.face ?? this.front0(), p ? 0.04 : 0.1]; }
  }
  private dye = (near: Int32Array) => { const own = this.owns, paint = new Uint8Array(near.length * 3); near.forEach((w, j) => { if (w >= 0) paint.set(own!(w), j * 3); }); return paint; };
  private owns: ((place: number) => RGB) | null = null;
  /** In a body with bones: which part each entry lies in. */
  private zones?: Uint8Array;
  private span = { of: "", tall: 1, wide: 1, deep: 1, large: 0 }; private grew: BrainScene["span"] | null = null; private dotLog = NaN;
  /** The room the body takes, with its parts where they are now. */
  private roomy() { const k = this.body?.parts?.length ? this.closer.burst.room : 0, s = this.span, to = (v: number, o: number) => v + (Math.max(v, o) - v) * k; return { tall: to(s.tall, OPENED.tall), wide: to(s.wide, OPENED.wide), deep: to(s.deep, OPENED.deep) }; }
  private reach() { return Math.min(1.12, ((this.uni.uSoft.value ? 900 : 1500) / Math.max(1, this.crowd)) * Math.max(1, this.zoom) ** (this.uni.uSoft.value ? 0.9 : 1.5) + 0.03); }
  private flow: THREE.Points; private ran = 0;
  /** Sets the travelling dots on their ways. */
  private send(s: Streams) {
    const g = new THREE.BufferGeometry();
    this.storm = null; this.flow.geometry.dispose(); this.flow.geometry = g;
    if (!this.stays) (this.flow.material as THREE.ShaderMaterial).uniforms.uOn.value = 0;
    g.setAttribute("position", new THREE.BufferAttribute(s.dots, 3)); g.setAttribute("seed", new THREE.BufferAttribute(s.seed, 1)); g.setAttribute("ends", new THREE.BufferAttribute(s.ends, 2)); g.setAttribute("tone", new THREE.BufferAttribute(s.tone, 1)); g.setAttribute("pass", new THREE.BufferAttribute(s.pass, 2));
    const tall = Math.max(1, Math.ceil(s.ways.length / 4 / 1024)), all = new Float32Array(tall * 4096); all.set(s.ways);
    // Notes in the stem make room for what runs past them.
    const inner = new Float32Array(this.geo.getAttribute("to").count); for (const e of s.inside) inner[e] = 1;
    this.geo.setAttribute("inner", new THREE.BufferAttribute(inner, 1));
    this.uni.uWays.value?.dispose(); this.uni.uWays.value = new THREE.DataTexture(all, 1024, tall, THREE.RGBAFormat, THREE.FloatType); this.uni.uWays.value.needsUpdate = true;
  }
  private struck: THREE.Mesh;
  private storm: { bolts: Bolts; rank: ArrayLike<number>; pairs: number[]; live: { i: number; t: number; force: number }[]; due: number } | null = null;
  private lay(made: Bolts, pairs: number[], sharp: boolean) {
    const { line, along, force, of, long } = made, n = pairs.length / 2;
    const rank = sharp ? long.map((_, i) => rankOf(i)) : ranks(pairs, long, this.data!.folder);
    this.storm = { bolts: made, rank, pairs, live: [], due: 0.6 };
    this.crowd = n; this.uni.uReach.value = this.reach();
    this.strings.geometry.dispose(); this.strings.geometry = new THREE.BufferGeometry();
    this.fibres.geometry.dispose(); this.fibres.geometry = boxes();
    if (!this.stays) for (const m of [this.strings, this.fibres]) (m.material as THREE.ShaderMaterial).uniforms.uOn.value = 0;
    if (!sharp) {
      const g = this.fibres.geometry as THREE.InstancedBufferGeometry, ends = new THREE.InstancedInterleavedBuffer(line, 6), own = new Float32Array(of.length * 4);
      for (let k = 0; k < of.length; k++) { const i = of[k]; own[k * 4] = pairs[i * 2]; own[k * 4 + 1] = pairs[i * 2 + 1]; own[k * 4 + 2] = rank[i]; own[k * 4 + 3] = long[i]; }
      g.setAttribute("a", new THREE.InterleavedBufferAttribute(ends, 3, 0)); g.setAttribute("b", new THREE.InterleavedBufferAttribute(ends, 3, 3));
      g.setAttribute("fibre", new THREE.InstancedBufferAttribute(own, 4)); g.setAttribute("run", new THREE.InstancedBufferAttribute(along, 2));
      g.instanceCount = of.length;
      return;
    }
    const fibre = new Float32Array(of.length * 8);
    for (let k = 0; k < of.length * 2; k++) { const i = of[k >> 1]; fibre[k * 4] = pairs[i * 2]; fibre[k * 4 + 1] = pairs[i * 2 + 1]; fibre[k * 4 + 2] = along[k]; fibre[k * 4 + 3] = rankOf(i); }
    this.strings.geometry.setAttribute("position", new THREE.BufferAttribute(line, 3));
    this.strings.geometry.setAttribute("fibre", new THREE.BufferAttribute(fibre, 4));
    this.strings.geometry.setAttribute("force", new THREE.BufferAttribute(force, 1));
  }

  /** Lets connections be struck, a few at a time, wherever both of their dots are lit. */
  private strike(dt: number, shown: boolean) {
    const s = this.storm, MOST = 54, PIECES = 48, soft = this.uni.uSoft.value > 0.5;
    if (!s || !shown || this.calm || this.flight) { this.struck.visible = false; if (s) s.live = []; return; }
    s.live = s.live.filter((q) => (q.t += dt * (soft ? 0.55 : 1)) < 0.85);
    s.due -= dt;
    const n = s.pairs.length / 2, lit = (i: number) => this.lit[i] >= 0.5 && this.data!.ts[i] <= this.until, { from, line, along, force, long } = s.bolts;
    while (s.due < 0 && n) {
      s.due += soft ? 0.07 + Math.random() * 0.09 : 0.008 + Math.random() * 0.016;
      if (s.live.length >= MOST) continue;
      // Of a few at random the longest is struck, since a short one is hardly seen.
      let best = -1;
      for (let k = 0; k < 4; k++) {
        const i = Math.floor(Math.random() * n), a = s.pairs[i * 2]; if (s.rank[i] > this.uni.uReach.value || !lit(a) || !lit(s.pairs[i * 2 + 1]) || s.live.some((q) => q.i === i)) continue;
        if (best < 0 || long[i] > long[best]) best = i;
      }
      if (best >= 0) s.live.push({ i: best, t: 0, force: 0.75 + 0.25 * Math.random() });
    }
    let g = this.struck.geometry as THREE.InstancedBufferGeometry;
    if (!g.getAttribute("a")) {
      g.setAttribute("position", new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
      for (const [name, size] of [["a", 3], ["b", 3], ["hit", 4], ["force", 2], ["hue", 3]] as const) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(MOST * PIECES * size), size).setUsage(THREE.DynamicDrawUsage));
    }
    const [a, b, hit, f, hue] = ["a", "b", "hit", "force", "hue"].map((k) => g.getAttribute(k).array as Float32Array), tint = this.geo.getAttribute("tint").array, ink = this.uni.uInk.value, bright = ink.x > 0.5 ? 0.14 : 0;
    let w = 0;
    for (const q of s.live) {
      const x = s.pairs[q.i * 2] * 3, y = s.pairs[q.i * 2 + 1] * 3;
      for (let k = from[q.i]; k < from[q.i + 1] && w < MOST * PIECES; k++, w++) {
        for (let c = 0; c < 3; c++) { a[w * 3 + c] = line[k * 6 + c]; b[w * 3 + c] = line[k * 6 + 3 + c]; const m = Math.min(1, Math.max(0, (along[k * 2] - 0.2) / 0.6)), own = tint[x + c] + (tint[y + c] - tint[x + c]) * m; hue[w * 3 + c] = own + (ink.getComponent(c) - own) * bright; }
        hit[w * 4] = along[k * 2]; hit[w * 4 + 1] = along[k * 2 + 1]; hit[w * 4 + 2] = q.t; hit[w * 4 + 3] = q.force; f[w * 2] = force[k * 2]; f[w * 2 + 1] = force[k * 2 + 1];
      }
    }
    g.instanceCount = w;
    for (const k of ["a", "b", "hit", "force", "hue"]) g.getAttribute(k).needsUpdate = true;
    this.struck.visible = w > 0;
  }

  private wants: number | null = null;
  select(id: number | null, others: number[] = []) {
    // Lines that are there already stay when the record grows.
    const same = this.selected >= 0 && this.ids[this.selected] === id && others.length > 0 && others.join() === this.kin.join();
    this.selected = id === null ? -1 : this.at.get(id) ?? -1; this.kin = others; this.wants = id !== null && this.selected < 0 ? id : null;
    this.refocus();
    this.links.visible = true;
    if (!same) this.linkFade = 0;
  }
  /** Shows what an entry is connected to while the pointer rests on it. Everything else steps back. */
  tie(id: number | null, others: number[] = []) {
    const i = id === null || (this.down && !this.touch) ? -1 : this.at.get(id) ?? -1, flat = this.uni.uMix.value > 0.5;
    const near = others.filter((o) => { const j = this.at.get(o); return j !== undefined && this.there(j) && (!flat || !!this.geo.getAttribute("part").array[j * 3 + 1]); });
    if (i < 0 || !near.length || this.focus) { this.hot = null; return; }
    this.hot = new Set([i, ...near.map((o) => this.at.get(o)!)]); this.hotAt = i;
    this.ways = this.string(this.ties, i, near);
    this.tieFade = 0; this.onWay = performance.now();
  }
  /** Two entries that stay joined while nothing else is pointed at, turned so both can be seen. */
  keepTied(pair: [number, number] | null) {
    if (pair?.join() === this.kept?.join()) return;
    if (this.kept && this.hotAt === this.at.get(this.kept[0])) this.hot = null;
    this.kept = pair; this.faceKept = !!pair;
  }
  private kept: [number, number] | null = null; private faceKept = false;
  private untie() { if (!this.kept || this.hotAt !== this.at.get(this.kept[0])) this.hot = null; }
  private retie() {
    if (!this.kept || this.hot || this.focus || this.flight || this.dive || this.uni.uMove.value < 1 || this.uni.uGrow.value < 1) return;
    this.tie(this.kept[0], [this.kept[1]]);
    if (!this.hot || !this.faceKept) return;
    this.faceKept = false;
    if (this.uni.uMix.value > 0.5) return;
    const yaw = bestTurn(this.kept.map((id) => this.where(this.at.get(id)!).toArray() as RGB), this.front0());
    this.sweep(yaw, 0.1); this.faced = yaw;
  }
  /** Where entries have their place in the body on the screen, and the dots it is made of. */
  homesOf(ids: number[]): { at: (RGB | undefined)[]; dots: Float32Array; front: number } | null {
    const to = this.geo.getAttribute("to")?.array as Float32Array | undefined;
    if (!to || !this.home.size || this.closer.part) return null;
    // A handful of entries draws no body, so its folds come along.
    const d = this.body!.dust, folds = to.length < 4500 ? [...d.pos].filter((_, i) => d.kind[Math.floor(i / 3)] === 2) : [];
    return { at: ids.map((id) => this.home.get(id)), dots: Float32Array.from([...to, ...folds]), front: this.front0() };
  }
  private string(on: THREE.Mesh, from: number, others: number[]) {
    const ends: number[] = [], run: number[] = [], dye: number[] = [], ways: { id: number; at: THREE.Vector3[] }[] = [], tint = this.geo.getAttribute("tint")?.array;
    if (from >= 0) {
      const a = this.where(from);
      for (const o of others) {
        const j = this.at.get(o);
        if (j === undefined) continue;
        const b = this.where(j), mid = a.clone().add(b).multiplyScalar(0.5);
        if (this.look.body !== "brain") mid.multiplyScalar(1 + 0.35 * a.distanceTo(b) * (1 - this.uni.uMix.value));
        const curve = new THREE.QuadraticBezierCurve3(a, mid, b).getPoints(26);
        ways.push({ id: o, at: curve });
        for (let k = 0; k < 26; k++) { ends.push(...curve[k].toArray(), ...curve[k + 1].toArray()); run.push(k / 26, (k + 1) / 26); for (const q of [k / 26, (k + 1) / 26]) for (let c = 0; c < 3; c++) dye.push(tint[from * 3 + c] * (1 - q) + tint[j * 3 + c] * q); }
      }
    }
    on.geometry.dispose();
    const g = boxes(), two = (all: number[], a: string, b: string) => { const d = new THREE.InstancedInterleavedBuffer(new Float32Array(all), 6); g.setAttribute(a, new THREE.InterleavedBufferAttribute(d, 3, 0)); g.setAttribute(b, new THREE.InterleavedBufferAttribute(d, 3, 3)); };
    if (run.length) { two(ends, "a", "b"); two(dye, "dye", "dyed"); g.setAttribute("run", new THREE.InstancedBufferAttribute(new Float32Array(run), 2)); g.instanceCount = run.length / 2; }
    on.geometry = g;
    return ways;
  }

  /** Leaves out the entries' own dots while they are somewhere else. The colours wait for them. */
  away(on: boolean) { this.uni.uAway.value = on ? 1 : 0; if (!on && this.homing) { this.homing = false; this.uni.uGrow.value = 1; } }
  /** While the dots fly back everything else grows in with them, so nothing lands on a shape that is already there. */
  comeBack(secs: number) {
    this.away(true);
    if (this.calm) return;
    this.homing = true; this.grows = secs; this.uni.uGrow.value = 0; this.lineIn = 0;
    for (const web of [this.strings, this.fibres, this.flow]) (web.material as THREE.ShaderMaterial).uniforms.uOn.value = 0;
  }
  private homing = false; private grows = 2.6;
  /** A project's colour as the picture shows it now. */
  hueNow(c: readonly number[]): RGB { const u = this.uni; return turned(c, u.uTurn.value, u.uLean.value, u.uTurned.value); }
  /** Where every entry's dot is in the window, how big and which colour: what the shader of the dots works out, for one that is lit and at rest. With `one`, only that entry's. */
  spots(one?: number) {
    const out = new Map<number, { x: number; y: number; r: number; c: string }>(), { w, h } = this.size;
    // Before the first picture there are no dots yet, as when the window opens on another page.
    if (!w || !h || !this.geo.getAttribute("tint")) return out;
    this.rig.updateMatrixWorld(); this.cam.updateMatrixWorld();
    const u = this.uni, of = (name: string) => this.geo.getAttribute(name).array as Float32Array, tint = of("tint"), part = of("part"), fan = of("fan"), lie = of("lie"), inner = this.geo.getAttribute("inner")?.array ?? [];
    const flat = u.uMix.value > 0.5, ratio = this.gl.getPixelRatio(), px = u.uPx.value, dist = u.uDist.value, page = u.uPage.value.toArray(), ink = u.uInk.value.toArray(), hues = new Map<number, RGB>();
    const v = new THREE.Vector3(), n = new THREE.Vector3(), look = this.cam.matrixWorldInverse.clone().multiply(this.rig.matrixWorld), normal = new THREE.Matrix3().getNormalMatrix(look);
    const mix = (a: number, b: number, k: number) => a + (b - a) * k, step = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const paler = flat ? 0 : (1 - u.uPick.value) * u.uThin.value * (1 - u.uPeek.value) * (1 - u.uFly.value), open = u.uPartOn.value > 0.5 && !flat;
    const first = one === undefined ? 0 : this.at.get(one) ?? this.ids.length, end = one === undefined ? this.ids.length : Math.min(this.ids.length, first + 1);
    for (let i = first; i < end; i++) {
      if (this.lit[i] < 0.5 || this.data!.ts[i] > this.until) continue;
      const p = this.where(i).applyMatrix4(this.rig.matrixWorld), z = v.copy(p).applyMatrix4(this.cam.matrixWorldInverse).z, far = -z;
      p.project(this.cam);
      const pale0 = paler * Math.min(u.uPale.value, (this.zones?.[i] ?? 0) > 0 ? PALE : 1), depth = step(-dist - 0.62, -dist + 0.5, z), fold = fan[i * 3 + 2], edge = fold >= 1.5 ? u.uFold.value : 0, rim = flat ? 0 : edge, key = (tint[i * 3] * 255 << 16) | (tint[i * 3 + 1] * 255 << 8) | (tint[i * 3 + 2] * 255);
      let own = hues.get(key);
      if (!own) hues.set(key, own = this.hueNow([tint[i * 3], tint[i * 3 + 1], tint[i * 3 + 2]]));
      let size: number, c: number[] = own;
      if (flat) { size = Math.min(u.uClose.value, 0.85) * u.uAlt.value * part[i * 3 + 1]; c = c.map((x, k) => mix(x, ink[k], u.uPlain.value)); }
      else {
        size = u.uDot.value * 0.35 * mix(part[i * 3], Math.max(part[i * 3], 1), rim) * mix(1, 0.46, (inner[i] ?? 0) * u.uThin.value * (1 - u.uPeek.value)) * mix(1, u.uNote.value, u.uMixed.value) * mix(1, mix(0.62, 1.32, fold) * mix(0.72, 1.28, depth), u.uFold.value) * (1 + 0.5 * u.uPick.value * u.uFine.value) * 1.25 * u.uNear.value;
        size *= 1 - pale0 * mix(0.47, 0.42, rim);
        const light = Math.max(mix(0.23, 0.44, depth), 0.7 * rim); c = c.map((x, k) => mix(x, mix(page[k], ink[k], light), 0.9 * pale0));
      }
      const fog = (1 - depth) * mix(mix(0.45, 0.74, flat ? 0 : u.uFold.value) * u.uDepth.value * (flat ? u.uDeep.value : 1) * (flat ? 1 : mix(1, 0.4, edge)), 0.86, u.uFly.value);
      c = c.map((x, k) => mix(x, page[k], fog));
      if (!flat && lie[i * 4 + 3] > 0) {
        n.set(lie[i * 4], lie[i * 4 + 1], lie[i * 4 + 2]).applyMatrix3(normal).normalize(); v.negate().normalize();
        const to = n.dot(v), dot = (x: number, y: number, q: number) => Math.max(0, n.x * x + n.y * y + n.z * q);
        const shine = Math.max(0.06, Math.min(1, 1.4 * lie[i * 4 + 3] * (0.09 + 1.25 * dot(-0.62, 0.62, 0.48) ** 1.8 + 0.34 * dot(0.45, -0.4, 0.8) + 0.42 * (1 - Math.max(0, Math.min(1, to))) ** 3))) * step(-0.1, 0.25, to);
        c = c.map((x, k) => mix(x, page[k], 1 - shine));
      }
      let wide = Math.max((size * px) / far, flat ? 2.2 : 4.2);
      if (!flat) { const most = 4.6 * u.uCss.value; wide = mix(wide, Math.min(wide, most) + Math.max(0, wide - most) * 0.2, u.uMixed.value * (1 - u.uFly.value)); }
      if (open && this.zones?.[i] !== this.closer.part?.zone) wide = 0;
      // The shader softens the rim of a dot, so it looks a little smaller than it is.
      out.set(this.ids[i], { x: (p.x + 1) * w / 2, y: (1 - p.y) * h / 2, r: wide ? Math.max(0.5, (wide - 1.2) / 2 / ratio) : 0, c: `rgb(${c.map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255)).join()})` });
    }
    return out;
  }
  private where(i: number) {
    const g = this.geo, k = this.uni.uMix.value, s = this.uni.uSplit.value;
    const to = g.getAttribute("to").array, alt = g.getAttribute("alt").array, ap = g.getAttribute("apart").array, fan = g.getAttribute("fan").array, wide = this.uni.uFan.value;
    const p = [0, 1, 2].map((c) => (to[i * 3 + c] + ap[i * 3 + c] * s) * (1 - k) + (alt[i * 3 + c] + (c < 2 ? fan[i * 3 + c] * wide : 0)) * k) as RGB;
    const bone = this.joints?.[i] ?? STILL; if (k < 0.5 && bone !== STILL) return this.limbs.of(bone, p);
    const v = new THREE.Vector3(...(k < 0.5 && this.zones?.[i] === this.closer.part?.zone ? this.closer.turned(p) : p));
    if (this.zones && k < 1 && this.closer.burst.clock > 0) { const o = this.closer.burst.of(this.zones[i], ...p); v.x += o[0] * (1 - k); v.y += o[1] * (1 - k); v.z += o[2] * (1 - k); }
    return v;
  }

  // ---- pointer ----

  /** Fingers on the glass. One turns the picture or picks a dot, two move and zoom it. */
  private fingers = new Map<number, { x: number; y: number }>();
  private touch = false;
  private pinch: { x: number; y: number; d: number; from: number } | null = null;
  private spread() { const [a, b] = this.fingers.values(); return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) }; }
  /** Where the zoom is going, and the point that stays where it is meanwhile. Without one the picture goes back to the middle. */
  private wheeled: { z: number; by: [number, number] | null } | null = null;
  private wheel(near: (rate: number) => number) {
    const g = this.wheeled; if (!g || this.flight) return;
    const was = this.zoom, k = near(g.by ? 14 : 5), left = Math.log(g.z / was); this.zoom = Math.abs(left) < 0.002 ? g.z : was * Math.exp(left * k);
    if (g.by) { const e = this.edges, by = 1 - this.zoom / was, back = this.back; this.shift((g.by[0] - (e.l + this.size.w - e.r) / 2) * by, (g.by[1] - (e.t + this.size.h - e.b) / 2) * by); this.back = back; }
    else { this.panX *= 1 - k; this.panY *= 1 - k; if (Math.hypot(this.panX, this.panY) < 0.001) this.panX = this.panY = 0; }
    if (this.zoom === g.z && (g.by || (!this.panX && !this.panY))) this.wheeled = null;
  }
  /** What lies between the fingers stays between them. */
  private squeeze() {
    const p = this.pinch!, s = this.spread(), box = this.canvas.getBoundingClientRect(), e = this.edges, was = this.zoom; this.wheeled = null;
    this.zoom = Math.max(0.5, Math.min(8, (was * s.d) / p.d));
    const k = this.zoom / was, ox = s.x - box.left - (e.l + this.size.w - e.r) / 2, oy = s.y - box.top - (e.t + this.size.h - e.b) / 2;
    this.shift((s.x - p.x) * k + ox * (1 - k), (s.y - p.y) * k + oy * (1 - k));
    // Squeezed back to its whole size, the picture is wanted in the middle again.
    this.back = this.zoom <= 1 && s.d < p.from * 0.9;
    this.pinch = { ...s, from: p.from };
  }
  /** Half the height and half the width of what is showing. */
  private extent: [number, number] = [1.1, 1.1];
  private shift(dx: number, dy: number) {
    if (this.mixGoal > 0.5 && !this.solid()) { const px = TALL / this.size.h / this.zoom; this.panX += dx * px; this.panY -= dy * px; return; }
    const px = (this.cam.position.z * TALL) / VIEW / this.size.h;
    this.at0.add(new THREE.Vector3(-dx * px, dy * px, 0).applyQuaternion(this.rig.quaternion.clone().invert()));
    // As far as the shape goes, so its head and its feet can both be brought to the middle.
    const [up, out] = this.extent, a = this.at0, r = Math.hypot(a.x, a.z), far = Math.max(1.1, out); a.y = Math.max(-up, Math.min(up, a.y)); if (r > far) { a.x *= far / r; a.z *= far / r; }
    this.back = false; this.rest = 0; this.goal = null;
  }

  private onDown = (e: PointerEvent) => {
    if (this.reel) return;
    this.touch = e.pointerType === "touch";
    if (this.touch && !this.flight) {
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.fingers.size > 1) {
        this.loose();
        this.canvas.setPointerCapture(e.pointerId);
        const s = this.spread(); this.pinch = { ...s, from: s.d };
        this.down = { x: e.clientX, y: e.clientY, moved: true, slide: false }; this.spin = this.tilt = 0; this.untie(); this.mark(null);
        return;
      }
      const box = this.canvas.getBoundingClientRect();
      this.mouse = { x: e.clientX - box.left, y: e.clientY - box.top }; this.sifted.t = 0;
    }
    if (this.flight) { this.flight.press = [e.clientX, e.clientY]; return; }
    if (this.dive) { this.closer.hurry = true; return; }
    if (e.button > 2) return;
    if (e.button === 0 && this.take(e)) return;
    this.loose(); const part = e.button === 0 && this.closer.burst.on && !this.closer.burst.moving ? this.pointed() : null; if (part) this.grab = { part, x: 0, y: 0, at: new THREE.Vector3(), on: false };
    this.down = { x: e.clientX, y: e.clientY, moved: false, slide: e.button > 0 };
    this.spin = this.tilt = 0;
    this.canvas.setPointerCapture(e.pointerId);
    this.heldAt = performance.now();
    this.labels.classList.add("held");
    if (this.hushed && !this.line) this.hint(null);
  };
  /** The right button slides the picture, so it opens no menu, and the middle one starts no scrolling. */
  private onMenu = (e: Event) => e.preventDefault();
  private onMiddle = (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); };
  private onMove = (e: PointerEvent) => {
    if (this.reel) return;
    if (this.flight) { this.gaze(e); return; }
    if (e.pointerType === "touch") {
      const f = this.fingers.get(e.pointerId); if (!f) return;
      f.x = e.clientX; f.y = e.clientY;
      if (this.pinch) { if (this.fingers.size > 1) this.squeeze(); return; }
    }
    const box = this.canvas.getBoundingClientRect();
    const x = e.clientX - box.left, y = e.clientY - box.top;
    if (this.mouse?.x !== x || this.mouse.y !== y) this.pointedAt = performance.now();
    this.mouse = { x, y };
    if (this.limbs.held >= 0) { this.pull(x, y); return; }
    if (!this.down) return;
    const dx = e.clientX - this.down.x, dy = e.clientY - this.down.y;
    if (this.grab && this.haul(dx, dy, x, y)) return;
    if (!this.down.moved && Math.hypot(dx, dy) < (this.touch ? 10 : 4)) return;
    this.down = { ...this.down, x: e.clientX, y: e.clientY, moved: true }; this.untie(); this.mark(null);
    const now = performance.now(), gap = Math.max(4, Math.min(60, now - this.movedAt)) / 1000;
    this.movedAt = now;
    const laid0 = this.mixGoal > 0.5;
    // A flat drawing is moved, a solid one is turned.
    if (this.down.slide || (this.mixGoal > 0.5 && !this.solid())) { this.wheeled = null; this.shift(dx, dy); return; }
    // Turns a second, smoothed and capped, so letting go only glides a little whatever the screen's speed.
    const ease = (was: number, now: number) => Math.max(-1.6, Math.min(1.6, was * 0.6 + now * 0.4));
    // A finger is what the eye looks at. The mouse can still turn it.
    if (this.look.follow && this.look.body === "eye" && !laid0 && this.touch) return;
    this.spin = ease(this.spin, (dx * 0.0055) / gap);
    this.tilt = ease(this.tilt, (dy * 0.004) / gap);
    this.turnBy(dx, dy);
  };
  private turnBy(dx: number, dy: number) {
    this.yaw += dx * 0.0055;
    this.faced = this.yaw; this.swing = this.rest = 0; this.goal = null; if (this.glide) this.glide.turns = false;
    // A body can be looked at from right above and below as well.
    const laid = this.mixGoal > 0.5; this.pitch = Math.max(laid ? -0.7 : -1.5, Math.min(laid ? 1.2 : 1.5, this.pitch + dy * 0.004));
  }
  private onDrop = (e?: PointerEvent) => {
    if (e?.pointerType === "touch" && this.lift(e)) return;
    this.down = null; this.limbs.held = -1; this.loose(); this.labels.classList.remove("held");
    if (this.touch) this.mouse = null;
  };
  /** One finger gone. Says whether another is still there to carry on with. */
  private lift(e: PointerEvent) {
    this.fingers.delete(e.pointerId);
    const [f] = this.fingers.values();
    if (!f) { this.pinch = null; return false; }
    if (this.fingers.size > 1) { const s = this.spread(); this.pinch = { ...s, from: s.d }; } else this.pinch = null;
    this.down = { x: f.x, y: f.y, moved: true, slide: false }; this.spin = this.tilt = 0; this.movedAt = performance.now();
    return true;
  }
  private onUp = (e: PointerEvent) => {
    if (this.flight) {
      const at = this.flight.press, held = document.pointerLockElement === this.canvas; this.flight.press = null;
      if (!at || (!held && Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 6)) return;
      // The first click catches the pointer. After that a click opens what is in the middle.
      if (!held) { this.hooks.pick(null); void Promise.resolve(this.canvas.requestPointerLock()).catch(() => {}); } else if (this.flight.aim >= 0) this.hooks.pick(this.ids[this.flight.aim]);
      return;
    }
    if (e.pointerType === "touch" && this.lift(e)) return;
    // Held still before letting go: no throw.
    if (performance.now() - this.movedAt > 60) this.spin = this.tilt = 0;
    if (this.down && !this.down.moved && !this.down.slide && !this.forming()) {
      const quick = performance.now() - this.heldAt < 400;
      if (quick && this.whole()) { const p = this.pointed(); if (p) { this.enter(p); this.onDrop(); return; } }
      if (this.touch) {
        // A finger that rests on a dot only looks at it. A tap opens it.
        const dot = quick ? this.find() : null, way = quick && dot === null ? this.under(this.mouse!) : null;
        if (way) this.hooks.take(way); else if (quick) this.hooks.pick(dot);
        this.onDrop();
        return;
      }
      const dot = this.aim ?? this.find();
      // Held on a line, it only shows. A click opens what is in it.
      if (dot === null && this.line) { if (quick) { const l = this.line; this.used = this.mouse && { ...this.mouse }; this.mark(null); this.hooks.take(l); } } else this.hooks.pick(dot);
    }
    this.onDrop();
  };
  private onLeave = () => { this.mouse = null; };
  /** Where the mouse or the finger is, also over a menu, for the eye. */
  private gazed: { x: number; y: number } | null = null;
  private gazeAt = 0; private onGaze = (e: PointerEvent) => { this.gazed = { x: e.clientX, y: e.clientY }; this.gazeAt = performance.now(); };
  private onAway = (e: PointerEvent) => { if (e.pointerType === "touch" || (e.type === "pointerout" && !e.relatedTarget)) this.gazed = null; };
  /** Whether the eye is showing and free to look about. Turned by hand it stays that way for a moment. */
  private looking() { return this.look.follow && this.look.body === "eye" && this.mixGoal < 0.5 && !this.flight && !this.dive && !this.reel; }
  /** Which bone each entry is on, on the skeleton and the eye. */
  private joints: Uint8Array | undefined; private limbs = new Limbs(this.uni);
  /** The points on the skeleton you can take hold of. */
  private grips = document.createElement("div"); private grabs: { x: number; y: number; el: HTMLElement }[] = []; private near0 = -1; private hold = { z: 0, dx: 0, dy: 0 };
  private gripping() { const u = this.uni; return this.look.grab && !!this.joints && this.look.body === "skeleton" && this.mixGoal < 0.5 && u.uMix.value < 0.02 && u.uSplit.value < 0.02 && u.uMove.value > 0.97 && u.uGrow.value >= 1 && !this.dive && !this.flight && !this.reel; }
  private gripAt(x: number, y: number) { let best = -1, low = this.touch ? 30 : 15; this.grabs.forEach((s, i) => { const d = Math.hypot(s.x - x, s.y - y); if (d < low) { low = d; best = i; } }); return best; }
  /** Takes hold of a point under the pointer. The bone keeps its distance from you while it is dragged. */
  private take(e: PointerEvent) {
    const box = this.canvas.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
    if (!this.gripping()) return false;
    const i = this.gripAt(x, y); if (i < 0) return false;
    this.limbs.held = i; this.hold = { z: this.limbs.spot(i).applyMatrix4(this.rig.matrixWorld).applyMatrix4(this.cam.matrixWorldInverse).z, dx: this.grabs[i].x - x, dy: this.grabs[i].y - y };
    this.down = { x: e.clientX, y: e.clientY, moved: true, slide: false }; this.spin = this.tilt = 0; this.untie(); this.mark(null); this.canvas.setPointerCapture(e.pointerId); this.heldAt = performance.now(); this.pull(x, y); return true;
  }
  private pull(x: number, y: number) { this.limbs.drag(this.inside(x + this.hold.dx, y + this.hold.dy, this.hold.z)); }
  /** How deep in the picture a point of the body is. */
  private depth(p: THREE.Vector3) { return OFF.copy(p).applyMatrix4(this.rig.matrixWorld).applyMatrix4(this.cam.matrixWorldInverse).z; }
  /** The point of the body under a place in the window, this deep in the picture. */
  private inside(x: number, y: number, z: number) {
    const v = new THREE.Vector3((x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2, 0.5).applyMatrix4(this.cam.projectionMatrixInverse); v.multiplyScalar(z / v.z);
    return v.applyMatrix4(this.cam.matrixWorld).applyMatrix4(this.rig.matrixWorld.clone().invert());
  }
  /** The part of the body taken apart that was pressed, and once it is pulled, the hand in the window and where on the body it took hold. */
  private grab: { part: BodyPart; x: number; y: number; at: THREE.Vector3; on: boolean } | null = null;
  private loose() { if (this.grab?.on) this.closer.burst.letGo(); this.grab = null; }
  /** Pulls the part that was pressed. A finger has to rest on it first, one that moves at once turns the body. Says whether the move was for the part. */
  private haul(dx: number, dy: number, x: number, y: number) {
    const g = this.grab!, burst = this.closer.burst, far = Math.hypot(dx, dy), v = (p: THREE.Vector3): [number, number, number] => [p.x, p.y, p.z];
    if (!g.on) {
      if (this.touch && performance.now() - this.heldAt < 180) { if (far >= 10) this.grab = null; return far < 10; }
      if (far <= 5) return true;
      // It keeps its own depth, taken where it was pressed.
      const { zone, mid, wide } = g.part, o = burst.now[zone], deep = (x: number) => this.depth(new THREE.Vector3(x, mid[1] + o.y, mid[2] + o.z)), x0 = x - dx, y0 = y - dy;
      let z = deep(o.w ? 0 : mid[0] + o.x); if (o.w) z = deep((this.inside(x0, y0, z).x < 0 ? -1 : 1) * (o.x + 0.42 * wide));
      const p = g.at = this.inside(x0, y0, z); burst.take(zone, v(p), v(this.inside(x0, y0, z + 1).sub(p).normalize())); g.on = true; this.hooks.pulled?.();
      this.down = { ...this.down!, moved: true }; this.untie(); this.mark(null); this.canvas.style.cursor = "var(--p-grabbing)";
    }
    g.x = Math.max(0, Math.min(this.size.w, x)); g.y = Math.max(0, Math.min(this.size.h, y)); return true;
  }
  private showGrips() {
    const on = this.gripping(); this.grips.classList.toggle("on", on); if (!on) { this.near0 = -1; if (!this.grabs.length) return; }
    if (!this.grabs.length) this.grabs = HOLDS.map(() => { const el = document.createElement("i"); this.grips.append(el); return { x: 0, y: 0, el }; });
    const m = this.mouse; this.near0 = !on ? -1 : this.limbs.held >= 0 ? this.limbs.held : m && !this.down && !this.touch ? this.gripAt(m.x, m.y) : -1;
    this.grabs.forEach((s, i) => { const v = this.limbs.spot(i).applyMatrix4(this.rig.matrixWorld).project(this.cam); s.x = (v.x * 0.5 + 0.5) * this.size.w; s.y = (0.5 - v.y * 0.5) * this.size.h; s.el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`; s.el.className = i === this.limbs.held ? "held" : i === this.near0 ? "near" : ""; });
  }
  /** The eye turns its ball to where the mouse is, and what is round it stands still. */
  private alive(dt: number, now: number) {
    const u = this.uni, l = this.look; if (!this.joints) return;
    if (l.body !== "eye") { this.limbs.bones(dt); return; }
    let to: THREE.Vector3 | null = null;
    if (this.looking()) {
      const g = this.gazed, back = this.rig.quaternion.clone().invert(); to = new THREE.Vector3(0, 0, 1);
      if (g) { const box = this.canvas.getBoundingClientRect(), p = new THREE.Vector3(0, 0, 0.62).applyMatrix4(this.rig.matrixWorld).project(this.cam); to.set(g.x - box.left - (p.x * 0.5 + 0.5) * this.size.w, (0.5 - p.y * 0.5) * this.size.h - (g.y - box.top), this.size.h * 0.5); }
      to.applyQuaternion(back);
    }
    this.limbs.eye(dt, now, to, l.pupil && !this.calm && u.uMix.value < 0.02 && u.uMove.value > 0.97, brightness(u.uPage.value.toArray()));
  }
  /** How much faster the heart beats on the day that is showing. */
  private rushed = 1; private daily: { of: ArrayLike<number>; many: Map<number, number>; usual: number } | null = null;
  private hurry(dt: number) {
    const ts = this.data?.ts; if (!this.look.busy || !ts?.length) { this.rushed += (1 - this.rushed) * Math.min(1, dt); return this.rushed; }
    if (this.daily?.of !== ts) this.daily = { of: ts, ...days(ts, dayOf) };
    const goal = rush(this.daily.many.get(dayOf(Math.min(Date.now(), this.until))) ?? 0, this.daily.usual); this.rushed += (goal - this.rushed) * Math.min(1, dt * 1.2); return this.rushed;
  }
  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (this.flight) { this.flight.pace = Math.max(0.25, Math.min(6, this.flight.pace * Math.exp(-e.deltaY * 0.0015))); return; }
    if (this.reel) return;
    const box = this.canvas.getBoundingClientRect(); this.nearer(Math.exp(-e.deltaY * 0.0012), e.clientX - box.left, e.clientY - box.top);
  };
  private solid = () => !!this.layout && this.layout.deep;

  /** Which dot is chosen, and which one the pointer is on. */
  private choose(now: number): { over: number | null; aim: number | null } {
    const m = this.mouse, none = { over: null, aim: null };
    if (!m || this.down?.moved) return none;
    if (this.touch) {
      if (!this.down || !this.look.ties || now - this.heldAt < 380) return none;
      const f = this.over ?? this.find();
      return { over: f, aim: f };
    }
    if (this.down) return { over: this.over, aim: this.aim };
    // Gone back to before it was written, there is nothing left to point at.
    if (this.over !== null && this.data!.ts[this.at.get(this.over) ?? -1] > this.until) { this.hot = null; this.wish = null; return none; }
    if (!this.look.ties) { const f = this.find(); return { over: f, aim: f }; }
    // A chosen dot stays chosen while the pointer keeps to it or to one of its lines, whatever else lies on the way.
    if (this.hot && this.over !== null) {
      const { near, aim } = this.follow(m);
      // Skin further off still belongs to the same dot.
      const on = aim === null && this.find() === this.over;
      if (near || on) this.onWay = now;
      if (now - this.onWay < 130) return { over: this.over, aim: on ? this.over : aim };
      this.hot = null; this.letGo = now; this.wish = null;
      return none;
    }
    // The picture may turn under a still hand. What it rests on stays, and nothing that drifts under it is chosen.
    if (this.over !== null && Math.hypot(m.x - this.overAt[0], m.y - this.overAt[1]) < 3) return { over: this.over, aim: this.over };
    let f = this.find();
    // A picture that turns brings other dots under a still hand. It is the first one that was meant.
    if (f !== null && this.wish !== null && this.over === null && Math.hypot(m.x - this.wishBy[0], m.y - this.wishBy[1]) < 3) f = this.wish;
    if (f === null || f === this.over) { this.wish = null; return { over: f, aim: f }; }
    if (this.over === null && now - this.pointedAt > 150 && this.wish !== f) return none;
    if (this.wish !== f) { this.wish = f; this.wishAt = now; this.wishBy = [m.x, m.y]; }
    // The hand has to slow down on a dot, more so just after it has left one.
    return now - this.wishAt > (now - this.letGo < 700 ? 200 : 60) ? { over: f, aim: f } : none;
  }
  /** Whether the pointer keeps to the chosen dot's lines, and which end of them it has reached. */
  private follow(m: { x: number; y: number }) {
    const v = new THREE.Vector3(), W = this.size.w / 2, H = this.size.h / 2;
    const flat = (p: THREE.Vector3) => { v.set(...pumped([p.x, p.y, p.z], this.heartAt.value, this.uni.uThump.value)).applyMatrix4(this.rig.matrixWorld).project(this.cam); return [(v.x + 1) * W, (1 - v.y) * H]; };
    // How far the pointer is from the line between two points.
    const off = (a: number[], b: number[]) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], u = Math.max(0, Math.min(1, ((m.x - a[0]) * dx + (m.y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(m.x - a[0] - dx * u, m.y - a[1] - dy * u);
    };
    let near = false, aim: number | null = null, low = 15;
    for (const w of this.ways) {
      const at = w.at.map(flat), a = at[0], b = at[at.length - 1], n = at.length - 1;
      const home = Math.hypot(m.x - a[0], m.y - a[1]), there = Math.hypot(m.x - b[0], m.y - b[1]);
      if (home < low) { low = home; aim = this.over; }
      if (there < low) { low = there; aim = w.id; }
      // A hand goes straight where the line bends, so the space between the two counts as well.
      near ||= home < 34 || there < 34 || at.some((p, k) => off(p, [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]) < 30 || (k > 0 && off(at[k - 1], p) < 30));
    }
    return { near, aim };
  }
  /** Seen whole, a body with bones is there to choose a part from. Its notes are for when you are close. */
  private overview() { return (this.whole() && !this.reading()) || (!this.closer.settled && !this.focus && this.uni.uMix.value < 0.5); }
  /** From this close the notes of the whole body answer, and not its parts. */
  private reading() { return this.zoom >= 1.35 && !this.closer.part; }
  private whole() { return !!this.body?.parts?.length && this.look.body === "grown" && this.uni.uMix.value < 0.5 && !this.focus && !this.flight && !this.closer.goal; }
  private pointed(): BodyPart | null {
    if (!this.mouse || !this.whole() || this.reading() || this.closer.part || this.forming()) return null;
    return this.closer.under(this.mouse, new THREE.Matrix4().multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse).multiply(this.rig.matrixWorld), this.size.w, this.size.h, this.body!, this.touch ? 20 : 10);
  }
  /** Dots on their way to another shape can't be pointed at. They answer once it is all there. */
  private forming() { const u = this.uni, due = this.look.body !== this.dressed && performance.now() - this.wished < 5000; return due || !!this.dive || u.uMove.value < 1 || u.uPour.value < 1 || u.uSwap.value < 1 || u.uGrow.value < 1 || Math.abs(this.mixGoal - u.uMix.value) > 0.02 || Math.abs(this.splitGoal - u.uSplit.value) > 0.02; }
  private find(): number | null {
    if (this.forming() || !this.mouse || (this.down && this.down.moved) || !this.ids.length || this.overview()) return null;
    const turns = this.uni.uTwBy.value !== 0, poses = this.joints && this.uni.uMix.value < 0.5 && (this.limbs.moving || this.look.body === "eye") ? this.joints : null;
    const m = new THREE.Matrix4().multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse).multiply(this.rig.matrixWorld).elements;
    const g = this.geo, to = g.getAttribute("to").array, alt = g.getAttribute("alt").array, ap = g.getAttribute("apart").array, part = g.getAttribute("part").array, fan = g.getAttribute("fan").array, fans = this.uni.uFan.value * this.uni.uMix.value;
    const k = this.uni.uMix.value, s = this.uni.uSplit.value * (1 - k), j = 1 - k;
    // Where lines can be pointed at too, a dot only answers from close by.
    const reach = (k > 0.95 && this.layout?.ways.length ? 5 : 11) * (this.touch ? 2 : 1);
    let best = -1, low = Infinity;
    const W = this.size.w, H = this.size.h, { x: mx, y: my } = this.mouse, body = j > 0, laid = k > 0, split = s > 0, beats = this.hearts && this.uni.uThump.value.x > 0.01, off = this.closer.burst.clock > 0 && j > 0 ? this.closer.burst : null, zones = this.zones, wide = beats ? reach + (0.14 * this.uni.uHeart.value.w * this.closer.stands.s * H * this.zoom) / TALL : reach;
    // This runs for every picture, so nearly all dots are turned down after a few sums, and the rest is only asked of those under the pointer.
    for (let i = 0, a = 0; i < this.ids.length; i++, a += 3) {
      if (k > 0.5 && !part[a + 1]) continue;
      let x = 0, y = 0, z = 0;
      if (body) { x = to[a] * j; y = to[a + 1] * j; z = to[a + 2] * j; }
      if (split) { x += ap[a] * s; y += ap[a + 1] * s; z += ap[a + 2] * s; }
      if (laid) { x += alt[a] * k; y += alt[a + 1] * k; z += alt[a + 2] * k; if (fans) { x += fan[a] * fans; y += fan[a + 1] * fans; } }
      if (poses) { const b = poses[i]; if (b !== STILL) { const e = this.uni.uJoint.value[b].elements, X = x, Y = y, Z = z; x = e[0] * X + e[4] * Y + e[8] * Z + e[12]; y = e[1] * X + e[5] * Y + e[9] * Z + e[13]; z = e[2] * X + e[6] * Y + e[10] * Z + e[14]; } }
      const x0 = x, y0 = y, z0 = z; if (turns) [x, y, z] = this.closer.turned([x, y, z]);
      const o = off && zones ? off.of(zones[i], x0, y0, z0) : null; if (o) { x += o[0] * j; y += o[1] * j; z += o[2] * j; }
      let w = m[3] * x + m[7] * y + m[11] * z + m[15];
      let dx = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * W - mx; if (dx >= wide || dx <= -wide) continue;
      let dy = (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * H - my; if (dy >= wide || dy <= -wide) continue;
      if (beats && (!zones || zones[i] === HEART)) {
        [x, y, z] = pumped([x, y, z], this.heartAt.value, this.uni.uThump.value); w = m[3] * x + m[7] * y + m[11] * z + m[15];
        dx = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * W - mx; dy = (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * H - my;
      }
      const d = Math.sqrt(dx * dx + dy * dy);
      // Among dots under the pointer, the nearest to the eye wins.
      if (d < reach) { const c = d + w * 14; if (c < low && this.there(i)) { low = c; best = i; } }
    }
    // A ribbon is made of specks as well, and there the ribbon is what is meant.
    if (best < 0 && k > 0.95 && this.layout && !this.under(this.mouse)) best = this.sift(m);
    if (best < 0 && k < 0.05 && s < 0.02) best = this.sense();
    return best < 0 ? null : this.ids[best];
  }
  /** A shape is mostly skin, and every speck of it belongs to a note as well. */
  private sense() {
    const m = this.mouse!, now = performance.now(), was = this.felt;
    if (now - was.at < 40 && was.x === m.x && was.y === m.y && was.of === this.body) return was.it;
    let it = -1; const b = this.body!, open = this.closer.skin, near = open ? open.near : nearest(b), zone = open ? this.closer.part!.zone : -1;
    if ((open || !this.closer.part) && b.n && this.uni.uMove.value >= 1) {
      const pos = open ? open.pos : b.dust.pos, n = open ? open.n : b.dust.still ?? b.dust.n, W = this.size.w, H = this.size.h, reach = this.touch ? 18 : 9, off = !open && this.closer.burst.clock > 0 ? this.closer.burst : null, whose = b.dust.zone;
      const e = new THREE.Matrix4().multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse).multiply(open ? open.at : this.rig.matrixWorld).elements;
      let low = Infinity, speck = -1;
      for (let j = 0; j < n; j++) {
        let x = pos[j * 3], y = pos[j * 3 + 1], z = pos[j * 3 + 2]; if (off && whose) { const o = off.of(whose[j], x, y, z); x += o[0]; y += o[1]; z += o[2]; }
        const w = e[3] * x + e[7] * y + e[11] * z + e[15];
        const dx = ((e[0] * x + e[4] * y + e[8] * z + e[12]) / w * 0.5 + 0.5) * W - m.x; if (dx > reach || dx < -reach) continue;
        const dy = (0.5 - (e[1] * x + e[5] * y + e[9] * z + e[13]) / w * 0.5) * H - m.y; if (dy > reach || dy < -reach) continue;
        const c = Math.hypot(dx, dy) + w * 40; if (c < low) { low = c; speck = j; }
      }
      if (speck >= 0) {
        it = near && near[speck] >= 0 ? this.holds[near[speck]] : -1;
        // A place without a note, or a white speck, belongs to the note next to it.
        if (it < 0) { const p = b.pos, x = pos[speck * 3], y = pos[speck * 3 + 1], z = pos[speck * 3 + 2], own = open ? zone : b.dust.zone?.[speck]; let far = Infinity; for (let w = 0; w < b.n; w++) { if (this.holds[w] < 0 || (b.zone && own !== undefined && b.zone[w] !== own)) continue; const d = (p[w * 3] - x) ** 2 + (p[w * 3 + 1] - y) ** 2 + (p[w * 3 + 2] - z) ** 2; if (d < far) { far = d; it = this.holds[w]; } } }
        if (it >= 0 && !this.there(it)) it = -1;
      }
    }
    this.felt = { at: now, x: m.x, y: m.y, of: b, it }; return it;
  }
  private felt = { at: 0, x: -1, y: -1, of: null as Body | null, it: -1 };
  /** The entry in each place of the body, or -1. */
  private holds = new Int32Array(0);
  /** Lights up one line and the entries it joins. */
  private mark(w: Way | null) {
    if (w === this.line) return;
    if (w) { this.lineWas = w; this.lineOn = 0; }
    this.line = w;
    this.hint(w ? new Set(w.ends.flatMap((e) => e.ids)) : null);
    if (!w) this.hooks.way(null, 0, 0);
  }
  /** The line under the pointer, if there is one. */
  private under(m: { x: number; y: number }): Way | null {
    const a = this.layout; if (!a?.ways.length || this.uni.uMix.value < 0.95) return null;
    const e = new THREE.Matrix4().multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse).multiply(this.rig.matrixWorld).elements, W = this.size.w / 2, H = this.size.h / 2, l = a.lines;
    let best: Way | null = null, low = Infinity;
    for (const w of a.ways) for (let i = w.from; i < w.to; i++) {
      const o = i * 6, wa = e[3] * l[o] + e[7] * l[o + 1] + e[11] * l[o + 2] + e[15], ax = ((e[0] * l[o] + e[4] * l[o + 1] + e[8] * l[o + 2] + e[12]) / wa + 1) * W, ay = (1 - (e[1] * l[o] + e[5] * l[o + 1] + e[9] * l[o + 2] + e[13]) / wa) * H;
      if (Math.abs(ax - m.x) > 60 || Math.abs(ay - m.y) > 60) continue;
      const wb = e[3] * l[o + 3] + e[7] * l[o + 4] + e[11] * l[o + 5] + e[15], dx = ((e[0] * l[o + 3] + e[4] * l[o + 4] + e[8] * l[o + 5] + e[12]) / wb + 1) * W - ax, dy = (1 - (e[1] * l[o + 3] + e[5] * l[o + 4] + e[9] * l[o + 5] + e[13]) / wb) * H - ay;
      const u = Math.max(0, Math.min(1, ((m.x - ax) * dx + (m.y - ay) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(m.x - ax - dx * u, m.y - ay - dy * u);
      // The one it was on already keeps it, so two that cross don't flicker.
      const c = d + wa * 2 - (w === this.line ? 3 : 0);
      if (d < (this.touch ? 14 : 7) && c < low) { low = c; best = w; }
    }
    return best;
  }
  /** Brings one line forward and sets the others back. */
  private glow(dt: number) {
    const goal = this.line ? 1 : 0, was = this.lineOn;
    if (was === goal) return;
    this.lineOn = this.calm ? goal : goal ? Math.min(1, was + dt * 6) : Math.max(0, was - dt * 6);
    const ink = this.drawn.geometry.getAttribute("ink") as THREE.BufferAttribute | undefined, a = this.layout, w = this.lineWas; if (!ink || !a || !w) return;
    for (let i = 0; i < a.strength.length; i++) { const v = Math.min(1, a.strength[i]); ink.array[i * 4 + 3] = v + ((i >= w.from && i < w.to ? 1 : v * 0.18) - v) * this.lineOn; }
    ink.needsUpdate = true;
  }
  // ---- a name that is held ----
  private charged!: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private grip: { el: HTMLElement; e: PointerEvent | null; own: number[]; at: () => THREE.Vector3; timer: number; on: boolean; rest: boolean; free?: boolean } | null = null;
  private spark: { met: Map<number, number>; ids: number[]; t: number; wave: number; next: number } | null = null;
  /** Lightning from a name the pointer rests on, here or in a list beside the picture. With `free` it starts in the middle of its dots. */
  cast(el: HTMLElement | null, of: Iterable<number> | ((i: number) => boolean) = [], wait = 0, free = false) {
    if (!el) { if (this.grip?.rest) this.unhand(); return; }
    if (this.reel || this.flight || !this.data || (this.grip && !this.grip.rest)) return;
    const own = typeof of === "function" ? this.data.ids.map((_, i) => i).filter(of) : [...of], tag = this.tags.find((t) => t.el === el), part = this.parts.find((p) => p.el === el);
    this.unhand();
    if (own.length) this.grip = { el, e: null, own, at: () => (tag ? new THREE.Vector3(tag.x, tag.y, tag.z + tag.out) : part ? part.at.clone().addScaledVector(part.pull, this.uni.uSplit.value) : new THREE.Vector3()), on: false, rest: true, free, timer: window.setTimeout(() => this.zap(), wait) };
  }
  private onName = (e: PointerEvent) => {
    if (this.reel || this.flight || !e.isPrimary) return;
    if (e.button) { this.onDown(e); return; }
    const el = (e.target as HTMLElement).closest("span"), tag = this.tags.find((t) => t.el === el), part = this.parts.find((p) => p.el === el), mark = this.marked.find((m) => m.el === el), own = tag?.ids ?? part?.own ?? mark?.own;
    if (!el || !own?.length) { this.onDown(e); return; }
    this.unhand();
    el.setPointerCapture(e.pointerId);
    const at = () => (tag ? new THREE.Vector3(tag.x, tag.y, tag.z + tag.out) : part ? part.at.clone().addScaledVector(part.pull, this.uni.uSplit.value) : this.where(mark!.hub).clone());
    this.grip = { el, e, own, at, on: false, rest: false, timer: window.setTimeout(() => this.zap(), 220) };
  };
  private onNameMove = (e: PointerEvent) => {
    const g = this.grip; if (!g?.e || g.on || e.pointerId !== g.e.pointerId || Math.hypot(e.clientX - g.e.clientX, e.clientY - g.e.clientY) < 7) return;
    // It was a drag that happened to begin on a name.
    this.unhand(); this.onDown(g.e);
  };
  private onNameUp = (e: PointerEvent) => {
    const g = this.grip; if (g?.e?.pointerId !== e.pointerId) return;
    const mark = !g.on && e.type === "pointerup" ? this.marked.find((m) => m.el === g.el) : null; this.unhand();
    if (mark) this.hooks.topic?.(mark.name, mark.own.map((i) => this.ids[i]));
  };
  /** The dots get new places. Lightning from a list goes out again once they are there. */
  /** Whether a name in the arrangement is pointed at. */
  private told = false;
  private rehand() {
    const g = this.grip; this.unhand();
    if (g?.rest && g.el.isConnected && !this.labels.contains(g.el) && !this.called.contains(g.el) && !this.marks.contains(g.el)) this.cast(g.el, g.own, 700);
  }
  private unhand() {
    const g = this.grip; if (!g) return;
    clearTimeout(g.timer); this.grip = null; if (g.on && (!g.rest || g.free)) sounds.letGo(); g.el.classList.remove("live"); for (const x of [this.labels, this.called, this.marks]) x.classList.remove("charged", "held");
    if (g.on && !(g.el.parentElement === this.labels && g.el.matches(":hover") && !this.touch)) this.hint(null);
  }
  /** Lightning from the name to every one of its dots. */
  private zap() {
    const g = this.grip; if (!g || !this.data) return;
    const laid = this.mixGoal > 0.5, part = this.geo.getAttribute("part").array;
    this.hot = null; this.over = null; this.mark(null); this.hint(new Set(g.own));
    const ids = g.own.filter((i) => this.there(i) && (!laid || part[i * 3 + 1])); if (!ids.length) { this.hint(null); return; }
    g.on = true; g.el.classList.add("live"); for (const x of [this.labels, this.called, this.marks]) { x.classList.toggle("charged", x.contains(g.el)); x.classList.toggle("held", !g.rest); }
    const pos = new Float32Array(this.data.ids.length * 3), mid = new THREE.Vector3(); for (const i of ids) { const p = this.where(i); p.toArray(pos, i * 3); mid.add(p); }
    const heart = mid.clone().divideScalar(ids.length).toArray();
    // It leaves both sides of the name, on the edge that faces the dots.
    const { w, h } = this.size, box = this.canvas.getBoundingClientRect(), r = g.el.getBoundingClientRect(), list = g.el.closest(".key, .sight")?.getBoundingClientRect(), cx = r.left + r.width / 2 - box.left, cy = r.top + r.height / 2 - box.top;
    const to = mid.divideScalar(ids.length).applyMatrix4(this.rig.matrixWorld).project(this.cam), dy = (0.5 - to.y * 0.5) * h - cy;
    const deep = g.at().applyMatrix4(this.rig.matrixWorld).project(this.cam).z, 
      // From a list it comes out at the side, or at the top where the list is a sheet across the screen.
      out = list ? [list.width > w * 0.8 ? [cx, list.top - box.top] : [list.right - box.left, cy]] : [-1, 1].map((s) => [cx + s * (r.width / 2 + 4), Math.abs(dy) > r.height ? cy + Math.sign(dy) * (r.height / 2 + 2) : cy]);
    const home = this.rig.matrixWorld.clone().invert(), from = g.free ? [heart] : out.map(([x, y]) => new THREE.Vector3((x / w) * 2 - 1, 1 - (y / h) * 2, deep).unproject(this.cam).applyMatrix4(home).toArray());
    const flat = laid && !!this.sight?.s.flat, { line, run, sway, met } = charge(from, ids, pos, flat), n = run.length / 4, geo = boxes(), a = new Float32Array(n * 3), b = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { a[i * 3 + c] = line[i * 6 + c]; b[i * 3 + c] = line[i * 6 + 3 + c]; }
    geo.setAttribute("a", new THREE.InstancedBufferAttribute(a, 3)); geo.setAttribute("b", new THREE.InstancedBufferAttribute(b, 3)); geo.setAttribute("run", new THREE.InstancedBufferAttribute(run, 4)); geo.setAttribute("sway", new THREE.InstancedBufferAttribute(sway, 3)); geo.instanceCount = n; this.charged.material.uniforms.uFlat.value = flat ? 0 : 1;
    this.charged.geometry.dispose(); this.charged.geometry = geo;
    if ((!g.rest || g.free) && !this.calm) sounds.play("crackle");
    this.spark = { met, ids: [...met.keys()], t: 0, wave: -1, next: 0 }; this.charged.material.uniforms.uOn.value = 1;
  }
  private crackle(dt: number, now: number) {
    const s = this.spark, u = this.charged.material.uniforms; if (!s) return;
    if (this.flight) this.unhand();
    const live = !!this.grip?.on; s.t += dt;
    u.uLead.value = this.calm ? 2 : s.t / 0.42; u.uRan.value = this.calm ? 0 : Math.max(0, s.t - 0.42);
    u.uOn.value = live ? 1 : Math.max(0, u.uOn.value - dt * 3.6);
    this.charged.visible = u.uOn.value > 0;
    if (!this.charged.visible) { this.spark = null; return; }
    // Every dot flashes as the lightning gets to it. In a film only some do, or it would be a flood of light.
    if (live && !this.calm && s.wave < 0) { s.wave = 0; const few = this.rolling ? Math.ceil(s.met.size / 24) : 1; let k = 0; for (const [i, v] of s.met) if (k++ % few === 0) this.queue.push({ i, t: now + v * 420 }); }
    // After that it keeps hitting a few of them, here and there.
    if (live && !this.calm && s.t > 0.6 && now > s.next) { s.next = now + 45 + Math.random() * 90; for (let k = Math.min(this.rolling ? 2 : 14, Math.ceil(s.ids.length * 0.04)); k > 0; k--) this.queue.push({ i: s.ids[Math.floor(Math.random() * s.ids.length)], t: now }); }
  }
  /** Where a line was just clicked. The next one waits until the hand has moved on. */
  private used: { x: number; y: number } | null = null;
  private maybe: Way | null = null; private maybeAt = [0, 0]; private maybeFor = 0;
  private sifted = { x: -1, y: -1, t: 0, i: -1 };
  /** The entry that the grain under the pointer belongs to. */
  private sift(m: number[]) {
    const { x: mx, y: my } = this.mouse!, was = this.sifted, now = performance.now();
    if (now - was.t < (was.x === mx && was.y === my ? 250 : 50)) return was.i;
    const { grain, grainFace, grainOf } = this.layout!, r = this.rig.matrixWorld.elements, W = this.size.w / 2, H = this.size.h / 2;
    let best = -1, low = Infinity;
    for (let j = 0; j < grainOf.length; j++) {
      const i = grainOf[j]; if (i < 0 || !this.there(i)) continue;
      const x = grain[j * 3], y = grain[j * 3 + 1], z = grain[j * 3 + 2], w = m[3] * x + m[7] * y + m[11] * z + m[15];
      const dx = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) * W - mx; if (dx > 6 || dx < -6) continue;
      const dy = (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * H - my; if (dy > 6 || dy < -6) continue;
      const a = grainFace[j * 3], b = grainFace[j * 3 + 1], c = grainFace[j * 3 + 2], f = r[2] * a + r[6] * b + r[10] * c;
      if (f < 0 && a * a + b * b + c * c < 2) continue;
      const d = Math.hypot(dx, dy) + w * 60; if (d < low) { low = d; best = i; }
    }
    this.sifted = { x: mx, y: my, t: now, i: best };
    return best;
  }

  private lens() { this.cam.updateProjectionMatrix(); this.uni.uPx.value = (this.size.h * this.gl.getPixelRatio()) / (2 * Math.tan((this.cam.fov * Math.PI) / 360)); }
  /** The size is taken over right before a picture is drawn, since a new size empties the canvas. */
  private sized = false; private sharp = devicePixelRatio;
  private resize() {
    const box = this.canvas.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) return; this.boxAt = box;
    const w = this.reel?.w ?? box.width, h = this.reel?.h ?? box.height;
    // Drawn at twice the size at least, so the smallest dots stay round and sharp.
    const dpr = this.reel?.dpr ?? Math.min(3, Math.max(2, devicePixelRatio || 1));
    if (w === this.size.w && h === this.size.h && dpr === this.gl.getPixelRatio()) return;
    this.size = { w, h };
    this.gl.setPixelRatio(dpr);
    this.gl.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.lens();
    this.uni.uThick.value = dpr * 0.6; this.uni.uCss.value = dpr;
    this.sizes();
    this.soon();
  }

  /** Nothing travels, eases or beats: only the slow turning and drifting are left. */
  private idling() { const u = this.uni; return u.uMove.value >= 1 && u.uGrow.value >= 1 && u.uPour.value >= 1 && u.uSwap.value >= 1 && u.uMix.value === this.mixGoal && !this.dive && !this.flight && !this.closer.moving && !this.closer.burst.swinging && !this.easing && !this.hot && !this.queue.length; }
  private ready = false;
  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    if (!this.ready) { this.last = now; return; }
    // Behind another window sixty to ninety pictures a second are plenty, however many the screen could show.
    if (now - this.last < 9 && !this.reel && !document.hasFocus()) return;
    // With nothing but the slow turning left, about seventy are enough in front too. The limit lands on every second or third picture of the usual screens.
    if (!this.reel && now - this.last < 10.6 && now - touched > 6000 && this.idling()) return;
    // Everything eases on real time, so a slow or paused window lands in the same place.
    // While something flies to a new place, one slow frame may not skip a piece of the way. Where every frame is slow, it keeps to the clock.
    const took = Math.max(0, (now - this.last) / 1000) || 0.016, dt = Math.min(this.closer.moving || this.closer.burst.swinging || this.dive || this.uni.uMove.value < 1 || this.uni.uSwap.value < 1 || this.uni.uMix.value !== this.mixGoal ? Math.max(0.034, this.took) : 1.5, took); this.took = Math.min(took, 1.5);
    const near = (rate: number) => (this.calm ? 1 : 1 - Math.exp(-dt * rate));
    this.last = now; if (this.sized || devicePixelRatio !== this.sharp) { this.sized = false; this.sharp = devicePixelRatio; this.resize(); }
    const u = this.uni, l = this.look;
    u.uTime.value = this.calm ? 0 : now / 1000;
    if (this.heard && this.heard.wait-- <= 0) { sounds.play("dots", { secs: this.heard.secs }); this.heard = null; }
    if (u.uGrow.value < 1) u.uGrow.value = Math.min(1, u.uGrow.value + dt / this.grows);
    if (u.uMove.value < 1 && !this.dive) u.uMove.value = Math.min(1, u.uMove.value + dt / this.flown);
    if (u.uDye.value < 1) u.uDye.value = Math.min(1, u.uDye.value + dt / 1.3);
    if (u.uPour.value < 1) { u.uPour.value = Math.min(1, u.uPour.value + dt / 1.9); if (u.uPour.value === 1) this.dry(); }
    if (u.uSwap.value < 1) u.uSwap.value = Math.min(1, u.uSwap.value + dt / 1.1);
    u.uMix.value += (this.mixGoal - u.uMix.value) * near(5);
    if (Math.abs(this.mixGoal - u.uMix.value) < 0.002) u.uMix.value = this.mixGoal;
    // The strings of an open entry are drawn again once its dots have arrived.
    if (this.selected >= 0 && this.mixed !== u.uMix.value) { this.links.visible = u.uMix.value === this.mixGoal; if (this.links.visible) { this.refocus(); this.linkFade = 0; } }
    this.mixed = u.uMix.value;
    this.travel(dt, now);
    u.uSplit.value += (this.splitGoal - u.uSplit.value) * near(5);
    if (!this.calm) this.front += dt * 0.9 * l.pulseSpeed;
    u.uFront.value = this.front;
    // Only what is made of nerves carries the signal once a part of the body is open.
    const inside = this.closer.part?.key, sends = this.pulses() && !this.dive && (!inside || inside === "brain" || inside === "spine") ? (inside === "spine" ? 0.35 : 1) : 0;
    u.uBeat.value = u.uBeatOn.value += (sends - u.uBeatOn.value) * near(6);
    // The rest between two beats gets shorter when the heart is faster.
    const secs = 60 / Math.min(190, l.heartRate * this.hurry(dt)), beats = this.hearts && l.heartbeat && !this.calm && u.uMix.value < 0.5 && !this.dive ? 1 : 0;
    this.thumps += (beats - this.thumps) * near(4); this.thump = (this.thump + dt / secs) % 1; u.uThump.value.set(this.thumps * Math.max(0, 1 - 2 * u.uMix.value) * (1 - u.uSplit.value), secs, this.thump * secs);
    // From outside the whole body the heart is further away, and from inside another part it can't be heard.
    this.thud.hear(beats && l.heartSound ? u.uThump.value.x * l.heartLoud * (l.body === "heart" || inside === "heart" ? 1 : inside ? 0 : 0.45) : 0, this.thump * secs, secs, dt);
    const flat = u.uMix.value;
    this.nerveIn = Math.min(1, this.nerveIn + dt / 1.4);
    // Specks on their way from the last shape are already there and need no fading in.
    u.uShow.value = (u.uPour.value < 1 || this.flown > 1.5 ? 1 : ease(this.nerveIn)) * Math.max(0, 1 - flat * 2.4) * u.uGrow.value * (1 - u.uSplit.value * 0.6) * (1 - u.uAlone.value);
    let deep0 = 1; if (this.dive && this.closer.spent >= 1) this.surface();
    if (this.after && !this.dive) { queueMicrotask(this.after); this.after = null; }
    if (this.dive) deep0 = this.fall(this.dive, flat);
    u.uAlone.value += ((this.focus && u.uMix.value < 0.5 ? 1 : 0) - u.uAlone.value) * near(7);
    const sharp = l.linkStyle === "lightning", dots = l.linkStyle === "dots", web: THREE.Object3D & { material: THREE.Material | THREE.Material[] } = sharp ? this.strings : dots ? this.flow : this.fibres, on = (web.material as THREE.ShaderMaterial).uniforms.uOn, lines = this.flight && !this.flight.laid ? Math.max(0.5, this.linksGoal) : this.linksGoal, tied = lines > 0 && this.tied(), nearly = this.dive?.dir === -1 && this.uni.uMove.value >= 0.8;
    if ((tied || (u.uMix.value < 0.01 && u.uSplit.value < 0.01)) && !this.unstood && (!this.dive || nearly)) this.gather();
    // From afar a few thousand fine lines are enough to see every way. Coming closer brings in the rest.
    // A flight keeps the lines it began with.
    if (!this.flight && this.crowd) u.uReach.value += (this.reach() - u.uReach.value) * near(5);
    const glow = !tied || !(this.spun || this.stays) || (this.homing && u.uGrow.value < 0.5) || this.focus || (!this.closer.settled && !nearly) ? 0 : dots ? Math.min(1, 0.55 + 1.4 * lines) * (this.uni.uMix.value > 0.5 ? (this.layout?.balls.length ? 0.34 : this.layout?.solid.length ? 0.5 : 0.8) : 1) : lines * (this.uni.uMix.value > 0.5 ? 0.36 : this.calm ? 1.15 : 0.46) / (this.flight ? 1.1 : sharp ? Math.max(1, this.zoom) ** 0.5 : Math.max(1, this.zoom) ** -0.25);
    on.value += (glow - on.value) * near(this.focus ? 8 : tied && !this.closer.burst.moving ? 3 : 14);
    this.ran = (this.ran + (this.calm ? 0 : dt)) % ROUND; u.uFlow.value = this.ran / ROUND; u.uFound.value += (this.foundGoal - u.uFound.value) * near(7); u.uTied.value += ((this.kept && this.hot && this.hotAt === this.at.get(this.kept[0]) ? 1 : 0) - u.uTied.value) * near(4); u.uThin.value += ((dots && tied && (this.spun || this.stays) && !flat ? 1 : 0) - u.uThin.value) * near(4); u.uFine.value += ((this.knot.length ? 1 : 0) - u.uFine.value) * near(4); u.uPale.value += ((this.knot.length ? (l.body === "brain" || l.body === "grown" ? 1 : PALE) : 0) - u.uPale.value) * near(4); /* The strands run inside a body, so its skin must not cover them. */ (this.flow.material as THREE.ShaderMaterial).depthTest = l.body === "brain" || l.body === "grown" || u.uThin.value * u.uPale.value < 0.02; u.uPick.value += ((this.hushed ? 1 : 0) - u.uPick.value) * near(6); u.uRich.value.set(drifting({ ...this.look, drift: true }) ? 1 : 0, this.look.palette === "neon" ? 0.2 : 0.17, this.look.palette === "neon" ? 1 : 0); u.uCalm.value = this.calm ? 1 : 0;
    this.strings.visible = this.fibres.visible = this.flow.visible = false; web.visible = on.value > 0.004 && (!!this.spun || this.fading || this.stays);
    this.crackle(dt, now);
    this.strike(dt, !!tied && !!this.spun && on.value > 0.02 && !this.focus && !this.hot && !this.spark && !this.closer.burst.clock);
    // Grain swells out of its entries once they arrive, and the last arrangement's grain is gone before that.
    this.core.visible = !this.flight && u.uAlone.value < 0.5 && !!this.body?.core && u.uMix.value < 0.03 && (this.small || u.uMove.value >= (this.flown > 1.5 ? 0.86 : 1));
    if (this.sand) {
      const t = (this.calm ? 1 : Math.max(0, Math.min(1, (u.uSwap.value - 0.5) * 2))) * Math.max(0, flat * 2 - 1) * (this.homing ? u.uGrow.value : 1);
      if (this.sand.soft) { this.sand.out.value = 1; this.sand.on.value = Math.min(this.homing ? u.uGrow.value : 1, Math.sqrt(Math.min(1, this.sand.on.value ** 2 + dt * 2.2)) * Math.max(0, flat * 2 - 1)); this.sand.points.visible = true; }
      else { this.sand.out.value = ease(t); this.sand.on.value = Math.min(1, t * 1.6); this.sand.points.visible = t > 0.001; }
      for (const c of this.sand.points.children) c.visible = u.uSwap.value > 0.9 && u.uMix.value > 0.97;
    }
    for (const x of this.gone) x.on.value = Math.min(this.quiet ? Math.sqrt(Math.max(0, x.on.value ** 2 - dt * 2.2)) : x.on.value - dt * 3, Math.max(0, flat * 2 - 1));
    for (const x of this.gone.filter((q) => q.on.value <= 0)) this.empty(x);
    this.gone = this.gone.filter((x) => x.on.value > 0);
    u.uDeep.value += ((!this.layout ? 0 : this.layout.round ? 1 : 0.3) - u.uDeep.value) * near(4);
    u.uHush.value += ((this.focus ? -0.85 : this.hushed || this.hot ? 0.15 : 1) - u.uHush.value) * near(7);
    if (!this.homing && (this.quiet || u.uSwap.value > 0.55)) this.lineIn = Math.min(1, this.lineIn + dt * 2.6);
    // A chart can't be read without its words. A form can, so with the names off it has none.
    const worded = l.tags || l.names || !this.sight || !kindOf(this.sight.s.kind).form ? 1 : 0; this.worded = this.calm ? worded : Math.max(0, Math.min(1, this.worded + (worded ? dt : -dt) * 5));
    const shown = Math.max(0, flat * 2.2 - 1.2) * this.lineIn * this.worded;
    // What joins projects fills in along with them.
    (this.drawn.material as THREE.ShaderMaterial).uniforms.uOn.value = shown * (this.layout?.ways.length ? this.share : 1);
    this.drawn.visible = shown > 0.004;

    const attr = this.geo.getAttribute("state") as THREE.BufferAttribute | undefined;
    if (attr) {
      const a = attr.array as Float32Array, aimed = this.flight && !this.flight.leaving ? this.flight.aim : -1;
      // Once every dot has the light it should have, there is nothing to work out until something changes.
      const pair = this.kept?.map((id) => this.at.get(id) ?? -1) ?? [-1, -1];
      const by = [attr, this.lit, this.litAt, this.focus, this.hot, this.hot ? this.hotAt : 0, this.hot ? this.aim : 0, this.until, this.selected, aimed];
      if (this.queue.length || by.some((v, i) => v !== this.lights[i])) { this.lights = by; this.easing = true; }
      if (this.easing) {
        const k = near(7), fall = Math.exp(-dt * 1.5), ts = this.data!.ts;
        let most = 0;
        for (const q of this.queue) if (q.t <= now) a[q.i * 3 + 1] = 1;
        this.queue = this.queue.filter((q) => q.t > now);
        for (let i = 0; i < this.lit.length; i++) {
          const lit = (ts[i] > this.until || (this.arriving.size && this.arriving.has(this.ids[i])) ? -1 : this.focus ? (this.focus.has(i) ? 1 : 0) : this.hot && !this.hot.has(i) ? Math.min(this.lit[i], 0.12) : this.lit[i]) - a[i * 3], spark = a[i * 3 + 1];
          const near = (i === this.selected || i === aimed || (this.hot && i === this.hotAt) ? (this.hotAt === pair[0] ? 0.6 : 1) : this.hot && (this.ids[i] === this.aim || (this.hotAt === pair[0] && i === pair[1])) ? 0.6 : 0) - a[i * 3 + 2], left = Math.max(Math.abs(lit), spark, Math.abs(near));
          if (!left) continue;
          if (left > most) most = left;
          // The last hair of the way is done at once.
          if (left < 0.002) { a[i * 3] += lit; a[i * 3 + 1] = 0; a[i * 3 + 2] += near; } else { a[i * 3] += lit * k; a[i * 3 + 1] = spark * fall; a[i * 3 + 2] += near * k; }
        }
        if (most) { attr.needsUpdate = true; this.stale = true; } else this.easing = this.queue.length > 0;
      }
      const own = u.uState.value;
      if (own && (this.stale || this.staleFor !== own) && (this.sand || this.strings.visible || this.fibres.visible || this.flow.visible)) { const px = own.image.data as Float32Array; for (let i = 0; i < this.lit.length; i++) px[i] = a[i * 3]; own.needsUpdate = true; this.stale = false; this.staleFor = own; }
    }

    const laid = this.mixGoal > 0.5, looks = this.looking();
    if (!this.down && !this.flight) {
      // It turns until it is held or a dot is pointed at, then starts again gently from where it was left.
      const held = this.reel?.edges || this.focus || ((this.hot || this.grip?.on) && !this.rolling) || this.limbs.moving || this.near0 >= 0 || (l.ties && this.over !== null);
      this.free += ((held ? 0 : 1) - this.free) * near(held ? 14 : 2.5);
      this.spin *= 1 - near(4.3); this.tilt *= 1 - near(6);
      this.yaw += this.spin * this.free * dt;
      if (this.faced !== null) this.faced += this.spin * this.free * dt;
      this.rest = Math.min(1, this.rest + dt / 3);
      const pace = this.calm || !l.turning || looks || (laid && !this.layout?.round) ? 0 : dt * 0.085 * l.spin * this.rest ** 2 * this.free;
      const face = (goal: number, rate: number) => { const turn = Math.round((this.yaw - goal) / (2 * Math.PI)) * 2 * Math.PI; this.yaw += (goal + turn - this.yaw) * near(rate); };
      if (this.goal) {
        this.rest = 0;
        face(this.goal[0], 3); this.pitch += (this.goal[1] - this.pitch) * near(3);
        if (Math.abs(Math.sin((this.yaw - this.goal[0]) / 2)) + Math.abs(this.pitch - this.goal[1]) < (laid && !this.solid() ? 0.0004 : 0.01)) this.goal = null;
      } else if (l.limit || (!laid && (l.body === "nerves" || (l.body === "grown" && !!this.body?.parts?.length)))) {
        this.swing += pace * 1.6;
        const wide = laid ? 0.45 : l.body === "nerves" || l.body === "spine" ? 0.42 : l.body === "lungs" ? 0.36 : 0.55;
        face((this.faced ?? (laid ? this.layout?.face[0] ?? this.yaw : this.closer.face ?? this.front0())) + (laid || !this.closer.burst.on || this.closer.goal ? wide : 0.16) * Math.sin(this.swing), pace ? 2 * this.free : 0);
      } else this.yaw += pace;
    }
    this.wheel(near);
    const g = this.glide;
    if (g) {
      const k = this.closer.way;
      if (g.turns && !this.flight) { this.yaw = g.yaw + (g.to[0] - g.yaw) * k; this.pitch = g.pitch + (g.to[1] - g.pitch) * k; this.rest = 0; }
      if (g.zooms) { this.zoom = g.zoom ** (1 - k); this.panX = g.pan[0] * (1 - k); this.panY = g.pan[1] * (1 - k); this.at0.copy(g.at).multiplyScalar(1 - k); }
      if (!this.closer.moving) this.glide = null;
    }
    this.ridden(dt);
    this.rig.rotation.set(this.pitch, this.yaw, 0, "XYZ"); if (this.dive?.sway) {
      // The head turns the place you go into towards you, and everything that belongs to it turns along.
      const d = this.dive, { from, to, end, turn } = d.sway!, q = SWAY.slerpQuaternions(from, to, between(d.organ ?? 1, 1, d.deep * 0.45)).premultiply(end);
      if (d.dir > 0) d.turn.copy(q); else { this.rig.quaternion.multiply(q); d.turn.copy(q).invert().multiply(turn); }
      u.uFromR.value.setFromMatrix4(TURNED.makeRotationFromQuaternion(q.copy(turn).invert().premultiply(d.turn)));
    }
    this.outside.quaternion.copy(this.rig.quaternion); if (this.dive) { this.outside.quaternion.multiply(this.dive.turn); this.dive.near.quaternion.copy(this.dive.dir > 0 ? this.rig.quaternion : this.outside.quaternion); const { aim: a, f = 0, organ = 1 } = this.dive, by = (1 - f) * organ; this.dive.near.position.set(a[0] * by, a[1] * by, a[2] * by).applyQuaternion(this.dive.dir > 0 ? this.outside.quaternion : this.rig.quaternion); }
    if (this.back) { this.at0.multiplyScalar(1 - near(5)); if (this.at0.length() < 0.001) { this.at0.set(0, 0, 0); this.back = false; } }
    // Up close, the part that is open stands in the middle and as large as a shape of its own.
    if (this.grab?.on) { const g = this.grab, p = this.inside(g.x, g.y, this.depth(g.at)); if (this.closer.burst.held && this.whole() && !this.reel) this.closer.burst.drag([p.x, p.y, p.z]); else { this.loose(); this.down = null; } }
    this.closer.step(dt, this.calm, this.core, this.body?.cores, !!this.body?.parts?.length); u.uCarry.value = u.uMix.value < 0.5 ? 1 : 0; { const q = u.uHeart.value, on = this.hearts && u.uHeartOf.value > 0, o = this.closer.burst.of(on ? HEART : -1, q.x, q.y, q.z); this.heartAt.value.set(q.x + o[0], q.y + o[1], q.z + o[2], q.w); }
    { const b = this.closer.burst; if (b.landed) { if (!this.calm) sounds.play("together", { from: 0.28, loud: 0.1 + 0.12 * b.landed }); b.landed = 0; } }
    const grew = this.closer.view(this.middle), open = this.closer.goal; if (this.dive) {
      const d = this.dive, a = d.aim, f = d.f ?? 0, k = grew * deep0, s = (d.out ?? 1) / k; if (d.dir < 0) this.middle.add(TMP.set(a[0] * f, a[1] * f, a[2] * f)); this.middle.multiplyScalar(deep0);
      // It is where it really lies from the start, not in the middle of the window.
      const off = d.trip.place ? OFF.set(a[0], a[1], a[2]).multiplyScalar((1 - f) * (d.organ ?? 1)) : null, core = d.trip.core ?? [0, 0, 0], own = (1 - f) * (d.dir > 0 ? deep0 : d.out ?? 1);
      if (off && d.dir > 0) this.middle.sub(off.applyQuaternion(d.turn).sub(TMP.set(core[0], core[1], core[2]).multiplyScalar(own)));
      // Where the entries come from goes with what leaves.
      TMP.set(0, 0, 0); if (d.dir > 0) TMP.set(a[0] * f, a[1] * f, a[2] * f).applyQuaternion(d.turn); u.uFromS.value = s; u.uFromO.value.copy(this.middle).divideScalar(k).sub(TMP.multiplyScalar(s));
      if (off && d.dir < 0) { off.sub(TMP.set(core[0], core[1], core[2]).applyQuaternion(d.turn).multiplyScalar(own)); u.uFromO.value.addScaledVector(off, 1 / k); d.hold.position.addScaledVector(off.applyQuaternion(SWAY.copy(d.turn).invert()), 1 / (d.size * (d.out ?? 1))); }
    }
    if (this.dive?.kin && this.dive.dir < 0) {
      // Back into the network: where its cell is, seen from the nerve cell that leaves.
      const d = this.dive, o = d.own, back = SWAY.setFromRotationMatrix(TURNED.setFromMatrix3(u.uFromR.value)).invert().premultiply(UNDO.copy(d.turn).invert());
      o.uFromR.value.setFromMatrix4(TURNED.makeRotationFromQuaternion(back)); o.uFromS.value = 1 / u.uFromS.value; o.uFromO.value.copy(u.uFromO.value).applyQuaternion(back).multiplyScalar(-1 / u.uFromS.value);
    }
    this.rig.scale.setScalar(grew * deep0); this.rule();
    for (const o of [this.flow, this.fibres, this.strings, this.struck]) this.closer.twist(o);
    const names = this.whole() && !this.reading() && !this.closer.part && u.uMix.value < 0.03 && u.uMove.value >= 1 && !l.names && !this.reel, told = names && l.tags;
    if (names && this.mouse && !this.down && !this.touch && !this.closer.held) { const on = this.pointed(), z = on?.zone ?? null; if (on && z !== this.closer.hot && this.body) this.closer.ahead(on, this.body); this.closer.hot = z; } else if (!this.closer.held) this.closer.hot = this.grab && (!this.touch || now - this.heldAt >= 180) ? this.grab.part.zone : null;
    const lean = laid ? this.layout?.lean ?? 0 : 0; this.lean += (lean - this.lean) * near(4);
    this.rig.position.copy(this.at0).add(this.middle); this.rig.position.x -= this.lean * (1 - Math.cos(this.yaw) ** 4); this.rig.position.applyQuaternion(this.rig.quaternion).negate();
    // A screen can't fully light a one-pixel speck that has already moved on, so specks grow a little while the picture moves.
    const was = this.stood, ppu = (this.size.h / TALL) * this.zoom, fast = (Math.hypot((this.panX - was[0]) * ppu, (this.panY - was[1]) * ppu) + this.at0.distanceTo(this.stoodAt) * ppu + (Math.abs(this.yaw - was[2]) + Math.abs(this.pitch - was[3])) * 0.45 * ppu + Math.abs(Math.log(this.zoom / was[4])) * 0.4 * this.size.h) / Math.max(0.002, dt);
    this.stood = [this.panX, this.panY, this.yaw, this.pitch, this.zoom]; this.stoodAt.copy(this.at0);
    const stir = this.calm ? 0 : Math.max(0, Math.min(1, (fast - 60) / 600));
    this.stir += (stir - this.stir) * near(stir > this.stir ? 16 : 5);
    u.uStir.value = this.stir;

    // Panels cover the sides, so the picture sits in the middle of what is left.
    const { w, h } = this.size, e = this.eased, k = near(6), clear = this.clear(), room = this.room();
    for (const s of ["l", "r", "t", "b"] as const) e[s] += (clear[s] - e[s]) * k; this.outer += ((this.edges.out ?? 0) - this.outer) * k;
    const wants = Math.max(0.8, this.made.w / room.w, this.made.h / room.h); this.slack = Math.abs(wants - this.fit); this.fit += (wants - this.fit) * k;
    // The brain may reach behind the list beside it, so it has the room to be large. Behind a tall panel it would be cut in half.
    this.wall += ((this.edges.wall ? 1 : 0) - this.wall) * k;
    const b = this.body, large = this.span.large * (1 - flat), hides = large * (1 - 0.85 * this.wall), apart = b?.parts?.length && !PHONE ? this.closer.burst.room * (1 - this.wall) * (1 - flat) : 0, left = this.outer + (e.l - this.outer) * (1 - (PHONE ? 0 : 0.42) * hides) * (1 - 0.45 * apart), right = e.r;
    this.cam.setViewOffset(w, h, (right - left) / 2, (e.b - e.t) / 2, w, h);
    this.beside += ((told && w >= 560 ? (w - left - right < TIGHT ? 2 * BESIDE + 24 : 232 * apart) : 0) - this.beside) * k;
    const grow = 1 + u.uSplit.value * 0.42;
    const free = (h - e.t - e.b) / h, across = (w - left - right) / h;
    // A body that grew takes its new size along with its dots. Another shape has its own from the start.
    const sz = this.span, to = this.grew, is = b?.parts ? "grown" : "one", brain = b && this.wornAs.startsWith("brain") ? 1 : 0;
    if (b && to && u.uPour.value < 1 && !this.calm) { const p = ease(u.uPour.value); for (const s of ["tall", "wide", "deep"] as const) sz[s] = to[s] + (b[s] - to[s]) * p; sz.large = to.large + (brain - to.large) * p; }
    else if (b && (sz.of !== "grown" || is !== "grown" || this.calm)) { sz.tall = b.tall; sz.wide = b.wide; sz.deep = b.deep; sz.large = brain; } else if (b) for (const s of ["tall", "wide", "deep"] as const) sz[s] += (b[s] - sz[s]) * near(3.2);
    sz.of = b ? is : ""; if (u.uPour.value >= 1) this.grew = null;
    this.dotLog = this.calm || Number.isNaN(this.dotLog) ? Math.log(this.dotAt) : this.dotLog + (Math.log(this.dotAt) - this.dotLog) * near(3.5);
    const room3 = this.roomy();
    const S = open ? this.closer.sizeOf(open) * (open.twist ? 1.16 : open.zone === BRAIN ? 0.82 : 1) : 1, [tall, broad, deep, dot] = this.closer.frame(open ? [open.tall * S, open.wide * S, (open.wide * S) / 2, Math.log(Math.min(0.1, 2.9 / Math.sqrt(Math.max(1, open.n, open.zone === BRAIN && this.body?.stalk ? 20000 : 0))) * 0.9 * this.look.dotSize)] : [room3.tall, room3.wide, room3.deep, this.dotLog]);
    u.uDot.value = Math.exp(dot); this.extent = [Math.max(1.1, tall / 2), broad / 2];
    const fitBody = b ? Math.max(((tall * 1.03 + 0.05) * grow) / (TALL * free), (broad * 1.02 * grow) / (TALL * Math.max(0.12, across - this.beside / h))) + (Math.min(1.2, deep) * 0.42) / VIEW - 0.12 * hides : 1;
    this.far += ((this.layout?.deep ? 1.1 : lean ? 1 + 0.17 * Math.sin(2 * this.yaw) ** 2 : 1) - this.far) * near(4);
    // A body that goes off gives the picture a short kick.
    const kick = this.closer.burst.kick * (1 - flat), shake = (0.045 * kick) / this.zoom;
    this.cam.position.set(-this.panX * flat + shake * Math.sin(now * 0.071), -this.panY * flat + shake * Math.sin(now * 0.053 + 1), ((VIEW * (fitBody * (1 - flat) + this.far * this.fit * flat)) / this.zoom) * (1 - 0.05 * kick));
    u.uDist.value = this.cam.position.z;
    const peek = flat > 0.5 || this.flight ? 0 : Math.max(0, Math.min(1, (this.zoom - 1.25) / 0.7));
    u.uPeek.value += (peek * peek * (3 - 2 * peek) - u.uPeek.value) * near(2.4);
    // Seen whole, the dots are fine. Coming closer they grow faster than the picture does.
    u.uNear.value = Math.min(1.1, 0.55 * Math.max(0.8, this.zoom) ** 0.75) * Math.min(1, 2.2 / this.zoom) ** 0.85;
    // On a phone an arrangement is a third as wide, and coming closer is how you read it. There the dots grow slower than the picture.
    u.uClose.value = PHONE ? 0.46 / Math.max(1, this.zoom) ** 0.3 : u.uNear.value;
    // On a flat chart coming closer pulls the dots apart: the way between them grows with the picture, and they themselves hardly do.
    this.apart += ((this.sight?.s.flat && !this.flight ? 1 : 0) - this.apart) * near(5);
    // Among grain the entries are lighter than their colour. On paper there is no grain, so they wear it whole.
    u.uPlain.value = 0.42 + ((u.uPage.value.y > 0.5 ? 0.25 : 0.04) - 0.42) * this.apart;
    if (this.apart > 0.001) { const z = Math.max(1, this.zoom), few = Math.max(1, Math.min(1.4, (4000 / Math.max(1, this.data?.ts.length ?? 0)) ** 0.35)); u.uClose.value *= (((PHONE ? 0.62 : 0.76) * few * z ** -0.15) / u.uClose.value) ** this.apart; u.uSift.value = z ** (0.08 * this.apart); } else u.uSift.value = 1;
    // Clumps open into the empty room around them. Strands are strung between the closed ones, so with those in sight they stay shut.
    { const wide = this.apart * Math.min(1, Math.max(0, this.zoom - 1) / 1.6) * (1 - Math.min(1, Math.max(...[this.flow, this.strings, this.fibres].map((w) => (w.material as THREE.ShaderMaterial).uniforms.uOn.value as number)))); u.uFan.value += (wide - u.uFan.value) * near(9); }
    if (this.flight) this.soar(dt, near);
    this.linkFade = Math.min(1, this.linkFade + dt * 1.7);
    this.retie();
    this.tieFade = this.hot ? Math.min(1, this.tieFade + dt * 4) : Math.max(0, this.tieFade - dt * 7);
    this.ties.visible = this.tieFade > 0;
    (this.ties.material as THREE.ShaderMaterial).uniforms.uOn.value = this.calm && this.hot ? 1.05 : ease(this.tieFade) * 1.05;
    (this.links.material as THREE.ShaderMaterial).uniforms.uOn.value = this.calm ? 1.05 : ease(this.linkFade) * 1.05;
    if (this.grip && !this.grip.el.isConnected) this.unhand();
    this.alive(dt, now);
    if (this.reel || this.flight || this.stirs(now)) this.gl.render(this.scene, this.cam);
    this.showGrips();
    this.closer.write(told, dt, this.rig, this.cam, w, h, (room3.wide || 1) * 0.9, Math.cos(this.yaw), w < 560, this.calm, w - left - right);

    this.labels.style.opacity = String(shown);
    this.labels.style.visibility = shown > 0.01 ? "visible" : "hidden";
    if (shown > 0.01) {
      const v = new THREE.Vector3(), at = new THREE.Vector3(), taken: number[][] = [], lost = new Set<string>(), deep = !!this.layout?.deep, behind = this.behind, rear = this.rear, eye = new THREE.Matrix4().multiplyMatrices(this.cam.matrixWorldInverse, this.rig.matrixWorld), solids = !!this.sand?.points.children.some((c) => c.visible);
      const moved = this.veil.look(solids ? this.layout!.solid : [], solids ? this.layout!.balls : [], eye, this.cam.projectionMatrix, w, h), e = eye.elements; let hole: Tag | null = null;
      for (const n of this.tags) {
        const lz = n.z + n.out * (1 - 2 * behind);
        v.set(n.x, n.y, lz).applyMatrix4(this.rig.matrixWorld);
        // Seen from behind, what stood on the left of a shape is on its right. The rows of a form that turns keep their names outside too.
        const ax = n.turn ? n.ax : n.ax + (1 - 2 * n.ax) * (n.row ? rear : behind); n.at = ax;
        // In flight a name shows while it is ahead, and fades with the distance.
        const fly = u.uFly.value, off = fly ? -at.copy(v).applyMatrix4(this.cam.matrixWorldInverse).z : 1, near = fly ? Math.max(0, Math.min(1, 1.7 - off * 0.6)) : deep ? Math.max(0, Math.min(1, (v.z + 0.75) / 1.35)) : 1;
        v.project(this.cam);
        const x = (v.x * 0.5 + 0.5) * w, y = (0.5 - v.y * 0.5) * h, y0 = y - n.ay * n.h; let x0 = x - ax * n.w;
        // One that only just reaches under a panel moves over.
        if (!n.turn && !fly) x0 += Math.max(0, Math.min(36, left - x0)) - Math.max(0, Math.min(36, x0 + n.w - w + right));
        // Labels keep out of each other's way as the drawing turns.
        if (moved || n.seen < 0) {
          // The name is asked about along its length. One that lies on a slab stays on it.
          const many = Math.max(4, Math.min(26, Math.round(n.w / 7))), a = (n.turn * Math.PI) / 180, cos = Math.cos(a) * n.w, sin = Math.sin(a) * n.w, sx = n.turn ? x - n.ax * cos : x0, sy = n.turn ? y - n.ax * sin : y0 + n.h / 2;
          const far = -(e[2] * n.x + e[6] * n.y + e[10] * lz + e[14]), lay = e[8] * (e[12] + e[8] * lz) + e[9] * (e[13] + e[9] * lz) + e[10] * (e[14] + e[10] * lz);
          this.veil.around(Math.min(sx, sx + cos), Math.min(sy, sy + sin), Math.max(sx, sx + cos), Math.max(sy, sy + sin));
          let hid = 0;
          for (let i = 0; i <= many; i++) {
            const qx = sx + (cos * i) / many, qy = sy + (sin * i) / many, slope = (e[8] * (qx - this.veil.cx) + e[9] * (this.veil.cy - qy)) / this.veil.k - e[10], flat = n.out && Math.abs(slope) > 0.12 ? lay / slope : far;
            if (this.veil.covers(qx, qy, flat > 0 ? Math.min(far, flat) : far)) hid++;
          }
          // A name is there or it isn't, never half of it. The big one in the middle needs its hole to be open wide enough, and takes the words under it along. It goes as soon as something slides over it, and comes back once it is clear of that.
          n.hid = (hid > (n.hid ? 0 : many * 0.12) && !(n.clear && behind < 0.5)) || (!!n.out && n.el.className === "big" && Math.abs(e[10]) < (n.hid ? 0.62 : 0.56)) || (!!hole?.hid && Math.hypot(n.x - hole.x, n.y - hole.y) < 0.3);
          if (n.out && n.el.className === "big") hole = n;
        }
        // One that had to make way for another needs a little more room to come back, so it doesn't blink. Rows may stand as close as lines of text.
        const gap = (n.seen === 0 && !this.sight?.s.flat ? 10 : 4) - (n.row ? 3 : 0), clear = !n.hid && off > 0.12 && !(n.row && (lost.has(n.row) || (this.layout!.round && (x0 < left - 6 || x0 + n.w > w - right + 6)))) && (!!n.turn || !taken.some((q) => x0 < q[2] + gap && x0 + n.w + gap > q[0] && y0 < q[3] + gap - 4 && y0 + n.h + gap - 4 > q[1]));
        if (clear && !n.turn) taken.push([x0, y0, x0 + n.w, y0 + n.h]); else if (!clear && n.row) lost.add(n.row);
        const seen = !clear ? 0 : Math.round((fly ? near : n.el.className === "box" ? 1 : 0.4 + 0.6 * near) * 50) / 50;
        this.unfold(n, seen, ax, dt);
        n.el.style.transform = n.turn ? `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${n.turn}deg) translate(${-n.ax * 100}%, -50%)` : `translate(${x0.toFixed(1)}px, ${y0.toFixed(1)}px)`;
      }
    }

    this.callOut(dt, now, flat); this.label(dt, flat); this.coming = this.waiting; this.waiting = 0;
    if (this.reel) {
      const behind = this.behind;
      const words: Word[] = shown < 0.02 ? [] : this.tags.filter((t) => t.seen > 0).map((t) => {
        const v = new THREE.Vector3(t.x, t.y, t.z + t.out * (1 - 2 * behind)).applyMatrix4(this.rig.matrixWorld).project(this.cam), x = (v.x * 0.5 + 0.5) * w, y = (0.5 - v.y * 0.5) * h;
        return { text: t.el.textContent ?? "", x: t.turn ? x : x - (t.at ?? t.ax) * t.w, y: t.turn ? y : y - t.ay * t.h, w: t.w, h: t.h, ax: t.ax, turn: t.turn, kind: t.el.className, color: (t.color ??= getComputedStyle(t.el).color), seen: t.seen * (t.here ?? 1) * shown, own: t.ink !== undefined };
      });
      if (this.marks.style.visibility === "visible") for (const m of this.marked) if (m.seen > 0) words.push({ text: m.name, x: m.x, y: m.y, w: m.w, h: m.h, ax: 0, turn: 0, kind: "box", color: getComputedStyle(m.el).color, seen: m.seen * (m.here ?? 1) * +this.marks.style.opacity, to: m.to });
      if (this.called.style.visibility === "visible") for (const p of this.parts) if (p.seen > 0) words.push({ text: p.el.textContent ?? "", x: p.x, y: p.y, w: p.w, h: p.h, ax: 0, turn: 0, kind: "part", color: (p.ink ??= getComputedStyle(p.el).color), seen: p.seen * (p.here ?? 1) * +this.called.style.opacity, dot: p.color });
      this.reel.draw(this.canvas, words);
      return;
    }
    if (this.flight) { this.around(now); return; }
    const { over, aim } = this.near0 >= 0 ? { over: null, aim: null } : this.choose(now);
    if (over !== this.over || aim !== this.aim || over !== null) {
      if (over !== this.over) this.overAt = [this.mouse?.x ?? 0, this.mouse?.y ?? 0];
      this.over = over; this.aim = aim;
      this.canvas.style.cursor = `var(--p-${this.down?.moved ? "grabbing" : aim !== null ? "hand" : "grab"})`;
      this.hooks.hover(over, this.mouse?.x ?? 0, this.mouse?.y ?? 0, aim);
    }
    if (!this.down) {
      const still = this.mouse && over === null && !this.hot;
      if (this.used && (!this.mouse || Math.hypot(this.mouse.x - this.used.x, this.mouse.y - this.used.y) > 5)) this.used = null;
      if (!still || this.used) { this.mark(null); this.maybe = null; }
      else if (now - this.lineAt > 40) {
        this.lineAt = now;
        const w = this.under(this.mouse!), m = this.mouse!;
        if (this.line && w !== this.line) this.mark(null);
        // A line opens for a hand that rests on it, not for one that is passing over.
        if (w !== this.maybe || Math.hypot(m.x - this.maybeAt[0], m.y - this.maybeAt[1]) > 5) { this.maybe = w; this.maybeAt = [m.x, m.y]; this.maybeFor = now; }
        else if (w && !this.line && now - this.maybeFor > 450) this.mark(w);
      }
    }
    if (this.line && this.mouse) { this.hooks.way(this.line, this.mouse.x, this.mouse.y); this.canvas.style.cursor = "var(--p-hand)"; } else if (over === null && !this.down) this.canvas.style.cursor = "var(--p-grab)";
    this.glow(dt);
    this.labels.classList.toggle("follow", !!this.hot);
  };
}
