import { createHash } from "node:crypto";
import { closeSync, createReadStream, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, extname, join } from "node:path";
import type { Speaker } from "../shared/types.ts";
import { fileNew } from "./organise.ts";
import { NOTES, type Read, SKIP, decode, endOf, keepNote, pieces, readPaper, related, titleOf } from "./papers.ts";
import { count } from "./say.ts";
import { clean, type Store } from "./store.ts";
import { fromHtml, fromJson, isTakeout, talksOf } from "./takeout.ts";
import { named, ownName, readWhatsApp } from "./whatsapp.ts";
import { type Fresh, type Job, findFiles, followed, lookInto, noteFolder, pretty } from "./vault.ts";
import { guessTags } from "./words.ts";
import { type Packed, type Source, inMemory, listZip } from "./zip.ts";
import { key, tr } from "../shared/lang.ts";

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

async function readClaudeCode(store: Store, path: string, mtime: number, fresh: Fresh): Promise<number> {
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
    if (kept) fresh.threads.add(threadId);
    if (s.title || out.length) store.nameThread(threadId, s.title);
    store.setCursor(path, offset, s.reply ? 0 : mtime, s);
  });
  return kept;
}

// ---- Codex ----

async function readCodex(store: Store, path: string, mtime: number, fresh: Fresh): Promise<number> {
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
    if (speaker) out.push({ speaker, key: `${basename(path)}:${s.n}`, ts: Date.parse(j.timestamp) || out.at(-1)?.ts || mtime, text: speaker === "me" ? cleanPrompt(p.message) : p.message });
  });
  let kept = 0;
  store.tx(() => {
    const project = projectOf(s.cwd, {});
    const row = store.threadRow(threadId)!;
    const folderId = row.auto && project && out.length ? store.makeFolder(project, "Mindspeck") : row.folder_id;
    if (folderId !== row.folder_id) store.fileThread(threadId, folderId, true);
    for (const o of out) if (o.text && store.add({ source: "codex", sourceId: o.key, threadId, speaker: o.speaker, author: o.speaker === "me" ? "You" : "Codex", ts: o.ts, text: o.text, folderId })?.fresh) kept++;
    if (kept) fresh.threads.add(threadId);
    if (out.length) store.nameThread(threadId);
    store.setCursor(path, offset, mtime, s);
  });
  return kept;
}

// ---- Gemini CLI ----

/** One chat is one file: a line for each message, or in older versions the whole chat as one piece. */
async function readGemini(store: Store, path: string, mtime: number, fresh: Fresh): Promise<number> {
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
      const project = cwd && row.auto ? projectOf(cwd, {}) : null, folderId = project ? store.makeFolder(project, "Mindspeck") : row.folder_id;
      if (folderId !== row.folder_id) store.fileThread(threadId, folderId, true);
      for (const o of out) if (store.add({ source: "gemini-cli", sourceId: o.key, threadId, speaker: o.speaker, author: o.speaker === "me" ? "You" : "Gemini", ts: o.ts, text: o.text, folderId })?.fresh) kept++;
      if (kept) fresh.threads.add(threadId);
      store.nameThread(threadId);
    }
    store.setCursor(path, offset, waits ? 0 : mtime, whole ? {} : s);
  });
  return kept;
}
const geminiFiles = () => findFiles(GEMINI_CHATS, [".jsonl", ".json"], 3).filter((p) => /[\\/]chats[\\/]session-[^\\/]+$/.test(p));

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
  return { claudeCode: claude.length, codex: codex.length, gemini: geminiFiles().length, vaults: obsidianVaults().map((path) => ({ path, notes: findFiles(path, NOTES).length })) };
}

/** Reads whatever changed in every source that is switched on. */
export async function catchUp(store: Store, progress?: Progress): Promise<number> {
  const jobs: Job[] = [], fresh: Fresh = { threads: new Set(), ids: new Set() }, known = { list: null };
  // Whatever is wrong with one place, the others are still read.
  const from = (name: string, look: () => void) => { try { look(); } catch (e) { console.error(`Could not look through ${name}: ${(e as Error).message}`); } };
  const live = (source: string, files: () => string[], read: (path: string, mtime: number) => Promise<number>) => {
    if (store.setting(`live:${source}`) === "on") from(source, () => {
      for (const path of files()) {
        let mtime: number;
        try { mtime = statSync(path).mtimeMs; } catch { continue; }
        if (store.cursor(path)?.mtime !== mtime) jobs.push({ source, path, mtime, read: () => read(path, mtime) });
      }
    });
  };
  live("claude-code", () => agentFiles(CLAUDE_CODE_DIR), (p, m) => readClaudeCode(store, p, m, fresh));
  live("codex", () => agentFiles(CODEX_DIR), (p, m) => readCodex(store, p, m, fresh));
  live("gemini-cli", geminiFiles, (p, m) => readGemini(store, p, m, fresh));
  for (const f of followed(store)) from(f.path, () => jobs.push(...lookInto(store, f, known, fresh)));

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
  if (kept) fileNew(store, fresh.threads, fresh.ids);
  return kept;
}

