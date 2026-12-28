import { closeSync, createReadStream, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, extname, join, relative } from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import type { Speaker } from "../shared/types.ts";
import { fileLoose } from "./organise.ts";
import type { Store } from "./store.ts";
import { fromHtml, fromJson, isTakeout, talksOf } from "./takeout.ts";

export type Progress = (p: { source: string; done: number; total: number; kept: number }) => void;

const home = homedir();
export const CLAUDE_CODE_DIR = join(process.env.CLAUDE_CONFIG_DIR ?? join(home, ".claude"), "projects");
export const CODEX_DIR = join(process.env.CODEX_HOME ?? join(home, ".codex"), "sessions");
export const GEMINI_CHATS = join(process.env.GEMINI_CLI_HOME ?? home, ".gemini", "tmp");

/** Reads a file line by line from a byte offset, without holding it all. Returns the offset after the last full line. */
async function eachLine(path: string, from: number, fn: (line: string) => void): Promise<number> {
  let at = from;
  let rest: Buffer[] = [];
  for await (const chunk of createReadStream(path, { start: from, highWaterMark: 1 << 20 }) as AsyncIterable<Buffer>) {
    let start = 0;
    for (let nl = chunk.indexOf(10); nl >= 0; nl = chunk.indexOf(10, start)) {
      const piece = chunk.subarray(start, nl);
      const line = rest.length ? Buffer.concat([...rest, piece]) : piece;
      rest = [];
      at += line.length + 1;
      start = nl + 1;
      fn(line.toString("utf8"));
    }
    if (start < chunk.length) rest.push(chunk.subarray(start));
  }
  return at;
}

function findFiles(dir: string, ext: string[], depth = 8, skip = /^(?:node_modules|subagents|\.)/): string[] {
  if (depth < 0 || !existsSync(dir)) return [];
  const out: string[] = [];
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (skip.test(d.name)) continue;
    const p = join(dir, d.name);
    if (d.isDirectory()) out.push(...findFiles(p, ext, depth - 1, skip));
    else if (ext.includes(extname(d.name).toLowerCase())) out.push(p);
  }
  return out;
}

// ---- Claude Code ----

