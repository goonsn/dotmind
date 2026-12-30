import { inflateSync } from "fflate";
import { key, tr } from "../shared/lang.ts";

/** Where a zip's bytes come from: a piece of memory, or a file that is only read where it is needed. */
export interface Source { size: number; read(at: number, n: number): Uint8Array }
export const inMemory = (b: Uint8Array): Source => ({ size: b.length, read: (at, n) => b.subarray(at, at + n) });
export interface Packed { name: string; size: number; /** When it was last changed, if the zip says so. */ at?: number; locked: boolean; open(): Uint8Array }

/** Letters of zips that don't say which ones they use: a Mac writes UTF-8, and Windows what DOS once wrote. */
const DOS = "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´\u00ad±‗¾¶§÷¸°¨·¹³²■\u00a0", strict = new TextDecoder("utf-8", { fatal: true });
const nameFrom = (b: Uint8Array) => { try { return strict.decode(b); } catch { return [...b].map((c) => (c < 128 ? String.fromCharCode(c) : DOS[c - 128])).join(""); } };

const BROKEN = key("is broken or did not finish downloading. Download it again.");
/** The list at a zip's end, however long it is. Each file is only unpacked once it is opened. */
export function listZip(src: Source): Packed[] {
  const bad = (): never => { throw new Error(tr(BROKEN)); };
  const view = (at: number, n: number) => { if (at < 0 || n < 0 || at + n > src.size) bad(); const b = src.read(at, n); return new DataView(b.buffer, b.byteOffset, b.byteLength); };
  const n = Math.min(src.size, 65_557), tail = n >= 22 ? view(src.size - n, n) : bad();
  let e = n - 22;
  while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) bad();
  let count = tail.getUint16(e + 10, true), size = tail.getUint32(e + 12, true), at = tail.getUint32(e + 16, true);
  // Very large zips keep these numbers somewhere else.
  if ((at === 0xffffffff || size === 0xffffffff || count === 0xffff) && e >= 20 && tail.getUint32(e - 20, true) === 0x07064b50) {
    const more = view(Number(tail.getBigUint64(e - 12, true)), 56);
    if (more.getUint32(0, true) !== 0x06064b50) bad();
    count = Number(more.getBigUint64(32, true)); size = Number(more.getBigUint64(40, true)); at = Number(more.getBigUint64(48, true));
  }
  const v = view(at, size), out: Packed[] = [];
  for (let p = 0, i = 0; i < count; i++) {
    if (p + 46 > size || v.getUint32(p, true) !== 0x02014b50) bad();
    const flags = v.getUint16(p + 8, true), way = v.getUint16(p + 10, true), time = v.getUint16(p + 12, true), date = v.getUint16(p + 14, true);
    let packed = v.getUint32(p + 20, true), whole = v.getUint32(p + 24, true), start = v.getUint32(p + 42, true);
    const name = v.getUint16(p + 28, true), extra = v.getUint16(p + 30, true), note = v.getUint16(p + 32, true);
    if (p + 46 + name + extra > size) bad();
    for (let x = p + 46 + name, end = x + extra; x + 4 <= end; x += 4 + v.getUint16(x + 2, true)) if (v.getUint16(x, true) === 1) {
      let y = x + 4; const next = () => { const k = Number(v.getBigUint64(y, true)); y += 8; return k; };
      if (whole === 0xffffffff) whole = next(); if (packed === 0xffffffff) packed = next(); if (start === 0xffffffff) start = next();
    }
    const raw = new Uint8Array(v.buffer, v.byteOffset + p + 46, name), when = new Date((date >> 9) + 1980, ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2).getTime();
    out.push({
      name: nameFrom(raw).normalize("NFC").replaceAll("\\", "/").replace(/^(?:\.?\/)+/, ""), size: whole, locked: !!(flags & 1),
      // Tools that don't know the date write the first day there is.
      ...(date > 0x21 && when < Date.now() + 864e5 && { at: when }),
      open() {
        const from = start + 30 + view(start + 26, 2).getUint16(0, true) + view(start + 28, 2).getUint16(0, true);
        if (from + packed > src.size) bad();
        const b = src.read(from, packed);
        if (!way) return b;
        if (way !== 8) throw new Error(tr("is packed in a way Mindspeck can't open. Make the zip again."));
        try { return inflateSync(b, { out: new Uint8Array(whole) }); } catch { return bad(); }
      },
    });
    p += 46 + name + extra + note;
  }
  return out;
}