// ---- files handed over by hand ----

/** `said` is the bare words, where more than those is kept. */
interface Message { id: string; speaker: Speaker; ts: number; text: string; said?: string; /** Who said it, where that is neither the person nor an assistant. */ by?: string }
interface Talk { id: string; title: string; messages: Message[] }

/** ChatGPT's marks for its sources, which show as boxes elsewhere. Some of them hold a word of the sentence. */
const unmark = (t: string) => t.replace(/\ue200([^\ue201]*)\ue201/g, (_, m: string) => { if (!m.startsWith("entity")) return ""; try { return String(JSON.parse(m.slice(m.indexOf("[")))[1] ?? ""); } catch { return ""; } })
  .replace(/【[^】]*†[^】]*】/g, "").replace(/[\ue200-\ue20f]/g, "");
function chatgptSays(m: any, mine: boolean): string {
  const parts: any[] = m.content?.parts ?? [];
  // What it tells its tools is not an answer, except a document it writes.
  if (!mine && m.recipient && m.recipient !== "all") {
    if (m.recipient !== "canmore.create_textdoc") return "";
    try { const d = JSON.parse(parts.find((p) => typeof p === "string") ?? m.content?.text); return [d.name, d.content].filter(Boolean).join("\n\n"); } catch { return ""; }
  }
  const text = parts.map((p) => (typeof p === "string" ? p : p?.content_type === "audio_transcription" ? p.text ?? "" : "")).filter(Boolean).join("\n").trim();
  if (text || !mine) return mine ? text : unmark(text).trim();
  const files = (m.metadata?.attachments ?? []).map((f: any) => f?.name).filter(Boolean);
  return parts.some((p) => p?.content_type === "image_asset_pointer") ? "[picture]" : files.map((n: string) => `[${n}]`).join("\n");
}
function chatgptTalks(data: any[]): Talk[] {
  return data.map((c) => {
    const map: Record<string, any> = c.mapping ?? {}, way = new Set<string>();
    // A question asked again in other words leaves the old one behind. This is the way the chat really went.
    for (let at = c.current_node; at && map[at] && !way.has(at); at = map[at].parent) way.add(at);
    // A message without a date of its own was said after the one it answers.
    const when = (key: string) => {
      for (let at = key, left = 9999; map[at] && left--; at = map[at].parent) { const t = map[at].message?.create_time; if (t) return t * 1000; }
      return (c.create_time || c.update_time || NaN) * 1000;
    };
    return {
      id: c.conversation_id ?? c.id ?? `${c.title}${c.create_time}`, title: c.title ?? "",
      messages: Object.entries(map).flatMap(([key, { id, message: m }]) => {
        const role = m?.author?.role;
        if ((role !== "user" && role !== "assistant") || m.metadata?.is_visually_hidden_from_conversation || (way.size && !way.has(key))) return [];
        const text = chatgptSays(m, role === "user");
        return text ? [{ id: m.id ?? id, speaker: role === "user" ? "me" as const : "ai" as const, ts: when(key), text }] : [];
      }),
    };
  });
}
function claudeTalks(data: any[]): Talk[] {
  return data.map((c) => ({
    id: c.uuid, title: c.name ?? "",
    messages: (c.chat_messages ?? []).flatMap((m: any) => {
      // The plain text also holds the thinking and notes about blocks it could not show, so the parts come first.
      const said = (m.content?.length ? m.content.filter((x: any) => x.type === "text").map((x: any) => x.text ?? "").join("\n\n") : m.text ?? "").trim();
      const made = (m.content ?? []).filter((x: any) => x?.type === "tool_use" && x.name === "artifacts" && typeof x.input?.content === "string").map((x: any) => [x.input.title, x.input.content].filter(Boolean).join("\n\n"));
      const pasted = (m.attachments ?? []).filter((f: any) => f?.extracted_content), names = new Set(pasted.map((f: any) => f.file_name));
      const files = [...(m.attachments ?? []), ...(m.files ?? [])].map((f: any) => f?.file_name).filter((n) => n && !names.has(n));
      const text = [said, ...made, ...pasted.map((f: any) => `${f.file_name ? `[${f.file_name}]\n` : ""}${f.extracted_content}`), ...[...new Set(files)].map((n) => `[${n}]`)].filter(Boolean).join("\n\n");
      return text ? [{ id: m.uuid, speaker: m.sender === "human" ? "me" as const : "ai" as const, ts: Date.parse(m.created_at), text, said }] : [];
    }),
  }));
}

