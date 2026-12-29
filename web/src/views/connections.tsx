import { useEffect, useState } from "react";
import { api, clock, count, day, detect, fail, num, open, set, toast, useApp } from "../store.ts";
import { SignIn } from "../chat.tsx";
import { Switch } from "../ui.tsx";
import { PHONE } from "../device.ts";
import { Devices } from "../devices.tsx";
import { OneFile } from "../one-file.tsx";
import { Copies } from "../copies.tsx";
import { usePaste } from "../intro.tsx";
import { AutoSave } from "./auto-save.tsx";

interface Req { id: number; at: number; agent: string; tool: string; detail: string; entries: number }
const DID: Record<string, string> = { look_around: "looked around", search: "searched", first_mention: "looked for a first mention", read_entry: "read an entry", timeline: "read a stretch of time", organise: "organised your chats", read_note: "read a note", stale_notes: "checked the notes", unsorted: "read unsorted entries", show: "lit entries", table: "made a table", open_view: "opened a view", save_chat: "saved a chat", remember: "kept something", correct_entry: "corrected an entry", write_note: "wrote a note", review_note: "reviewed a note", where_was_i: "looked where you were", loose_ends: "looked at your loose ends", loose_end: "changed a loose end" };
/** What was done, in the words the window showed for it. Lines from before that was kept have only the name of it. */
const did = (r: Req) => {
  if (r.detail.startsWith("refused")) return "was refused, because reading is off";
  if (r.detail === "failed") return "asked for something that didn't work";
  const own = r.detail.match(/^\{"did":("(?:[^"\\]|\\.)*")/);
  if (own) return low(JSON.parse(own[1]));
  return <>{DID[r.tool] ?? r.tool.replaceAll("_", " ")} <i>{said(r.detail)}</i></>;
};
const low = (s: string) => s && s[0].toLowerCase() + s.slice(1);
const said = (d: string) => { try { return Object.values(JSON.parse(d)).filter((v) => typeof v === "string").join(", ").slice(0, 90); } catch { return d; } };

export function Connections() {
  const s = useApp((a) => a.server)!;
  const found = useApp((a) => a.found);
  const asked = useApp((a) => a.asked);
  const [log, setLog] = useState<Req[] | null>(null);
  const [seal, setSeal] = useState<{ ok: boolean; seals: number; head: string; brokenAt?: number; what?: "history" | "words" | "gone" } | null>(null);
  const [linking, setLinking] = useState(false);
  useEffect(() => { void detect(); api("requests").then(setLog).catch(() => setLog([])); }, [s]);
  const read = (on: boolean) => { set({ asked: "" }); api("setting", { key: "reading", value: on ? "on" : "off" }).catch(fail); };
  const link = (on: boolean) => { setLinking(true); api(on ? "link" : "unlink", {}).then(() => { toast(on ? "Connected. Start a new Claude Code session to use it." : "Disconnected"); void detect(); }).catch(fail).finally(() => setLinking(false)); };
  const google = (app: "antigravity" | "gemini-cli", on: boolean) => { setLinking(true); api("google/link", { app, on }).then(() => { toast(on ? `Connected. Start ${app === "antigravity" ? "Antigravity" : "Gemini CLI"} again to use it.` : "Disconnected"); void detect(); }).catch(fail).finally(() => setLinking(false)); };
  const g = found?.google, config = usePaste();
  const copy = (t: string, what: string) => navigator.clipboard.writeText(t).then(() => toast(`${what} copied`), () => toast("It could not be copied. Click in the window once and try again."));
  return (
    <section className="view">
      <div className="page">
        <header className="page-head"><div><h1>{PHONE ? "Devices" : "Connections"}</h1><p>{PHONE ? "Everything is on this phone and works without a connection. Changes go across when both are on the same Wi-Fi." : "Your other devices, and the assistants that may use your record."}</p></div></header>

        {!PHONE && <h2>Your devices</h2>}
        <Devices />

        <h2>Your whole record in one file</h2>
        <OneFile />

        {!PHONE && <><h2>Copies</h2>
        <Copies />

        <h2>Saved by itself</h2>
        <AutoSave />

        <h2>What assistants may do</h2>
        {asked && !s.reading && <div className="callout"><p><b>{asked}</b> asked to read your record. Reading is off, so it got nothing.</p><button className="solid" onClick={() => read(true)}>Allow reading</button></div>}
        <ul className="sources-list">
          <li><div><b>Let assistants read my record</b><p>What an assistant reads goes to the company that runs it. While this is off they can only add to the record. Private entries are never given out.</p></div><Switch on={s.reading} label="Let assistants read my record" onChange={read} /></li>
        </ul>

        <h2>Assistants</h2>
        <ul className="sources-list">
          {found?.claude && <li><div><b>Claude in this window</b><p>{s.claude.in ? `Signed in${s.claude.plan && ` on Claude ${s.claude.plan}`}. Pick it at the bottom of the chat.` : "Answers in the chat, on your own plan."}</p></div>{!s.claude.in && <SignIn />}</li>}
          {g?.agy && <li><div><b>Gemini in this window</b><p>{s.gemini.in ? "Signed in to Google. Pick it at the bottom of the chat." : "Answers in the chat, on your own Google account."}</p></div>{!s.gemini.in && <SignIn who="gemini" />}</li>}
          <li>
            <div><b>Claude Code</b><p>{!found ? "Looking" : !found.claude ? "Not installed on this computer." : found.claudeLinked ? "Can look things up here, in every project." : "Lets Claude Code look things up here, and saves its chats. It adds Mindspeck to your Claude Code settings."}</p></div>
            {found?.claude && <button className={found.claudeLinked ? "line" : "solid"} disabled={linking} onClick={() => link(!found.claudeLinked)}>{linking ? "One moment" : found.claudeLinked ? "Disconnect" : "Connect"}</button>}
          </li>
          <li>
            <div><b>Antigravity</b><p>{!g ? "Looking" : !g.antigravity ? "Google's app for Gemini. Not installed on this computer." : g.antigravityLinked ? "Can look things up here, and saves its chats." : "Lets Antigravity look things up here, and saves its chats. It adds Mindspeck to your Antigravity settings."}</p></div>
            {g?.antigravity && <button className={g.antigravityLinked ? "line" : "solid"} disabled={linking} onClick={() => google("antigravity", !g.antigravityLinked)}>{g.antigravityLinked ? "Disconnect" : "Connect"}</button>}
          </li>
          {g?.geminiCli && <li>
            <div><b>Gemini CLI</b><p>{g.geminiCliLinked ? "Can look things up here, and its chats are saved." : "Lets Gemini CLI look things up here, and saves its chats."}</p></div>
            <button className={g.geminiCliLinked ? "line" : "solid"} disabled={linking} onClick={() => google("gemini-cli", !g.geminiCliLinked)}>{g.geminiCliLinked ? "Disconnect" : "Connect"}</button>
          </li>}
          <li><div><b>Cursor, Windsurf and others</b><p>Copy the settings, then paste them in your assistant. In Cursor: Settings, then MCP. In Windsurf: Settings, then Cascade, then MCP servers. It is asked to save its chats here too.</p></div><button className="line" disabled={!config} onClick={() => copy(config!, "Settings")}>Copy settings</button></li>
          <li><div><b>Codex</b><p>Copy the command, open a terminal, paste it there and press Enter.</p></div><button className="line" disabled={!found} onClick={() => copy(`codex mcp add mindspeck ${Object.entries(found!.mcp.env ?? {}).map(([k, v]) => `--env ${k}=${v} `).join("")}-- "${found!.mcp.command}" "${found!.mcp.args[0]}"`, "Command")}>Copy command</button></li>
        </ul>

        <h2>What they did</h2>
        {log && !log.length && <p className="soft">No assistant has asked for anything yet.</p>}
        {!!log?.length && <ul className="log">{log.slice(0, 14).map((r) => <li key={r.id}><time>{day(r.at, false)}, {clock(r.at)}</time><span><b>{r.agent}:</b> {did(r)}</span><em>{r.entries ? count(r.entries) : ""}</em></li>)}</ul>}</>}

        {s.rules.length > 0 && <><h2>Kept out of the record</h2><ul className="sources-list">{s.rules.map((r) => <li key={r.id}><div><b>{r.kind === "word" ? `Anything containing “${r.value}”` : r.value}</b></div><button className="line" onClick={() => api("rule/drop", { id: r.id }).catch(fail)}>Allow again</button></li>)}</ul></>}

        <h2>Changes</h2>
        {!s.changes.length ? <p className="soft">Nothing has been changed yet.</p> : (
          <ul className="log">{s.changes.slice(0, 12).map((c) => <li key={c.id} className={c.undone ? "off" : ""}><time>{day(c.at, false)}, {clock(c.at)}</time><span><b>{c.actor}:</b> {low(c.summary)}</span>{c.undone ? <em>Taken back</em> : <button className="quiet" onClick={() => api("undo", { id: c.id, record: s.record }).catch(fail)}>Undo</button>}</li>)}</ul>
        )}

        <h2>Seals</h2>
        <ul className="sources-list"><li><div><b>Check that nothing was altered</b><p>{seal ? seal.ok ? !s.ownCount ? "There is nothing to check yet." : `Nothing was altered. All ${count(s.ownCount)} fit.` : `${{ words: "An entry was changed outside Mindspeck. Its history still has what it said before.", history: "The history of an entry was changed outside Mindspeck.", gone: "An entry was taken out of your record outside Mindspeck." }[seal.what ?? "history"]}${PHONE ? "" : " You can go back to an earlier day under Copies."}` : "Each entry is sealed to the one before it when it comes in, so a quiet edit to the file would show."}</p></div>{!!seal?.brokenAt && seal.what !== "gone" && <button className="line" onClick={() => open(seal.brokenAt)}>Open it</button>}<button className="line" onClick={() => api("verify").then(setSeal).catch(fail)}>Check</button></li></ul>
        {found?.home && <p className="soft small">Your record is one file: {found.home.replaceAll("/", "\\")}\record.db</p>}
      </div>
    </section>
  );
}
