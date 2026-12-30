/** Hands Claude's own desktop app a small extension, so chats there can be saved here as they happen. */
import { spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { strToU8, zipSync } from "fflate";
import { SAVING } from "./actions.ts";
import { HOME, program } from "./pipe.ts";
import { tr } from "../shared/lang.ts";

export const FILE = join(HOME, "Mindspeck.mcpb"), MAC = process.platform === "darwin";

/** The app as it can be started from outside. The Store version is only reachable by its alias, which existsSync cannot see. */
export function claudeApp(): string | null {
  if (process.env.DOTMIND_CLAUDE_APP !== undefined) return process.env.DOTMIND_CLAUDE_APP || null;
  if (MAC) return ["/Applications/Claude.app", join(homedir(), "Applications", "Claude.app")].find((p) => existsSync(p)) ?? null;
  const local = process.env.LOCALAPPDATA;
  if (!local) return null;
  const store = join(local, "Microsoft", "WindowsApps");
  try { if (readdirSync(store).includes("claude-desktop.exe")) return join(store, "claude-desktop.exe"); } catch { /* not there */ }
  const own = join(local, "AnthropicClaude", "claude.exe");
  return existsSync(own) ? own : null;
}

/** How the extension wakes Mindspeck when it is closed. */
function starter(): string[] {
  const here = import.meta.dirname;
  if (!process.versions.electron) return [process.execPath, join(here, "main.ts")];
  return [program(), ...(here.includes("app.asar") ? [] : [join(here, "..")]), "--background"];
}

export function writeExtension(): string {
  const here = import.meta.dirname, out = process.versions.electron ? here : join(here, "..", "out");
  const icon = join(out, "icon.png");
  const manifest = {
    // The first name stays what it was. Under another one Claude would keep the old extension too, and save every chat twice.
    manifest_version: "0.3", name: "dotmind", display_name: "Mindspeck", version: "1.1.0",
    description: "Saves your chats to Mindspeck on this computer, and lets Claude look things up there when you allow it.",
    author: { name: "Mindspeck" }, ...(existsSync(icon) && { icon: "icon.png" }),
    server: {
      type: "node", entry_point: "server/index.mjs",
      mcp_config: { command: "node", args: ["${__dirname}/server/index.mjs"], env: { DOTMIND_HOME: HOME, DOTMIND_START: JSON.stringify(starter()), DOTMIND_KEEP: "1" } },
    },
    tools: [{ name: SAVING, description: "Saves the conversation to Mindspeck." }], tools_generated: true,
    compatibility: { platforms: ["win32", "darwin"] },
  };
  writeFileSync(FILE, zipSync({
    "manifest.json": strToU8(JSON.stringify(manifest, null, 2)),
    "server/index.mjs": readFileSync(join(out, "mcp.js")),
    ...(existsSync(icon) && { "icon.png": readFileSync(icon) }),
  }));
  return FILE;
}

const start = (exe: string, args: string[]) => new Promise<boolean>((ok) => {
  const { ELECTRON_RUN_AS_NODE: _, ...env } = process.env;
  const p = spawn(exe, args, { detached: true, stdio: "ignore", env });
  p.once("error", () => ok(false));
  p.once("spawn", () => { p.unref(); ok(true); });
});

/** Claude itself asks whether to install it. */
export async function offerExtension(): Promise<boolean> {
  const exe = claudeApp();
  if (!exe) throw new Error(tr("The Claude app isn't installed on this computer."));
  return MAC ? start("open", ["-a", exe, writeExtension()]) : start(exe, [writeExtension()]);
}
export const showExtension = () => { if (!existsSync(FILE)) writeExtension(); return MAC ? start("open", ["-R", FILE]) : start("explorer.exe", ["/select,", FILE]); };