const plain = (t: string) => t.replace(/\s+/g, " ").trim().slice(0, 400);
const words = (m: Message) => plain(m.said || m.text);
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
    const near = (m: Message) => byText.get(words(m))?.find((e) => !taken.has(e.t) && Math.abs(e.ts - m.ts) < 6 * 36e5);
    const thread = all.filter((m) => m.speaker === "me").map(near).find(Boolean)?.t;
    if (!thread) continue;
    taken.add(thread);
    const free = new Set(all.filter((m) => !store.get("SELECT 1 FROM entries WHERE source = ? AND source_id = ?", source, m.id)));
    const give = (e: (typeof live)[number] | undefined, m: Message | undefined) => {
      if (!e || !m || !free.delete(m)) return;
      store.run("UPDATE entries SET source_id = ?, ts = ? WHERE id = ?", m.id, Math.round(m.ts), e.id);
    };
    for (const e of asked.filter((x) => x.t === thread)) {
      // Each was saved with its answer, so it belongs to the last thing asked before then.
      const m = [...free].filter((x) => x.speaker === "me" && words(x) === plain(e.text)).at(-1) ?? [...free].filter((x) => x.speaker === "me" && x.ts <= e.ts + 5000).at(-1);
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
    } else store.run("UPDATE threads SET source_id = ? WHERE id = ?", talk.id, thread);
  }
}

/** What one file, or everything in one zip, came to. */
interface Haul { /** The zip the file at hand came out of. */ zip?: string; kept: number; changed: number; same: number; what: string; links: Link[]; skipped: { name: string; why: string }[]; sources: Set<string>; fresh: Fresh; known: { list: ReturnType<Store["folders"]> | null }; /** Its web pages are Gemini's, not notes. */ google?: boolean; /** It holds words whose date can't be read. */ undated?: boolean }
export interface Came { kept: number; what: string; links?: Link[]; changed?: number; skipped?: Haul["skipped"]; /** How many of it were taken out before, and are back. */ back?: number; /** It could be read, but holds no words. */ empty?: boolean }
/** How far a large export is. Nothing else gets a turn between two of these. */
type Steps<T = void> = Generator<{ done: number; total: number }, T>;

/** Says what is wrong with a file, so that its name can stand before it. */
const no = (name: string, why: string) => Object.assign(new Error(`${name} ${why}`), { why });
const whyOf = (e: unknown) => (e as { why?: string }).why ?? (e as Error).message;
const tally = (h: Haul, r: { fresh: boolean } | null) => { if (r?.fresh) h.kept++; else if (r) h.changed++; else h.same++; };

function* keepTalks(store: Store, h: Haul, name: string, source: string, author: string, talks: Talk[]): Steps {
  h.what ||= `${author} chats`; h.sources.add(source);
  adopt(store, source, talks);
  let lost = 0;
  for (const [i, t] of talks.entries()) {
    if (i && i % 50 === 0) yield { done: i, total: talks.length };
    if (!t.messages.length) continue;
    const threadId = store.thread(source, t.id), folderId = store.threadRow(threadId)!.folder_id, had = h.kept;
    for (const m of t.messages.sort((a, b) => a.ts - b.ts)) {
      if (!Number.isFinite(m.ts)) { lost++; continue; }
      tally(h, store.add({ source, sourceId: m.id, threadId, speaker: m.speaker, author: m.speaker === "me" ? "You" : m.by ?? author, ts: m.ts, text: m.text, folderId }));
    }
    store.nameThread(threadId, t.title);
    if (h.kept > had) h.fresh.threads.add(threadId);
  }
  if (lost) { h.undated = true; h.skipped.push({ name, why: count(lost, key("has {0} message without a date."), key("has {0} messages without a date."), String(lost)) }); }
}

