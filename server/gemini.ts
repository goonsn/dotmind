import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { type Account, BRIEF, type JsonAsk, LOST, type Talk, plainEnv, readJson, seek, talking } from "./engines.ts";
import { bridge } from "./pipe.ts";
import { type Lang, inLanguage, key, tr } from "../shared/lang.ts";

/**
 * Gemini answers through Google's own program for this, the Antigravity command line. It signs in by itself
 * and keeps that to itself: nothing here reads, holds or passes on a Google sign-in.
 */
export const GEMINI_DIR = join(process.env.GEMINI_CLI_HOME ?? homedir(), ".gemini");
const win = process.platform === "win32";

export const findAgy = () => seek("agy", win ? [join(process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"), "agy", "bin")] : []);
/** Google keeps the older one going for companies and for people with a key of their own. */
export const findGeminiCli = () => seek("gemini", [], win ? "gemini.cmd" : "gemini");

export function geminiAccount(): Promise<Account> {
  const exe = findAgy();
  if (!exe) return Promise.resolve({ in: false, plan: "" });
  return new Promise((ok) => execFile(exe, ["login", "--status"], { env: plainEnv(), windowsHide: true, timeout: 15000 }, (e) => ok({ in: !e, plan: "" })));
}

/** In the window Gemini gets this app's tools and nothing else: no files, no commands, no web. */
export const LIMITS = (cwd: string) => ({
  agentMode: "", toolPermission: "request-review", trustedWorkspaces: [cwd],
  permissions: {
    allow: ["mcp(dotmind-window/*)"], ask: [],
    deny: ["command(*)", "read_file(*)", "write_file(*)", "read_url(*)", "execute_url(*)", "mcp(mindspeck/*)", "mcp(dotmind/*)"],
  },
});

const SIGNED_OUT = /\bauthentication required\b|\bnot (?:signed|logged) in\b|\bunauthenticated\b|\bagy login\b/i;

export function askGemini(o: { home: string; prompt: string; context: string; session: string | null; lang?: Lang }, talk: Pick<Talk, "onText">): Promise<{ session: string | null }> {
  const exe = findAgy();
  if (!exe) return Promise.reject(new Error(tr("Antigravity's command line isn't installed on this computer, so Gemini can't answer here. Pick another assistant, or none.")));
  const cwd = join(o.home, "dotmind-gemini"), b = bridge();
  mkdirSync(join(cwd, ".agents"), { recursive: true });
  writeFileSync(join(cwd, ".agents", "mcp_config.json"), JSON.stringify({
    mcpServers: { "dotmind-window": { ...b, env: { ...b.env, DOTMIND_HOME: o.home, DOTMIND_AGENT: "Gemini", DOTMIND_WINDOW: "1" } } },
  }));
  writeFileSync(join(cwd, "AGENTS.md"), `${BRIEF}${inLanguage(o.lang)}\n\nUse only the dotmind-window tools. You have no files, commands or web pages here, so don't try them.\n`);
  writeFileSync(join(cwd, "settings.json"), JSON.stringify(LIMITS(cwd)));
  const args = ["--input-format", "stream-json", "--output-format", "stream-json", "--settings", "./settings.json", ...(o.session ? ["--conversation", o.session] : [])];
  return new Promise((ok, no) => {
    const child = spawn(exe, args, { cwd, env: plainEnv(), windowsHide: true });
    const over = talking(child);
    let session = o.session, buf = "", err = "", why = "", said = false, step = -1;
    child.stdin.on("error", () => {});
    child.stdin.end(`${JSON.stringify({ event: "user", message: { content: `${o.prompt}\n\n<window>${o.context}</window>` } })}\n`);
    child.stderr.on("data", (d) => { err = (err + d).slice(-2000); });
    const line = (text: string) => {
      let j: any;
      try { j = JSON.parse(text); } catch { return; }
      const s = j.step_update, r = j.result;
      session = j.conversation_id ?? s?.conversation_id ?? r?.conversation_id ?? session;
      if (s?.step_type === "agent_response" && s.text_delta) {
        if (said && s.step_index !== step) talk.onText("\n\n");
        said = true; step = s.step_index;
        talk.onText(s.text_delta);
      }
      if (r && r.status !== "SUCCESS") why = String(r.error?.message ?? r.error ?? "") || tr("Gemini stopped before it finished.");
      else if (r && !said && r.response) { said = true; talk.onText(r.response); }
    };
    child.stdout.setEncoding("utf8").on("data", (d: string) => {
      const parts = (buf + d).split("\n");
      buf = parts.pop()!;
      parts.forEach(line);
    });
    child.on("error", (e) => { over(); no(e); });
    child.on("close", (code, signal) => {
      over();
      if (buf) line(buf);
      if (signal || child.killed) return ok({ session });
      if (!why && !code) return ok({ session });
      if (o.session && !said && LOST.test(`${why}\n${err}`)) return ok(askGemini({ ...o, session: null }, talk));
      if (SIGNED_OUT.test(why || err)) return no(Object.assign(new Error(tr("You are not signed in to Google. Sign in, then ask me once more.")), { signedOut: true, who: "gemini" }));
      no(Object.assign(new Error((why || err.trim().split("\n").pop() || tr("Gemini stopped before it finished. Ask me once more.")).slice(0, 300)), said && { session }));
    });
  });
}

/** One question whose answer has a fixed shape. For that Gemini gets no tools, or only the web. */
export function geminiJson(o: Omit<JsonAsk, "model">, begun: (stop: () => void) => void): Promise<any> {
  const exe = findAgy();
  if (!exe) return Promise.reject(new Error(tr("Antigravity's command line isn't installed on this computer.")));
  const cwd = join(o.home, o.web ? "dotmind-gemini-web" : "dotmind-gemini-ask");
  mkdirSync(cwd, { recursive: true });
  writeFileSync(join(cwd, "AGENTS.md"), `${o.system}\n\n${o.web ? "Use only web search." : "You have no tools here."} Answer with one JSON object and nothing around it.\n`);
  const { permissions, ...rest } = LIMITS(cwd), web = ["read_url(*)"];
  writeFileSync(join(cwd, "settings.json"), JSON.stringify({ ...rest, permissions: { allow: o.web ? web : [], ask: [], deny: [...permissions.deny.filter((d) => !o.web || !web.includes(d)), "mcp(*)"] } }));
  return new Promise((ok, no) => {
    const child = spawn(exe, ["--input-format", "stream-json", "--output-format", "stream-json", "--settings", "./settings.json"], { cwd, env: plainEnv(), windowsHide: true });
    const late = setTimeout(() => child.kill(), 900_000);
    begun(() => child.kill());
    let out = "", err = "", said = "", why = "";
    child.stdin.on("error", () => {});
    child.stdin.end(`${JSON.stringify({ event: "user", message: { content: `${o.prompt}\n\nAnswer with one JSON object of this shape and nothing else:\n${JSON.stringify(o.schema)}` } })}\n`);
    child.stderr.on("data", (d) => { err = (err + d).slice(-2000); });
    child.stdout.setEncoding("utf8").on("data", (d) => { out += d; });
    child.on("error", (e) => { clearTimeout(late); no(e); });
    child.on("close", (code) => {
      clearTimeout(late);
      for (const l of out.split("\n")) {
        let j: any;
        try { j = JSON.parse(l); } catch { continue; }
        if (j.step_update?.step_type === "agent_response") said += j.step_update.text_delta ?? "";
        if (j.result) { if (j.result.status !== "SUCCESS") why = String(j.result.error?.message ?? j.result.error ?? "") || tr("Gemini stopped before it finished."); else if (!said) said = j.result.response ?? ""; }
      }
      if (SIGNED_OUT.test(why || err)) return no(Object.assign(new Error(tr("You are not signed in to Google. Sign in, then {0}.", tr(o.then ?? key("try again")))), { signedOut: true, who: "gemini" }));
      if (child.killed || why || code) return no(new Error((why || err.trim().split("\n").pop() || tr("Gemini stopped.")).slice(0, 300)));
      try { ok(readJson(said, "Gemini")); } catch (e) { no(e); }
    });
  });
}

// ---- letting Google's own apps look things up here ----

export type GoogleApp = "antigravity" | "gemini-cli";
/** Antigravity's window, editor and command line share one list. The older Gemini CLI has its own. */
const listOf = (app: GoogleApp) => (app === "antigravity" ? join(GEMINI_DIR, "config", "mcp_config.json") : join(GEMINI_DIR, "settings.json"));

function readList(app: GoogleApp): any {
  const file = listOf(app);
  if (!existsSync(file)) return {};
  const text = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  if (!text.trim()) return {};
  try {
    const j = JSON.parse(text);
    if (j && typeof j === "object" && !Array.isArray(j) && (j.mcpServers === undefined || (typeof j.mcpServers === "object" && !Array.isArray(j.mcpServers)))) return j;
  } catch { /* said below */ }
  throw new Error(tr("Mindspeck can't read {0}, so it left it alone. Use “Copy settings” and paste them in there.", file));
}
export function linkedTo(app: GoogleApp): boolean {
  try { const l = readList(app).mcpServers; return !!(l?.mindspeck ?? l?.dotmind); } catch { return false; }
}
/** Adds or takes out Mindspeck's own line and leaves the rest of the file as it was. Only a press in the window leads here. */
export function linkGoogle(app: GoogleApp, on: boolean) {
  const j = readList(app), file = listOf(app), b = bridge();
  // Antigravity's chats can't be read from disk, so it is asked to save them.
  const mine = app === "antigravity" ? { ...b, env: { ...b.env, DOTMIND_AGENT: "Antigravity", DOTMIND_KEEP: "1" } } : b;
  const { mindspeck: _, dotmind: _old, ...others } = j.mcpServers ?? {};
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(existsSync(file) ? realpathSync(file) : file, `${JSON.stringify({ ...j, mcpServers: on ? { ...others, mindspeck: mine } : others }, null, 2)}\n`);
}

export function detectGoogle() {
  const local = process.env.LOCALAPPDATA ?? "";
  let dirs: string[] = [];
  try { dirs = readdirSync(GEMINI_DIR); } catch { /* none yet */ }
  const app = !!findAgy() || dirs.some((d) => d.startsWith("antigravity")) || (win ? !!local && existsSync(join(local, "Programs", "Antigravity")) : existsSync("/Applications/Antigravity.app"));
  return {
    agy: !!findAgy(), antigravity: app, antigravityLinked: linkedTo("antigravity"),
    geminiCli: !!findGeminiCli() || dirs.includes("settings.json"), geminiCliLinked: linkedTo("gemini-cli"),
  };
}
