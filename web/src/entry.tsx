import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { type Entry, api, clock, copy, day, fail, folderOf, go, isGone, tintOf, num, open, run, set, useApp } from "./store.ts";
import { drop, keep, kept } from "./drafts.ts";
import { Beside, steps, useBeside } from "./beside.tsx";
import { Drop } from "./controls.tsx";
import { tick } from "./ends.tsx";
import { useSheet } from "./pull.ts";
import type { Mark } from "../../shared/types.ts";
import { useSought } from "./marks.tsx";
import { readTalk } from "./talk.tsx";
import { Words } from "./words.tsx";
import { Dot, EntryRow, Select, forgetPeeks, fromOf, useFocusIn, whoOf, Together } from "./ui.tsx";
import { tr } from "../../shared/lang.ts";

interface Full { entry: Entry; history: { n: number; text: string | null; editor: string; at: number; hash: string }[]; thread: Entry[]; threadSize: number; near: Entry[] | null; marks: Mark[] }

/** The words of the next one, there before it is opened. */
let ready: Full | null = null, coming: { id: number; done: Promise<void> } | null = null;
const ahead = (id: number) => (coming?.id === id ? coming : (coming = { id, done: api<Full>(`entry?id=${id}`).then((x) => { ready = x; setTimeout(() => { if (ready === x) ready = coming = null; }, 3000); }, () => { if (coming?.id === id) coming = null; }) })).done;

