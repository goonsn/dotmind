/** Stand-ins for the few things of Node the shared code names. A phone has no folders to read. */
import { sha256 } from "./sha256.ts";

const none = (): never => { throw new Error("That is only on a computer."); };
export const existsSync = () => false, mkdirSync = () => {};
export { none as closeSync, none as createReadStream, none as openSync, none as readdirSync, none as readFileSync, none as readSync, none as statSync };
export const homedir = () => "/";

const tidy = (p: string) => p.replace(/\\/g, "/").replace(/\/{2,}/g, "/");
export const join = (...p: string[]) => tidy(p.filter(Boolean).join("/"));
export const dirname = (p: string) => tidy(p).replace(/\/?[^/]*$/, "") || "/";
export const basename = (p: string, end = "") => { const b = tidy(p).replace(/\/$/, "").split("/").pop()!; return end && b.endsWith(end) ? b.slice(0, -end.length) : b; };
export const extname = (p: string) => /[^/](\.[^./]*)$/.exec(tidy(p))?.[1] ?? "";
export const relative = (from: string, to: string) => (tidy(to).startsWith(`${tidy(from)}/`) ? tidy(to).slice(tidy(from).length + 1) : tidy(to));

export const randomUUID = () => crypto.randomUUID();
export function createHash(kind: string) {
  if (kind !== "sha256") throw new Error(`No ${kind} here.`);
  const parts: Uint8Array[] = [], self = {
    update(d: string | Uint8Array) { parts.push(typeof d === "string" ? new TextEncoder().encode(d) : d); return self; },
    digest(as: "hex") {
      const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      let at = 0;
      for (const p of parts) { all.set(p, at); at += p.length; }
      return sha256(all, as);
    },
  };
  return self;
}
