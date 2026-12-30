import { useEffect, useRef, useState } from "react";
import type { NoteLine } from "../../../shared/types.ts";
import { type Entry, api, copy, count, day, fail, folderNow, folderOf, isGone, tintOf, get, go, run, useApp } from "../store.ts";
import { PHONE } from "../device.ts";
import { begun as waiting, drafted, kept, useDrafts } from "../drafts.ts";
import { Find, useFinding, useSought } from "../marks.tsx";
import { toText } from "../note-text.ts";
import { Back } from "../phone.tsx";
import { Cite, Dot, EntryRow } from "../ui.tsx";
import { Inline, Point, shape } from "../words.tsx";
import { tick } from "../ends.tsx";
import { tr } from "../../../shared/lang.ts";

export interface FullNote {
  id: number; title: string; folderId: number | null; lines: NoteLine[]; by: string; updated: number; reviewed: number;
  newer: Entry[]; backlinks: { id: number; title: string }[]; cited: Entry[];
  /** What holds the title and doesn't link to it. */
  also?: { notes: { id: number; title: string }[]; entries: Entry[] };
}
export function useNote(id: number | undefined) {
  const stamp = useApp((a) => { const n = a.server!.notes.find((x) => x.id === id); return n && `${n.updated}${n.reviewed}${n.stale}${n.title}`; });
  const [note, setNote] = useState<FullNote | null>(null), back = useApp((a) => a.back);
  // A rename changes the links in other notes and leaves their dates alone.
  const changes = useApp((a) => a.server!.changes[0]?.id), undone = useApp((a) => a.server!.changes.filter((c) => c.undone).length);
  useEffect(() => {
    if (!id || !stamp) { setNote(null); return; }
    let live = true;
    api<FullNote>(`note?id=${id}`).then((n) => live && setNote(n)).catch((e) => { if (live && isGone(e)) setNote(null); });
    return () => { live = false; };
  }, [id, stamp, back, changes, undone]);
  return note && note.id === id ? note : null;
}

function To({ title }: { title: string }) {
  const id = useApp((a) => a.server!.notes.find((x) => x.title.toLowerCase() === title.trim().toLowerCase())?.id);
  return id ? <button className="link" onClick={() => go({ screen: "notes", note: id })}>{title}</button>
    : <button className="link missing" title={tr("Not written yet")} onClick={() => go({ screen: "write", note: undefined, begin: title.trim() })}>{title}</button>;
}
const Linked = ({ text }: { text: string }) => <Inline text={text} link={(t, i) => <To key={i} title={t} />} />;
export function Lines({ note }: { note: FullNote }) {
  const by = new Map(note.cited.map((e) => [e.id, e]));
  return (
    <div className="lines">
      {note.lines.map((l, i) => {
        const cites = l.cites.length > 0 && <span className="cites">{"\u00a0"}{l.cites.map((c) => <Cite key={c} id={c} entry={by.get(c)} />)}</span>;
        const it = shape(l.text), words = <><Linked text={it.text} />{cites}</>;
        if (it.is === "head") return <h3 key={i} dir="auto">{words}</h3>;
        if (it.is === "li") return <Point key={i} it={it} nth={() => note.lines.slice(0, i).filter((x) => { const s = shape(x.text); return !!s.mark && "☐☑".includes(s.mark) && s.text.trim() === it.text.trim(); }).length} tick={(line, on, nth) => void tick({ note: note.id, line, nth }, on)}>{words}</Point>;
        if (it.is === "rule") return <hr key={i} />;
        return !l.text.trim() ? null : it.is === "quote" ? <blockquote key={i} dir="auto">{words}</blockquote> : <p key={i} dir="auto">{words}</p>;
      })}
    </div>
  );
}

