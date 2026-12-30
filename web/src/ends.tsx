import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { End, Ends } from "../../server/ends.ts";
import { dayOf, when } from "../../shared/when.ts";
import { PHONE } from "./device.ts";
import { calm, door } from "./flight.ts";
import { goes, usePull } from "./pull.ts";
import { sounds } from "./sounds.ts";
import { api, folderOf, get, go, num, run, set, tintOf, toast, useApp } from "./store.ts";
import { Square } from "./square.tsx";
import { Dot } from "./ui.tsx";
import { tr } from "../../shared/lang.ts";

export type Loose = Ends & { total: number };
const args = (e: End) => ({ id: e.note ? `n${e.note}` : `e${e.id}`, ...(e.line && { line: e.line }) });

/** Ticks a line, or empties its square again. */
export function tick(at: { id?: number; note?: number; line?: string; nth?: number }, on: boolean) {
  if (on) { sounds.click(); if (at.id) door.pulse(at.id); }
  return run("loose_end", { id: at.note ? `n${at.note}` : `e${at.id}`, ...(at.line && { line: at.line }), ...(at.nth !== undefined && { nth: at.nth }), state: on ? "done" : "open" });
}

// ---- what is still open, asked with the rest of Today ----

const ASKED = "dotmind.asked", NONE = "dotmind.none";
/** Three questions a day at most: the first ones that were found that day. */
function daily(found: End[]): End[] {
  const day = dayOf(Date.now()), key = `${ASKED}.${get().server?.record}`;
  let was: { day: number; keys: string[] } | null = null;
  try { was = JSON.parse(localStorage[key]); } catch { /* the first time */ }
  if (was?.day !== day && found.length) { was = { day, keys: found.slice(0, 3).map((e) => e.key) }; try { localStorage[key] = JSON.stringify(was); } catch { /* asked again next time */ } }
  return was?.day === day ? found.filter((e) => was!.keys.includes(e.key)) : [];
}
export async function askEnds(): Promise<Loose | null> {
  const got = await api<Loose>("ends").catch(() => null);
  return got?.open ? { open: got.open, total: got.total, found: daily(got.found) } : null;
}
export async function reload() {
  const record = get().server?.record, got = await askEnds();
  if (got && record === get().server?.record && JSON.stringify(got) !== JSON.stringify(get().ends)) set({ ends: got });
}

// ---- rows that fold ----

interface Held { e: End; open: boolean; done: boolean }
/** Rows stay a moment after they are gone, so they can fold away, and new ones unfold. */
function useHeld(list: End[]) {
  const [held, setHeld] = useState<Held[]>(() => list.map((e) => ({ e, open: true, done: false }))), finished = useRef(new Set<string>()), keys = list.map((e) => `${e.key} ${e.text}`).join("\n");
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const has = new Set(list.map((e) => e.key)), waits = held.some((h) => h.done && !has.has(h.e.key)) && !calm() ? 250 : 0;
    setHeld((was) => {
      const old = new Map(was.map((h) => [h.e.key, h])), next: Held[] = list.map((e) => { const h = old.get(e.key); return h ? { ...h, e } : { e, open: false, done: finished.current.has(e.key) }; });
      was.forEach((h, i) => { if (!has.has(h.e.key)) next.splice(Math.min(i, next.length), 0, h); });
      return next;
    });
    // First the line is drawn through it, then it folds while the next one unfolds, so the page stays as long as it was.
    const turn = setTimeout(() => setHeld((h) => h.map((x) => ({ ...x, open: has.has(x.e.key) }))), waits + 30);
    const rest = setTimeout(() => { has.forEach((k) => finished.current.delete(k)); setHeld((h) => h.filter((x) => has.has(x.e.key)).map((x) => ({ ...x, open: true, done: false }))); }, waits + 340);
    return () => { clearTimeout(turn); clearTimeout(rest); };
  }, [keys]);
  const mark = (key: string, on: boolean) => { if (on) finished.current.add(key); else finished.current.delete(key); setHeld((h) => h.map((x) => (x.e.key === key ? { ...x, done: on } : x))); };
  return [held, mark] as const;
}

const show = (e: End) => { if (PHONE ? e.note : innerWidth <= 1080) set({ chatOpen: false }); if (e.note) go({ screen: "notes", note: e.note, entry: undefined }); else go({ entry: e.id }); };
async function put(e: End, state: "later" | "no" | "again") {
  const back = () => void put(e, "again");
  if (!await run("loose_end", { ...args(e), state })) return;
  if (state !== "again") toast(state === "later" ? tr("Gone for a week") : tr("It will not come back"), back);
  await reload();
}
const Meta = ({ e }: { e: End }) => { const f = folderOf(e.folderId); return <small><Dot color={f ? tintOf(e.folderId) : -1} /><span dir="auto">{f?.name ?? tr("Unsorted")}</span><em>, {when(e.ts, Date.now()).replace(/^on /, "").replace(/ at .*/, "")}</em></small>; };

