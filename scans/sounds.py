"""Makes the sound effects from nothing but noise and sine waves, on the clock of the pictures.

    python scans/sounds.py          (needs numpy, scipy and ffmpeg)

All of them go into web/public/sounds.ogg, one behind the other. It prints where each one is, for SOUNDS in web/src/sounds.ts.
"""
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, istft, sosfilt, stft

R = 48000
rng = np.random.default_rng(7)
# Where the chance begins for each sound, so it always comes out as it was chosen.
CHANCE = {
    "apart": 91011526649719839001208236689140437779, "together": 213905805529548765745507061257050748340, "down": 108364046816018561848996833846227840854,
    "up": 244026080181260937949345373134963876806, "dots": 45160568538813389846506223958556488010, "crackle": 98752215373774357745724923637493551896,
    "into": 208745520555909116978795849195383758904, "across": 245979454890295560446266461044003193997, "out": 152354405069602044861639156128841061918,
}


def T(s): return np.arange(int(s * R)) / R
def ease(x): x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)


def shaped(secs, gain):
    """Stereo noise whose loudness at every moment and pitch is gain(t, f)."""
    n = int(secs * R); out = []
    common = rng.standard_normal(n + 4096)
    for _ in range(2):
        x = 0.6 * common + 0.8 * rng.standard_normal(n + 4096)
        f, t, Z = stft(x, R, nperseg=1024, noverlap=768)
        g = gain(t[None, :], np.maximum(f, 20)[:, None])
        _, y = istft(Z * g, R, nperseg=1024, noverlap=768)
        out.append(y[:n])
    return np.array(out)


def band(f, mid, octaves): return np.exp(-0.5 * (np.log2(f / mid) / octaves) ** 2)


def sweep(secs, a, b, bend, decay, attack=0.002):
    """A sine that falls from a to b."""
    t = T(secs); hz = b + (a - b) * np.exp(-t / bend)
    s = np.sin(2 * np.pi * np.cumsum(hz) / R) * np.exp(-t / decay) * np.minimum(1, t / attack) * ease((secs - t) / (0.5 * secs))
    return np.array([s, s])


def pan(x, p):
    a = (np.clip(p, -1, 1) + 1) * np.pi / 4
    return np.array([x * np.cos(a), x * np.sin(a)])


def put(buf, x, at, g=1.0):
    i = int(at * R); n = min(x.shape[1], buf.shape[1] - i)
    if n > 0: buf[:, i:i + n] += g * x[:, :n]


def grains(buf, at, count, lo, hi, ring, g, spread=0.9):
    """A shower of tiny ticks. `at` gives each its moment."""
    for _ in range(count):
        hz = lo * (hi / lo) ** rng.random(); d = ring * (0.5 + rng.random()) * (lo / hz) ** 0.3; t = T(d * 6)
        tick = np.sin(2 * np.pi * hz * t + rng.random() * 6) * np.exp(-t / d) * np.minimum(1, t / 0.0004)
        put(buf, pan(tick, (rng.random() * 2 - 1) * spread), max(0, at()), g * (0.15 + rng.random() ** 3))


def bones(buf, at, mids, g, dry=0.03):
    """Something hard and hollow that knocks: a few tones that do not fit together."""
    for k, (t0, p) in enumerate(at):
        base = mids[k % len(mids)]; t = T(0.25)
        s = sum(a * np.sin(2 * np.pi * base * r * t + rng.random()) * np.exp(-t / (dry / r ** 0.5)) for r, a in ((1, 1), (2.31, 0.55), (3.87, 0.3), (5.9, 0.14)))
        put(buf, pan(s * np.minimum(1, t / 0.0006), p), t0, g * (0.6 + 0.4 * rng.random()))


def room(x, secs, wet, dark=3500, pre=0.012):
    n = int(secs * 1.6 * R); t = np.arange(n) / R; sos = butter(2, [120, dark], "band", fs=R, output="sos"); y = []
    for c in range(2):
        ir = sosfilt(sos, rng.standard_normal(n) * np.exp(-t * 6.9 / secs) * np.minimum(1, t / 0.006)); ir /= np.sqrt((ir ** 2).sum())
        y.append(fftconvolve(x[c], np.concatenate([np.zeros(int(pre * R)), ir]))[:x.shape[1]])
    return x + wet * np.array(y)


def warm(x, drive): return np.tanh(drive * x) / np.tanh(drive)


# When each part leaves (seconds after the bang) and to which side it goes, as in burst.ts.
PARTS = [(0, -.9), (0, .9), (.009, -.1), (.013, 0), (.031, .7), (.036, -.75), (.04, .75), (.05, -.7), (.054, .65), (.063, -.7), (.067, .7), (.081, -.65), (.09, -.7)]
BANG, SHUT = 0.2, 0.34


