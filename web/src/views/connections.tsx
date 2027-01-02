import { useEffect, useState } from "react";
import { api, clock, count, day, detect, fail, num, open, set, toast, useApp } from "../store.ts";
import { SignIn } from "../chat.tsx";
import { Switch } from "../ui.tsx";
import { PHONE } from "../device.ts";
import { Keys } from "../keys.tsx";
import { Devices } from "../devices.tsx";
import { OneFile } from "../one-file.tsx";
import { Copies } from "../copies.tsx";
import { usePaste } from "../intro.tsx";
import { AutoSave } from "./auto-save.tsx";
import { tr } from "../../../shared/lang.ts";

interface Req { id: number; at: number; agent: string; tool: string; detail: string; entries: number }
const DID: Record<string, string> = { look_around: tr("looked around"), search: "searched", first_mention: tr("looked for a first mention"), read_entry: tr("read an entry"), timeline: tr("read a stretch of time"), organise: tr("organised your chats"), read_note: tr("read a note"), stale_notes: tr("checked the notes"), unsorted: tr("read unsorted entries"), show: tr("lit entries"), table: tr("made a table"), open_view: tr("opened a view"), save_chat: tr("saved a chat"), remember: tr("kept something"), correct_entry: tr("corrected an entry"), write_note: tr("wrote a note"), review_note: tr("reviewed a note"), where_was_i: tr("looked where you were"), loose_ends: tr("looked at your loose ends"), loose_end: tr("changed a loose end"), changed_mind: tr("looked for changes of mind") };
/** What was done, in the words the window showed for it. Lines from before that was kept have only the name of it. */
const did = (r: Req) => {
  if (r.detail.startsWith("refused")) return tr("was refused, because reading is off");
  if (r.detail === "failed") return tr("asked for something that didn't work");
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
  const link = (on: boolean) => { setLinking(true); api(on ? "link" : "unlink", {}).then(() => { toast(on ? tr("Connected. Start a new Claude Code session to use it.") : tr("Disconnected")); void detect(); }).catch(fail).finally(() => setLinking(false)); };
  const google = (app: "antigravity" | "gemini-cli", on: boolean) => { setLinking(true); api("google/link", { app, on }).then(() => { toast(on ? tr("Connected. Start {0} again to use it.", app === "antigravity" ? "Antigravity" : "Gemini CLI") : tr("Disconnected")); void detect(); }).catch(fail).finally(() => setLinking(false)); };
  const g = found?.google, config = usePaste();
  const copy = (t: string, what: string) => navigator.clipboard.writeText(t).then(() => toast(tr("{0} copied", what)), () => toast(tr("It could not be copied. Click in the window once and try again.")));
  return (
    <section className="view">
      <div className="page">
        <header className="page-head"><div><h1>{PHONE ? tr("Devices") : tr("Connections")}</h1><p>{PHONE ? tr("Everything is on this phone and works without a connection. Changes go across when both are on the same Wi-Fi.") : tr("Your other devices, and the assistants that may use your record.")}</p></div></header>

        {!PHONE && <h2>{tr("Your devices")}</h2>}
        <Devices />

        <h2>{tr("Your whole record in one file")}</h2>
        <OneFile />

        {!PHONE && <><h2>{tr("Copies")}</h2>
        <Copies />

        <h2>{tr("Saved by itself")}</h2>
        <AutoSave />

        <h2>{tr("What assistants may do")}</h2>
        {asked && !s.reading && <div className="callout"><p><b>{asked}</b>{" "}{tr("asked to read your record. Reading is off, so it got nothing.")}</p><button className="solid" onClick={() => read(true)}>{tr("Allow reading")}</button></div>}
        <ul className="sources-list">
          <li><div><b>{tr("Let assistants read my record")}</b><p>{tr("What an assistant reads goes to the company that runs it. While this is off they can only add to the record. Private entries are never given out.")}</p></div><Switch on={s.reading} label={tr("Let assistants read my record")} onChange={read} /></li>
        </ul>

        <h2>{tr("Assistants")}</h2>
        <ul className="sources-list">
          {found?.claude && <li><div><b>{tr("Claude in this window")}</b><p>{s.claude.in ? tr("Signed in{0}. Pick it at the bottom of the chat.", s.claude.plan && ` ${tr("on Claude {0}", s.claude.plan)}`) : tr("Answers in the chat, on your own plan.")}</p></div>{!s.claude.in && <SignIn />}</li>}
          {g?.agy && <li><div><b>{tr("Gemini in this window")}</b><p>{s.gemini.in ? tr("Signed in to Google. Pick it at the bottom of the chat.") : tr("Answers in the chat, on your own Google account.")}</p></div>{!s.gemini.in && <SignIn who="gemini" />}</li>}
          <li>
            <div><b>{tr("Claude Code")}</b><p>{!found ? tr("Looking") : !found.claude ? tr("Not installed on this computer.") : found.claudeLinked ? tr("Can look things up here, in every project.") : tr("Lets Claude Code look things up here, and saves its chats. It adds Mindspeck to your Claude Code settings.")}</p></div>
            {found?.claude && <button className={found.claudeLinked ? "line" : "solid"} disabled={linking} onClick={() => link(!found.claudeLinked)}>{linking ? tr("One moment") : found.claudeLinked ? tr("Disconnect") : tr("Connect")}</button>}
          </li>
          <li>
            <div><b>{tr("Antigravity")}</b><p>{!g ? tr("Looking") : !g.antigravity ? tr("Google's app for Gemini. Not installed on this computer.") : g.antigravityLinked ? tr("Can look things up here, and saves its chats.") : tr("Lets Antigravity look things up here, and saves its chats. It adds Mindspeck to your Antigravity settings.")}</p></div>
            {g?.antigravity && <button className={g.antigravityLinked ? "line" : "solid"} disabled={linking} onClick={() => google("antigravity", !g.antigravityLinked)}>{g.antigravityLinked ? tr("Disconnect") : tr("Connect")}</button>}
          </li>
          {g?.geminiCli && <li>
            <div><b>{tr("Gemini CLI")}</b><p>{g.geminiCliLinked ? tr("Can look things up here, and its chats are saved.") : tr("Lets Gemini CLI look things up here, and saves its chats.")}</p></div>
            <button className={g.geminiCliLinked ? "line" : "solid"} disabled={linking} onClick={() => google("gemini-cli", !g.geminiCliLinked)}>{g.geminiCliLinked ? tr("Disconnect") : tr("Connect")}</button>
          </li>}
          <li><div><b>{tr("Cursor, Windsurf and others")}</b><p>{tr("Copy the settings, then paste them in your assistant. In Cursor: Settings, then MCP. In Windsurf: Settings, then Cascade, then MCP servers. It is asked to save its chats here too.")}</p></div><button className="line" disabled={!config} onClick={() => copy(config!, tr("Settings"))}>{tr("Copy settings")}</button></li>
          <li><div><b>{tr("Codex")}</b><p>{tr("Copy the command, open a terminal, paste it there and press Enter.")}</p></div><button className="line" disabled={!found} onClick={() => copy(tr("codex mcp add mindspeck {0}-- \"{1}\" \"{2}\"", Object.entries(found!.mcp.env ?? {}).map(([k, v]) => `--env ${k}=${v} `).join(""), found!.mcp.command, found!.mcp.args[0]), tr("Command"))}>{tr("Copy command")}</button></li>
        </ul>

        <Keys />

        <h2>{tr("What they did")}</h2>
        {log && !log.length && <p className="soft">{tr("No assistant has asked for anything yet.")}</p>}
        {!!log?.length && <ul className="log">{log.slice(0, 14).map((r) => <li key={r.id}><time>{day(r.at, false)}, {clock(r.at)}</time><span><b>{r.agent}:</b> {did(r)}</span><em>{r.entries ? count(r.entries) : ""}</em></li>)}</ul>}</>}

        {PHONE && <Keys />}

        {s.rules.length > 0 && <><h2>{tr("Kept out of the record")}</h2><ul className="sources-list">{s.rules.map((r) => <li key={r.id}><div><b>{r.kind === "word" ? tr("Anything containing “{0}”", r.value) : r.value}</b></div><button className="line" onClick={() => api("rule/drop", { id: r.id }).catch(fail)}>{tr("Allow again")}</button></li>)}</ul></>}

        <h2>{tr("Changes")}</h2>
        {!s.changes.length ? <p className="soft">{tr("Nothing has been changed yet.")}</p> : (
          <ul className="log">{s.changes.slice(0, 12).map((c) => <li key={c.id} className={c.undone ? "off" : ""}><time>{day(c.at, false)}, {clock(c.at)}</time><span><b>{c.actor}:</b> {low(c.summary)}</span>{c.undone ? <em>{tr("Taken back")}</em> : <button className="quiet" onClick={() => api("undo", { id: c.id, record: s.record }).catch(fail)}>{tr("Undo")}</button>}</li>)}</ul>
        )}

        <h2>{tr("Seals")}</h2>
        <ul className="sources-list"><li><div><b>{tr("Check that nothing was altered")}</b><p>{seal ? seal.ok ? !s.ownCount ? tr("There is nothing to check yet.") : tr("Nothing was altered. All {0} fit.", count(s.ownCount)) : `${{ words: tr("An entry was changed outside Mindspeck. Its history still has what it said before."), history: tr("The history of an entry was changed outside Mindspeck."), gone: tr("An entry was taken out of your record outside Mindspeck.") }[seal.what ?? "history"]}${PHONE ? "" : ` ${tr("You can go back to an earlier day under Copies.")}`}` : tr("Each entry is sealed to the one before it when it comes in, so a quiet edit to the file would show.")}</p></div>{!!seal?.brokenAt && seal.what !== "gone" && <button className="line" onClick={() => open(seal.brokenAt)}>{tr("Open it")}</button>}<button className="line" onClick={() => api("verify").then(setSeal).catch(fail)}>{tr("Check")}</button></li></ul>
        {found?.home && <p className="soft small">{tr("Your record is one file: {0}\\record.db", found.home.replaceAll("/", "\\"))}</p>}
      </div>
    </section>
  );
}
