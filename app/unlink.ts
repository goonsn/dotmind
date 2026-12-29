/** When Mindspeck is removed, the assistants it was connected to forget it too. A line that starts a program that is gone would only give them errors. */
import { execFile } from "node:child_process";
import { findClaude, plainEnv } from "../server/engines.ts";
import { linkGoogle, linkedTo } from "../server/gemini.ts";
import { NAME } from "../server/names.ts";

export async function unlink() {
  for (const a of ["antigravity", "gemini-cli"] as const) try { if (linkedTo(a)) linkGoogle(a, false); } catch { /* the others still count */ }
  const exe = findClaude();
  if (exe) await new Promise<void>((ok) => execFile(exe, ["mcp", "remove", "--scope", "user", NAME], { env: plainEnv(), windowsHide: true, timeout: 8000 }, () => ok()));
}
