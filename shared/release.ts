/** What a new version says about itself, for the computer and for the phone. */
import { tr } from "./lang.ts";
export type Latest = { version: string; file: string; size: number; sha512: string; news: string[] };
export type UpdateState = {
  version: string;
  now: "none" | "checking" | "newest" | "found" | "fetching" | "ready" | "starting" | "updated" | "failed";
  to?: string; news?: string[]; part?: number; why?: string;
};

const parts = (v: string) => v.split(".").map(Number);
export function newer(a: string, b: string) {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

export function readLatest(text: string, kind: "exe" | "apk" | "zip" = "exe"): Latest {
  let j: any = {};
  try { j = JSON.parse(text) ?? {}; } catch { /* said below */ }
  const good = /^\d+\.\d+\.\d+$/.test(j.version) && /^[\w][\w .-]*\.(exe|apk|zip)$/.test(j.file) && j.file.endsWith(`.${kind}`) && Number.isSafeInteger(j.size) && j.size > 0 && j.size < 1e9 && /^[0-9a-f]{128}$/.test(j.sha512);
  if (!good) throw new Error(tr("The update list could not be read."));
  return { version: j.version, file: j.file, size: j.size, sha512: j.sha512, news: (Array.isArray(j.news) ? j.news : []).filter((n: unknown) => typeof n === "string").slice(0, 6).map((n: string) => n.slice(0, 140)) };
}