export function EntryPanel({ id }: { id: number }) {
  const [had, setD] = useState<Full | null>(null), d = had?.entry.id !== id && ready?.entry.id === id ? ready : had;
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
  useLayoutEffect(() => { setEdit(null); setErase(false); setWrong(""); setFiled(null); }, [id]);
  // Another project for one entry of a conversation: the rest can follow it.
  const [filed, setFiled] = useState<{ to: string; open: boolean } | null>(null), late = useRef(0);
  const file = (to: string) => void run("file_entries", { ids: [`e${id}`], folder: to }).then((r) => {
    clearTimeout(late.current);
    if (!r || !d?.entry.threadId || d.threadSize < 2) return;
    setFiled({ to, open: true }); late.current = window.setTimeout(() => setFiled((f) => f && { ...f, open: false }), 8000);
  });
  // After going back to a copy the number may belong to another entry. Then the correction waits as a note of its own.
  useEffect(() => {
    const draft = at0 ? kept(key) : undefined;
    if (!draft) return;
    if (!draft.made) keep(key, { text: draft.text, made: at0 }); // its entry got a lasting number, and from now on it knows it again
    if (!draft.made || draft.made === at0) { setEdit(draft.text); return; }
    const first = tr("Unsaved correction, {0}, {1}", day(draft.at), clock(draft.at));
    let title = first;
    for (let n = 2; kept(`write:${title}`); n++) title = `${first}, ${n}`;
    keep(`write:${title}`, { title, text: draft.text }); drop(key);
  }, [id, at0]);
  const panel = useRef<HTMLElement>(null);
  useSought(box, d?.entry.id === id && edit === null);
  useFocusIn(panel, d?.entry.id === id);
  const { trail, step } = useBeside(id, tab === "thread" && !!d?.entry.threadId, edit === null, box, ahead);
  useSheet(panel, () => go({ entry: undefined, pickup: undefined }));
  useEffect(() => {
    let live = true;
    const has = ready?.entry.id === id ? ready : null;
    ready = coming = null;
    if (has) { setD(has); forgetPeeks(); return; }
    api<Full>(`entry?id=${id}`).then((x) => { if (live) { setD(x); setWrong(""); forgetPeeks(); } }).catch((e) => live && setWrong(isGone(e) ? "gone" : "late"));
    return () => { live = false; };
  }, [id, changes, undone, shown, back, again]); // an erase is no change in the list, the brain has one dot less
  // The words of a big record take a moment to gather, and the entry itself doesn't wait for that.
  const waits = d?.entry.id === id && !d.near;
  useEffect(() => {
    if (!waits) return;
    let live = true;
    const t = setTimeout(() => void api<Entry[] | null>(`near?id=${id}`).then((near) => live && setD((x) => (x?.entry.id === id ? { ...x, near: near ?? [] } : x))).catch(() => {}), steps.wait());
    return () => { live = false; clearTimeout(t); };
  }, [id, waits]);
  if (wrong && (wrong === "gone" || d?.entry.id !== id)) return <aside className="panel" ref={panel} tabIndex={-1} aria-label={tr("Entry")}><header><button className="quiet" onClick={() => open(undefined)}>{tr("Close")}</button></header><p className="soft">{wrong === "gone" ? tr("This entry is no longer in the record.") : <>{tr("Couldn't open this entry.")}{" "}<button className="link" onClick={() => setAgain((n) => n + 1)}>{tr("Try again")}</button></>}</p></aside>;
  if (!d || (d.entry.id !== id)) return <aside className="panel" ref={panel} tabIndex={-1} aria-label={tr("Entry")} aria-busy="true" />;
  const e = d.entry;
  const f = folderOf(e.folderId);
  const at = tab === "thread" && !e.threadId ? "near" : tab;
  const leave = () => { drop(key); setEdit(null); };
  const act = (body: object) => api("entry", { id, ...body }).then(() => forgetPeeks()).catch(fail);
  return (
    <aside className="panel" ref={panel} tabIndex={-1} aria-label={tr("Entry")}>
      {from && <button className="quiet to-pickup" onClick={() => open(undefined)}><svg width="8" height="13" viewBox="0 0 8 13" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M7 1L1.5 6.5 7 12" /></svg>{tr("Back to Where was I")}</button>}
      <header>
        <span className="who"><Dot color={tintOf(e.folderId)} size={9} /> <span><b>{whoOf(e)}</b>{fromOf(e)}</span></span>
        <Beside trail={trail} step={step} />
        <button className="quiet icon" aria-label={tr("Close")} onClick={() => go({ entry: undefined, pickup: undefined })}><svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.4" /></svg></button>
      </header>
      <div className="panel-body" ref={box}>
        <p className="when">{day(e.ts)}, {clock(e.ts)}{e.threadTitle ? ` · ${e.threadTitle}` : ""}</p>
        {edit === null ? <div className={`words ${e.speaker}`} dir="auto"><Words text={e.text} tick={e.speaker === "me" ? (line, on, nth) => void tick({ id, line, nth }, on) : undefined} /></div> : (
          <div className="edit">
            <textarea autoFocus={edit === e.text} dir="auto" aria-label={tr("The words of this entry")} value={edit} onKeyDown={(x) => { if (x.key === "Escape") { x.stopPropagation(); if (edit === e.text) leave(); else x.currentTarget.blur(); } }} onChange={(x) => { const text = x.target.value; setEdit(text); if (text === e.text) drop(key); else keep(key, { text, made: e.ts }); }} rows={Math.min(14, 3 + edit.length / 44)} />
            <div className="row"><button className="solid" onClick={() => void api("entry", { id, do: "edit", text: edit }).then(() => { forgetPeeks(); leave(); }).catch(fail)}>{tr("Save")}</button><button className="quiet" onClick={leave}>{tr("Cancel")}</button></div>
            <p className="soft small">{tr("{0}The wording from before stays in the history.", edit !== e.text && `${tr("Not saved yet.")} `)}</p>
          </div>
        )}
        {e.tags.length > 0 && <div className="tags">{e.tags.map((t) => <button key={t} title={tr("Remove this tag")} onClick={() => void act({ do: "untag", tag: t })}>{t}</button>)}</div>}
        {e.private && <p className="notice">{tr("Private. No assistant can read this, and it is left out of the brain, search and notes.")}</p>}
        {d.marks.map((m) => <p className="notice mark" key={m.key}>{m.newer ? tr("You changed your mind about this on {0}.", day(m.ts)) : tr("This doesn't count. What you said on {0} still does.", day(m.ts))} <button className="link" onClick={() => open(m.id)}>{tr("See what counts")}</button> <button className="link" onClick={() => { set({ swingOpen: m.key }); go({ screen: "next", part: "swings" }); }}>{tr("Change this")}</button></p>)}

        <div className="does">
          <label className="move">{tr("Project")}<Select key={id} value={e.folderId ?? 0} onPick={(v) => file(folders.find((o) => o.id === +v)?.name ?? "Unsorted")}>
              <option value={0}>{tr("Unsorted")}</option>
              {folders.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </Select>
          </label>
          {e.threadId && d.threadSize > 1 && <div className="moved"><Drop open={!!filed?.open}>{filed && <p>{tr("Moved to {0}.", filed.to === "Unsorted" ? tr("Unsorted") : filed.to)}{" "}<button className="link" onClick={() => { setFiled({ ...filed, open: false }); void run("file_entries", { ids: [`e${id}`], folder: filed.to, conversations: true }); }}>{tr("Move the whole conversation ({0})", num(d.threadSize))}</button></p>}</Drop></div>}
          {!e.private && !/^\s*(?:[-*•]|\d+[.)])\s+\[ \]\s/m.test(e.text) && (e.tags.includes("loose end") ? <button className="line" onClick={() => void tick({ id }, true)}>{tr("Done")}</button> : <button className="line" onClick={() => void tick({ id }, false)}>{tr("Add to loose ends")}</button>)}
          <button className="line" onClick={() => setEdit((x) => x ?? e.text)}>{tr("Correct")}</button>
          <button className="line" onClick={() => void copy(e.text, tr("Entry"))}>{tr("Copy")}</button>
          <button className="line" onClick={() => void act({ do: "private", on: !e.private })}>{e.private ? tr("Make readable") : tr("Make private")}</button>
          {e.threadId && <button className="line" onClick={() => void run("not_mine", { id: `e${id}` }).then(() => open(undefined))}>{tr("Not mine")}</button>}
          {!erase ? <button className="line" onClick={() => setErase(true)}>{tr("Erase")}</button> : (
            <div className="sure"><p>{tr("Erase these words for good? This can't be undone.")}</p><div className="row"><button className="danger" onClick={() => void act({ do: "erase" }).then(() => { drop(key); if (steps.to !== id || !(step(1) || step(-1))) open(undefined); })}>{tr("Erase")}</button><button className="quiet" onClick={() => setErase(false)}>{tr("Keep")}</button></div></div>
          )}
        </div>

        <Together className="tabs" role="tablist">
          <button role="tab" aria-selected={at === "near"} onClick={() => setTab("near")}>{tr("Related")}</button>
          {e.threadId && <button role="tab" aria-selected={at === "thread"} onClick={() => setTab("thread")}>{tr("Conversation")}{" "}<span>{num(d.threadSize)}</span></button>}
          <button role="tab" aria-selected={at === "history"} onClick={() => setTab("history")}>{tr("History")}{" "}<span>{d.history.length}</span></button>
        </Together>
        {at === "near" && d.near && (d.near.length ? d.near.map((x) => <EntryRow key={x.id} e={x} />) : <p className="soft">{tr("Nothing else mentions these words yet.")}{e.threadId && d.threadSize > 1 && <> <button className="link" onClick={() => setTab("thread")}>{tr("See its conversation")}</button></>}</p>)}
        {at === "thread" && (<><div className="row all">{d.threadSize > 1 && <button className="line" onClick={() => readTalk(id)}>{tr("Read it all")}</button>}{!e.private && <button className="line" onClick={() => go({ entry: undefined, pickup: { thread: e.threadId! } })}>{tr("Where was I")}</button>}</div>{d.thread.map((x) => <EntryRow key={x.id} e={x} active={x.id === id} showFolder={false} />)}</>)}
        {at === "history" && (
          <ol className="history">
            {d.history.map((h) => <li key={h.n}><b>{h.n === 1 ? tr("First wording") : tr("Version {0}", h.n)}</b><span>{tr("{0} by {1}", day(h.at), h.editor)}</span>{h.n !== d.entry.version && <p>{h.text ?? tr("Erased")}</p>}<code title={tr("The seal links this version to every one before it")}>{h.hash.slice(0, 16)}</code></li>)}
          </ol>
        )}
      </div>
    </aside>
  );
}
