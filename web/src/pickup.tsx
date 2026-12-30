import { useEffect, useMemo, useRef, useState } from "react";
import type { Pickup, Said } from "../../server/pickup.ts";
import { inSource } from "../../shared/types.ts";
import { PHONE } from "./device.ts";
import { useSheet } from "./pull.ts";
import { api, ask, blind, clock, day, fail, folderOf, go, isGone, oneProject, open, set, tintOf, toast, useApp } from "./store.ts";
import { Dot } from "./ui.tsx";
import { Words, bare } from "./words.tsx";
import { place, tr } from "../../shared/lang.ts";

const full = (t: number) => new Date(t).toLocaleDateString(place("en-GB"), { weekday: "long", day: "numeric", month: "long", ...(new Date(t).getFullYear() !== new Date().getFullYear() && { year: "numeric" }) }).replace(",", "");
/** Without the marks, and a link by its name only. */
const plain = (t: string) => bare(t).replace(/!?\[([^\]\n]+)\]\([^)\s]*\)/g, "$1").replace(/\[\[(?:[^\]|\n]*\|)?([^\]\n]+)\]\]/g, "$1");
const copied = (text: string) => navigator.clipboard.writeText(text).then(() => true, () => (toast(tr("The clipboard is blocked here.")), false));
/** Says for two seconds that it was copied. */
function useCopied() {
  const [on, setOn] = useState(false);
  useEffect(() => { if (!on) return; const t = setTimeout(() => setOn(false), 2000); return () => clearTimeout(t); }, [on]);
  return [on, async (text: string) => { const ok = await copied(text); if (ok) setOn(true); return ok; }] as const;
}

