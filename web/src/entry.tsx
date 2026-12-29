import { useEffect, useRef, useState } from "react";
import { type Entry, api, clock, copy, day, fail, folderOf, go, isGone, tintOf, num, open, run, useApp } from "./store.ts";
import { drop, keep, kept } from "./drafts.ts";
import { useSought } from "./marks.tsx";
import { readTalk } from "./talk.tsx";
import { Words } from "./words.tsx";
import { Dot, EntryRow, Select, forgetPeeks, fromOf, useFocusIn, whoOf, Together } from "./ui.tsx";

interface Full { entry: Entry; history: { n: number; text: string | null; editor: string; at: number; hash: string }[]; thread: Entry[]; threadSize: number; near: Entry[] | null }

export function EntryPanel({ id }: { id: number }) {
  const [d, setD] = useState<Full | null>(null);
  const [wrong, setWrong] = useState<"" | "gone" | "late">(""), [again, setAgain] = useState(0), box = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<"near" | "thread" | "history">("near");
  // A correction waits on this device like the draft of a note, until it is saved or cancelled.
  const key = `entry:${id}`, [edit, setEdit] = useState<string | null>(null);
  const [erase, setErase] = useState(false);
  const folders = useApp((a) => a.server!.folders);
  const changes = useApp((a) => a.server!.changes[0]?.id);
  const undone = useApp((a) => a.server!.changes.filter((c) => c.undone).length);
  const shown = useApp((a) => a.server!.stamp), back = useApp((a) => a.back), from = useApp((a) => !!a.view.pickup);
  const at0 = d?.entry.id === id ? d.entry.ts : 0;
  useEffect(() => { setEdit(null); setErase(false); setWrong(""); }, [id]);
  // After going back to a copy the number may belong to another entry. Then the correction waits as a note of its own.
  useEffect(() => {
    const draft = at0 ? kept(key) : undefined;
    if (!draft) return;
    if (!draft.made) keep(key, { text: draft.text, made: at0 }); // its entry got a lasting number, and from now on it knows it again
    if (!draft.made || draft.made === at0) { setEdit(draft.text); return; }
    const first = `Unsaved correction, ${day(draft.at)}, ${clock(draft.at)}`;
    let title = first;
    for (let n = 2; kept(`write:${title}`); n++) title = `${first}, ${n}`;
    keep(`write:${title}`, { title, text: draft.text }); drop(key);
  }, [id, at0]);
  const panel = useRef<HTMLElement>(null);
  useSought(box, d?.entry.id === id && edit === null);
  useFocusIn(panel, d?.entry.id === id);
  useEffect(() => {
    let live = true;
    api<Full>(`entry?id=${id}`).then((x) => { if (live) { setD(x); setWrong(""); forgetPeeks(); } }).catch((e) => live && setWrong(isGone(e) ? "gone" : "late"));
    return () => { live = false; };
  }, [id, changes, undone, shown, back, again]); // an erase is no change in the list, the brain has one dot less
  // The words of a big record take a moment to gather, and the entry itself doesn't wait for that.
  const waits = d?.entry.id === id && !d.near;
  useEffect(() => {
    if (!waits) return;
    let live = true;
    api<Entry[] | null>(`near?id=${id}`).then((near) => live && setD((x) => (x?.entry.id === id ? { ...x, near: near ?? [] } : x))).catch(() => {});
    return () => { live = false; };
  }, [id, waits]);
  if (wrong && (wrong === "gone" || d?.entry.id !== id)) return <aside className="panel" ref={panel} tabIndex={-1} aria-label="Entry"><header><button className="quiet" onClick={() => open(undefined)}>Close</button></header><p className="soft">{wrong === "gone" ? "This entry is no longer in the record." : <>Couldn't open this entry. <button className="link" onClick={() => setAgain((n) => n + 1)}>Try again</button></>}</p></aside>;
  if (!d || (d.entry.id !== id)) return <aside className="panel" ref={panel} tabIndex={-1} aria-label="Entry" aria-busy="true" />;
  const e = d.entry;
  const f = folderOf(e.folderId);
  const at = tab === "thread" && !e.threadId ? "near" : tab;
  const leave = () => { drop(key); setEdit(null); };
  const act = (body: object) => api("entry", { id, ...body }).then(() => forgetPeeks()).catch(fail);
  return (
    <aside className="panel" ref={panel} tabIndex={-1} aria-label="Entry">
      {from && <button className="quiet to-pickup" onClick={() => open(undefined)}><svg width="8" height="13" viewBox="0 0 8 13" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M7 1L1.5 6.5 7 12" /></svg>Back to Where was I</button>}
      <header>
        <span className="who"><Dot color={tintOf(e.folderId)} size={9} /> <span><b>{whoOf(e)}</b>{fromOf(e)}</span></span>
        <button className="quiet icon" aria-label="Close" onClick={() => go({ entry: undefined, pickup: undefined })}><svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.4" /></svg></button>
      </header>
      <div className="panel-body" ref={box}>
        <p className="when">{day(e.ts)}, {clock(e.ts)}{e.threadTitle ? ` · ${e.threadTitle}` : ""}</p>
        {edit === null ? <div className={`words ${e.speaker}`} dir="auto"><Words text={e.text} /></div> : (
          <div className="edit">
            <textarea autoFocus={edit === e.text} dir="auto" aria-label="The words of this entry" value={edit} onKeyDown={(x) => { if (x.key === "Escape") { x.stopPropagation(); if (edit === e.text) leave(); else x.currentTarget.blur(); } }} onChange={(x) => { const text = x.target.value; setEdit(text); if (text === e.text) drop(key); else keep(key, { text, made: e.ts }); }} rows={Math.min(14, 3 + edit.length / 44)} />
            <div className="row"><button className="solid" onClick={() => void api("entry", { id, do: "edit", text: edit }).then(() => { forgetPeeks(); leave(); }).catch(fail)}>Save</button><button className="quiet" onClick={leave}>Cancel</button></div>
            <p className="soft small">{edit !== e.text && "Not saved yet. "}The wording from before stays in the history.</p>
          </div>
        )}
        {e.tags.length > 0 && <div className="tags">{e.tags.map((t) => <button key={t} title="Remove this tag" onClick={() => void act({ do: "untag", tag: t })}>{t}</button>)}</div>}
        {e.private && <p className="notice">Private. No assistant can read this, and it is left out of the brain, search and notes.</p>}

        <div className="does">
          <label className="move">Project
            <Select key={id} value={e.folderId ?? 0} onPick={(v) => void run("file_entries", { ids: [`e${id}`], folder: folders.find((o) => o.id === +v)?.name ?? "Unsorted" })}>
              <option value={0}>Unsorted</option>
              {folders.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </Select>
          </label>
          <button className="line" onClick={() => setEdit((x) => x ?? e.text)}>Correct</button>
          <button className="line" onClick={() => void copy(e.text, "Entry")}>Copy</button>
          <button className="line" onClick={() => void act({ do: "private", on: !e.private })}>{e.private ? "Make readable" : "Make private"}</button>
          {e.threadId && <button className="line" onClick={() => void run("not_mine", { id: `e${id}` }).then(() => open(undefined))}>Not mine</button>}
          {!erase ? <button className="line" onClick={() => setErase(true)}>Erase</button> : (
            <div className="sure"><p>Erase these words for good? This can't be undone.</p><div className="row"><button className="danger" onClick={() => void act({ do: "erase" }).then(() => { drop(key); open(undefined); })}>Erase</button><button className="quiet" onClick={() => setErase(false)}>Keep</button></div></div>
          )}
        </div>

        <Together className="tabs" role="tablist">
          <button role="tab" aria-selected={at === "near"} onClick={() => setTab("near")}>Related</button>
          {e.threadId && <button role="tab" aria-selected={at === "thread"} onClick={() => setTab("thread")}>Conversation <span>{num(d.threadSize)}</span></button>}
          <button role="tab" aria-selected={at === "history"} onClick={() => setTab("history")}>History <span>{d.history.length}</span></button>
        </Together>
        {at === "near" && d.near && (d.near.length ? d.near.map((x) => <EntryRow key={x.id} e={x} />) : <p className="soft">Nothing else mentions these words yet.{e.threadId && d.threadSize > 1 && <> <button className="link" onClick={() => setTab("thread")}>See its conversation</button></>}</p>)}
        {at === "thread" && (<><div className="row all">{d.threadSize > 1 && <button className="line" onClick={() => readTalk(id)}>Read it all</button>}{!e.private && <button className="line" onClick={() => go({ entry: undefined, pickup: { thread: e.threadId! } })}>Where was I</button>}</div>{d.thread.map((x) => <EntryRow key={x.id} e={x} active={x.id === id} showFolder={false} />)}</>)}
        {at === "history" && (
          <ol className="history">
            {d.history.map((h) => <li key={h.n}><b>{h.n === 1 ? "First wording" : `Version ${h.n}`}</b><span>{day(h.at)} by {h.editor}</span>{h.n !== d.entry.version && <p>{h.text ?? "Erased"}</p>}<code title="The seal links this version to every one before it">{h.hash.slice(0, 16)}</code></li>)}
          </ol>
        )}
      </div>
    </aside>
  );
}
