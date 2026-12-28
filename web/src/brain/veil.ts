import type { Matrix4 } from "three";

/** What stands in front of a name. Names lie over the picture, so what covers them has to be worked out here. */
export class Veil {
  /** Triangles on the screen, three times x, y and one over the distance, and the rounded shapes in front of the eye. */
  private tri = new Float32Array(0); private n = 0; private balls: number[] = [];
  /** Pixels for one unit at a distance of one, and the point of the screen that the eye looks at. */
  k = 1; cx = 0; cy = 0; private last = ""; private near: number[] = []; private round: number[] = [];

  /** The picture from here. Says whether anything has moved since the last time. */
  look(solid: ArrayLike<number>, balls: ArrayLike<number>, view: Matrix4, lens: Matrix4, w: number, h: number): boolean {
    const m = view.elements, p = lens.elements, key = `${m.map((v) => v.toFixed(5))},${p[5].toFixed(5)},${p[8].toFixed(5)},${p[9].toFixed(5)},${w},${h},${solid.length},${balls.length}`;
    if (key === this.last) return false;
    this.last = key; this.k = (p[5] * h) / 2; this.cx = (w / 2) * (1 - p[8]); this.cy = (h / 2) * (1 + p[9]); this.n = 0; this.balls = [];
    if (this.tri.length < solid.length) this.tri = new Float32Array(solid.length);
    for (let i = 0; i + 8 < solid.length; i += 9) {
      let ahead = true;
      for (let j = 0; j < 9 && ahead; j += 3) {
        const x = solid[i + j], y = solid[i + j + 1], z = solid[i + j + 2], d = -(m[2] * x + m[6] * y + m[10] * z + m[14]), o = this.n + j;
        if (d < 0.05) { ahead = false; break; }
        this.tri[o] = this.cx + ((m[0] * x + m[4] * y + m[8] * z + m[12]) / d) * this.k; this.tri[o + 1] = this.cy - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / d) * this.k; this.tri[o + 2] = 1 / d;
      }
      if (ahead) this.n += 9;
    }
    const s = Math.hypot(m[0], m[1], m[2]);
    for (let i = 0; i + 3 < balls.length; i += 4) { const x = balls[i], y = balls[i + 1], z = balls[i + 2]; this.balls.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], balls[i + 3] * s); }
    return true;
  }
  /** Forgets the last picture, for another arrangement of the same size. */
  clear() { this.last = ""; }

  /** Only what comes near this piece of the screen is asked about by `covers`. */
  around(x0: number, y0: number, x1: number, y1: number) {
    const t = this.tri; this.near.length = this.round.length = 0;
    for (let i = 0; i < this.n; i += 9) {
      if ((t[i] < x0 && t[i + 3] < x0 && t[i + 6] < x0) || (t[i] > x1 && t[i + 3] > x1 && t[i + 6] > x1) || (t[i + 1] < y0 && t[i + 4] < y0 && t[i + 7] < y0) || (t[i + 1] > y1 && t[i + 4] > y1 && t[i + 7] > y1)) continue;
      this.near.push(i);
    }
    const b = this.balls;
    for (let i = 0; i < b.length; i += 4) {
      const d = -b[i + 2]; if (d - b[i + 3] < 0.05) continue;
      const x = this.cx + (b[i] / d) * this.k, y = this.cy - (b[i + 1] / d) * this.k, r = (b[i + 3] / (d - b[i + 3])) * this.k;
      if (x + r > x0 && x - r < x1 && y + r > y0 && y - r < y1) this.round.push(i);
    }
  }
  /** Is there something between the eye and this spot of the screen, nearer than `far`? */
  covers(x: number, y: number, far: number): boolean {
    const t = this.tri, over = 1 / Math.max(0.05, far - 0.012);
    for (const i of this.near) {
      const ax = t[i] - x, ay = t[i + 1] - y, bx = t[i + 3] - x, by = t[i + 4] - y, cx = t[i + 6] - x, cy = t[i + 7] - y, u = bx * cy - by * cx, v = cx * ay - cy * ax, q = ax * by - ay * bx;
      if ((u < 0 || v < 0 || q < 0) && (u > 0 || v > 0 || q > 0)) continue;
      const all = u + v + q; if (Math.abs(all) > 1e-6 && (u * t[i + 2] + v * t[i + 5] + q * t[i + 8]) / all > over) return true;
    }
    const b = this.balls, dx = (x - this.cx) / this.k, dy = (this.cy - y) / this.k, dd = dx * dx + dy * dy + 1;
    for (const i of this.round) {
      const half = b[i] * dx + b[i + 1] * dy - b[i + 2], under = half * half - dd * (b[i] ** 2 + b[i + 1] ** 2 + b[i + 2] ** 2 - b[i + 3] ** 2);
      if (under > 0 && (half - Math.sqrt(under)) / dd < far - 0.012) return true;
    }
    return false;
  }
}
