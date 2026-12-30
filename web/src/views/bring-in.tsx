import { type ReactNode, useEffect, useState } from "react";
import { api, count, day, detect, fail, importVault, num, set, toast, useApp } from "../store.ts";
import { Select, Switch } from "../ui.tsx";
import { HERE, PHONE } from "../device.ts";
import { OneFile } from "../one-file.tsx";
import { AutoSave } from "./auto-save.tsx";
import { ClaudeChats, InOrder } from "./claude-chats.tsx";
import { useFiles } from "./files.tsx";
import { Export } from "./steps.tsx";
import { tr } from "../../../shared/lang.ts";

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
    try { await api("import/out", { at: i.at, name: i.name, size: i.size, back: i.out }); toast(i.out ? tr("{0} is back.", i.name) : tr("{0} was taken out.", i.name)); } catch (e) { fail(e); }
    setBusy(false);
  };
  return !all.length ? null : (
    <Fold title={tr("What came in from files")}>
      <ul className="sources-list">
        {all.map((i) => <li key={`${i.at}${i.name}`}><div><b>{i.name}</b><p>{i.out ? tr("Taken out. Its {0} can be put back.", count(i.n)) : `${count(i.n)}, ${day(i.at)}.`}</p></div>
          <button className="line" disabled={busy} aria-label={`${i.out ? tr("Put back") : tr("Take out")} ${i.name}`} onClick={() => void act(i)}>{i.out ? tr("Put back") : tr("Take out")}</button></li>)}
      </ul>
    </Fold>
  );
}

/** A vault or folder that is followed, and what is the matter with it. */
function Followed({ f }: { f: { path: string; whose: string; gone?: boolean; blind?: string[]; missing?: number } }) {
  const name = nameOf(f.path), tell = (body: object) => api("follow", { path: f.path, ...body });
  const settle = (missing: "keep" | "hide") => tell({ missing }).then(() => toast(missing === "hide" ? tr("They are hidden. Undo brings them back.") : tr("They stay in your record."))).catch(fail);
  const again = () => window.desktop!.pickFolder().then(async (p) => { if (p) { await api("follow", { path: p, was: f.path }); toast(tr("Following {0}", nameOf(p))); } }).catch(fail);
  return (
    <li>
      <div><b>{name}</b>
        <p>{f.gone ? tr("This folder isn't there any more, or its drive isn't connected. What came in stays.") : tr("Imported, and followed as you edit it.")} {f.path}</p>
        {!!f.blind?.length && <p className="amiss">{f.blind.length === 1 ? tr("{0} could not be read.", f.blind[0]) : f.blind.length > 3 ? tr("{0} places in it could not be read: {1} and more.", f.blind.length, f.blind.slice(0, 3).join(", ")) : tr("{0} places in it could not be read: {1}.", f.blind.length, f.blind.join(", "))}</p>}
        {!!f.missing && <p className="amiss">{f.missing === 1 ? tr("1 note is no longer in this folder, but still in your record.") : tr("{0} notes are no longer in this folder, but still in your record.", num(f.missing))}{" "}<button className="link" onClick={() => void settle("keep")}>{f.missing === 1 ? tr("Keep it") : tr("Keep them")}</button> <button className="link" onClick={() => void settle("hide")}>{f.missing === 1 ? tr("Hide it") : tr("Hide them")}</button></p>}
      </div>
      <span className="row">
        {f.gone ? window.desktop && <button className="line" onClick={() => void again()}>{tr("Choose again")}</button>
          : <Select value={f.whose} aria-label={tr("Who wrote {0}", name)} onPick={(v) => void importVault(f.path, v)}><option value="me">{tr("Written by me")}</option><option value="ai">{tr("Written by an AI")}</option></Select>}
        <button className="line" onClick={() => tell({ drop: true }).then(() => toast(tr("Stopped following. What came in stays."))).catch(fail)}>{tr("Stop")}</button>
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
        <header className="page-head"><div><h1>{tr("Add")}</h1><p>{tr("Kept on this {0}. Text only goes to an AI when you use one. Your own record holds {1}.", HERE, count(s.ownCount))}</p></div><button className="line" onClick={() => set({ intro: true })}>{tr("Set up step by step")}</button></header>

        {!PHONE && <><ClaudeChats choose={choose} reading={busy} over={over} />

        <h2>{tr("Saved by itself")}</h2>
        <AutoSave website={false} />

        <h2>{tr("Obsidian and other notes")}</h2>
        <ul className="sources-list">
          {s.follow.map((f) => <Followed key={f.path} f={f} />)}
          {vaults.map((v) => (
            <li key={v.path}><div><b>{nameOf(v.path)}</b><p>{v.notes ? tr("Obsidian vault with {0}. {1}", count(v.notes, tr("note"), tr("notes")), v.path) : tr("Empty Obsidian vault. {0}", v.path)}</p></div><button className={v.notes ? "solid" : "line"} onClick={() => void importVault(v.path)}>{tr("Import")}</button></li>
          ))}
          <li>
            {window.desktop ? (
              <><div><b>{tr("Another vault or folder")}</b><p>{tr("Any folder of .md or .txt files.")}</p></div><button className="line" onClick={() => void window.desktop!.pickFolder().then((p) => { if (p) void importVault(p); })}>{tr("Choose a folder")}</button></>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); if (path.trim()) void importVault(path).then(() => setPath("")); }}>
                <input value={path} placeholder={tr("Path of another vault or folder of notes")} aria-label={tr("Folder path")} onChange={(e) => setPath(e.target.value)} />
                <button className="line" disabled={!path.trim()}>{tr("Import")}</button>
              </form>
            )}
          </li>
        </ul></>}

        <Fold title={tr("Bring in your ChatGPT chats")}><Export from="chatgpt" choose={choose} reading={busy} over={over} /></Fold>
        <Fold title={tr("Bring in your Gemini chats")}><Export from="gemini" choose={choose} reading={busy} over={over} /></Fold>

        <InOrder again={busy} />

        <h2>{tr("From your other device")}</h2>
        <OneFile saves={false} given={pack} done={() => setPack(undefined)} />

        <h2>{tr("Exports and files")}</h2>
        <button className={`drop ${over ? "over" : ""}`} onClick={choose} disabled={!!busy}>
          <b>{busy ? tr("Reading {0}", busy) : PHONE ? tr("Choose files") : tr("Drop files here, or choose them")}</b>
          <span>{tr("An export from Claude, ChatGPT, Gemini, Notion or Google Keep as it arrived (.zip), Evernote (.enex), a WhatsApp chat made with Export chat (.zip or .txt), or any .md, .txt, .docx, .html or .csv file. Bringing the same one in again only adds what is new.")}</span>
        </button>
        {input}
        <Imports again={busy} />

        <h2>{tr("Try it first")}</h2>
        <ul className="sources-list"><li><div><b>{tr("Sample record")}</b><p>{tr("An invented person's year. It is kept apart from yours.")}</p></div><Switch on={s.record === "sample"} label={tr("Show the sample record")} onChange={(v) => api("setting", { key: "sample", value: v ? "on" : "off" }).catch(fail)} /></li></ul>
      </div>
    </section>
  );
}
