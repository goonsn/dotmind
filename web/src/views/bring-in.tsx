import { useEffect, useRef, useState } from "react";
import { api, count, detect, fail, importVault, num, refresh, toast, useApp } from "../store.ts";
import { Switch } from "../ui.tsx";
import { HERE, PHONE } from "../device.ts";
import { OneFile, isOneFile } from "../one-file.tsx";
import { AutoSave } from "./auto-save.tsx";
import { ClaudeChats } from "./claude-chats.tsx";

const nameOf = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;

export function BringIn() {
  const s = useApp((a) => a.server)!;
  const found = useApp((a) => a.found);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState("");
  const [path, setPath] = useState("");
  const files = useRef<HTMLInputElement>(null), [pack, setPack] = useState<File>();
  useEffect(() => { void detect(); }, []);
  const live = (key: string, on: boolean) => api("setting", { key: `live:${key}`, value: on ? "on" : "off" }).catch(fail);

  const take = async (all: FileList | File[]) => {
    const list = [...all].filter((f) => !isOneFile(f)), whole = [...all].find(isOneFile);
    if (whole) setPack(whole);
    if (!list.length) return;
    let kept = 0;
    let bad = "", parts = false;
    for (const f of list) {
      setBusy(f.name);
      try {
        const r = await fetch(`/api/file?name=${encodeURIComponent(f.name)}&ts=${f.lastModified}`, { method: "POST", headers: { "x-dotmind": "1", "x-from": encodeURIComponent(window.desktop?.pathOf(f) ?? "") }, body: f });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        parts ||= !!j.links;
        kept += typeof j === "number" ? j : j.kept ?? 0;
      } catch (e) { bad = `${f.name}: ${(e as Error).message}`; }
    }
    setBusy("");
    toast(bad || (parts && !kept ? "That is Claude's list of links. Step 4 now has the one with your chats." : kept ? `${count(kept)} came in` : "Everything in there was already in your record."));
    void refresh();
  };
  const vaults = (found?.vaults ?? []).filter((v) => !s.follow.some((f) => f.path.toLowerCase() === v.path.toLowerCase()));
  return (
    <section className="view" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={(e) => e.currentTarget === e.target && setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files); }}>
      <div className="page">
        <header className="page-head"><div><h1>Add</h1><p>Kept on this {HERE}. Text only goes to an AI when you use one. Your own record holds {count(s.ownCount)}.</p></div></header>

        {!PHONE && <><ClaudeChats choose={() => files.current!.click()} reading={busy} over={over} />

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

        <h2>From your other device</h2>
        <OneFile saves={false} given={pack} done={() => setPack(undefined)} />

        <h2>Exports and files</h2>
        <button className={`drop ${over ? "over" : ""}`} onClick={() => files.current!.click()} disabled={!!busy}>
          <b>{busy ? `Reading ${busy}` : PHONE ? "Choose files" : "Drop files here, or choose them"}</b>
          <span>A ChatGPT export as it arrived (.zip), or any .md, .txt or .json file. Dropping the same export again only adds what is new.</span>
        </button>
        <input ref={files} type="file" multiple hidden accept={PHONE ? undefined : ".zip,.json,.md,.txt,.dotmind"} onChange={(e) => { if (e.target.files?.length) void take(e.target.files); e.target.value = ""; }} />
        <div className="howto">
          <div><b>From ChatGPT</b><p>Settings, Data controls, Export data. The file comes by email.</p></div>
        </div>

        <h2>Try it first</h2>
        <ul className="sources-list"><li><div><b>Sample record</b><p>An invented person's year. It is kept apart from yours.</p></div><Switch on={s.record === "sample"} label="Show the sample record" onChange={(v) => api("setting", { key: "sample", value: v ? "on" : "off" }).catch(fail)} /></li></ul>
      </div>
    </section>
  );
}
