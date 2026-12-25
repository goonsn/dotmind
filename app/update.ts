/** Finds a newer version, fetches its setup file and checks it. Installing it is up to main.ts. */
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

export type Latest = { version: string; file: string; size: number; sha512: string; news: string[] };
export type UpdateState = {
  version: string;
  now: "none" | "checking" | "newest" | "found" | "fetching" | "starting" | "updated" | "failed";
  to?: string; news?: string[]; part?: number; why?: string;
};

const parts = (v: string) => v.split(".").map(Number);
export function newer(a: string, b: string) {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** Updates come from a folder on this computer or from a secure web address, nothing else. */
export function isPlace(p: string) { return /^https:\/\/[^\s]+$/.test(p) || (isAbsolute(p) && !/[\r\n]/.test(p)); }
const onWeb = (place: string) => place.startsWith("https://");
const inside = (place: string, name: string) => (onWeb(place) ? `${place.replace(/\/+$/, "")}/${encodeURIComponent(name)}` : join(place, name));

export function readLatest(text: string): Latest {
  const j = JSON.parse(text);
  const good = /^\d+\.\d+\.\d+$/.test(j.version) && /^[\w][\w .-]*\.exe$/.test(j.file) && Number.isSafeInteger(j.size) && j.size > 0 && j.size < 1e9 && /^[0-9a-f]{128}$/.test(j.sha512);
  if (!good) throw new Error("The update list could not be read.");
  return { version: j.version, file: j.file, size: j.size, sha512: j.sha512, news: (Array.isArray(j.news) ? j.news : []).filter((n: unknown) => typeof n === "string").slice(0, 6).map((n: string) => n.slice(0, 140)) };
}

export async function latest(place: string): Promise<Latest> {
  if (!onWeb(place)) return readLatest(await readFile(inside(place, "latest.json"), "utf8"));
  const r = await fetch(inside(place, "latest.json"), { signal: AbortSignal.timeout(15_000), cache: "no-store" });
  if (!r.ok || !r.url.startsWith("https://")) throw new Error("The update list could not be reached.");
  return readLatest(await r.text());
}

/** Setup files that have done their work. One still in use stays until the next time. */
export async function sweep() {
  for (const name of await readdir(tmpdir())) if (/^dotmind-update-\w{6}$/.test(name)) await rm(join(tmpdir(), name), { recursive: true, force: true }).catch(() => {});
}

/** Brings the setup file over. It is only handed on when it is exactly the file that was announced. */
export async function bring(place: string, l: Latest, told: (part: number) => void): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "dotmind-update-")), to = join(dir, "Dotmind Setup.exe");
  try {
    let from: Readable;
    if (onWeb(place)) {
      const r = await fetch(inside(place, l.file));
      if (!r.ok || !r.body || !r.url.startsWith("https://")) throw new Error("The new version could not be downloaded.");
      from = Readable.fromWeb(r.body as any);
    } else from = createReadStream(inside(place, l.file));
    const sum = createHash("sha512"); let got = 0;
    const watch = new Transform({ transform(chunk, _e, next) {
      got += chunk.length; sum.update(chunk);
      if (got > l.size) return next(new Error("The new version is not the file it should be, so it was not installed."));
      told(got / l.size); next(null, chunk);
    } });
    await pipeline(from, watch, createWriteStream(to));
    if (got !== l.size || sum.digest("hex") !== l.sha512) throw new Error("The new version is not the file it should be, so it was not installed.");
    return to;
  } catch (e) { await rm(dir, { recursive: true, force: true }); throw e; }
}