/** The last thing you truly said in a project, what was settled, what is open, and the words to carry on elsewhere. */
export function WhereWasI({ folder, thread }: { folder?: number; thread?: number }) {
  const sheet = useRef<HTMLElement>(null); useSheet(sheet, () => go({ pickup: undefined }));
  const [d, setD] = useState<Pickup | null>(null), [wrong, setWrong] = useState<"" | "gone" | "late">(""), [again, setAgain] = useState(0);
  const [all, setAll] = useState(false), [over, setOver] = useState<number | null>(null);
  const [fold, setFold] = useState(false), [text, setText] = useState<string | null>(null), box = useRef<HTMLTextAreaElement>(null);
  const [done, copy] = useCopied(), [ran, copyRun] = useCopied();
  const reads = useApp((a) => a.server!.engine !== "none" && !blind(a.server!)), searching = useApp((a) => a.palette);
  const news = useApp((a) => `${a.server!.changes[0]?.id} ${a.server!.changes.filter((c) => c.undone).length} ${a.back} ${a.whole?.ids.length}`);
  const key = `${folder} ${thread}`;
  useEffect(() => { setD(null); setAll(false); setFold(false); setText(null); setOver(null); }, [key]);
  useEffect(() => {
    let live = true;
    api<Pickup>(`pickup?${thread ? `thread=${thread}` : `folder=${folder}`}`).then((x) => { if (live) { setD(x); setWrong(""); } }).catch((e) => live && setWrong(isGone(e) ? "gone" : "late"));
    return () => { live = false; };
  }, [key, news, again]);
  // What it speaks of is lit in the brain, and a line under the pointer only by itself.
  const ids = useMemo(() => (d ? [d.last?.id, d.answer?.id, d.file?.id, ...[...d.settled, ...d.open].map((l) => l.id)].filter((n): n is number => !!n) : []), [d]);
  useEffect(() => { if (!searching) set({ glow: over ? new Set([over]) : ids.length ? new Set(ids) : null }); }, [ids, over, searching]);
  useEffect(() => () => { if (!searching) set({ glow: null }); }, []);

  const close = () => go({ pickup: undefined });
  const lit = (id?: number) => ({ onPointerEnter: () => setOver(id ?? null), onPointerLeave: () => setOver(null), onFocus: () => setOver(id ?? null), onBlur: () => setOver(null) });
  const row = (l: Said) => <button className="picked-line" key={`${l.id} ${l.note} ${l.text}`} {...lit(l.id)} onClick={() => (l.id ? open(l.id) : go({ screen: "notes", note: l.note }))}><Dot color={tintOf(l.folderId)} /><span dir="auto">{plain(l.text)}</span><time>{day(l.ts, new Date(l.ts).getFullYear() !== new Date().getFullYear())}</time></button>;
  const name = d?.name ?? folderOf(folder)?.name ?? "";
  const press = async () => {
    if (!fold) { setFold(true); if (!PHONE) setTimeout(() => box.current?.focus({ preventScroll: true }), 60); return; }
    if (await copy(text ?? d!.text)) setFold(false);
  };
  return (
    <aside className="panel pickup" ref={sheet} aria-label={tr("Where was I")} aria-busy={!d && !wrong}>
      <header>
        <span className="who">{(d || !thread) && <Dot color={tintOf(d ? d.folderId : folder)} size={9} />} <b>{name}</b></span>
        <button className="quiet icon" aria-label={tr("Close")} onClick={close}><svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.4" /></svg></button>
      </header>
      {wrong && !d && <p className="soft">{wrong === "gone" ? tr("This is no longer in the record.") : <>{tr("Couldn't look that up.")}{" "}<button className="link" onClick={() => setAgain((n) => n + 1)}>{tr("Try again")}</button></>}</p>}
      {d && (
        <div className="panel-body">
          {d.last ? (
            <section {...lit(d.last.id)}>
              <h3>{tr("You last wrote")}{" "}<button className="when" title={tr("Open this entry")} onClick={() => open(d.last!.id)}>{full(d.last.ts)}, {clock(d.last.ts)}{inSource(d.last.source) && `,${inSource(d.last.source)}`}</button></h3>
              <div className="last" dir="auto"><Words text={all ? d.last.text : d.last.short ?? d.last.text} /></div>
              {d.last.short && !all && <button className="link" onClick={() => setAll(true)}>{tr("Show all")}</button>}
            </section>
          ) : <p className="soft">{tr("Nothing written by you here yet.")}{d.file && <>{tr("The newest file is")}{" "}<button className="link" onClick={() => open(d.file!.id)}>{d.file.title}</button>.</>}</p>}
          {d.answer && <section {...lit(d.answer.id)}><h3>{tr("The answer began")}{" "}<button className="when" title={tr("Open this entry")} onClick={() => open(d.answer!.id)}>{d.last && full(d.last.ts) !== full(d.answer.ts) && `${full(d.answer.ts)}, `}{clock(d.answer.ts)}</button></h3><p className="began" dir="auto">{plain(d.answer.text)}</p></section>}
          {d.settled.length > 0 && <section><h3>{tr("Settled")}</h3>{d.settled.map(row)}</section>}
          {d.open.length > 0 && <section><h3>{tr("Still open")}</h3>{d.open.map(row)}</section>}
          {d.notes.length > 0 && <section><h3>{tr("Notes")}</h3>{d.notes.map((n) => <button className="picked-line" key={n.id} onClick={() => go({ screen: "notes", note: n.id })}><Dot color={tintOf(d.folderId)} /><span dir="auto">{n.title}</span></button>)}</section>}
        </div>
      )}
      {d?.last && (
        <footer>
          <div className="drops" data-open={fold} inert={!fold}><div>
            <textarea ref={box} dir="auto" aria-label={tr("What will be copied")} value={text ?? d.text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setFold(false); } }} />
          </div></div>
          <div className="row">
            <button className="solid" aria-expanded={fold} onClick={() => void press()}>{done ? tr("Copied") : fold ? tr("Copy") : tr("Copy for a new chat")}</button>
            {fold ? <button className="quiet" onClick={() => { setFold(false); setText(null); }}>{tr("Cancel")}</button> : <>
              {d.back && "url" in d.back && <a className="btn line" href={d.back.url} target="_blank" rel="noreferrer">{tr("Open in {0}", d.back.in)}</a>}
              {reads && <button className="quiet" onClick={() => { set({ chatOpen: true }); ask(thread ? tr("Sum up where I was in the conversation “{0}”.", d.name) : tr("Sum up where I was with {0}.", d.name)); }}>{tr("Sum it up")}</button>}
            </>}
          </div>
          {!PHONE && d.back && "run" in d.back && <div className="run"><code>{d.back.run}</code><button className="quiet" onClick={() => void copyRun((d.back as { run: string }).run).catch(fail)}>{ran ? tr("Copied") : tr("Copy")}</button></div>}
        </footer>
      )}
    </aside>
  );
}

/** In the heading, when one project is chosen and it isn't open yet. */
export function WhereButton() {
  const folder = useApp((a) => oneProject(a.view.filter)), on = useApp((a) => !!a.view.pickup);
  return folder && !on ? <button className="line" onClick={() => go({ pickup: { folder }, entry: undefined })}>{tr("Where was I")}</button> : null;
}
