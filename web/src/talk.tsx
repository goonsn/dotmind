import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { type Entry, api, clock, count, copy, day, fail, get, go, num, set, writing } from "./store.ts";
import { PHONE } from "./device.ts";
import { Find, useFinding } from "./marks.tsx";
import { useFocusBack, whoOf } from "./ui.tsx";
import { Words } from "./words.tsx";
import { tr } from "../../shared/lang.ts";

interface Part { title: string; size: number; at: number; from: number; entries: Entry[] }
const PAGE = 60;
let shutChat = false;
/** Opens the whole conversation an entry is in. The chat makes room for it and comes back afterwards. */
export function readTalk(id: number) {
  if (!PHONE && get().chatOpen && !get().busy) { shutChat = true; set({ chatOpen: false }); }
  set({ talk: id });
}
export const closeTalk = () => set({ talk: 0 });

/** A conversation to read from start to end, opened at the message one came from. */
export function Talk({ id }: { id: number }) {
  const [d, setD] = useState<Part | null>(null), [wrong, setWrong] = useState(""), [finding, setFinding] = useFinding();
  const box = useRef<HTMLDivElement>(null), busy = useRef(false), aim = useRef<{ at: number; to: ScrollLogicalPosition } | null>(null), below = useRef<number | null>(null);
  /** Goes up with every jump. A page that was asked for before it would end up in the wrong place. */
  const turn = useRef(0);
  const part = (more: string) => api<Part>(`thread?id=${id}${more}`);
  const scroll = () => { const a = aim.current, el = a && box.current?.querySelector(`[data-at="${a.at}"]`); if (el) { el.scrollIntoView({ block: a!.to }); aim.current = null; } };
  const jump = (at: number, to: ScrollLogicalPosition = "start") => {
    aim.current = { at, to };
    const mine = ++turn.current;
    if (d && at >= d.from && at < d.from + d.entries.length) { busy.current = false; scroll(); more(); return; }
    busy.current = true;
    part(`&n=${PAGE}&from=${Math.max(0, at - (to === "end" ? PAGE - 1 : 10))}`).then((r) => { if (mine === turn.current) { busy.current = false; setD(r); } }, (e) => { if (mine === turn.current) { busy.current = false; fail(e); } });
  };
  const start = () => { const mine = ++turn.current; busy.current = false; setWrong(""); part("").then((r) => { if (mine !== turn.current) return; aim.current = { at: r.at, to: "start" }; setD(r); }, (e) => { if (mine === turn.current) setWrong((e as Error).message); }); };
  useEffect(() => { setD(null); start(); }, [id]);
  useFocusBack();
  // Whichever way it closes, by its cross or by going to another page.
  useEffect(() => () => { if (shutChat && innerWidth > 1080) set({ chatOpen: true }); shutChat = false; }, []);
  useEffect(() => { if (!writing()) box.current?.focus({ preventScroll: true }); }, []);
  // What is put on top must not push away what is being read.
  useLayoutEffect(() => {
    const el = box.current;
    if (!d || !el) return;
    if (below.current !== null) { el.scrollTop = el.scrollHeight - below.current; below.current = null; }
    scroll();
    more();
  }, [d]);
  function more() {
    const el = box.current;
    if (!d || !el || busy.current) return;
    const end = d.from + d.entries.length, up = d.from > 0 && el.scrollTop < 900;
    if (!up && (end >= d.size || el.scrollHeight - el.scrollTop - el.clientHeight > 900)) return;
    const from = up ? Math.max(0, d.from - PAGE) : end;
    busy.current = true;
    const mine = turn.current;
    part(`&from=${from}&n=${up ? d.from - from : PAGE}`).then((r) => {
      if (mine !== turn.current) return;
      busy.current = false;
      if (up) below.current = box.current ? box.current.scrollHeight - box.current.scrollTop : null;
      setD((x) => x && ({ ...x, size: r.size, from: up ? r.from : x.from, entries: up ? [...r.entries, ...x.entries] : [...x.entries, ...r.entries] }));
    }, (e) => { if (mine === turn.current) { busy.current = false; fail(e); } });
  }
  const all = async () => {
    const out: Entry[] = [];
    for (let r: Part; ;) { r = await part(`&from=${out.length}&n=100`); out.push(...r.entries); if (!r.entries.length || out.length >= r.size) break; }
    await copy(out.map((e) => `${whoOf(e)}, ${day(e.ts)} ${clock(e.ts)}\n${e.text}`).join("\n\n"), tr("Conversation"));
  };
  let last = "";
  return (
    <aside className="panel talk" aria-label={tr("Conversation")}>
      <header>
        <div><h2 dir="auto">{d?.title || tr("Conversation")}</h2>{d && <p className="soft">{count(d.size, tr("message"), tr("messages"))}</p>}</div>
        <button className="quiet icon" aria-label={tr("Close")} onClick={closeTalk}><svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.4" /></svg></button>
      </header>
      {d && <div className="talk-bar">
        <button className="line" onClick={() => jump(0)}>{tr("Start")}</button><button className="line" onClick={() => jump(d.size - 1, "end")}>{tr("End")}</button>
        {finding ? <Find box={box} close={() => { setFinding(false); box.current?.focus({ preventScroll: true }); }} drawn={d} to={(at) => jump(at, "center")} ask={(q) => api<number[]>("thread/find", { id, q })} /> : <button className="line" onClick={() => setFinding(true)}>{tr("Find")}</button>}
        <button className="line right" onClick={() => void all().catch(fail)}>{tr("Copy")}</button>
      </div>}
      <div className="panel-body" ref={box} tabIndex={0} onScroll={more}>
        {wrong && <p className="soft">{wrong} <button className="link" onClick={start}>{tr("Try again")}</button></p>}
        {d?.entries.map((e, i) => {
          const today = day(e.ts), fresh = today !== last;
          last = today;
          return (
            <article key={e.id} data-at={d.from + i} className={e.id === id ? "on" : ""}>
              {fresh && <h3>{today}</h3>}
              <header><button className="link" title={tr("Open this message")} onClick={() => { closeTalk(); go({ entry: e.id }); }}>{whoOf(e)}</button><time>{clock(e.ts)}</time><span>{num(d.from + i + 1)}</span></header>
              <div dir="auto"><Words text={e.text} /></div>
            </article>
          );
        })}
      </div>
    </aside>
  );
}