function Row({ held: { e, open, done }, mark }: { held: Held; mark: (key: string, on: boolean) => void }) {
  const [out, setOut] = useState(false), row = useRef<HTMLDivElement>(null);
  const finish = async () => {
    if (done || !open) return;
    mark(e.key, true);
    if (await tick(e, true)) void reload(); else mark(e.key, false);
  };
  // To the right it is done, to the left it waits a week.
  const slide = (x: string, secs = 0) => { const s = row.current!.style; s.transition = secs && !calm() ? `transform ${secs}s cubic-bezier(.2,.9,.25,1)` : "none"; s.transform = x; };
  usePull(row, PHONE ? {
    axis: "x", may: () => open && !done,
    move: (by) => { slide(`translateX(${by}px)`); row.current!.parentElement!.dataset.way = by > 0 ? "done" : "later"; },
    end: (by, speed) => {
      const go = goes(by, speed, row.current!.offsetWidth);
      if (go && by < 0) { slide("translateX(-100%)", 0.18); void put(e, "later").then(() => setTimeout(() => row.current && slide("none"), 700)); return; }
      slide("none", 0.22);
      if (go) void finish();
    },
  } : null);
  useEffect(() => { if (!open) setOut(false); }, [open]);
  return (
    <div className="drops" data-open={open} data-done={done} inert={!open}><div className="end-box">
      {PHONE && <><i className="end-way">{tr("Done")}</i><i className="end-way later">{tr("Later")}</i></>}
      <div className="end" ref={row}>
        <Square on={done} label={tr("Finish: {0}", e.text)} act={() => void finish()} />
        <button className="what" aria-expanded={PHONE ? out : undefined} onClick={() => (PHONE ? setOut(!out) : show(e))}><span className="t" dir="auto"><span>{e.text}</span></span><Meta e={e} /></button>
        {!PHONE && <span className="end-does"><button onClick={() => void put(e, "later")}>{tr("Later")}</button><button onClick={() => void put(e, "no")}>{tr("Not a loose end")}</button></span>}
      </div>
      {PHONE && <div className="drops" data-open={out} inert={!out}><div><div className="end-acts"><button className="line" onClick={() => void finish()}>{tr("Done")}</button><button className="line" onClick={() => void put(e, "later")}>{tr("Later")}</button><button className="line" onClick={() => show(e)}>{tr("Open")}</button><button className="line" onClick={() => void put(e, "no")}>{tr("Not a loose end")}</button></div></div></div>}
    </div></div>
  );
}
function Ask({ held: { e, open } }: { held: Held }) {
  const keep = async () => { if (await run("loose_end", { ...args(e), state: "open" })) await reload(); };
  return (
    <div className="drops" data-open={open} inert={!open}><div>
      <div className="end meant">
        <button className="what" onClick={() => show(e)}><span className="t" dir="auto"><span>{e.text}</span></span><Meta e={e} /></button>
        <span className="end-does"><button onClick={() => void keep()}>{tr("Keep")}</button><button onClick={() => void put(e, "no")}>{tr("No")}</button></span>
      </div>
    </div></div>
  );
}

/** What is still open, under the rest of Today: three of them, or all in the same place. */
export function LooseEnds({ all, setAll }: { all: boolean; setAll: (on: boolean) => void }) {
  const ends = useApp((a) => a.ends), record = useApp((a) => a.server!.record), none = `${NONE}.${record}`, day = String(dayOf(Date.now()));
  const [held, mark] = useHeld(ends ? (all ? ends.open : ends.open.slice(0, 3)) : []), [asks] = useHeld(ends ? (all || !ends.open.length ? ends.found : ends.found.slice(0, 1)) : []);
  const total = ends?.total ?? 0, was = useRef(total);
  // The day the last one was finished it says so. The next day there is nothing to say.
  useEffect(() => { if (total) localStorage.removeItem(none); else if (was.current) localStorage.setItem(none, day); was.current = total; }, [total, record]);
  const empty = !total && (was.current > 0 || localStorage.getItem(none) === day);
  if (!ends || (!held.length && !asks.length && !empty)) return null;
  return (
    <div className="loose">
      {(held.length > 0 || empty) && <h4>{tr("Loose ends")}{all && total > 0 && <em>{num(total)}</em>}</h4>}
      {held.map((h) => <Row key={h.e.key} held={h} mark={mark} />)}
      {empty && !held.length && <p className="soft">{tr("Nothing left open.")}</p>}
      {all && total > ends.open.length && <p className="soft">{tr("The {0} newest are shown.", num(ends.open.length))}</p>}
      {!all && total > 3 && <button className="link" onClick={() => setAll(true)}>{tr("All {0}", num(total))}</button>}
      <div className="drops" data-open={asks.some((h) => h.open)}><div>
        <h4>{asks.length === 1 ? tr("Did you mean to do this?") : tr("Did you mean to do these?")}</h4>
        {asks.map((h) => <Ask key={h.e.key} held={h} />)}
      </div></div>
    </div>
  );
}
/** The whole list takes the place of Today, and starts at its top. */
export function useWhole(): [boolean, (on: boolean) => void] {
  const [all, setAll] = useState(false), record = useApp((a) => a.server!.record), left = useRef(0);
  useEffect(() => setAll(false), [record]);
  useLayoutEffect(() => { const box = document.querySelector(".msgs"); if (box) box.scrollTop = all ? 0 : left.current; }, [all]);
  return [all, (on) => { if (on) left.current = document.querySelector(".msgs")?.scrollTop ?? 0; setAll(on); }];
}
