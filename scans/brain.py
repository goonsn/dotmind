"""Makes web/public/scans/folds.bin: places all over a real brain, which brain/shape.ts gives to the entries.

`python -X utf8 brain.py`, in a folder with BodyParts3D in bp3d/, like bake.py.
A place is three int16 (1/20000) and a byte: how open it lies (0 deep in a fold, 127 on a crown), plus 128 in the cerebellum.
"""
from pathlib import Path
HERE = Path(__file__).parent
exec((HERE / "bake.py").read_text(encoding="utf8").split("\nif __name__")[0])
rng = np.random.default_rng(4)
# The upper temporal fold is missing from the set. The one below it, moved up, forward and in along the gap, stands in.
for side in ("right", "left"):
    v, t = obj(ids([side + " middle temporal gyrus"])[0]); c = v.mean(0); w = v - c; a = -0.10
    w = np.stack([w[:, 0], w[:, 1] * np.cos(a) - w[:, 2] * np.sin(a), w[:, 1] * np.sin(a) + w[:, 2] * np.cos(a)], 1)
    EXTRA["STG" + side] = (c + w + np.array([-np.sign(c[0]) * 3.0, -3.0, 13.0]), t)
halves = [f for f in ids(["left cerebral hemisphere", "right cerebral hemisphere"]) if f in FILES] + ["STGright", "STGleft"]
P, N, K = [], [], []
# The stem is only there to shade what lies next to it. The app draws its own.
for parts, many, k in ((halves, 900000, 0), (ids(["cerebellum"]), 260000, 1), (ids(["brainstem"]), 90000, 2)):
    p, n = sample(parts, many, rng); P.append(p); N.append(n); K.append(np.full(len(p), k))
P, N, K = map(np.concatenate, (P, N, K)); o = openness(P, N, None, 90, 300); g = o > 0.1; P, K, o = P[g], K[g], o[g]
i = rng.permutation(len(P))[:420000]; P, K, o = P[i], K[i], o[i]
# Front is +x, up is +y, and the middle of it is at 0.
P = np.stack([-P[:, 1], P[:, 2], -P[:, 0]], 1); mid = (P.min(0) + P.max(0)) / 2; mid[2] = 0; P = (P - mid) / 90
g = (K < 2) & (o > 0.2); P, K, o = P[g], K[g], o[g]; i = np.random.default_rng(3).permutation(len(P)); P, K, o = P[i], K[i], o[i]
tree, keep = cKDTree(P), np.ones(len(P), bool)
for a in range(len(P)):
    if keep[a]:
        near = np.array(tree.query_ball_point(P[a], 0.0082)); keep[near[near > a]] = False
P, K, o = P[keep] * 0.97 + np.array([0, -0.125, 0]), K[keep], o[keep]
out = HERE.parent / "web/public/scans/folds.bin"
out.write_bytes(np.uint32(len(P)).tobytes() + np.round(P * 20000).astype("<i2").tobytes() + (np.round(np.clip(o, 0, 1) * 127).astype("u1") + (K == 1).astype("u1") * 128).tobytes())
print(len(P), "places", out.stat().st_size // 1000, "kB")
