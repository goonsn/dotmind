/** Putting a new version in place on a Mac. The zip holds the whole app, and a small script swaps it in once this copy has closed. */
import { execFile, spawn } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { dirname, join } from "node:path";
import { Said } from "./update.ts";
import { tr } from "../shared/lang.ts";

/** Waits for the app to close, puts the new one where it was and opens it, or does what $4 says instead. If that fails, the old one goes back. */
export const SWAP = `while kill -0 "$1" 2>/dev/null; do sleep 0.2; done
rm -rf "$3.old"
if mv "$3" "$3.old"; then
  if mv "$2" "$3"; then rm -rf "$3.old"; else rm -rf "$3"; mv "$3.old" "$3"; fi
fi
"\${4:-open}" "$3"`;

/** The .app a program inside it was started from. */
export function bundleOf(exe: string): string | null { const i = exe.indexOf(".app/Contents/"); return i < 0 ? null : exe.slice(0, i + 4); }

/** The app's own place, if a new version can be put there. */
export function placeOf(exe: string): string {
  const here = bundleOf(exe);
  // macOS runs an app that was never moved out of Downloads from a hidden place that can't be written to.
  const stuck = new Said(tr("Move Mindspeck to your Applications folder, open it from there, and update again."));
  if (!here || here.includes("/AppTranslocation/")) throw stuck;
  try { accessSync(dirname(here), constants.W_OK); accessSync(here, constants.W_OK); } catch { throw stuck; }
  return here;
}

export async function swapIn(zip: string, exe: string, name: string, reopen = true) {
  const here = placeOf(exe);
  const to = join(dirname(zip), "new");
  await new Promise<void>((ok, no) => execFile("ditto", ["-x", "-k", zip, to], (e) => (e ? no(new Said(tr("The new version could not be unpacked."))) : ok())));
  const run = spawn("/bin/sh", ["-c", SWAP, "swap", String(process.pid), join(to, `${name}.app`), here, ...(reopen ? [] : ["true"])], { detached: true, stdio: "ignore" });
  await new Promise<void>((ok, no) => run.once("spawn", ok).once("error", no));
  run.unref();
}