def suck(buf, g, top):
    """Everything draws together: air that rises and is cut off by the bang."""
    x = shaped(BANG + 0.02, lambda t, f: np.where(t < BANG, (t / BANG) ** 2.2, 0) * band(f, 250 * (top / 250) ** (t / BANG), 0.9) * (f / 500) ** -0.2)
    put(buf, x, 0, g)


def flights(buf, start, g, hz, secs=0.42):
    for at, p in PARTS:
        q = secs * (0.8 + 0.4 * rng.random()); mid = hz * (0.7 + 0.7 * rng.random())
        x = shaped(q, lambda t, f: np.sin(np.pi * np.clip(t / q, 0, 1) ** 0.55) ** 2 * band(f, mid * (1.5 - 0.9 * t / q), 0.6))
        k = np.linspace(0, p, x.shape[1]); a = (k + 1) * np.pi / 4; m = x.mean(0)
        put(buf, np.array([m * np.cos(a), m * np.sin(a)]), start + at, g)


def fall(start, tail): return lambda: start + min(rng.exponential(tail), 3 * tail * rng.random())


# ---- the body, apart and together ----
def crisp():
    b = np.zeros((2, int(1.8 * R))); suck(b, 0.6, 3600)
    put(b, shaped(0.05, lambda t, f: np.exp(-t / 0.005) * (f / 1000) ** 0.1), BANG - 0.004, 0.6)
    put(b, warm(sweep(0.4, 260, 62, 0.03, 0.1) * 1.2, 2.2), BANG, 0.95)
    put(b, shaped(0.3, lambda t, f: np.exp(-t / 0.045) * band(f, 900, 1.3)), BANG, 0.45)
    bones(b, [(BANG + 0.015 + a * 2.6 + rng.random() * 0.02, p) for a, p in PARTS] + [(BANG + 0.32 + rng.random() * 0.25, rng.random() * 1.4 - 0.7) for _ in range(9)], [520, 690, 430, 810, 610], 0.22, 0.022)
    grains(b, fall(BANG + 0.02, 0.17), 240, 2500, 9500, 0.004, 0.16); flights(b, BANG + 0.01, 0.22, 1500, 0.28)
    return room(b, 0.45, 0.16, 6000, 0.006)


def crisp_shut():
    b = np.zeros((2, int(1.2 * R)))
    grains(b, lambda: SHUT * (1 - abs(rng.normal(0, 0.3))), 130, 2500, 9000, 0.004, 0.13)
    put(b, shaped(SHUT + 0.02, lambda t, f: np.where(t < SHUT, np.clip((t - 0.08) / (SHUT - 0.08), 0, 1) ** 2, 0) * band(f, 800 + 2200 * t / SHUT, 0.8)), 0, 0.3)
    put(b, warm(sweep(0.3, 210, 78, 0.025, 0.06), 2), SHUT, 0.8)
    bones(b, [(SHUT + a * 2.8, p * 0.6) for a, p in PARTS], [470, 620, 390, 720], 0.24, 0.02)
    return room(b, 0.4, 0.14, 6000, 0.006)


# ---- the rest ----
def dive(secs, down):
    """Going into a cell: the air gets lower and closer, and opens up where you arrive. Backwards when you come out."""
    n = secs + 0.9; way = lambda t: np.clip(t / secs, 0, 1)
    loud = lambda t: np.sin(np.pi * np.clip(t / (secs + 0.35), 0, 1) ** (0.8 if down else 0.7)) ** 1.6
    hz = lambda t: 1500 * (170 / 1500) ** ease(way(t)) if down else 170 * (1500 / 170) ** ease(way(t))
    b = shaped(n, lambda t, f: loud(t) * (band(f, hz(t), 0.75) + 0.35 * band(f, hz(t) * 2.7, 0.35)) * (f / 400) ** -0.25)
    t = T(n); low = 46 + 44 * (1 - ease(way(t)) if down else ease(way(t))); hum = np.sin(2 * np.pi * np.cumsum(low) / R) + 0.45 * np.sin(2 * np.pi * np.cumsum(low * 2.005) / R) + 0.2 * np.sin(2 * np.pi * np.cumsum(low * 3.01) / R)
    b[:, :len(t)] += 0.2 * hum * loud(t)
    return room(b, 1.0, 0.25, 3000)


def dots(secs):
    """Thousands of dots that find their places: a soft patter, most of it as they land."""
    b = np.zeros((2, int((secs + 0.5) * R)))
    grains(b, lambda: secs * rng.beta(4.2, 2.4), 620, 1400, 6500, 0.0035, 0.2)
    put(b, shaped(secs + 0.1, lambda t, f: np.sin(np.pi * np.clip(t / secs, 0, 1) ** 1.3) ** 2 * band(f, 1100, 1.0)), 0, 0.05)
    return room(b, 0.35, 0.18, 6500, 0.005)


