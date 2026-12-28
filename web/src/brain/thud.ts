// What a heart sounds like: a low "lub" when the lower chambers close up, a shorter, higher "dub" when the vessels do.
// Both are made here, so there is no sound file, and they follow the beat that is drawn.

/** How far into a beat each of the two is heard, on the clock of pump.ts. */
export const LUB = 0.16, DUB = 0.46;
type Tone = { low: number; high: number; fall: number; long: number; loud: number };
const TONES: [Tone, Tone] = [{ low: 46, high: 96, fall: 0.07, long: 0.36, loud: 0.95 }, { low: 60, high: 128, fall: 0.046, long: 0.26, loud: 0.62 }];

/** One of the two as samples. The overtones are what a small speaker can play of it. */
export function toned(which: 0 | 1, rate: number): Float32Array<ArrayBuffer> {
  const { low, high, fall, long, loud } = TONES[which], n = Math.round(long * rate), out = new Float32Array(n);
  let turn = 0, hiss = 0, seed = 7, most = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate; turn += (2 * Math.PI * (low + (high - low) * Math.exp(-t / 0.032))) / rate;
    seed = (seed * 16807) % 2147483647; hiss += (seed / 1073741823.5 - 1 - hiss) * Math.min(1, 1800 / rate);
    const body = Math.sin(turn) + 0.55 * Math.sin(2 * turn) * Math.exp(-t / 0.05) + 0.3 * Math.sin(3 * turn) * Math.exp(-t / 0.035) + 0.5 * hiss * Math.exp(-t / 0.018);
    out[i] = body * (1 - Math.exp(-t / 0.005)) * Math.exp(-t / fall) * Math.min(1, (n - 1 - i) / (0.03 * rate)); most = Math.max(most, Math.abs(out[i]));
  }
  for (let i = 0; i < n; i++) out[i] *= loud / most;
  return out;
}

/** How long until a point of the beat comes round. `now` and `at` are in seconds, `secs` is a whole beat. */
export const until = (at: number, now: number, secs: number) => (((at - now) % secs) + secs) % secs;

export class Thud {
  private ctx: AudioContext | null = null; private made: AudioBuffer[] = []; private last = [-9, -9]; private quiet = 0;
  /** How many were played. */
  struck = 0;
  // A phone, and some browsers, only let sound start from a touch.
  private wake = () => { if (this.ctx?.state === "suspended" && this.quiet < 1) this.ctx.resume().catch(() => {}); };
  constructor() { addEventListener("pointerup", this.wake); addEventListener("keydown", this.wake); }

  /** Once a frame: how loud, where in the beat it is, how long a beat takes and how long the frame took. */
  hear(loud: number, now: number, secs: number, dt: number) {
    if (loud < 0.02) { this.quiet += dt; if (this.quiet > 3 && this.ctx?.state === "running") this.ctx.suspend().catch(() => {}); return; }
    const first = !this.ctx, back = this.quiet > 0; this.quiet = 0;
    if (first) { try { this.ctx = new AudioContext(); } catch { this.quiet = 9; return; } this.made = ([0, 1] as const).map((k) => { const s = toned(k, this.ctx!.sampleRate), b = this.ctx!.createBuffer(1, s.length, this.ctx!.sampleRate); b.copyToChannel(s, 0); return b; }); }
    const c = this.ctx!; if (c.state !== "running") { if (first || back) this.wake(); return; }
    // A beat is squeezed when the heart is fast, like the drawing. It is set a little ahead, so a late frame does not shift it.
    const squeeze = Math.min(1, secs / 0.95);
    [LUB, DUB].forEach((x, k) => {
      const wait = until(x * squeeze, now, secs), at = c.currentTime + wait; if (wait > 0.09 || at - this.last[k] < secs * 0.5) return;
      const s = c.createBufferSource(), g = c.createGain(); s.buffer = this.made[k]; g.gain.value = loud; s.connect(g).connect(c.destination); s.onended = () => g.disconnect(); s.start(at); this.last[k] = at; this.struck++;
    });
  }
  dispose() { removeEventListener("pointerup", this.wake); removeEventListener("keydown", this.wake); this.ctx?.close().catch(() => {}); this.ctx = null; }
}
