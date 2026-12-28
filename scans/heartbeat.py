"""Cuts the recorded heartbeat into the two sounds of each of its four beats, for web/public/heartbeat.bin.

    ffmpeg -i heartbeat.mp3 -c:a pcm_f32le heartbeat.wav
    python scans/heartbeat.py heartbeat.wav

The file: sample rate and number of sounds, then for each its length and how far in it hits (all int32, in samples),
then the samples themselves, 16 bits, left and right in turn.
"""
import sys
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly

RATE = 12000  # nothing in it is higher than 400 Hz
# Where each beat starts, where its second sound takes over, and where it has died away. In seconds.
BEATS = [(0.385, 0.685, 1.45), (1.895, 2.19, 2.92), (3.345, 3.66, 4.42), (4.86, 5.17, 5.85)]
FADE = 0.02

rate, wav = wavfile.read(sys.argv[1])
sound = resample_poly(wav.astype(np.float64), RATE, rate, axis=0)


def cut(start, end, rise, fall):
    n = round((end - start) * RATE)
    piece = sound[round(start * RATE):][:n].copy()
    up, down = round(rise * RATE), round(fall * RATE)
    piece[:up] *= np.linspace(0, 1, up)[:, None]
    piece[-down:] *= np.linspace(1, 0, down)[:, None]
    return piece


pieces = []
for start, turn, end in BEATS:
    beat = [cut(start, turn + FADE, 0.005, 2 * FADE), cut(turn - FADE, end, 2 * FADE, 0.08)]
    loud = 0.85 / max(np.abs(b).max() for b in beat)  # the four are recorded at different levels
    pieces += [b * loud for b in beat]

head, body = [RATE, len(pieces)], []
for p in pieces:
    level = np.abs(p).max(axis=1)
    head += [len(p), int(np.argmax(level > 0.5 * level.max()))]
    body.append(np.round(p * 32767).astype("<i2").tobytes())
out = Path(__file__).parent.parent / "web/public/heartbeat.bin"
out.write_bytes(np.array(head, dtype="<i4").tobytes() + b"".join(body))
print(out.stat().st_size, "bytes", [(n / RATE, round(h / RATE, 3)) for n, h in zip(head[2::2], head[3::2])])
