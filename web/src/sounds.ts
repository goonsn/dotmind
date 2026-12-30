import { tr } from "../../shared/lang.ts";
// The sounds that go with what moves in the window. All of them are in one file, made by scans/sounds.py.

/** Where a sound is in the file and how long it is, in seconds. `lasts` is how long the move it was made for takes, `round` the stretch that repeats while it is held. */
interface Sound { at: number; long: number; lasts?: number; round?: [number, number] }
export const SOUNDS = {
  /** The body goes apart. It goes off 0.2 s in, like Burst. */
  apart: { at: 0, long: 1.8 },
  /** And together again. It lands 0.34 s in. */
  together: { at: 1.9, long: 1.2 },
  /** Down among the cells, and back up. */
  down: { at: 3.2, long: 5.1, lasts: 4.2 }, up: { at: 8.4, long: 5.1, lasts: 4.2 },
  /** The dots take their places in another shape. */
  dots: { at: 13.6, long: 2, lasts: 1.5 },
  /** The lightning of a name that is held. */
  crackle: { at: 15.7, long: 6.8, round: [1.415, 5.515] },
  /** Air that passes: into an organ, over to the next one, and back out to the whole body. */
  into: { at: 22.6, long: 2.15, lasts: 1.55 }, across: { at: 24.85, long: 1.3, lasts: 0.85 }, out: { at: 26.25, long: 1.9, lasts: 1.3 },
} satisfies Record<string, Sound>;
export type SoundName = keyof typeof SOUNDS;

/** How fast a sound is played, so it takes as long as the move. Too far from its own speed it would sound like something else. */
export const pace = (s: Sound, secs?: number) => (secs && s.lasts ? Math.max(0.6, Math.min(1.8, s.lasts / secs)) : 1);
/** Something that starts later than this after its move is left out. */
const LATE = 0.6;

interface Playing { name: SoundName; from: AudioBufferSourceNode; gain: GainNode; began: number }

export class Sounds {
  private ctx: AudioContext | null = null; private out: GainNode | null = null; private file: Promise<AudioBuffer | null> | null = null;
  private loud = 0; private live = new Set<Playing>(); private asked = 0; private held = 0; private rest = 0; private patter = -9e9;
  /** What was played, for the tests. */
  readonly played: string[] = [];
  constructor() { if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => { if (document.hidden) this.hush(); }); }

  /** From 0, which is off, to 1. The file is read a little later, so it is there for the first move. */
  setLoud(v: number) {
    this.loud = v; if (this.out) this.out.gain.setTargetAtTime(v, this.ctx!.currentTime, 0.02);
    if (!v) this.hush(); else if (!this.file) setTimeout(() => { if (this.loud) void this.read(); }, 1500);
    // Opening it holds the window up for a tenth of a second, so it happens at the first press and not in the first move, nor while someone types.
    if (v && !this.ctx && typeof document !== "undefined") document.addEventListener("pointerdown", this.first, { once: true, capture: true });
  }
  private first = () => { if (this.loud && !document.hidden) { this.open(); this.doze(); } };
  private open() {
    if (this.ctx) return;
    try { this.ctx = new AudioContext({ latencyHint: "interactive" }); this.out = this.ctx.createGain(); this.out.gain.value = this.loud; this.out.connect(this.ctx.destination); } catch { /* no sound on this computer */ }
  }
  private read() {
    // It can be read before anything may be heard.
    return (this.file ??= fetch("/sounds.ogg").then((r) => { if (!r.ok) throw new Error(tr("The sounds could not be read.")); return r.arrayBuffer(); }).then((b) => new OfflineAudioContext(2, 1, 48000).decodeAudioData(b)).catch((e) => { console.warn(e); return null; }));
  }

  /** Plays a sound with a move that takes `secs`. `from` skips what of the sound is over already, and `loud` is for one that should be softer than the others. */
  play(name: SoundName, { secs, from = 0, loud = 1 }: { secs?: number; from?: number; loud?: number } = {}) {
    if (!this.loud || document.hidden) return;
    const now = performance.now(), hold = name === "crackle";
    if (name === "dots") {
      // Moves often come in pairs, and the dots never talk over something larger.
      if (now - this.patter < 500 || [...this.live].some((p) => p.name !== "dots" && p.name !== "crackle")) return;
      this.patter = now;
    }
    this.stop((p) => (p.name === "crackle") === hold);
    const turn = hold ? ++this.held : ++this.asked;
    clearTimeout(this.rest);
    this.open(); if (!this.ctx) return;
    const c = this.ctx;
    void Promise.all([this.read(), c.state === "running" ? null : c.resume().catch(() => {})]).then(([sound]) => {
      if (!sound || !this.loud || turn !== (hold ? this.held : this.asked) || c.state !== "running") { this.doze(); return; }
      const late = (performance.now() - now) / 1000; if (late > LATE) { this.doze(); return; }
      const s: Sound = SOUNDS[name], rate = pace(s, secs), skip = from + (late + Math.min(0.12, c.outputLatency || 0)) * rate; if (skip >= s.long) { this.doze(); return; }
      const src = c.createBufferSource(), gain = c.createGain(), t = c.currentTime, p: Playing = { name, from: src, gain, began: now };
      src.buffer = sound; src.playbackRate.value = rate; src.connect(gain).connect(this.out!);
      gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(loud, t + 0.004);
      src.onended = () => { gain.disconnect(); this.live.delete(p); this.doze(); };
      if (s.round) { src.loop = true; src.loopStart = s.at + s.round[0]; src.loopEnd = s.at + s.round[1]; src.start(t, s.at + skip); } else src.start(t, s.at + skip, s.long - skip);
      this.live.add(p); this.played.push(name); if (this.played.length > 50) this.played.shift();
    });
  }
  /** A short dry click, for something that is ticked. It is made here, and leaves what else is playing alone. */
  click() {
    if (!this.loud || document.hidden) return;
    this.open(); const c = this.ctx; if (!c) return;
    void (c.state === "running" ? Promise.resolve() : c.resume().catch(() => {})).then(() => {
      if (c.state !== "running" || !this.out) return;
      const n = Math.round(c.sampleRate * 0.04), sound = c.createBuffer(1, n, c.sampleRate), d = sound.getChannelData(0), src = c.createBufferSource(), low = c.createBiquadFilter();
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n * 0.09)) * 0.5;
      low.type = "bandpass"; low.frequency.value = 2100; low.Q.value = 1.1;
      src.buffer = sound; src.connect(low).connect(this.out); src.onended = () => { low.disconnect(); this.doze(); }; src.start();
      this.played.push("click"); if (this.played.length > 50) this.played.shift();
    });
  }
  /** Lets go of the sound that is held. */
  letGo() { this.held++; this.stop((p) => p.name === "crackle", 0.22); }
  /** Quiet at once. */
  hush() { this.held++; this.asked++; this.stop(() => true); }
  private stop(which: (p: Playing) => boolean, secs = 0.09) {
    const t = this.ctx?.currentTime ?? 0;
    for (const p of this.live) if (which(p)) { this.live.delete(p); p.gain.gain.cancelScheduledValues(t); p.gain.gain.setValueAtTime(p.gain.gain.value, t); p.gain.gain.linearRampToValueAtTime(0, t + secs); p.from.stop(t + secs + 0.02); }
  }
  /** With nothing left to play the speakers are given back. */
  private doze() { clearTimeout(this.rest); this.rest = window.setTimeout(() => { if (!this.live.size && this.ctx?.state === "running") this.ctx.suspend().catch(() => {}); }, 4000); }
}
export const sounds = new Sounds();
