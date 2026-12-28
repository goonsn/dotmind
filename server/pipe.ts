import { createHash } from "node:crypto";
import { request } from "node:http";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const at = process.argv.indexOf("--home");
export const HOME = resolve((at > 0 && process.argv[at + 1]) || process.env.DOTMIND_HOME || join(homedir(), ".dotmind"));

/** The window and connected assistants reach the record through this private pipe, so no network port is opened. */
export const PIPE = process.platform === "win32"
  ? `\\\\.\\pipe\\dotmind-${createHash("sha256").update(HOME.toLowerCase()).digest("hex").slice(0, 16)}`
  : join(HOME, "dotmind.sock");

export function call(path: string, body?: unknown, timeout = 60_000): Promise<{ ok: boolean; data: any }> {
  return new Promise((ok, no) => {
    const req = request({
      socketPath: PIPE, path, method: body === undefined ? "GET" : "POST", timeout,
      headers: { host: "localhost", "x-dotmind": "1", "content-type": "application/json" },
    }, (res) => {
      let text = "";
      res.setEncoding("utf8").on("data", (d) => { text += d; }).on("end", () => {
        try { ok({ ok: res.statusCode === 200, data: JSON.parse(text) }); } catch (e) { no(e as Error); }
      });
    });
    req.on("timeout", () => req.destroy(new Error("Mindspeck took too long to answer.")));
    req.on("error", no);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
export const running = () => call("/api/state", undefined, 1500).then((r) => r.ok, () => false);

/** The app itself. On a Mac the record runs in a helper, which can't be started on its own. */
export const program = () => (process.platform === "darwin" && process.env.DOTMIND_APP) || process.execPath;

/** How another program starts the bridge. Inside the app, its own runtime plays the part of Node. */
export function bridge(): { command: string; args: string[]; env?: Record<string, string> } {
  const inApp = !!process.versions.electron;
  return {
    command: program(),
    args: [join(import.meta.dirname, inApp ? "mcp.js" : "mcp.ts")],
    ...(inApp && { env: { ELECTRON_RUN_AS_NODE: "1" } }),
  };
}
