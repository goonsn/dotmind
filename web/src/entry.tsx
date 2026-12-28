import { useEffect, useState } from "react";
import { type Entry, api, clock, count, day, fail, folderOf, tintOf, num, open, run, useApp } from "./store.ts";
import { Dot, EntryRow, forgetPeeks, sourceOf, whoOf } from "./ui.tsx";

interface Full { entry: Entry; history: { n: number; text: string | null; editor: string; at: number; hash: string }[]; thread: Entry[]; threadSize: number; near: Entry[] }

export function EntryPanel({ id }: { id: number }) {
  const [d, setD] = useState<Full | null>(null);
  const [gone, setGone] = useState(false);
  const [tab, setTab] = useState<"near" | "thread" | "history">("near");
  const [edit, setEdit] = useState<string | null>(null);
  const [erase, setErase] = useState(false);
  const folders = useApp((a) => a.server!.folders);
  const changes = useApp((a) => a.server!.changes[0]?.id);
  const undone = useApp((a) => a.server!.changes.filter((c) => c.undone).length);
  useEffect(() => { setEdit(null); setErase(false); setGone(false); }, [id]);
  useEffect(() => {
    let live = true;
    api<Full>(`entry?id=${id}`).then((x) => { if (live) { setD(x); forgetPeeks(); } }).catch(() => live && setGone(true));
    return () => { live = false; };
  }, [id, changes, undone]);
  if (gone) return <aside className="panel"><header><button className="quiet" onClick={() => open(undefined)}>Close</button></header><p className="soft">This entry is no longer in the record.</p></aside>;
  if (!d || (d.entry.id !== id)) return <aside className="panel" aria-busy="true" />;
  const e = d.entry;
  const f = folderOf(e.folderId);
  const act = (body: object) => api("entry", { id, ...body }).then(() => forgetPeeks()).catch(fail);
  return (
    <aside className="panel" aria-label="Entry">
      <header>
        <span className="who"><Dot color={tintOf(e.folderId)} size={9} /> <b>{whoOf(e)}</b> in {sourceOf(e)}</span>
        <button className="quiet icon" aria-label="Close" onClick={() => open(undefined)}><svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.4" /></svg></button>
      </header>
      <div className="panel-body">
        <p className="when">{day(e.ts)}, {clock(e.ts)}{e.threadTitle ? ` · ${e.threadTitle}` : ""}</p>
        {edit === null ? <div className={`words ${e.speaker}`}>{e.text}</div> : (
          <div className="edit">
            <textarea autoFocus aria-label="The words of this entry" value={edit} onKeyDown={(x) => { if (x.key === "Escape") { x.stopPropagation(); setEdit(null); } }} onChange={(x) => setEdit(x.target.value)} rows={Math.min(14, 3 + edit.length / 44)} />
            <div className="row"><button className="solid" onClick={() => void api("entry", { id, do: "edit", text: edit }).then(() => { forgetPeeks(); setEdit(null); }).catch(fail)}>Save</button><button className="quiet" onClick={() => setEdit(null)}>Cancel</button></div>
            <p className="soft small">The wording from before stays in the history.</p>
          </div>
        )}
        {e.tags.length > 0 && <div className="tags">{e.tags.map((t) => <button key={t} title="Remove this tag" onClick={() => void act({ do: "untag", tag: t })}>{t}</button>)}</div>}
        {e.private && <p className="notice">Private. No assistant can read this, and it is left out of the brain, search and notes.</p>}

        <div className="does">
          <label className="move">Folder
            <select value={e.folderId ?? 0} onChange={(x) => void run("file_entries", { ids: [`e${id}`], folder: folders.find((o) => o.id === +x.target.value)!.name })}>
              {!e.folderId && <option value={0}>Unsorted</option>}
              {folders.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
          <button className="line" onClick={() => setEdit(e.text)}>Correct</button>
          <button className="line" onClick={() => void act({ do: "private", on: !e.private })}>{e.private ? "Make readable" : "Make private"}</button>
          {e.threadId && <button className="line" onClick={() => void run("not_mine", { id: `e${id}` }).then(() => open(undefined))}>Not mine</button>}
          {!erase ? <button className="line" onClick={() => setErase(true)}>Erase</button> : (
            <div className="sure"><p>Erase these words for good? This can't be undone.</p><div className="row"><button className="danger" onClick={() => void act({ do: "erase" }).then(() => open(undefined))}>Erase</button><button className="quiet" onClick={() => setErase(false)}>Keep</button></div></div>
          )}
        </div>

        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === "near"} onClick={() => setTab("near")}>Related</button>
          {e.threadId && <button role="tab" aria-selected={tab === "thread"} onClick={() => setTab("thread")}>Conversation <span>{num(d.threadSize)}</span></button>}
          <button role="tab" aria-selected={tab === "history"} onClick={() => setTab("history")}>History <span>{d.history.length}</span></button>
        </div>
        {tab === "near" && (d.near.length ? d.near.map((x) => <EntryRow key={x.id} e={x} />) : <p className="soft">Nothing else in the record is close to this.</p>)}
        {tab === "thread" && (<>{d.thread.map((x) => <EntryRow key={x.id} e={x} active={x.id === id} showFolder={false} />)}{d.threadSize > d.thread.length && <p className="soft small">{count(d.thread.length)} of {num(d.threadSize)} shown.</p>}</>)}
        {tab === "history" && (
          <ol className="history">
            {d.history.map((h) => <li key={h.n}><b>{h.n === 1 ? "First wording" : `Version ${h.n}`}</b><span>{day(h.at)} by {h.editor}</span>{h.n !== d.entry.version && <p>{h.text ?? "Erased"}</p>}<code title="The seal links this version to every one before it">{h.hash.slice(0, 16)}</code></li>)}
          </ol>
        )}
      </div>
    </aside>
  );
}
