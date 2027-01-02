import { type ReactNode, useState } from "react";
import { HERE, PHONE } from "../device.ts";
import { SignIn } from "../chat.tsx";
import { SERVICES, keyOf } from "../../../shared/keyed.ts";
import { api, count, day, fail, get, go, num, toast, useApp } from "../store.ts";
import { type Waiting, Step, importAll, useWaiting } from "./steps.tsx";
import { tr } from "../../../shared/lang.ts";

/** Bringing in what was said to Claude, one step at a time. */
export function ClaudeChats({ choose, reading, over, title = tr("Bring in your Claude chats") }: { choose: () => void; reading: string; over: boolean; title?: string }) {
  const job = useApp((a) => !!a.server!.sorting);
  const { w, look } = useWaiting(reading), [busy, setBusy] = useState(false), [opened, setOpened] = useState(false), [got, setGot] = useState(false);
  const files = (w?.exports ?? []).filter((f) => f.from === "claude"), links = w?.links ?? [];
  const take = async () => { setBusy(true); await importAll(files); await look(); setBusy(false); };
  const came = !!w?.claude, past = came || files.length + links.length > 0;
  const at = files.length ? 5 : reading ? links.length ? 5 : 3 : links.length ? got ? 5 : 4 : came ? 0 : opened ? 2 : 1;
  const drop = (what: string) => <button className={`drop ${over ? "over" : ""}`} disabled={!!reading} onClick={choose}><b>{reading ? tr("Reading {0}", reading) : what}</b></button>;
  const step = (n: number, done: boolean, title: string, text: ReactNode, right?: ReactNode, below?: ReactNode) => <Step key={n} {...{ n, at, done, title, text, right, below }} />;
  return (
    <>
      <h2>{title}</h2>
      <ol className="steps">
        {step(1, past, tr("Ask Claude for your chats"), tr("Open Claude's privacy settings and press “Export data”."),
          <a className={`btn ${at === 1 ? "solid" : "line"}`} href="https://claude.ai/settings/data-privacy-controls" target="_blank" rel="noreferrer" onClick={() => setOpened(true)}>{tr("Open Claude's settings")}</a>)}
        {step(2, past, tr("Open the email from Claude"), tr("It can take a while to arrive. Download the file from its link within 24 hours, while signed in to Claude."))}
        {step(3, past, tr("Drop that file here"), tr("It may be a small .json file: a list of links, not your chats yet. If you got a .zip, that works here too."), null,
          !links.length && !files.length && drop(tr("Drop the file here, or choose it")))}
        {step(4, came || files.length > 0 || got, tr("Download your chats"), links.length ? tr("Mindspeck found the right link in the list. It may work only once, so let the download finish. Leave the file zipped.") : tr("Mindspeck picks the right link out of the list and puts it here."),
          links.length > 0 && <span className="parts">{links.map((l) => <a key={l.url} className={`btn ${at === 4 ? "solid" : "line"}`} href={l.url} target="_blank" rel="noreferrer" onClick={() => setGot(true)}>{links.length > 1 ? l.name : tr("Download chats")}</a>)}</span>)}
        {step(5, came && !files.length && !links.length, tr("Import your chats"), files.length ? tr("Found {0}.", files.map((f) => `${f.name}, ${day(f.at, false)}`).join(` ${tr("and")} `)) : at === 5 ? tr("Looking in your downloads. It shows up here by itself when the download is done.") : tr("Mindspeck finds the download by itself."),
          files.length > 0 && <button className="solid" disabled={busy || job} onClick={() => void take()}>{busy ? tr("Importing") : tr("Import")}</button>,
          links.length > 0 && !files.length && at === 5 && drop(tr("Not showing up? Drop it here")))}
      </ol>
    </>
  );
}

/** Giving everything that came in a project, whoever it came from. */
export function InOrder({ again }: { again: string }) {
  const s = useApp((a) => a.server)!, { w, look } = useWaiting(again), [busy, setBusy] = useState(false);
  const loose = s.ownCount - s.folders.reduce((n, f) => n + f.count, 0), job = s.sorting, some = !!w && w.chats + w.projects > 0;
  // A key that answers in the chat does this too. Otherwise Claude does it, on its plan.
  const own = keyOf(s.engine), by = job?.by ?? (own ? SERVICES[own].name : "Claude");
  if (s.record !== "mine" || !s.ownCount) return null;
  const act = async (f: () => Promise<unknown>) => { setBusy(true); try { await f(); } catch (e) { fail(e); } setBusy(false); await look(); };
  const sort = () => act(async () => { const r = await api<{ text: string }>("act", { name: "tidy_folders", args: {}, stay: true }); toast(r.text); });
  const organise = () => act(async () => {
    const r = await api<{ start: number | null }>("arrange", {});
    if (r.start && get().view.screen === "bring-in") go({ screen: "notes", note: r.start, filter: {} });
  });
  const plan = (w: Waiting) => [w.chats && tr("sorts {0} into projects", count(w.chats, tr("chat"), tr("chats"))), w.projects && !w.chats ? tr("writes linked notes for {0}", count(w.projects, tr("project"), tr("projects"))) : tr("writes linked notes for every project")].filter(Boolean).join(tr(", then ¦joins two things Claude does, keep the spaces"));
  return (
    <>
      <h2>{tr("Put them in order")}</h2>
      <p className="soft in-order" role="status">{loose > 0 ? loose === 1 ? tr("1 entry has no project yet.") : tr("{0} entries have no project yet.", num(loose)) : tr("Every entry has a project.")}</p>
      <ul className="sources-list">
        <li><div><b>{tr("By their words, on this {0}", HERE)}</b><p>{tr("Quick and rough. Entries join the project they sound like, and a subject that several chats share becomes a project. Nothing is sent anywhere. You can undo it.")}</p></div>
          <button className="line" disabled={busy || !!job || loose <= 0} onClick={() => void sort()}>{tr("Sort")}</button></li>
        {!PHONE && <li><div><b>{tr("By {0}", by)}</b><p>{job ? job.stage === "folders" ? tr("{0} is reading the titles and choosing projects.", by)
            : job.stage === "chats" ? tr("{0} has sorted {1} of {2} chats.", by, num(job.done), num(job.total))
            : tr("{0} has written the notes for {1} of {2}.", by, num(job.done), count(job.total, tr("project"), tr("projects")))
          : some ? own ? tr("{0} {1}. About {2} words of your chats are sent to {3} for it, those from other assistants too, and your key pays for it. It stops at your limit. Private entries are never sent. You can undo it.", by, plan(w), num(w.words), SERVICES[own].company) : tr("Claude {0}. About {1} words of your chats are sent to Anthropic for it, those from other assistants too, and it uses your Claude plan. Private entries are never sent. You can undo it.", plan(w), num(w.words))
          : loose > 0 ? tr("It only sorts chats, and none are waiting. Give the rest a project yourself, or sort them by their words.") : tr("Nothing is waiting. It sorts chats into projects and writes linked notes about them.")}</p>
          {job && <div className="bar" role="progressbar" aria-label={tr("Organising")} aria-valuenow={job.done} aria-valuemax={job.total}><i style={{ width: `${(job.done / Math.max(1, job.total)) * 100}%` }} /></div>}</div>
          {job ? <button className="line" onClick={() => void api("arrange/stop", {}).catch(fail)}>{tr("Stop")}</button>
            : some && (s.claude.in || own ? <button className="line" disabled={busy} onClick={() => void organise()}>{tr("Send and organise")}</button> : <SignIn />)}</li>}
      </ul>
    </>
  );
}
