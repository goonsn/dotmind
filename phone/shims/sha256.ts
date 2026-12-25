/** SHA-256 that answers at once. The browser's own only answers later, and the record can't wait in the middle of a change. */
const K = new Uint32Array(64), H = new Uint32Array(8);
{
  let n = 0;
  for (let p = 2; n < 64; p++) {
    let prime = true;
    for (let d = 2; d * d <= p; d++) if (p % d === 0) { prime = false; break; }
    if (!prime) continue;
    const part = (x: number) => ((x - Math.floor(x)) * 2 ** 32) >>> 0;
    if (n < 8) H[n] = part(Math.sqrt(p));
    K[n++] = part(Math.cbrt(p));
  }
}
export function sha256(m: Uint8Array, _as: "hex" = "hex"): string {
  const len = m.length, all = new Uint8Array(((len + 72) >> 6) << 6), view = new DataView(all.buffer), h = H.slice(), w = new Uint32Array(64);
  all.set(m); all[len] = 0x80;
  view.setUint32(all.length - 8, Math.floor(len / 2 ** 29)); view.setUint32(all.length - 4, len << 3);
  for (let at = 0; at < all.length; at += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(at + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      w[i] = (((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3)) + (((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10)) + w[i - 16] + w[i - 7];
    }
    let [a, b, c, d, e, f, g, k] = h;
    for (let i = 0; i < 64; i++) {
      const t = (k + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const u = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      k = g; g = f; f = e; e = (d + t) >>> 0; d = c; c = b; b = a; a = (t + u) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += k;
  }
  return Array.from(h, (x) => x.toString(16).padStart(8, "0")).join("");
}
