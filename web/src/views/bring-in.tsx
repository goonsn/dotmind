import { type ReactNode, useEffect, useState } from "react";
import { api, count, detect, fail, importVault, set, toast, useApp } from "../store.ts";
import { Switch } from "../ui.tsx";
import { HERE, PHONE } from "../device.ts";
import { OneFile } from "../one-file.tsx";
import { AutoSave } from "./auto-save.tsx";
import { ClaudeChats } from "./claude-chats.tsx";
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

export function BringIn() {
  const s = useApp((a) => a.server)!;
  const found = useApp((a) => a.found);
  const [over, setOver] = useState(false);
  const { reading: busy, pack, setPack, take, choose, input } = useFiles();
  const [path, setPath] = useState("");
  useEffect(() => { void detect(); }, []);
  const vaults = (found?.vaults ?? []).filter((v) => !s.follow.some((f) => f.path.toLowerCase() === v.path.toLowerCase()));
  return (
    <section className="view" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={(e) => e.currentTarget === e.target && setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files); }}>
      <div className="page">
        <header className="page-head"><div><h1>Add</h1><p>Kept on this {HERE}. Text only goes to an AI when you use one. Your own record holds {count(s.ownCount)}.</p></div><button className="line" onClick={() => set({ intro: true })}>Set up step by step</button></header>

        {!PHONE && <><ClaudeChats choose={choose} reading={busy} over={over} />

        <h2>Saved by itself</h2>
        <AutoSave website={false} />

        <h2>Obsidian and other notes</h2>
        <ul className="sources-list">
          {s.follow.map((f) => (
            <li key={f.path}>
              <div><b>{nameOf(f.path)}</b><p>Imported, and followed as you edit it. {f.path}</p></div>
              <span className="row">
                <select value={f.whose} aria-label={`Who wrote ${nameOf(f.path)}`} onChange={(e) => void importVault(f.path, e.target.value)}><option value="me">Written by me</option><option value="ai">Written by an AI</option></select>
                <button className="line" onClick={() => api("follow", { path: f.path, drop: true }).then(() => toast("Stopped following. What came in stays.")).catch(fail)}>Stop</button>
              </span>
            </li>
          ))}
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

        <h2>From your other device</h2>
        <OneFile saves={false} given={pack} done={() => setPack(undefined)} />

        <h2>Exports and files</h2>
        <button className={`drop ${over ? "over" : ""}`} onClick={choose} disabled={!!busy}>
          <b>{busy ? `Reading ${busy}` : PHONE ? "Choose files" : "Drop files here, or choose them"}</b>
          <span>An export from ChatGPT or Gemini as it arrived (.zip), or any .md, .txt or .json file. Dropping the same export again only adds what is new.</span>
        </button>
        {input}

        <h2>Try it first</h2>
        <ul className="sources-list"><li><div><b>Sample record</b><p>An invented person's year. It is kept apart from yours.</p></div><Switch on={s.record === "sample"} label="Show the sample record" onChange={(v) => api("setting", { key: "sample", value: v ? "on" : "off" }).catch(fail)} /></li></ul>
      </div>
    </section>
  );
}
