/** Finds a newer version, fetches its setup file and checks it. Installing it is up to main.ts. */
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { type Latest, readLatest } from "../shared/release.ts";
import { key, tr } from "../shared/lang.ts";

export { type Latest, type UpdateState, newer, readLatest } from "../shared/release.ts";

/** Updates come from a folder on this computer or from a secure web address, nothing else. */
export function isPlace(p: string) { return /^https:\/\/[^\s]+$/.test(p) || (isAbsolute(p) && !/[\r\n]/.test(p)); }
const onWeb = (place: string) => place.startsWith("https://");
const inside = (place: string, name: string) => (onWeb(place) ? `${place.replace(/\/+$/, "")}/${encodeURIComponent(name)}` : join(place, name));

/** Windows, and each kind of Mac, has a list of its own. */
const MAC = process.platform === "darwin", KIND = MAC ? "zip" : "exe";
export const LIST = MAC ? `latest-mac-${process.arch}.json` : "latest.json";

/** Something that went wrong, in words for the person who reads it. */
export class Said extends Error {}
const WRONG = key("The new version is not the file it should be, so it was not installed."), CUT = key("The download stopped. Check your internet and try again.");

/** What the card says about an error. What the computer said about it is in the log. */
export function plain(e: unknown): string {
  if (e instanceof Said) return e.message;
  const { name, message, code: own, cause } = e as Error & { code?: string; cause?: { code?: string } }, code = String(own ?? cause?.code ?? "");
  if (code === "ENOSPC") return tr("There is not enough free space on this computer.");
  if (/^(?:EPERM|EACCES|EBUSY|UNKNOWN)$/.test(code)) return MAC ? tr("Your Mac did not let the update start. Try again in a minute.") : tr("Windows did not let the update start. Try again in a minute.");
  if (/^(?:ECONN|EHOST|ENET|EAI_|EPIPE|ETIMEDOUT|ENOTFOUND|UND_ERR|ERR_STREAM_PREMATURE)/.test(code) || /^(?:AbortError|TimeoutError)$/.test(name) || /^(?:terminated|fetch failed)$/.test(message)) return tr(CUT);
  return tr("The update did not work. Try again later.");
}

/** Nothing when there is no list, as while a new version is still being put up. */
export async function latest(place: string): Promise<Latest | null> {
  if (!onWeb(place)) return readLatest(await readFile(inside(place, LIST), "utf8"), KIND);
  const r = await fetch(inside(place, LIST), { signal: AbortSignal.timeout(15_000), cache: "no-store" });
  if (r.status === 404) return null;
  if (!r.ok || !r.url.startsWith("https://")) throw new Said(tr("The update list could not be reached."));
  return readLatest(await r.text(), KIND);
}

/** Setup files that have done their work. One still in use stays until the next time. */
export async function sweep() {
  for (const name of await readdir(tmpdir())) if (/^dotmind-update-\w{6}$/.test(name)) await rm(join(tmpdir(), name), { recursive: true, force: true }).catch(() => {});
}

/** The setup file can lie around for days before it is used. */
export async function same(file: string, l: Latest) {
  const sum = createHash("sha512");
  await pipeline(createReadStream(file), sum);
  if (sum.digest("hex") !== l.sha512) throw new Said(tr(WRONG));
}

/** Brings the setup file over. When the line breaks or nothing comes for a while, it tries once more by itself. */
export async function bring(place: string, l: Latest, told: (part: number) => void, stop?: AbortSignal, still = 30_000): Promise<string> {
  try { return await once(place, l, told, stop, still); } catch (e) {
    if (stop?.aborted || !onWeb(place) || plain(e) !== tr(CUT)) throw e;
    return once(place, l, told, stop, still);
  }
}
/** It is only handed on when it is exactly the file that was announced. */
async function once(place: string, l: Latest, told: (part: number) => void, stop: AbortSignal | undefined, still: number): Promise<string> {
  const quiet = new AbortController(), signal = stop ? AbortSignal.any([stop, quiet.signal]) : quiet.signal;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const moves = () => { clearTimeout(timer); timer = setTimeout(() => quiet.abort(), still); };
  const dir = await mkdtemp(join(tmpdir(), "dotmind-update-")), to = join(dir, MAC ? "Mindspeck.zip" : "Mindspeck Setup.exe");
  try {
    moves();
    let from: Readable;
    if (onWeb(place)) {
      const r = await fetch(inside(place, l.file), { signal });
      if (!r.ok || !r.body || !r.url.startsWith("https://")) throw new Said(tr("The new version could not be downloaded. Try again later."));
      from = Readable.fromWeb(r.body as any);
    } else from = createReadStream(inside(place, l.file));
    const sum = createHash("sha512"); let got = 0;
    const watch = new Transform({ transform(chunk, _e, next) {
      moves(); got += chunk.length; sum.update(chunk);
      if (got > l.size) return next(new Said(tr(WRONG)));
      told(got / l.size); next(null, chunk);
    } });
    await pipeline(from, watch, createWriteStream(to), { signal });
    if (got !== l.size || sum.digest("hex") !== l.sha512) throw new Said(tr(WRONG));
    return to;
  } catch (e) { await rm(dir, { recursive: true, force: true }).catch(() => {}); throw e; } finally { clearTimeout(timer); }
}
