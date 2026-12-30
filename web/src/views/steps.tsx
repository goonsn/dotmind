import { type ReactNode, useEffect, useState } from "react";
import { api, day, refresh, useApp } from "../store.ts";
import { PHONE } from "../device.ts";
import { type Came, type Lost, lostOf, tell } from "./files.tsx";
import { tr } from "../../../shared/lang.ts";
import { rich } from "../rich.tsx";

export interface Waiting { exports: { path: string; name: string; at: number; from: "claude" | "chatgpt" | "gemini" }[]; links: { name: string; url: string }[]; chats: number; projects: number; words: number; claude: number; chatgpt: number; gemini: number }

/** What lies ready in Downloads. An export turns up there whenever the browser is done with it. */
export function useWaiting(again: unknown) {
  const s = useApp((a) => a.server)!;
  const [w, setW] = useState<Waiting | null>(null);
  const look = () => (PHONE ? Promise.resolve() : api<Waiting>("waiting").then(setW).catch(() => {}));
  useEffect(() => { void look(); const t = setInterval(look, 5000); return () => clearInterval(t); }, [s.ownCount, s.sorting === null, again]);
  return { w, look };
}
export async function importAll(files: Waiting["exports"]) {
  const came: Came[] = [], lost: Lost[] = [];
  for (const f of files) try { came.push(await api<Came>("export", { path: f.path })); } catch (e) { lost.push(lostOf(f.name, e)); }
  tell(came, lost);
  await refresh();
}

export function Step({ n, at, done, title, text, right, below }: { n: number; at: number; done: boolean; title: string; text: ReactNode; right?: ReactNode; below?: ReactNode }) {
  return (
    <li className={at === n ? "now" : done ? "done" : ""} aria-current={at === n ? "step" : undefined}>
      <span className="n">{done && at !== n ? <svg width="11" height="9" viewBox="0 0 11 9" role="img" aria-label={tr("Done")}><path d="M1 4.5l3 3L10 1" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg> : n}</span>
      <div><b>{title}</b><p>{text}</p>{below}</div>
      {right}
    </li>
  );
}

const HOW = {
  chatgpt: {
    ask: tr("Ask ChatGPT for your chats"), open: tr("Open ChatGPT"), url: "https://chatgpt.com/",
    way: <>{tr("In ChatGPT open Settings, then “Data controls”. Next to “Export data” press “Export”, and confirm.")}</>,
    mail: tr("Open the email from ChatGPT"), wait: tr("It can take a while to arrive. Download the file from its link within 24 hours. Leave it zipped."),
  },
  gemini: {
    ask: tr("Ask Google for your chats"), open: tr("Open Google Takeout"), url: "https://takeout.google.com/",
    way: <>{tr("Google keeps your Gemini chats under “My Activity”, not under “Gemini”.")}<span className="sub"><span>{rich("Press “Deselect all”, then tick <0>My Activity</0>.", [(x) => <b>{x}</b>])}</span><span>{rich("There, press “All activity data included”, “Deselect all”, and tick only <0>Gemini Apps</0>.", [(x) => <b>{x}</b>])}</span><span>{tr("Go to the next step, leave it on .zip, and press “Create export”.")}</span></span>
    </>,
    mail: tr("Open the email from Google"), wait: tr("It comes when the export is ready, which can take minutes or hours. Download the file. Leave it zipped."),
  },
};
/** Bringing in chats from ChatGPT or Gemini, one step at a time. */
export function Export({ from, choose, reading, over }: { from: "chatgpt" | "gemini"; choose: () => void; reading: string; over: boolean }) {
  const { w, look } = useWaiting(reading), [opened, setOpened] = useState(false), [busy, setBusy] = useState(false);
  const h = HOW[from], files = (w?.exports ?? []).filter((f) => f.from === from), came = !!w?.[from], job = useApp((a) => !!a.server!.sorting);
  const at = files.length || reading ? 3 : came ? 0 : opened ? 2 : 1, past = came || files.length > 0;
  const take = async () => { setBusy(true); await importAll(files); await look(); setBusy(false); };
  return (
    <ol className="steps">
      <Step n={1} at={at} done={past || opened} title={h.ask} text={h.way} right={<a className={`btn ${at === 1 ? "solid" : "line"}`} href={h.url} target="_blank" rel="noreferrer" onClick={() => setOpened(true)}>{h.open}</a>} />
      <Step n={2} at={at} done={past} title={h.mail} text={h.wait} />
      <Step n={3} at={at} done={came && !files.length} title={tr("Import your chats")}
        text={files.length ? tr("Found {0}.", files.map((f) => `${f.name}, ${day(f.at, false)}`).join(` ${tr("and")} `)) : came ? tr("Your chats are in. Do this again whenever you like: only what is new comes in.") : PHONE ? tr("Choose the file you downloaded.") : tr("Mindspeck finds the download by itself.")}
        right={files.length > 0 && <button className="solid" disabled={busy || job} onClick={() => void take()}>{busy ? tr("Importing") : tr("Import")}</button>}
        below={<>{from === "gemini" && <p>{tr("Google doesn't say which questions belonged to one chat, so questions asked close together are kept as one.")}</p>}
          {!files.length && !came && <button className={`drop ${over ? "over" : ""}`} disabled={!!reading} onClick={choose}><b>{reading ? tr("Reading {0}", reading) : PHONE ? tr("Choose the file") : tr("Or drop the file here")}</b></button>}</>} />
    </ol>
  );
}
