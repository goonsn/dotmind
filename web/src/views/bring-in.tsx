import { type ReactNode, useEffect, useState } from "react";
import { api, count, day, detect, fail, importVault, set, toast, useApp } from "../store.ts";
import { Select, Switch } from "../ui.tsx";
import { HERE, PHONE } from "../device.ts";
import { OneFile } from "../one-file.tsx";
import { AutoSave } from "./auto-save.tsx";
import { ClaudeChats, InOrder } from "./claude-chats.tsx";
import { useFiles } from "./files.tsx";
import { Export } from "./steps.tsx";

const nameOf = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;

/** Steps for something not everyone needs, opened with a press. */
function Fold({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <>
    <h2 className="steps-more"><button aria-expanded={open} onClick={() => setOpen(!open)}>{title}<svg width="10" height="7" viewBox="0 0 10 7" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg></button></h2>
    {open && children}
  </>;
}

interface Import { at: number; name: string; size: number; n: number; out: boolean }
/** The last files that were brought in, each of which can be taken out again. */
function Imports({ again }: { again: string }) {
  const s = useApp((a) => a.server)!, [all, setAll] = useState<Import[]>([]), [busy, setBusy] = useState(false);
  useEffect(() => { void api<Import[]>("imports").then(setAll).catch(() => {}); }, [s.ownCount, s.changes[0]?.id, busy, again]);
  const act = async (i: Import) => {
    setBusy(true);
    try { await api("import/out", { at: i.at, name: i.name, size: i.size, back: i.out }); toast(i.out ? `${i.name} is back.` : `${i.name} was taken out.`); } catch (e) { fail(e); }
    setBusy(false);
  };
  return !all.length ? null : (
    <Fold title="What came in from files">
      <ul className="sources-list">
        {all.map((i) => <li key={`${i.at}${i.name}`}><div><b>{i.name}</b><p>{i.out ? `Taken out. Its ${count(i.n)} can be put back.` : `${count(i.n)}, ${day(i.at)}.`}</p></div>
          <button className="line" disabled={busy} aria-label={`${i.out ? "Put back" : "Take out"} ${i.name}`} onClick={() => void act(i)}>{i.out ? "Put back" : "Take out"}</button></li>)}
      </ul>
    </Fold>
  );
}

/** A vault or folder that is followed, and what is the matter with it. */
function Followed({ f }: { f: { path: string; whose: string; gone?: boolean; blind?: string[]; missing?: number } }) {
  const name = nameOf(f.path), tell = (body: object) => api("follow", { path: f.path, ...body });
  const settle = (missing: "keep" | "hide") => tell({ missing }).then(() => toast(missing === "hide" ? "They are hidden. Undo brings them back." : "They stay in your record.")).catch(fail);
  const again = () => window.desktop!.pickFolder().then(async (p) => { if (p) { await api("follow", { path: p, was: f.path }); toast(`Following ${nameOf(p)}`); } }).catch(fail);
  return (
    <li>
      <div><b>{name}</b>
        <p>{f.gone ? "This folder isn't there any more, or its drive isn't connected. What came in stays." : "Imported, and followed as you edit it."} {f.path}</p>
        {!!f.blind?.length && <p className="amiss">{f.blind.length === 1 ? `${f.blind[0]} could not be read.` : `${f.blind.length} places in it could not be read: ${f.blind.slice(0, 3).join(", ")}${f.blind.length > 3 ? " and more" : ""}.`}</p>}
        {!!f.missing && <p className="amiss">{count(f.missing, "note is", "notes are")} no longer in this folder, but still in your record. <button className="link" onClick={() => void settle("keep")}>Keep {f.missing === 1 ? "it" : "them"}</button> <button className="link" onClick={() => void settle("hide")}>Hide {f.missing === 1 ? "it" : "them"}</button></p>}
      </div>
      <span className="row">
        {f.gone ? window.desktop && <button className="line" onClick={() => void again()}>Choose again</button>
          : <Select value={f.whose} aria-label={`Who wrote ${name}`} onPick={(v) => void importVault(f.path, v)}><option value="me">Written by me</option><option value="ai">Written by an AI</option></Select>}
        <button className="line" onClick={() => tell({ drop: true }).then(() => toast("Stopped following. What came in stays.")).catch(fail)}>Stop</button>
      </span>
    </li>
  );
}

export function BringIn() {
  const s = useApp((a) => a.server)!;
  const found = useApp((a) => a.found);
  const { reading: busy, over, pack, setPack, choose, input } = useFiles();
  const [path, setPath] = useState("");
  useEffect(() => { void detect(); }, []);
  const vaults = (found?.vaults ?? []).filter((v) => !s.follow.some((f) => f.path.toLowerCase() === v.path.toLowerCase()));
  return (
    <section className="view">
      <div className="page">
        <header className="page-head"><div><h1>Add</h1><p>Kept on this {HERE}. Text only goes to an AI when you use one. Your own record holds {count(s.ownCount)}.</p></div><button className="line" onClick={() => set({ intro: true })}>Set up step by step</button></header>

        {!PHONE && <><ClaudeChats choose={choose} reading={busy} over={over} />

        <h2>Saved by itself</h2>
        <AutoSave website={false} />

        <h2>Obsidian and other notes</h2>
        <ul className="sources-list">
          {s.follow.map((f) => <Followed key={f.path} f={f} />)}
          {vaults.map((v) => (
            <li key={v.path}><div><b>{nameOf(v.path)}</b><p>{v.notes ? `Obsidian vault with ${count(v.notes, "note", "notes")}. ${v.path}` : `Empty Obsidian vault. ${v.path}`}</p></div><button className={v.notes ? "solid" : "line"} onClick={() => void importVault(v.path)}>Import</button></li>
          ))}
          <li>
            {window.desktop ? (
              <><div><b>Another vault or folder</b><p>Any folder of .md or .txt files.</p></div><button className="line" onClick={() => void window.desktop!.pickFolder().then((p) => { if (p) void importVault(p); })}>Choose a folder</button></>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); if (path.trim()) void importVault(path).then(() => setPath("")); }}>
                <input value={path} placeholder="Path of another vault or folder of notes" aria-label="Folder path" onChange={(e) => setPath(e.target.value)} />
                <button className="line" disabled={!path.trim()}>Import</button>
              </form>
            )}
          </li>
        </ul></>}

        <Fold title="Bring in your ChatGPT chats"><Export from="chatgpt" choose={choose} reading={busy} over={over} /></Fold>
        <Fold title="Bring in your Gemini chats"><Export from="gemini" choose={choose} reading={busy} over={over} /></Fold>

        <InOrder again={busy} />

        <h2>From your other device</h2>
        <OneFile saves={false} given={pack} done={() => setPack(undefined)} />

        <h2>Exports and files</h2>
        <button className={`drop ${over ? "over" : ""}`} onClick={choose} disabled={!!busy}>
          <b>{busy ? `Reading ${busy}` : PHONE ? "Choose files" : "Drop files here, or choose them"}</b>
          <span>An export from Claude, ChatGPT, Gemini, Notion or Google Keep as it arrived (.zip), Evernote (.enex), a WhatsApp chat made with Export chat (.zip or .txt), or any .md, .txt, .docx, .html or .csv file. Bringing the same one in again only adds what is new.</span>
        </button>
        {input}
        <Imports again={busy} />

        <h2>Try it first</h2>
        <ul className="sources-list"><li><div><b>Sample record</b><p>An invented person's year. It is kept apart from yours.</p></div><Switch on={s.record === "sample"} label="Show the sample record" onChange={(v) => api("setting", { key: "sample", value: v ? "on" : "off" }).catch(fail)} /></li></ul>
      </div>
    </section>
  );
}