export function Notes() {
  const notes = useApp((a) => a.server!.notes), lines = useRef<HTMLDivElement>(null);
  const picked = useApp((a) => a.view.note);
  const filter = useApp((a) => a.view.filter);
  const begun = useDrafts(drafted), isBegun = (id: number) => begun.includes(` ${id} `);
  const entry = useApp((a) => a.view.entry), [q, setQ] = useState(""), [finding, setFinding] = useFinding(!entry), box = useRef<HTMLDivElement>(null);
  const few = filter.folders?.length ? notes.filter((n) => filter.folders!.includes(n.folderId ?? 0)) : notes, look = few.length > 14 ? q.trim().toLowerCase() : "";
  const shown = look ? few.filter((n) => n.title.toLowerCase().includes(look)) : few;
  // One opened from a link or the search shows, whatever the list is narrowed to.
  const id = notes.some((n) => n.id === picked) ? picked : PHONE ? undefined : shown[0]?.id;
  const note = useNote(id);
  useSought(box, note);
  useEffect(() => setFinding(false), [id]);
  const fresh = useDrafts(waiting).split("\n").filter(Boolean).map((t) => ({ t, d: kept(`write:${t}`)! }));
  // Words for a note that is gone lead nowhere else.
  const lost = begun.trim().split(" ").map(Number).filter((n) => n && !notes.some((x) => x.id === n)).map((n) => ({ id: n, ...kept(`note:${n}`)! }))
    .filter((d) => !filter.folders?.length || filter.folders.includes(folderNow(d.folder) ?? 0)).sort((a, b) => b.at - a.at);
  if (!notes.length && !lost.length && !fresh.length) return <section className="view"><div className="empty"><h1>{tr("No notes yet")}</h1><p>{tr("A note says what you know about something, and each line points to the entries it came from. Write one yourself, or ask an assistant to.")}</p><button className="solid" onClick={() => go({ screen: "write", note: undefined })}>{tr("Write a note")}</button></div></section>;
  return (
    <section className="view notes">
      {!(PHONE && id) && <div className="note-list">
        <header><h1>{tr("Notes")}</h1><button className="line" onClick={() => go({ screen: "write", note: undefined })}>{tr("New")}</button></header>
        {filter.folders?.length ? <button className="quiet" onClick={() => go({ filter: {} })}>{tr("Only {0}. Show all", folderOf(filter.folders[0])?.name ?? tr("Unsorted"))}</button> : null}
        {few.length > 14 && <input className="field" value={q} placeholder={tr("Find a note")} aria-label={tr("Find a note")} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" && q) { e.stopPropagation(); setQ(""); } if (e.key === "Enter" && shown[0]) go({ note: shown[0].id, entry: undefined }); }} />}
        {look && !shown.length && <p className="soft none">{tr("No note is called that.")}</p>}
        {!look && fresh.map(({ t, d }) => (
          <button key={t} onClick={() => go({ screen: "write", note: undefined, begin: t })}>
            <Dot color={tintOf(folderNow(d.folder))} /><span>{d.title.trim() || t} <small className="tag">{tr("draft")}</small></span><time>{day(d.at, false)}</time>
            <em>{tr("Not saved yet")}</em>
          </button>
        ))}
        {!look && lost.map((d) => (
          <button key={d.id} onClick={() => go({ screen: "write", note: d.id })}>
            <Dot color={tintOf(folderNow(d.folder))} /><span>{d.title.trim() || d.text.trim().split("\n")[0].slice(0, 80)} <small className="tag">{tr("draft")}</small></span><time>{day(d.at, false)}</time>
            <em>{tr("Its note was removed")}</em>
          </button>
        ))}
        {shown.map((n) => (
          <button key={n.id} aria-current={n.id === id ? "true" : undefined} onClick={() => go({ note: n.id, entry: undefined })}>
            <Dot color={tintOf(n.folderId)} /><span>{n.title}{isBegun(n.id) && <> <small className="tag">{tr("draft")}</small></>}</span><time>{day(n.updated, false)}</time>
            {n.stale > 0 && <em>{count(n.stale, tr("newer entry"), tr("newer entries"))}</em>}
          </button>
        ))}
      </div>}
      {note ? (
        <article className="note" key={note.id} ref={box}>
          {PHONE && <Back label={tr("Notes")} to={() => go({ note: undefined })} />}
          <div className="note-does">
            <button className="line" onClick={() => go({ screen: "write", note: note.id })}>{isBegun(note.id) ? tr("Go on writing") : tr("Edit")}</button>
            {finding ? <Find box={lines} close={() => setFinding(false)} drawn={note} /> : <button className="quiet" onClick={() => setFinding(true)}>{tr("Find")}</button>}
            <button className="quiet" onClick={() => void copy(`${note.title}\n\n${toText(note.lines.map((l) => ({ ...l, cites: [] })))}`, tr("Note"))}>{tr("Copy")}</button>
            <button className="quiet" onClick={() => api("note", { drop: true, id: note.id, title: note.title }).catch(fail)}>{tr("Remove")}</button>
          </div>
          <header>
            <h1 dir="auto">{note.title}</h1>
            <p className="soft"><Dot color={tintOf(note.folderId)} />{" "}{tr("{0}, changed {1}{2}", folderOf(note.folderId)?.name ?? tr("Unsorted"), day(note.updated), /^you$/i.test(note.by) ? "" : ` ${tr("by {0}", note.by)}`)}</p>
          </header>
          <div ref={lines}><Lines note={note} /></div>
          {!!note.also && note.also.notes.length + note.also.entries.length > 0 && (
            <div className="back also">
              <h2>{tr("Also mentioned in")}</h2>
              {note.also.notes.length > 0 && <p>{note.also.notes.map((n) => <button className="link" key={n.id} onClick={() => go({ note: n.id })}>{n.title}</button>)}</p>}
              {note.also.entries.map((e) => <EntryRow key={e.id} e={e} />)}
            </div>
          )}
          {note.backlinks.length > 0 && <div className="back"><h2>{tr("Linked from")}</h2>{note.backlinks.map((b) => <button className="link" key={b.id} onClick={() => go({ note: b.id })}>{b.title}</button>)}</div>}
          {note.newer.length > 0 && (
            <div className="newer">
              <h2>{tr("You wrote more on this since")}</h2>
              {note.newer.map((e) => <EntryRow key={e.id} e={e} showFolder={false} />)}
              <button className="line" onClick={() => void run("review_note", { title: note.title, verdict: "holds" })}>{tr("It still holds")}</button>
            </div>
          )}
        </article>
      ) : PHONE ? null : <p className="center soft">{shown.length || !filter.folders?.length ? "" : tr("No notes in this project.")}</p>}
    </section>
  );
}
