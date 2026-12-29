/** A short diary of the app itself, for when something goes wrong. It never holds words from notes, names of files or questions, and nothing sends it. */
import { appendFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname } from "node:path";

const MOST = 200_000;
/** What kind of error it was and where. Its message can name files, so that stays out. */
export function trace(e: unknown): string {
  const { name = "Error", code, cause, stack = "" } = (e ?? {}) as Error & { code?: string; cause?: { code?: string } };
  const at = /\(?([^\s()]+):(\d+):\d+\)?$/m.exec(stack.split("\n").find((l) => /^\s+at /.test(l)) ?? "");
  return [name, code ?? cause?.code, at && `${basename(at[1].replaceAll("\\", "/"))}:${at[2]}`].filter(Boolean).join(" ");
}
export function diary(file: string, version: string) {
  return (what: string) => {
    try {
      mkdirSync(dirname(file), { recursive: true });
      appendFileSync(file, `${new Date().toISOString().slice(0, 19).replace("T", " ")}  ${version}  ${what}\n`);
      if (statSync(file).size > MOST) { const t = readFileSync(file, "utf8"); writeFileSync(file, t.slice(t.indexOf("\n", t.length >> 1) + 1)); }
    } catch { /* the app matters more */ }
  };
}