/** Drops what the app adds around a person's words. */
export function cleanPrompt(raw: string): string {
  if (/^\s*<(?:task-notification|ci-monitor-event|side-sessions-event|local-command|command-name|command-message|bash-(?:input|stdout)|user-memory)/.test(raw)) return "";
  if (/^\s*(?:Caveat: The messages below|\[Request interrupted|This session is being continued from)/.test(raw)) return "";
  return raw
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "")
    .replace(/<(pasted_content|ide_selection|ide_opened_file)[^>]*>[\s\S]*?<\/\1>/g, "")
    .replace(/\[Image(?: #\d+)?(?::[^\]]*)?\]/g, "")
    .trim();
}

const pretty = (dir: string) => {
  const s = dir.replace(/[-_\s]+/g, " ").trim();
  return s === s.toLowerCase() ? s[0].toUpperCase() + s.slice(1) : s;
};
const GENERIC = /^(?:downloads|documents|desktop|projects|claude projects|code|dev|src|repos|github|users|home|scratch.*|[a-z]:?)$/i;
const isDir = new Map<string, boolean>();
const dirExists = (p: string) => {
  if (!isDir.has(p)) isDir.set(p, existsSync(p) && statSync(p).isDirectory());
  return isDir.get(p)!;
};

/** The project a conversation is about: the folder it ran in, or the subfolder it worked in most. */
export function projectOf(cwd: string, hits: Record<string, number>): string | null {
  const base = cwd.replaceAll("\\", "/").replace(/\/\.claude\/worktrees\/.*$/, "").replace(/\/$/, "");
  const name = base.split("/").pop() ?? "";
  const all = Object.values(hits).reduce((a, b) => a + b, 0);
  const top = Object.entries(hits).sort((a, b) => b[1] - a[1])[0];
  if (GENERIC.test(name) || base === home.replaceAll("\\", "/")) return top && top[1] >= 3 && top[1] >= all * 0.4 ? pretty(top[0]) : null;
  return name ? pretty(name) : null;
}

interface CcState { cwd: string; hits: Record<string, number>; title: string; reply: { key: string; ts: number; text: string } | null; prompt: string }

async function readClaudeCode(store: Store, path: string, mtime: number): Promise<number> {
  const seen = store.cursor(path);
  const s: CcState = seen?.state ?? { cwd: "", hits: {}, title: "", reply: null, prompt: "" };
  const threadId = store.thread("claude-code", basename(path, ".jsonl"));
  const out: { speaker: Speaker; key: string; ts: number; text: string }[] = [];
  const flush = () => {
    if (s.reply) out.push({ speaker: "ai", ...s.reply });
    s.reply = null;
  };
  const offset = await eachLine(path, seen?.offset ?? 0, (line) => {
    const isAi = line.includes('"type":"assistant"');
    if (isAi && line.includes('"type":"tool_use"') && s.cwd) {
      const root = `${s.cwd.replaceAll("\\", "/")}/`;
      const flat = line.replaceAll("\\\\", "/").replaceAll("\\", "/").replaceAll("//", "/");
      for (let i = flat.indexOf(root); i >= 0; i = flat.indexOf(root, i + 1)) {
        const sub = flat.slice(i + root.length, i + root.length + 60).match(/^([\w][\w .-]*?)\//)?.[1];
        if (sub && dirExists(join(s.cwd, sub))) s.hits[sub] = (s.hits[sub] ?? 0) + 1;
      }
    }
    const title = line.startsWith('{"type":"custom-title"') || line.startsWith('{"type":"ai-title"');
    if (!title && (line.includes('"type":"tool_result"') || !(isAi || line.includes('"type":"user"')))) return;
    let j: any;
    try { j = JSON.parse(line); } catch { return; }
    if (title) { s.title = j.customTitle ?? j.aiTitle ?? s.title; return; }
    if (j.isSidechain || j.isMeta || j.isCompactSummary || (j.origin && j.origin.kind !== "human")) return;
    if (j.cwd && !s.cwd) s.cwd = j.cwd;
    const c = j.message?.content;
    const text = typeof c === "string" ? c : Array.isArray(c) ? c.filter((x: any) => x.type === "text").map((x: any) => x.text).join("\n\n") : "";
    const ts = Date.parse(j.timestamp);
    if (!text || !ts) return;
    if (j.type === "user") {
      const words = cleanPrompt(text);
      if (!words) return;
      flush();
      s.prompt = j.uuid;
      out.push({ speaker: "me", key: j.uuid, ts, text: words });
    } else if (j.type === "assistant") {
      // Only the last thing said before the next prompt is the reply; the rest is narration.
      s.reply = { key: `${s.prompt || j.uuid}:reply`, ts, text };
    }
  });
  if (Date.now() - mtime > 120_000) flush();

  let kept = 0;
  store.tx(() => {
    if (s.title || out.length) {
      const first = out.find((o) => o.speaker === "me")?.text ?? "";
      if (s.title) store.titleThread(threadId, s.title);
      else if (!store.threadRow(threadId)?.title && first) store.titleThread(threadId, first.replace(/\s+/g, " ").slice(0, 80));
    }
    const row = store.threadRow(threadId)!;
    let folderId: number | null = row.folder_id;
    if (row.auto) {
      const project = projectOf(s.cwd, s.hits);
      if (project && (out.length || row.folder_id)) {
        const want = store.makeFolder(project, "Mindspeck");
        if (want !== folderId) { store.fileThread(threadId, want, true); folderId = want; }
      }
    }
    for (const o of out) {
      if (store.add({ source: "claude-code", sourceId: o.key, threadId, speaker: o.speaker, author: o.speaker === "me" ? "You" : "Claude", ts: o.ts, text: o.text, folderId })?.fresh) kept++;
    }
    store.setCursor(path, offset, s.reply ? 0 : mtime, s);
  });
  return kept;
}

// ---- Codex ----

async function readCodex(store: Store, path: string, mtime: number): Promise<number> {
  const seen = store.cursor(path);
  const s: { cwd: string; n: number } = seen?.state ?? { cwd: "", n: 0 };
  const threadId = store.thread("codex", basename(path, ".jsonl"));
  const out: { speaker: Speaker; key: string; ts: number; text: string }[] = [];
  const offset = await eachLine(path, seen?.offset ?? 0, (line) => {
    s.n++;
    if (!/"session_meta"|"user_message"|"agent_message"/.test(line)) return;
    let j: any;
    try { j = JSON.parse(line); } catch { return; }
    const p = j.payload ?? {};
    if (j.type === "session_meta") s.cwd = p.cwd ?? "";
    if (j.type !== "event_msg" || !p.message) return;
    const speaker = p.type === "user_message" ? "me" : p.type === "agent_message" ? "ai" : null;
    if (speaker) out.push({ speaker, key: `${basename(path)}:${s.n}`, ts: Date.parse(j.timestamp), text: speaker === "me" ? cleanPrompt(p.message) : p.message });
  });
  let kept = 0;
  store.tx(() => {
    const project = projectOf(s.cwd, {});
    const row = store.threadRow(threadId)!;
    const folderId = row.auto && project && out.length ? store.makeFolder(project, "Mindspeck") : row.folder_id;
    if (folderId !== row.folder_id) store.fileThread(threadId, folderId, true);
    const first = out.find((o) => o.speaker === "me")?.text;
    if (!row.title && first) store.titleThread(threadId, first.replace(/\s+/g, " ").slice(0, 80));
    for (const o of out) if (o.text && store.add({ source: "codex", sourceId: o.key, threadId, speaker: o.speaker, author: o.speaker === "me" ? "You" : "Codex", ts: o.ts, text: o.text, folderId })?.fresh) kept++;
    store.setCursor(path, offset, mtime, s);
  });
  return kept;
}

// ---- Gemini CLI ----

/** One chat is one file: a line for each message, or in older versions the whole chat as one piece. */
async function readGemini(store: Store, path: string, mtime: number): Promise<number> {
  const whole = path.endsWith(".json"), seen = whole ? null : store.cursor(path);
  const s: { id: string; prompt: string; reply: { key: string; ts: number; text: string } | null } = seen?.state ?? { id: "", prompt: "", reply: null };
  const out: { speaker: Speaker; key: string; ts: number; text: string }[] = [];
  const flush = () => { if (s.reply) out.push({ speaker: "ai", ...s.reply }); s.reply = null; };
  const take = (m: any) => {
    if (m?.sessionId && !s.id) s.id = String(m.sessionId);
    if (!m?.id || (m.type !== "user" && m.type !== "gemini")) return;
    const text = (typeof m.content === "string" ? m.content : [m.content].flat().map((p: any) => (typeof p === "string" ? p : p?.thought ? "" : p?.text ?? "")).filter(Boolean).join("\n\n")).trim();
    const ts = Date.parse(m.timestamp);
    if (!text || !ts) return;
    if (m.type === "user") {
      const words = cleanPrompt(text);
      if (!words) return;
      if (s.prompt !== m.id) flush();
      s.prompt = m.id;
      out.push({ speaker: "me", key: m.id, ts, text: words });
    } else s.reply = { key: `${s.prompt || m.id}:reply`, ts, text };
  };
  let offset = 0;
  if (whole) {
    const j = JSON.parse(readFileSync(path, "utf8"));
    if (j.kind !== "subagent") { take(j); (j.messages ?? []).forEach(take); }
  } else offset = await eachLine(path, seen?.offset ?? 0, (line) => { try { take(JSON.parse(line)); } catch { /* half a line */ } });
  const waits = !!s.reply && Date.now() - mtime <= 120_000;
  if (!waits) flush();

  let kept = 0;
  store.tx(() => {
    if (out.length) {
      let cwd = "";
      try { cwd = readFileSync(join(path, "..", "..", ".project_root"), "utf8").trim(); } catch { /* older versions don't say */ }
      const threadId = store.thread("gemini-cli", s.id || basename(path).replace(/\.jsonl?$/, "")), row = store.threadRow(threadId)!;
      const first = out.find((o) => o.speaker === "me")?.text;
      if (!row.title && first) store.titleThread(threadId, first.replace(/\s+/g, " ").slice(0, 80));
      const project = cwd && row.auto ? projectOf(cwd, {}) : null, folderId = project ? store.makeFolder(project, "Mindspeck") : row.folder_id;
      if (folderId !== row.folder_id) store.fileThread(threadId, folderId, true);
      for (const o of out) if (store.add({ source: "gemini-cli", sourceId: o.key, threadId, speaker: o.speaker, author: o.speaker === "me" ? "You" : "Gemini", ts: o.ts, text: o.text, folderId })?.fresh) kept++;
    }
    store.setCursor(path, offset, waits ? 0 : mtime, whole ? {} : s);
  });
  return kept;
}
const geminiFiles = () => findFiles(GEMINI_CHATS, [".jsonl", ".json"], 3).filter((p) => /[\\/]chats[\\/]session-[^\\/]+$/.test(p));

// ---- a folder of notes ----

export interface FollowedFolder { path: string; whose: Speaker }

/** Directories that hold projects rather than being one. */
const SHELF = /^(?:\d+[\s._-]*)?(?:projects?|areas?|parts|notes|vault|docs|archives?)$/i;
/** A vault's directories become its folders. Under "Projects", each project is its own. */
function vaultFolder(root: string, dirs: string[], title: string): string {
  const own = dirs.find((d) => !SHELF.test(d));
  if (own) return own;
  return dirs.some((d) => /projects?$/i.test(d)) ? title : basename(root);
}

function readNoteFile(store: Store, f: FollowedFolder, path: string, mtime: number): number {
  const rel = relative(f.path, path).replaceAll("\\", "/");
  const raw = readFileSync(path, "utf8").replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/, "")
    // Obsidian links read as plain words here.
    .replace(/!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, to, as) => as ?? to);
  const title = basename(path, extname(path));
  const dirs = rel.split("/").slice(0, -1);
  let kept = 0;
  store.tx(() => {
    const body = raw.trim();
    if (body) {
      // A note belongs to a folder that shares its name or its directory's name, if one is already there.
      const known = store.folders();
      const folder = [title, ...dirs.toReversed()].map((n) => known.find((k) => [k.name, ...k.aliases].some((x) => x.toLowerCase() === pretty(n).toLowerCase()))).find(Boolean);
      const r = store.add({
        source: "folder", sourceId: path, kind: "file", speaker: f.whose, author: f.whose === "me" ? "You" : f.whose === "ai" ? "Assistant" : "Someone else",
        ts: statSync(path).birthtimeMs > mtime ? mtime : statSync(path).birthtimeMs, text: `${title}\n\n${body}`, folderId: folder?.id ?? store.makeFolder(vaultFolder(f.path, dirs, title), "Mindspeck"),
      });
      if (r?.fresh) kept++;
    }
    store.setCursor(path, 0, mtime, {});
  });
  return kept;
}

const linksIn = new Map<string, { at: number; to: string[] }>();
/** Which notes link to which, both ways. The notes themselves are only read, and only when they have changed. */
export function noteLinks(files: { id: number; path: string }[]): Map<number, number[]> {
  const named = new Map<string, number>(), out = new Map<number, Set<number>>();
  for (const f of files) { const name = basename(f.path, extname(f.path)).toLowerCase(); if (!named.has(name)) named.set(name, f.id); }
  const tie = (a: number, b: number) => { if (!out.has(a)) out.set(a, new Set()); out.get(a)!.add(b); };
  for (const f of files) {
    try {
      const at = statSync(f.path).mtimeMs; let was = linksIn.get(f.path);
      if (was?.at !== at) linksIn.set(f.path, was = { at, to: [...readFileSync(f.path, "utf8").matchAll(/\[\[([^\]|#^]+)/g)].map((m) => m[1].trim().split("/").pop()!.replace(/\.md$/i, "").toLowerCase()) });
      for (const name of was.to) { const to = named.get(name); if (to !== undefined && to !== f.id) { tie(f.id, to); tie(to, f.id); } }
    } catch { /* moved or deleted since */ }
  }
  return new Map([...out].map(([k, v]) => [k, [...v]]));
}

export function obsidianVaults(): string[] {
  try {
    const conf = join(process.env.APPDATA ?? (process.platform === "darwin" ? join(home, "Library", "Application Support") : join(home, ".config")), "obsidian", "obsidian.json");
    return Object.values(JSON.parse(readFileSync(conf, "utf8")).vaults as Record<string, { path: string }>).map((v) => v.path).filter((p) => existsSync(p));
  } catch { return []; }
}

// ---- keeping up ----

const agentFiles = (dir: string) => findFiles(dir, [".jsonl"], 5)
  // The window's own helper talks through Claude Code too. Its chats are commands, not memories.
  .filter((p) => !/[-.](?:dotmind|brainbow)-agent/.test(p));

export function detect() {
  const claude = agentFiles(CLAUDE_CODE_DIR);
  const codex = agentFiles(CODEX_DIR);
  return { claudeCode: claude.length, codex: codex.length, gemini: geminiFiles().length, vaults: obsidianVaults().map((path) => ({ path, notes: findFiles(path, [".md"]).length })) };
}

export const followed = (store: Store): FollowedFolder[] => JSON.parse(store.setting("follow", "[]"));

/** Reads whatever changed in every source that is switched on. */
export async function catchUp(store: Store, progress?: Progress): Promise<number> {
  type Job = { source: string; path: string; mtime: number; read: () => Promise<number> | number };
  const jobs: Job[] = [];
  const offer = (source: string, path: string, read: (mtime: number) => Promise<number> | number) => {
    const { mtimeMs } = statSync(path);
    if (store.cursor(path)?.mtime !== mtimeMs) jobs.push({ source, path, mtime: mtimeMs, read: () => read(mtimeMs) });
  };
  if (store.setting("live:claude-code") === "on") for (const p of agentFiles(CLAUDE_CODE_DIR)) offer("claude-code", p, (m) => readClaudeCode(store, p, m));
  if (store.setting("live:codex") === "on") for (const p of agentFiles(CODEX_DIR)) offer("codex", p, (m) => readCodex(store, p, m));
  if (store.setting("live:gemini-cli") === "on") for (const p of geminiFiles()) offer("gemini-cli", p, (m) => readGemini(store, p, m));
  for (const f of followed(store)) for (const p of findFiles(f.path, [".md", ".txt"])) offer("folder", p, (m) => readNoteFile(store, f, p, m));

  // Newest first, so something appears at once on a long first import.
  jobs.sort((a, b) => b.mtime - a.mtime);
  let kept = 0;
  let last = 0;
  for (const [i, job] of jobs.entries()) {
    try { kept += await job.read(); } catch (e) { console.error(`Could not read ${job.path}: ${(e as Error).message}`); }
    if (progress && (Date.now() - last > 150 || i === jobs.length - 1)) {
      last = Date.now();
      progress({ source: job.source, done: i + 1, total: jobs.length, kept });
      await new Promise((r) => setImmediate(r));
    }
  }
  if (kept) fileLoose(store);
  return kept;
}

// ---- files handed over by hand ----

interface Talk { id: string; title: string; messages: { id: string; speaker: Speaker; ts: number; text: string }[] }

function chatgptTalks(data: any[]): Talk[] {
  return data.map((c) => ({
    id: c.conversation_id ?? c.id ?? `${c.title}${c.create_time}`, title: c.title ?? "",
    messages: Object.values<any>(c.mapping ?? {}).flatMap(({ id, message: m }) => {
      const role = m?.author?.role;
      const text = (m?.content?.parts ?? []).filter((p: unknown) => typeof p === "string").join("\n").trim();
      if (!text || (role !== "user" && role !== "assistant") || m.metadata?.is_visually_hidden_from_conversation) return [];
      return [{ id: m.id ?? id, speaker: role === "user" ? "me" as const : "ai" as const, ts: (m.create_time ?? c.create_time) * 1000, text }];
    }),
  }));
}
function claudeTalks(data: any[]): Talk[] {
  return data.map((c) => ({
    id: c.uuid, title: c.name ?? "",
    messages: (c.chat_messages ?? []).flatMap((m: any) => {
      // The plain text also holds the thinking and notes about blocks it could not show, so the parts come first.
      const text = (m.content?.length ? m.content.filter((x: any) => x.type === "text").map((x: any) => x.text ?? "").join("\n\n") : m.text ?? "").trim();
      return text ? [{ id: m.uuid, speaker: m.sender === "human" ? "me" as const : "ai" as const, ts: Date.parse(m.created_at), text }] : [];
    }),
  }));
}

const plain = (t: string) => t.replace(/\s+/g, " ").trim().slice(0, 400);
/**
 * Chats saved as they happened come back in full when an export is brought in. Handing the saved ones the
 * export's ids first lets the full text replace them, as an edit, where it would otherwise come in twice.
 */
function adopt(store: Store, source: string, talks: Talk[]) {
  const live = store.all("SELECT id, thread_id t, source_id s, ts, text FROM entries WHERE source = ? AND source_id LIKE 'live:%' ORDER BY ts, id", source);
  if (!live.length) return;
  const asked = live.filter((e) => e.s.endsWith(":me"));
  const byText = new Map<string, typeof live>();
  for (const e of asked) byText.set(plain(e.text), [...(byText.get(plain(e.text)) ?? []), e]);
  const taken = new Set<number>();
  for (const talk of talks) {
    const all = [...talk.messages].sort((a, b) => a.ts - b.ts);
    const near = (m: { ts: number; text: string }) => byText.get(plain(m.text))?.find((e) => !taken.has(e.t) && Math.abs(e.ts - m.ts) < 6 * 36e5);
    const thread = all.filter((m) => m.speaker === "me").map(near).find(Boolean)?.t;
    if (!thread) continue;
    taken.add(thread);
    const free = new Set(all.filter((m) => !store.get("SELECT 1 FROM entries WHERE source = ? AND source_id = ?", source, m.id)));
    const give = (e: (typeof live)[number] | undefined, m: Talk["messages"][number] | undefined) => {
      if (!e || !m || !free.delete(m)) return;
      store.run("UPDATE entries SET source_id = ?, ts = ? WHERE id = ?", m.id, Math.round(m.ts), e.id);
    };
    for (const e of asked.filter((x) => x.t === thread)) {
      // Each was saved with its answer, so it belongs to the last thing asked before then.
      const m = [...free].filter((x) => x.speaker === "me" && plain(x.text) === plain(e.text)).at(-1) ?? [...free].filter((x) => x.speaker === "me" && x.ts <= e.ts + 5000).at(-1);
      if (!m) continue;
      const after = all.slice(all.indexOf(m) + 1), until = after.findIndex((x) => x.speaker === "me");
      give(e, m);
      give(live.find((x) => x.s === e.s.replace(/me$/, "ai")), (until < 0 ? after : after.slice(0, until)).filter((x) => x.speaker === "ai").at(-1));
    }
    const known = store.get("SELECT id FROM threads WHERE source = ? AND source_id = ?", source, talk.id);
    if (known?.id === thread) continue;
    if (known) {
      store.run("UPDATE entries SET thread_id = ? WHERE thread_id = ?", known.id, thread);
      store.run("DELETE FROM threads WHERE id = ?", thread);
    } else store.run("UPDATE threads SET source_id = ?, title = ? WHERE id = ?", talk.id, talk.title || store.threadRow(thread)!.title, thread);
  }
}

function keepTalks(store: Store, source: string, author: string, talks: Talk[]): number {
  let kept = 0;
  store.tx(() => {
    adopt(store, source, talks);
    for (const t of talks) {
      if (!t.messages.length) continue;
      const threadId = store.thread(source, t.id, t.title);
      const folderId = store.threadRow(threadId)!.folder_id;
      for (const m of t.messages.sort((a, b) => a.ts - b.ts)) {
        if (Number.isFinite(m.ts) && store.add({ source, sourceId: m.id, threadId, speaker: m.speaker, author: m.speaker === "me" ? "You" : author, ts: m.ts, text: m.text, folderId })?.fresh) kept++;
      }
    }
  });
  return kept;
}

/** Takes an export or a plain file. Zips are opened and each readable file inside is tried. */
export type Origin = "claude" | "chatgpt" | "gemini";
const zips = new Map<string, Origin | null>();
/** Google names the folders in the person's own language, but never Gemini. */
const GEMINI_FILE = /gemini[^\\/]{0,24}[\\/][^\\/]{1,80}\.(?:html|json)$/i;
export interface Export { path: string; name: string; at: number; key: string; from: Origin }
/** Where exports turn up: Downloads, and wherever the last file handed over came from. */
const exportDirs = (store: Store) => process.env.DOTMIND_DOWNLOADS ? [process.env.DOTMIND_DOWNLOADS] : [...new Set([join(home, "Downloads"), store.setting("exportDir")].filter(Boolean))];
/** Exports that the browser saved. Until someone presses Import, only the list of names at a zip's end is looked at. */
export function waitingExports(store: Store, dirs = exportDirs(store)): Export[] {
  const files = dirs.flatMap((dir) => { try { return readdirSync(dir).filter((n) => /\.zip$/i.test(n)).map((name) => ({ dir, name })); } catch { return []; } });
  const done = new Set(JSON.parse(store.setting("exports", "[]")) as string[]);
  return files.flatMap(({ dir, name }) => {
    try {
      const path = join(dir, name), st = statSync(path), key = `${name}:${st.size}`;
      if (!st.isFile() || !st.size || done.has(key) || Date.now() - st.mtimeMs > 60 * 864e5) return [];
      if (!zips.has(key)) {
        const n = Math.min(st.size, 262144), buf = Buffer.alloc(n), fd = openSync(path, "r");
        try { readSync(fd, buf, 0, n, st.size - n); } finally { closeSync(fd); }
        const list = buf.toString("latin1");
        // ChatGPT's has a list of chats too, but always comes with a page to read them in.
        zips.set(key, /conversations(?:-\d+)?\.json/.test(list) ? (/chat\.html/.test(list) ? "chatgpt" : "claude") : /takeout/i.test(name) && /gemini[^\\/]{0,24}[\\/][^\\/\0]{1,80}\.(?:html|json)/i.test(list) ? "gemini" : null);
      }
      const from = zips.get(key);
      return from ? [{ path, name, at: st.mtimeMs, key, from }] : [];
    } catch { return []; }
  }).sort((a, b) => b.at - a.at);
}

export interface Link { name: string; url: string }
/** Claude splits an export into parts and hands over a list of links to them. Only the parts with chats matter here. */
function chatLinks(data: any): Link[] {
  return data.data_files.filter((f: any) => f?.category === "conversations" && /^https:\/\/claude\.ai\/export\//.test(f.export_url)).map((f: any) => ({ name: String(f.filename ?? "conversations.zip"), url: f.export_url }));
}

function keepGemini(store: Store, all: Parameters<typeof talksOf>[0]) {
  const kept = keepTalks(store, "gemini", "Gemini", talksOf(all));
  fileLoose(store);
  return { kept, what: "Gemini chats" };
}

export function takeFile(store: Store, name: string, bytes: Uint8Array, ts = Date.now()): { kept: number; what: string; links?: Link[] } {
  const ext = extname(name).toLowerCase();
  if (ext === ".zip") {
    const files = unzipSync(bytes, { filter: (f) => (/\.(json|md|txt)$/i.test(f.name) || GEMINI_FILE.test(f.name)) && f.originalSize < 800_000_000 });
    const chats = Object.keys(files).filter((n) => /(^|\/)conversations(-\d+)?\.json$/.test(n));
    const google = Object.keys(files).filter((n) => GEMINI_FILE.test(n));
    if (!chats.length && google.length) {
      const all = google.flatMap((n) => { const text = strFromU8(files[n]); if (/\.html$/i.test(n)) return fromHtml(text); try { const j = JSON.parse(text); return Array.isArray(j) ? fromJson(j) : []; } catch { return []; } });
      if (!all.length) throw new Error(`${name} has no Gemini chats in it. In Google Takeout, tick “My Activity” and in there only “Gemini Apps”.`);
      return keepGemini(store, all);
    }
    if (!chats.length && /takeout/i.test(name)) throw new Error(`${name} has no Gemini chats in it. In Google Takeout, tick “My Activity” and in there only “Gemini Apps”.`);
    const names = chats.length ? chats : Object.keys(files).filter((n) => /\.(md|txt)$/i.test(n));
    if (!names.length) throw new Error(`${name} has no chats or notes in it that I can read.`);
    const parts = names.map((n) => takeFile(store, n, files[n], ts));
    return { kept: parts.reduce((s, p) => s + p.kept, 0), what: parts[0].what };
  }
  if (ext === ".json") {
    let data: any;
    try { data = JSON.parse(strFromU8(bytes)); } catch { throw new Error(`${name} is not valid JSON.`); }
    if (Array.isArray(data?.data_files)) {
      const links = chatLinks(data);
      if (!links.length) throw new Error(`${name} is a list of download links from Claude, but none of them holds chats.`);
      return { kept: 0, what: "links", links };
    }
    const list = Array.isArray(data) ? data : [data];
    if (list[0]?.mapping) { const kept = keepTalks(store, "chatgpt", "ChatGPT", chatgptTalks(list)); fileLoose(store); return { kept, what: "ChatGPT chats" }; }
    if (list[0]?.chat_messages) { const kept = keepTalks(store, "claude", "Claude", claudeTalks(list)); fileLoose(store); return { kept, what: "Claude chats" }; }
    if (isTakeout(list)) {
      const all = fromJson(list);
      if (all.length) return keepGemini(store, all);
    }
    throw new Error(`${name} is not a ChatGPT, Claude or Gemini export.`);
  }
  if (ext === ".html") {
    const all = fromHtml(strFromU8(bytes));
    if (!all.length) throw new Error(`${name} has no Gemini chats in it that I can read.`);
    return keepGemini(store, all);
  }
  if ([".md", ".txt", ".markdown"].includes(ext)) {
    const text = strFromU8(bytes);
    const r = store.add({ source: "file", sourceId: name, kind: "file", speaker: "me", ts, text: `${basename(name, ext)}\n\n${text}` });
    fileLoose(store);
    return { kept: r?.fresh ? 1 : 0, what: "a file" };
  }
  throw new Error(`I can't read ${ext || "that kind of"} files yet. Try .zip, .json, .md or .txt.`);
}
