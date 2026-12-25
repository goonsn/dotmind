import { type ReactNode, useEffect, useState } from "react";
import { SignIn } from "../chat.tsx";
import { api, count, day, fail, get, go, num, refresh, toast, useApp } from "../store.ts";

interface Waiting { exports: { path: string; name: string; at: number }[]; links: { name: string; url: string }[]; chats: number; projects: number; words: number; claude: number }

/** Bringing in what was said to Claude, one step at a time, and having it put in order. */
export function ClaudeChats({ choose, reading, over }: { choose: () => void; reading: string; over: boolean }) {
  const s = useApp((a) => a.server)!;
  const [w, setW] = useState<Waiting | null>(null), [busy, setBusy] = useState(false), [opened, setOpened] = useState(false), [got, setGot] = useState(false);
  const look = () => api<Waiting>("waiting").then(setW).catch(() => {});
  // The export turns up in Downloads whenever the browser is done with it.
  useEffect(() => { void look(); const t = setInterval(look, 5000); return () => clearInterval(t); }, [s.ownCount, s.sorting === null, reading]);
  const organise = async () => {
    try {
      const r = await api<{ start: number | null }>("arrange", {});
      if (r.start && get().view.screen === "bring-in") go({ screen: "notes", note: r.start, filter: {} });
    } catch (e) { fail(e as Error); }
    await look();
  };
  const files = w?.exports ?? [], links = w?.links ?? [], job = s.sorting, own = s.record === "mine", some = !!w && w.chats + w.projects > 0;
  const take = async () => {
    setBusy(true);
    try {
      let kept = 0;
      for (const f of files) kept += (await api<{ kept: number }>("export", { path: f.path })).kept;
      toast(kept ? `${count(kept)} came in` : "Everything in there was already in your record.");
      await refresh();
    } catch (e) { fail(e as Error); }
    await look();
    setBusy(false);
  };
  const came = !!w?.claude, past = came || files.length + links.length > 0;
  const at = files.length ? 5 : reading ? links.length ? 5 : 3 : links.length ? got ? 5 : 4 : came ? some ? 6 : 0 : opened ? 2 : 1;
  const drop = (what: string) => <button className={`drop ${over ? "over" : ""}`} disabled={!!reading} onClick={choose}><b>{reading ? `Reading ${reading}` : what}</b></button>;
  const plan = w && [w.chats && `sorts ${count(w.chats, "chat", "chats")} into folders`, `writes linked notes for ${w.projects && !w.chats ? count(w.projects, "project", "projects") : "every project"}`].filter(Boolean).join(", then ");
  const step = (n: number, done: boolean, title: string, text: ReactNode, right?: ReactNode, below?: ReactNode) => (
    <li className={at === n ? "now" : done ? "done" : ""} aria-current={at === n ? "step" : undefined}>
      <span className="n">{done && at !== n ? <svg width="11" height="9" viewBox="0 0 11 9" role="img" aria-label="Done"><path d="M1 4.5l3 3L10 1" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg> : n}</span>
      <div><b>{title}</b><p>{text}</p>{below}</div>
      {right}
    </li>
  );
  return (
    <>
      <h2>Bring in your Claude chats</h2>
      <ol className="steps">
        {step(1, past, "Ask Claude for your chats", "Open Claude's privacy settings and press “Export data”.",
          <a className={`btn ${at === 1 ? "solid" : "line"}`} href="https://claude.ai/settings/data-privacy-controls" target="_blank" rel="noreferrer" onClick={() => setOpened(true)}>Open Claude's settings</a>)}
        {step(2, past, "Open the email from Claude", "It can take a while to arrive. Download the file from its link within 24 hours, while signed in to Claude.")}
        {step(3, past, "Upload that file here", "It may be a small .json file: a list of links, not your chats yet. If you got a .zip, that works here too.", null,
          !links.length && !files.length && drop("Drop the file here, or choose it"))}
        {step(4, came || files.length > 0 || got, "Download your chats", links.length ? "Dotmind found the right link in the list. It may work only once, so let the download finish. Leave the file zipped." : "Dotmind picks the right link out of the list and puts it here.",
          links.length > 0 && <span className="parts">{links.map((l) => <a key={l.url} className={`btn ${at === 4 ? "solid" : "line"}`} href={l.url} target="_blank" rel="noreferrer" onClick={() => setGot(true)}>{links.length > 1 ? l.name : "Download chats"}</a>)}</span>)}
        {step(5, came && !files.length && !links.length, "Import your chats", files.length ? `Found ${files.map((f) => `${f.name}, ${day(f.at, false)}`).join(" and ")}.` : at === 5 ? "Looking in your downloads. It shows up here by itself when the download is done." : "Dotmind finds the download by itself.",
          files.length > 0 && <button className="solid" disabled={busy || !!job} onClick={() => void take()}>{busy ? "Importing" : "Import"}</button>,
          links.length > 0 && !files.length && at === 5 && drop("Not showing up? Drop it here"))}
        {own && step(6, !!w && !some && s.ownCount > 0 && !job, "Let Claude Opus organise them",
          job ? job.stage === "folders" ? "Opus is reading the titles and choosing folders."
            : job.stage === "chats" ? `Opus has sorted ${num(job.done)} of ${num(job.total)} chats.`
            : `Opus has written the notes for ${num(job.done)} of ${count(job.total, "project", "projects")}.`
          : some ? `Opus ${plan}. It reads about ${num(w.words)} words on your plan, and those go to Anthropic. Private entries never do. You can undo it.`
          : s.ownCount ? "Everything is in order. This comes back when there is more to organise." : "It sorts every chat into folders and writes linked notes, like an Obsidian vault.",
          job ? <button className="line" onClick={() => void api("arrange/stop", {}).catch(fail)}>Stop</button>
            : some && (s.claude.in ? <button className={at === 6 ? "solid" : "line"} disabled={busy} onClick={() => void organise()}>Organise</button> : <SignIn />),
          job && <div className="bar" role="progressbar" aria-label="Organising" aria-valuenow={job.done} aria-valuemax={job.total}><i style={{ width: `${(job.done / Math.max(1, job.total)) * 100}%` }} /></div>)}
      </ol>
    </>
  );
}
