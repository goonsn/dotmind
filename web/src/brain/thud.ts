import { tr } from "../../../shared/lang.ts";
// What a heart sounds like: a low "lub" when the lower chambers close up, and a "dub" when the vessels do.
// Both are cut from a recording by scans/heartbeat.py. They are played one by one, so they follow the beat that is drawn at any speed.

/** How far into a beat each of the two hits, on the clock of pump.ts. */
export const LUB = 0.16, DUB = 0.46;
/** One sound: its two channels, and how many seconds in it hits. */
export type Cut = { left: Float32Array<ArrayBuffer>; right: Float32Array<ArrayBuffer>; lead: number };

/** Reads heartbeat.bin: the lub and the dub of the first beat, then those of the next. */
export function cuts(file: ArrayBuffer): { rate: number; cuts: Cut[] } {
  const view = new DataView(file), rate = view.getInt32(0, true), count = view.getInt32(4, true), out: Cut[] = [];
  let at = 8 + count * 8;
  for (let k = 0; k < count; k++) {
    const n = view.getInt32(8 + k * 8, true), left = new Float32Array(n), right = new Float32Array(n);
    for (let i = 0; i < n; i++, at += 4) { left[i] = view.getInt16(at, true) / 32768; right[i] = view.getInt16(at + 2, true) / 32768; }
    out.push({ left, right, lead: view.getInt32(12 + k * 8, true) / rate });
  }
  return { rate, cuts: out };
}

/** How long until a point of the beat comes round. `now` and `at` are in seconds, `secs` is a whole beat. */
export const until = (at: number, now: number, secs: number) => (((at - now) % secs) + secs) % secs;

/** The speaker of a phone plays next to nothing below 200 Hz, where this sound lives. Bending the wave a little adds the overtones the ear needs to hear it. */
export const bent = (v: number) => Math.tanh(3.2 * v + 0.5 * v * v) / Math.tanh(3.7);

export class Thud {
  private ctx: AudioContext | null = null; private made: { sound: AudioBuffer; lead: number }[] = []; private last = [-9, -9]; private quiet = 0; private beat = -1;
  private small: boolean;
  /** How many were played. */
  struck = 0;
  // A phone, and some browsers, only let sound start from a touch.
  private wake = () => { if (this.ctx?.state === "suspended" && this.quiet < 1) this.ctx.resume().catch(() => {}); };
  constructor(small = false) { this.small = small; addEventListener("pointerup", this.wake); addEventListener("keydown", this.wake); }

  private async load(c: AudioContext) {
    const r = await fetch("/heartbeat.bin"); if (!r.ok) throw new Error(tr("The heartbeat could not be read."));
    const { rate, cuts: all } = cuts(await r.arrayBuffer());
    this.made = all.map(({ left, right, lead }) => { const sound = c.createBuffer(2, left.length, rate); sound.copyToChannel(this.small ? left.map(bent) : left, 0); sound.copyToChannel(this.small ? right.map(bent) : right, 1); return { sound, lead }; });
  }
  /** Once a frame: how loud, where in the beat it is, how long a beat takes and how long the frame took. */
  hear(loud: number, now: number, secs: number, dt: number) {
    if (loud < 0.02) { this.quiet += dt; if (this.quiet > 3 && this.ctx?.state === "running") this.ctx.suspend().catch(() => {}); return; }
    const first = !this.ctx, back = this.quiet > 0; this.quiet = 0;
    if (first) { try { this.ctx = new AudioContext(); } catch { this.quiet = 9; return; } this.load(this.ctx).catch((e) => console.warn(e)); }
    const c = this.ctx!; if (c.state !== "running") { if (first || back) this.wake(); return; }
    if (!this.made.length) return;
    // A beat is squeezed when the heart is fast, like the drawing. It is set a little ahead, so a late frame does not shift it.
    const squeeze = Math.min(1, secs / 0.95), beats = this.made.length / 2;
    [LUB, DUB].forEach((x, k) => {
      // Every beat of the recording gets its turn, and a dub is always the one that came with its lub.
      const { sound, lead } = this.made[(Math.max(0, k ? this.beat : this.beat + 1) % beats) * 2 + k], wait = until(x * squeeze - lead, now, secs), at = c.currentTime + wait;
      if (wait > 0.09 || at - this.last[k] < secs * 0.5) return;
      const s = c.createBufferSource(), g = c.createGain(); s.buffer = sound; g.gain.value = loud; s.connect(g).connect(c.destination); s.onended = () => g.disconnect(); s.start(at); this.last[k] = at; if (!k) this.beat++; this.struck++;
    });
  }
  dispose() { removeEventListener("pointerup", this.wake); removeEventListener("keydown", this.wake); this.ctx?.close().catch(() => {}); this.ctx = null; }
}
