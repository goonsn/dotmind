import { useEffect, useRef, useState } from "react";
import { ask, count, day, folderOf, get, tintOf, go, num, run, set, useApp } from "../store.ts";
import { Dot, EntryRow } from "../ui.tsx";
import { useNote } from "./notes.tsx";

function Card({ id }: { id: number }) {
  // With hundreds of notes, only those near the screen are asked for.
  const box = useRef<HTMLDivElement>(null), [near, setNear] = useState(false), n = useNote(near ? id : undefined);
  useEffect(() => { if (near) return; const o = new IntersectionObserver((all) => { if (all.some((x) => x.isIntersecting)) setNear(true); }, { root: box.current!.closest(".view"), rootMargin: "900px 0px" }); o.observe(box.current!); return () => o.disconnect(); }, [near]);
  if (!n) return <div className="review-card waiting" ref={box} />;
  return (
    <article className="review-card">
      <header><Dot color={tintOf(n.folderId)} size={9} /><button className="link" onClick={() => go({ screen: "notes", note: id })}>{n.title}</button><span>last checked {day(n.reviewed)}</span></header>
      <div className="says"><h3>The note says</h3>{n.lines.filter((l) => l.text.trim() && !l.text.startsWith("#")).slice(0, 3).map((l, i) => <p key={i}>{l.text.replace(/^- /, "").replace(/\[\[|\]\]/g, "")}</p>)}</div>
      <div className="since"><h3>Since then you wrote</h3>{n.newer.slice(0, 3).map((e) => <EntryRow key={e.id} e={e} showFolder={false} />)}{n.newer.length > 3 && <p className="soft small">and {num(n.newer.length - 3)} more</p>}</div>
      <div className="row">
        <button className="line" onClick={() => void run("review_note", { title: n.title, verdict: "holds" })}>It still holds</button>
        <button className="line" onClick={() => go({ screen: "write", note: id })}>Change it</button>
      </div>
    </article>
  );
}

export function Review() {
  const notes = useApp((a) => a.server!.notes);
  const engine = useApp((a) => a.server!.engine);
  const waiting = useApp((a) => a.checks?.items.length ?? 0);
  const stale = notes.filter((n) => n.stale);
  const fresh = notes.filter((n) => !n.stale).sort((a, b) => b.reviewed - a.reviewed);
  return (
    <section className="view review">
      <div className="page wide">
        <header className="page-head">
          <div><h1>Review</h1><p>{stale.length ? `You wrote more about ${stale.length === 1 ? "1 note" : `${stale.length} notes`} since ${stale.length === 1 ? "it was" : "they were"} last checked.` : notes.length ? "Every note agrees with your latest words." : "Notes show up here when you write something newer on their subject."}</p></div>
          {waiting > 0 ? <button className="solid" onClick={() => set({ checks: { ...get().checks!, open: true } })}>Look at {waiting === 1 ? "the checked note" : `the ${waiting} checked notes`}</button> : stale.length > 0 && (engine === "none"
            ? <button className="solid" onClick={() => void run("freshen_notes")}>Add my newest words to {stale.length === 1 ? "it" : `all ${stale.length}`}</button>
            : <button className="solid" onClick={() => ask("Go through my out-of-date notes one by one. Read the newer entries for each, then update the lines that changed or mark the note as still right.")}>Have your AI check {stale.length === 1 ? "it" : `all ${stale.length}`}</button>)}
        </header>
        {stale.map((n) => <Card key={n.id} id={n.id} />)}
        {fresh.length > 0 && (
          <div className="checked">
            <h2>{count(fresh.length, "note", "notes")} up to date</h2>
            {fresh.map((n) => (
              <button key={n.id} onClick={() => go({ screen: "notes", note: n.id })}>
                <Dot color={tintOf(n.folderId)} /><span>{n.title}</span><time>{day(n.reviewed)}</time>
                <em className={n.updated === n.reviewed ? "updated" : "holds"}>{n.updated === n.reviewed ? "Updated" : "Still holds"}</em>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