/** Where exports come from. */
export type Origin = "claude" | "chatgpt" | "gemini";
const zips = new Map<string, Origin | null>();
/** Google names the folders in the person's own language, but never Gemini. */
const GEMINI_FILE = /gemini[^\\/]{0,24}[\\/][^\\/]{1,80}\.(?:html|json)$/i, KEEP_FILE = /(?:^|\/)(?:google )?keep\/[^/]+\.json$/i, CHATS = /(?:^|\/)conversations(?:-\d+)?\.json$/;
export interface Export { path: string; name: string; at: number; key: string; from: Origin }
/** Where exports turn up: Downloads, and wherever the last file handed over came from. */
const exportDirs = (store: Store) => process.env.DOTMIND_DOWNLOADS ? [process.env.DOTMIND_DOWNLOADS] : [...new Set([join(home, "Downloads"), store.setting("exportDir")].filter(Boolean))];
/** Runs something on a file without reading it all. */
function onDisk<T>(path: string, run: (src: Source) => T): T {
  const fd = openSync(path, "r"), shut = () => closeSync(fd);
  let out: T;
  try {
    out = run({ size: statSync(path).size, read: (at, n) => { const b = Buffer.alloc(n); for (let i = 0; i < n;) { const got = readSync(fd, b, i, Math.min(n - i, 1 << 30), at + i); if (!got) break; i += got; } return b; } });
  } catch (e) { shut(); throw e; }
  if (out instanceof Promise) return out.finally(shut) as T;
  shut();
  return out;
}
/** Exports that the browser saved. Until someone presses Import, only the list of names at a zip's end is looked at. */
export function waitingExports(store: Store, dirs = exportDirs(store)): Export[] {
  const files = dirs.flatMap((dir) => { try { return readdirSync(dir).filter((n) => /\.zip$/i.test(n)).map((name) => ({ dir, name })); } catch { return []; } });
  const done = new Set(JSON.parse(store.setting("exports", "[]")) as string[]);
  return files.flatMap(({ dir, name }) => {
    try {
      const path = join(dir, name), st = statSync(path), key = `${name}:${st.size}`;
      if (!st.isFile() || !st.size || done.has(key) || Date.now() - st.mtimeMs > 60 * 864e5) return [];
      if (!zips.has(key)) {
        let list: string[] = [];
        try { list = onDisk(path, listZip).map((f) => f.name); } catch { /* broken, or something else */ }
        const has = (re: RegExp) => list.some((n) => re.test(n));
        // ChatGPT's has a list of chats too, but always comes with a page to read them in. Others copied that list, and the name of its user.
        zips.set(key, has(CHATS) ? (has(/(?:^|\/)chat\.html$/) ? "chatgpt" : has(/(?:^|\/)user\.json$/) ? null : "claude") : /takeout/i.test(name) && has(GEMINI_FILE) ? "gemini" : null);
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

const NO_GEMINI = key("has no Gemini chats in it. In Google Takeout, tick “My Activity” and in there only “Gemini Apps”.");
/** Endings that people expect to be read, and that are not. */
const NOT_YET = /\.(?:pdf|docx?|xlsx?|pptx?|rtf|odt|epub|eml|pages|one|org|jsonl)$/i, PAPER = /\.(?:md|markdown|txt|docx|csv|html?|enex)$/i;
const notYet = (name: string) => (/\.pdf$/i.test(name) ? tr("is a PDF, and Mindspeck can't read those yet. Copy the text into a note.") : tr("is a kind of file Mindspeck can't read yet. Save it as .docx, .txt or .md and try again."));
const MOST = 500_000_000;

/** The name a file goes by. A second one with the same name and other words is another file, and gets a mark of its own. */
function idFor(store: Store, name: string, text: string): string {
  const digest = (t: string) => createHash("sha256").update(clean(t)).digest("hex"), part = pieces(text)[0];
  const all = store.all("SELECT id, source_id s, text FROM entries WHERE source = 'file' AND (source_id = ? OR substr(source_id, 1, ?) = ?) ORDER BY id", name, name.length + 2, `${name}#~`), hash = digest(text), seal = digest(part);
  const body = (t: string) => t.slice(t.indexOf("\n\n") + 2), first = body(part);
  const same = all.find((e) => store.get("SELECT 1 FROM versions WHERE entry_id = ? AND body_hash = ?", e.id, seal)) ?? all.filter((e) => !/#\d+$/.test(e.s)).find((e) => e.text && related(body(e.text), first));
  return same?.s ?? (all.length ? `${name}#~${hash.slice(0, 10)}` : name);
}
function keepPaper(store: Store, h: Haul, name: string, all: Read[], dirs: string[] = []) {
  h.what ||= all.length === 1 ? "a file" : "notes"; h.sources.add("file");
  let empty = 0;
  for (const p of all) {
    if (!p.body.trim()) { empty++; continue; }
    const text = `${p.title}\n\n${p.body}`, id = idFor(store, p.part ? `${name}/${p.part}` : name, text), there = store.get("SELECT folder_id f FROM entries WHERE source = 'file' AND source_id = ?", id);
    let folderId: number | null = there?.f ?? null;
    if (!there && dirs.length) {
      h.known.list ??= store.folders();
      folderId = noteFolder(store, h.known.list, "", dirs, p.title);
      if (folderId && !h.known.list.some((k) => k.id === folderId)) h.known.list = null;
    }
    pieces(text, p.title).forEach((t, i) => {
      const r = store.add({ source: "file", sourceId: i ? `${id}#${i + 1}` : id, kind: "file", speaker: "me", ts: p.ts, text: t, folderId, ...(p.tags.length && { tags: [...new Set([...guessTags(t), ...p.tags])] }) });
      if (r?.fresh) h.fresh.ids.add(r.id);
      if (!r && !store.get("SELECT 1 FROM entries WHERE source = 'file' AND source_id = ?", i ? `${id}#${i + 1}` : id)) { if (!i) h.skipped.push({ name, why: tr("is kept out by a rule of yours.") }); } else tally(h, r);
    });
  }
  if (empty === all.length) throw no(name, tr("is empty."));
}

function* takeOne(store: Store, h: Haul, name: string, bytes: Uint8Array, at: number, dirs: string[] = []): Steps {
  const ext = endOf(name);
  if (bytes.length > MOST && /^\.(?:json|html?|md|markdown|txt|csv|enex)$/.test(ext)) throw no(name, tr("is larger than 500 MB, which is more than Mindspeck can read in one go."));
  if (ext === ".json") {
    let data: any;
    try { data = JSON.parse(decode(bytes).replace(/^\uFEFF/, "")); } catch { throw no(name, tr("is not valid JSON. It may not have finished downloading.")); }
    if (Array.isArray(data?.data_files)) {
      const links = chatLinks(data);
      if (!links.length) throw no(name, tr("is a list of download links from Claude, but none of them holds chats."));
      h.links.push(...links); h.what ||= "links";
      return;
    }
    const list = Array.isArray(data) ? data : [data];
    if (list.some((c) => c?.mapping)) return yield* keepTalks(store, h, name, "chatgpt", "ChatGPT", chatgptTalks(list.filter((c) => c?.mapping)));
    if (list.some((c) => c?.chat_messages)) return yield* keepTalks(store, h, name, "claude", "Claude", claudeTalks(list.filter((c) => c?.chat_messages)));
    if (isTakeout(list)) { const all = fromJson(list); if (all.length) return yield* keepTalks(store, h, name, "gemini", "Gemini", talksOf(all)); }
    const keep = keepNote(name, data);
    if (keep) return keepPaper(store, h, name, [keep]);
    throw no(name, tr("is not a ChatGPT, Claude or Gemini export."));
  }
  if (/^\.html?$/.test(ext)) {
    const page = decode(bytes);
    if (page.includes('<div class="outer-cell')) {
      const lost = { n: 0 }, all = fromHtml(page, lost);
      if (!all.length) throw no(name, tr("has no Gemini chats in it that I can read."));
      yield* keepTalks(store, h, name, "gemini", "Gemini", talksOf(all));
      if (lost.n) { h.undated = true; h.skipped.push({ name, why: count(lost.n, key("has {0} question whose date Mindspeck can't read. Make the export once more and pick JSON instead of HTML."), key("has {0} questions whose date Mindspeck can't read. Make the export once more and pick JSON instead of HTML."), String(lost.n)) }); }
      return;
    }
    if (h.google && GEMINI_FILE.test(name)) throw no(name, tr("has no Gemini chats in it that I can read."));
  }
  if (ext === ".txt") {
    const chat = readWhatsApp(h.zip && /(?:^|\/)_chat\.txt$/i.test(name) ? `${h.zip}/_chat.txt`.replace(/^(.*?)(?:\.zip)?\/_chat\.txt$/i, "$1.txt") : name, decode(bytes));
    if (chat) {
      const me = ownName(chat, store.setting("whatsapp") || ""), months = new Map<string, Talk>();
      if (me && me !== store.setting("whatsapp")) store.setSetting("whatsapp", me);
      const own = `${chat.with}:`, there = new Map(store.all("SELECT e.source_id s, e.text, t.source_id t FROM entries e JOIN threads t ON t.id = e.thread_id WHERE e.source = 'whatsapp' AND substr(e.source_id, 1, ?) = ?", own.length, own).map((e) => [e.s.slice(own.length) as string, e]));
      const names = named(there.size ? chat.said.map((s) => ({ ...s, text: clean(s.text) })) : chat.said, [...there].map(([id, e]) => ({ id, text: e.text })));
      // A chat goes on for years, so each month of it is one conversation.
      for (const [i, s] of chat.said.entries()) {
        const { id, ts } = names[i], d = new Date(ts), was = there.get(id)?.t as string | undefined, key = was?.startsWith(own) ? was : `${own}${d.getFullYear()}-${d.getMonth() + 1}`, [y, m] = key.slice(own.length).split("-");
        if (!months.has(key)) months.set(key, { id: key, title: `${chat.with}, ${new Date(+y, +m - 1).toLocaleDateString("en", { month: "long", year: "numeric" })}`, messages: [] });
        months.get(key)!.messages.push({ id: `${own}${id}`, ts, text: s.text, ...(s.by === me ? { speaker: "me" } : { speaker: "other", by: s.by }) });
      }
      // One person or group is a project of its own. Newer months go where the person has put the older ones.
      const before = store.all("SELECT source_id s, folder_id f FROM threads WHERE source = 'whatsapp' AND substr(source_id, 1, ?) = ? ORDER BY id", chat.with.length + 1, `${chat.with}:`);
      const into = before.length ? before.at(-1)!.f as number | null : noteFolder(store, h.known.list ??= store.folders(), "", [chat.with], chat.with);
      h.known.list = null;
      if (into) for (const key of months.keys()) if (!before.some((b) => b.s === key)) store.fileThread(store.thread("whatsapp", key), into);
      return yield* keepTalks(store, h, name, "whatsapp", "WhatsApp", [...months.values()]);
    }
  }
  const all = readPaper(name, bytes, at);
  if (!all) throw no(name, NOT_YET.test(name) ? notYet(name) : tr("is not something Mindspeck can read. Try .zip, .json, .md, .txt, .docx, .html or .csv."));
  keepPaper(store, h, name, all, dirs);
}

function* takeZip(store: Store, h: Haul, name: string, src: Source, at: number, inner = false): Steps {
  let list: Packed[];
  try { list = listZip(src).filter((f) => !f.name.endsWith("/") && !f.name.split("/").some((p) => SKIP.test(p))); } catch (e) { throw no(name, (e as Error).message); }
  const parts = (n: string) => n.split("/"), is = (re: RegExp) => list.filter((f) => re.test(f.name));
  const takeout = /takeout/i.test(name) || list.some((f) => /^takeout\//i.test(f.name)), chats = is(CHATS);
  // A person's own notes may be about Gemini too.
  const gemini = takeout || !is(/\.(?:md|markdown|txt)$/i).length ? is(GEMINI_FILE) : [], packed = inner ? [] : is(/\.zip$/i);
  h.google = !!gemini.length;
  h.zip = name;
  // An export of chats has other files beside them, which are not the person's notes.
  const files = chats.length ? chats : gemini.length || takeout ? [...gemini, ...is(KEEP_FILE)] : is(PAPER).filter((f) => !/\.csv$/i.test(f.name) || !list.some((x) => x.name === f.name.replace(/\.csv$/i, "_all.csv")));
  if (!files.length && takeout && !packed.length) throw no(name, tr(NO_GEMINI));
  if (!files.length && !packed.length) throw no(name, tr("has no chats or notes in it that I can read."));
  if (files.some((f) => f.locked)) throw no(name, tr("has a password. Unpack it first and bring in what is inside."));
  // One directory around everything says nothing about a note.
  let top = 0;
  const shared = (left: number) => files.every((f) => parts(f.name).length > top + left && parts(f.name)[top] === parts(files[0].name)[top]);
  if (files.length > 1) while (shared(1)) top++;
  if (!chats.length && !takeout) for (const f of list) if (NOT_YET.test(f.name) && !PAPER.test(f.name)) h.skipped.push({ name: parts(f.name).at(-1)!, why: notYet(f.name) });
  for (const [i, f] of files.entries()) {
    if (i && i % 50 === 0) yield { done: i, total: files.length };
    try {
      if (f.size > MOST) throw no(f.name, tr("is larger than 500 MB, which is more than Mindspeck can read in one go."));
      let bytes: Uint8Array;
      try { bytes = f.open(); } catch (e) { throw no(f.name, (e as Error).message); }
      yield* takeOne(store, h, f.name, bytes, chats.length || gemini.includes(f) ? at : f.at ?? at, chats.length || takeout ? [] : parts(f.name).slice(top, -1));
    } catch (e) {
      const bin = KEEP_FILE.test(f.name) && !gemini.includes(f);
      // Google puts lists of labels and what was thrown away there too.
      if ((e as { undated?: boolean }).undated && !bin) h.undated = true;
      if (!bin) h.skipped.push({ name: parts(f.name).at(-1)!, why: whyOf(e) });
    }
  }
  for (const f of packed) {
    try {
      if (f.size > MOST) throw no(f.name, tr("is larger than 500 MB. Unpack it and bring in what is inside."));
      yield* takeZip(store, h, f.name, inMemory(f.open()), f.at ?? at, true);
    } catch (e) { h.skipped.push({ name: parts(f.name).at(-1)!, why: whyOf(e) }); }
  }
  const only = h.skipped.filter((s) => s.why !== tr("is empty."));
  if (!h.kept && !h.changed && !h.same && !h.links.length && h.skipped.length) {
    if (gemini.length && !h.undated) throw no(name, tr(NO_GEMINI));
    if (files.length + packed.length === 1) throw no(name, only.length ? tr("could not be read. {0}", `${h.skipped[0].name} ${h.skipped[0].why}`) : tr("holds only an empty file."));
  }
}

/** Takes an export or a file of any kind it knows, step by step. */
function* taking(store: Store, name: string, src: Source, at: number): Steps<Came> {
  const h: Haul = { kept: 0, changed: 0, same: 0, what: "", links: [], skipped: [], sources: new Set(), fresh: { threads: new Set(), ids: new Set() }, known: { list: null } }, from = afterLast(store);
  const back = putBack(store, name, src.size), steps = endOf(name) === ".zip" ? takeZip(store, h, name, src, at) : takeOne(store, h, name, src.read(0, src.size), at);
  const note = (half?: true) => { if (h.kept) noteImport(store, { from, to: Date.now(), name, size: src.size, n: h.kept, sources: [...h.sources], ...(half && { half }) }); };
  // Mindspeck may be closed in between, and then what came in so far can be taken out as well.
  for (let s = steps.next(); !s.done; s = steps.next()) { note(true); yield s.value; }
  fileNew(store, h.fresh.threads, h.fresh.ids);
  note();
  return {
    kept: h.kept, what: h.what, ...(back && { back }), ...(h.links.length && { links: h.links }), ...(h.changed && { changed: h.changed }), ...(h.skipped.length && { skipped: h.skipped }), ...(!(h.kept + h.changed + h.same + h.links.length + h.skipped.length) && { empty: true }),
  };
}
/** All at once. A phone and the computer it is connected to both do this with the same file, and must come to the same. */
export function takeFile(store: Store, name: string, bytes: Uint8Array, ts = Date.now()): Came {
  return store.tx(() => { const g = taking(store, name, inMemory(bytes), ts); for (;;) { const r = g.next(); if (r.done) return r.value; } });
}
type Tell = (p: { done: number; total: number }) => void;
async function slowly(store: Store, name: string, src: Source, ts: number, tell: Tell): Promise<Came> {
  const g = taking(store, name, src, ts);
  for (;;) {
    let r: IteratorResult<{ done: number; total: number }, Came>;
    try { r = store.tx(() => g.next()); } catch (e) { halfImports(store, { name, size: src.size }); throw e; }
    if (r.done) return r.value;
    tell(r.value);
    await new Promise((ok) => setTimeout(ok, 5));
  }
}
/** The same in pieces, so that the window and the assistants get their answers in between. */
export const takeSlowly = (store: Store, name: string, from: Uint8Array | string, ts: number, tell: Tell = () => {}) =>
  typeof from === "string" ? onDisk(from, (src) => slowly(store, name, src, ts, tell)) : slowly(store, name, inMemory(from), ts, tell);

// ---- what was brought in ----

export interface Import { from: number; to: number; name: string; size: number; n: number; sources: string[]; /** It is still going on, or it was stopped. */ half?: boolean }
export const imports = (store: Store): Import[] => JSON.parse(store.setting("imports") || "[]");
const noteImport = (store: Store, i: Import) => store.setSetting("imports", JSON.stringify([...imports(store).filter((x) => !(x.half && x.from === i.from && x.name === i.name)), i].slice(-10)));
/** Puts what stopped halfway on the list as it is, when Mindspeck starts again or when that one file broke off. */
export function halfImports(store: Store, file?: { name: string; size: number }): Import[] {
  const all = imports(store), left = all.filter((i) => i.half && (!file || (i.name === file.name && i.size === file.size)));
  for (const i of left) delete i.half;
  if (left.length) store.setSetting("imports", JSON.stringify(all));
  return left;
}
/** Two small files can be done within one millisecond, and what they brought in is told apart by its time. */
function afterLast(store: Store) {
  const last = Math.max(0, ...imports(store).map((i) => i.to)), end = performance.now() + 5;
  while (Date.now() === last && performance.now() < end);
  return Date.now();
}
// Looked up again by these words, also on other devices, so they stay English. `Store.changes` says them in the language that was picked.
const outAs = (i: Import) => `Took out ${i.name}, ${i.n} ${i.n === 1 ? "entry" : "entries"}`;
const takenOut = (store: Store, i: Import) => store.get("SELECT id FROM changes WHERE undone = 0 AND summary = ? AND at >= ? ORDER BY id DESC LIMIT 1", outAs(i), i.to)?.id as number | undefined;
/** The last files that brought something in, newest first. */
export const lastImports = (store: Store) => imports(store).filter((i) => !i.half).map((i) => ({ at: i.to, name: i.name, size: i.size, n: i.n, out: !!takenOut(store, i) })).reverse();
/** Hides everything one file brought in. The record itself drops nothing, so it can come back. */
export function takeOut(store: Store, { at, name, size, back }: { at: number; name: string; size: number; back?: boolean }) {
  // Another device brought the same file in at a moment of its own.
  const i = imports(store).find((x) => x.to === at && x.name === name) ?? imports(store).findLast((x) => x.name === name && x.size === size);
  if (!i) throw new Error(tr("That import is no longer in the list."));
  const out = takenOut(store, i);
  if (back) { if (out) store.undoLast(out); return; }
  if (out) return;
  store.change("You", outAs(i), () => {
    const came = store.all(`SELECT id, thread_id t FROM entries WHERE added BETWEEN ? AND ? AND source IN (${i.sources.map(() => "?").join(", ")}) AND (source_id IS NULL OR source_id NOT LIKE 'live:%') AND private = 0`, i.from, i.to, ...i.sources);
    // A chat that came in whole is marked as not yours. Of one that was here before, only what this file added is hidden.
    const whole = new Set([...new Set(came.map((e) => e.t).filter(Boolean))].filter((t) => !store.get("SELECT 1 FROM entries WHERE thread_id = ? AND NOT (added BETWEEN ? AND ?)", t, i.from, i.to)));
    for (const t of whole) if (store.threadRow(t)!.mine) store.setMine(t, false);
    for (const e of came) if (!whole.has(e.t)) store.setPrivate(e.id, true);
  });
}
/** Somebody who brings the same file in again wants it back. */
function putBack(store: Store, name: string, size: number): number {
  let n = 0;
  for (const i of imports(store)) if (i.name === name && i.size === size) { const out = takenOut(store, i); if (out) { store.undoLast(out); n += i.n; } }
  return n;
}
/** What another device brought in, on the list here as well. */
export const alsoImports = (store: Store, more: Import[]) => store.setSetting("imports", JSON.stringify([...imports(store), ...more.filter((m) => !m.half && !imports(store).some((i) => i.to === m.to && i.name === m.name))].sort((a, b) => a.to - b.to || (a.name < b.name ? -1 : 1)).slice(-10)));