def lightning(secs):
    """A name that is held: one snap as it strikes, then thin crackling here and there."""
    b = np.zeros((2, int((secs + 0.4) * R)))
    put(b, shaped(0.42, lambda t, f: np.exp(-t / 0.06) * band(f, 3800, 1.1)), 0.004, 0.6)
    t0 = 0.02
    while t0 < secs:
        for _ in range(rng.integers(2, 11)):
            d = 0.0015 + 0.006 * rng.random(); x = shaped(0.05, lambda t, f: np.exp(-t / d) * band(f, 2200 + 4500 * rng.random(), 0.7))
            put(b, pan(x[0], rng.random() * 1.4 - 0.7), t0, (0.2 + rng.random() ** 2) * (1 if t0 < 0.42 else 0.5)); t0 += 0.004 + 0.018 * rng.random()
        t0 += (0.02 if t0 < 0.42 else 0.05) + 0.11 * rng.random()
    t = T(secs); b[:, :len(t)] += 0.035 * np.sign(np.sin(2 * np.pi * 100 * t)) * np.exp(-t / 0.4) * ease((secs - t) / 0.5) * (rng.random(len(t)) * 0.5 + 0.5)
    return room(b, 0.3, 0.12, 7000, 0.004)


def swish(secs, peak, lo, top, tail, rise, end=None, wide=0.75, side=0):
    """Soft air that passes while you go into an organ, over to the next one or back out. Loudest and brightest at `peak`, part of the way."""
    n = secs + tail; at = peak * secs; end = end or lo; rng.random(3)
    loud = lambda t: np.where(t < at, np.clip(t / at, 0, 1) ** rise, np.exp(-np.maximum(0, t - at) / (0.30 * (n - at))) * ease((n - t) / (0.5 * (n - at))))
    hz = lambda t: np.where(t < at, lo * (top / lo) ** (np.clip(t / at, 0, 1) ** 1.6), top * (end / top) ** ease((t - at) / (0.8 * (n - at))))
    x = shaped(n, lambda t, f: loud(t) * band(f, hz(t), wide) * (f / 500) ** -0.2)
    t = np.arange(x.shape[1]) / R; a = (side * (2 * ease(t / secs) - 1) + 1) * np.pi / 4; m = x.mean(0)
    return 0.55 * x + 0.8 * np.array([m * np.cos(a), m * np.sin(a)])


def finish(x, peak, cut=30):
    x = sosfilt(butter(2, cut, "high", fs=R, output="sos"), x, axis=1)
    k = int(0.03 * R); x[:, -k:] *= np.linspace(1, 0, k); x[:, :48] *= np.linspace(0, 1, 48)
    return x / np.abs(x).max() * 10 ** (peak / 20)


row, at = [], 0
for name, make, peak in [("apart", crisp, -2), ("together", crisp_shut, -6), ("down", lambda: dive(4.2, True), -11), ("up", lambda: dive(4.2, False), -11), ("dots", lambda: dots(1.5), -15), ("crackle", lambda: lightning(6.4), -12),
                         ("into", lambda: room(swish(1.55, .55, 220, 900, .6, 1.8), .7, .2, 3000), -12), ("across", lambda: room(swish(.85, .42, 300, 1000, .45, 1.6, wide=.7, side=.7), .6, .18, 3000), -12), ("out", lambda: room(swish(1.3, .35, 700, 850, .6, 1.4, 200), .7, .2, 3000), -12)]:
    state = rng.bit_generator.state; state["state"]["state"] = CHANCE[name]; rng.bit_generator.state = state
    x = finish(make(), peak); more = ""
    if name == "crackle":
        # It goes round for as long as the name is held, from one silence to another.
        near = lambda a, b: a + 0.01 * int(np.argmin([np.abs(x[:, int((a + 0.01 * i) * R):][:, :int(0.03 * R)]).max() for i in range(int((b - a) * 100))])) + 0.015
        more = f", round: [{near(0.8, 1.6):.3f}, {near(5.4, 6.2):.3f}]"
    print(f"  {name}: {{ at: {at / R:.3f}, long: {x.shape[1] / R:.3f}{more} }},")
    gap = np.zeros((2, int(0.1 * R))); row += [x, gap]; at += x.shape[1] + gap.shape[1]
out = Path(__file__).parent.parent / "web/public/sounds.ogg"
with tempfile.TemporaryDirectory() as d:
    wavfile.write(f"{d}/a.wav", R, (np.concatenate(row, axis=1).T * 32767).astype(np.int16))
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", f"{d}/a.wav", "-c:a", "libopus", "-b:a", "128k", "-map_metadata", "-1", str(out)], check=True)
print(out.stat().st_size, "bytes")
