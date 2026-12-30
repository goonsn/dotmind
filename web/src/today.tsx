import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Today } from "../../server/today.ts";
import type { View } from "../../shared/types.ts";
import { ago, dated, dayAt, dayOf, lately, when } from "../../shared/when.ts";
import { PHONE } from "./device.ts";
import { api, count, folderOf, get, go, num, set, tintOf, useApp } from "./store.ts";
import { LooseEnds, askEnds, useWhole } from "./ends.tsx";
import { Dot } from "./ui.tsx";
import { tr } from "../../shared/lang.ts";

const SEEN = "dotmind.seen", MET = "dotmind.met", HOUR = 3600_000;

// ---- when this window was last looked at ----

/** The last look, and the one before it that still counts while the last was only a moment ago. */
const seen = (): { last: number; before: number } | null => { try { const s = JSON.parse(localStorage[SEEN]); return s.last > 0 ? s : null; } catch { return null; } };
const since = (now = Date.now()) => { const s = seen(); return !s ? dayAt(dayOf(now) - 1) + 18 * HOUR : now - s.last >= 2 * HOUR ? s.last : s.before; };
let away = false, asked = 0;
function leave() { if (away || !get().server) return; away = true; try { localStorage[SEEN] = JSON.stringify({ last: Date.now(), before: since() }); } catch { /* the next one says it again */ } }
function back() { if (document.hidden) return; away = false; if (asked && Date.now() - asked > 600_000) void load(); }
addEventListener("pagehide", leave); addEventListener("blur", leave); addEventListener("focus", back);
document.addEventListener("visibilitychange", () => (document.hidden ? leave() : back()));

let turn = 0;
async function load() {
  const t = ++turn, record = get().server?.record;
  asked = Date.now();
  // The examples under it don't wait for a slow answer.
  setTimeout(() => t === turn && get().today === undefined && set({ today: null }), 1500);
  // The phone answers {} for nothing.
  const [got, ends] = await Promise.all([api<Today | null>(`today?since=${since()}`).then((g) => (g?.came ? g : null)).catch(() => get().today ?? null), askEnds()]);
  if (t === turn && record === get().server?.record && JSON.stringify([got, ends]) !== JSON.stringify([get().today, get().ends])) set({ today: got, ends });
}
/** Asks when the window opens, after an import, and when something in it was changed. What only comes in waits until the window is looked at again. */
export function useToday(): Today | null | undefined {
  const on = useApp((a) => a.look.today), today = useApp((a) => a.today), size = useApp((a) => a.whole?.ids.length ?? 0), was = useRef(size);
  const news = useApp((a) => { const s = a.server!; return `${s.record} ${!!s.importing} ${a.back} ${s.changes[0]?.id} ${s.changes.filter((c) => c.undone).length} ${s.notes.filter((n) => n.stale).length}`; });
  useEffect(() => { if (on) void load(); }, [on, news]);
  // What was erased goes at once.
  useEffect(() => { if (on && size < was.current) void load(); was.current = size; }, [size]);
  return on ? today : null;
}

// ---- in the column ----

/** The page is under the chat on a phone and in a narrow window, so the chat makes way for it. */
const show = (view: Partial<View>, over = false) => { set({ glow: null, ...((PHONE ? !over : innerWidth <= 1080) && { chatOpen: false }) }); go(view); };
const toHere = (t: Today) => show({ pickup: { thread: t.here!.thread }, entry: undefined });
const CHEVRON = <svg width="7" height="11" viewBox="0 0 7 11" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M1 1l4.5 4.5L1 10" /></svg>;

function Row({ head, light, ids, act, children }: { head: ReactNode; light?: string; ids?: number[]; act: () => void; children: ReactNode }) {
  // Its dots are lit while it is pointed at, and what was lit before comes back.
  const mine = useRef<Set<number> | null>(null), before = useRef<Set<number> | null>(null);
  const on = () => { if (PHONE || !ids?.length || mine.current) return; before.current = get().glow; set({ glow: (mine.current = new Set(ids)) }); };
  const off = () => { if (mine.current && get().glow === mine.current) set({ glow: before.current }); mine.current = null; };
  useEffect(() => off, []);
  return <button onPointerEnter={on} onPointerLeave={off} onFocus={on} onBlur={off} onClick={act}><span><b>{head}{light && <i>, {light}</i>}</b>{children}</span>{CHEVRON}</button>;
}

/** As many projects as fit on one line with their names readable, the others only counted. */
function From({ came }: { came: Today["came"] }) {
  const all = came.from.map((f) => ({ ...f, name: folderOf(f.folderId)?.name ?? tr("Unsorted") })), wide = innerWidth <= (PHONE ? 390 : 1200) && (PHONE || innerWidth > 1080) ? 43 : 51;
  let n = 0, room = wide - (came.more ? 11 : 0);
  for (const f of all) { room -= Math.min(f.name.length, 18) + num(f.n).length + 5; if (n && room < (came.more || n === all.length - 1 ? 0 : 11)) break; n++; }
  const more = came.more + all.length - n;
  return <small className="one many">{all.slice(0, n).map((f) => <span key={f.folderId}><Dot color={f.folderId ? tintOf(f.folderId) : -1} /><span dir="auto">{f.name}</span><em>{num(f.n)}</em></span>)}{more > 0 && <em>{tr("and {0} more", more)}</em>}</small>;
}

/** Where you were, what came in and what waits. It moves up and away as soon as there is something to say to the AI. */
export function TodayBlock({ today, out }: { today: Today | null | undefined; out: boolean }) {
  const [there, setThere] = useState(!out), [again, setAgain] = useState(false), [nth, setNth] = useState(0), [all, setAll] = useWhole(), some = useApp((a) => !!a.look.today && !!a.ends);
  if (!out && !there) { setThere(true); setAgain(true); }
  useEffect(() => { if (!out || !there) return; const t = setTimeout(() => setThere(false), 220); return () => clearTimeout(t); }, [out]);
  useEffect(() => setNth(0), [today?.old[0]?.id]);
  if (!there || (!today && !some)) return null;
  const ends = some && <LooseEnds key={`${all}`} all={all} setAll={setAll} />;
  if (all || !today) return <section className={`today ${out ? "gone" : ""} ${all ? "whole" : "alone"}`} aria-label={all ? tr("Loose ends") : tr("Today")} inert={out}>{all && <button className="back-to" onClick={() => setAll(false)}><svg width="8" height="13" viewBox="0 0 8 13" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M7 1L1.5 6.5 7 12" /></svg>{tr("Back")}</button>}{ends}</section>;
  const now = Date.now(), { here, came, notes } = today, old = today.old[nth % (today.old.length || 1)], from = lately(today.since, now);
  return (
    <section className={`today ${out ? "gone" : again ? "again" : ""}`} aria-label={tr("Today")} inert={out}>
      <h3>{dated(now)}</h3>
      <p>{came.ids.length ? tr("Since") : tr("Nothing new since")} {from}</p>
      {here && <Row head={tr("You were here")} ids={here.ids} act={() => toHere(today)}><small className="one"><Dot color={tintOf(here.folderId)} /><span dir="auto">{here.title}</span><em>, {when(here.ts, now)}</em></small></Row>}
      {came.ids.length > 0 && <Row head={tr("{0} came in", num(came.ids.length))} ids={came.ids} act={() => show({ screen: "timeline", filter: { ids: came.ids, label: tr("Came in since {0}", from) }, entry: undefined })}>
        <From came={came} />
      </Row>}
      {notes.n > 0 && <Row head={notes.n === 1 ? tr("1 note may be out of date") : tr("{0} notes may be out of date", num(notes.n))} act={() => show({ screen: "review", entry: undefined })}><small className="one"><span dir="auto">{notes.title}</span></small></Row>}
      {ends}
      {old && <div className="old">
        <Row head={old.same ? tr("On this day") : tr("You wrote")} light={ago(old.ts, now)} ids={[old.id]} act={() => show({ entry: old.id }, true)}><small key={old.id} className={nth ? "quoted turned" : "quoted"} dir="auto">{old.text}</small></Row>
        {today.old.length > 1 && <button className="another" onClick={() => setNth(nth + 1)}>{tr("Another")}</button>}
      </div>}
    </section>
  );
}

/** What the search window starts with while the column is closed. */
export const hereAgain = (today: Today | null | undefined) => (today?.here ? { label: tr("You were here: {0}", today.here.title), dot: tintOf(today.here.folderId) ?? -1, run: () => toHere(today) } : null);

// ---- on the phone ----

/** One line in the brain when something new came in. Once it was opened it stays away until there is more. */
export function TodayPill() {
  const today = useApp((a) => (a.look.today ? a.today : null)), record = useApp((a) => a.server!.record), key = `${MET}.${record}`;
  const chat = useApp((a) => a.chatOpen), busy = useApp((a) => !!(a.view.entry || a.view.pickup || a.past || a.year || a.shot || a.alone || a.flying || a.tour || a.palette || a.quick || a.more || a.chatOpen || a.viewMenu || a.talk || a.intro));
  const top = today?.came.ids.reduce((m, id) => Math.max(m, id), 0) ?? 0, met = +(localStorage.getItem(key) ?? 0);
  // The sheet shows the same, however it was opened.
  useEffect(() => { if (chat && top > met) localStorage.setItem(key, String(top)); }, [chat, top]);
  if (busy || !today || top <= met) return null;
  return <button className="today-pill" onClick={() => set({ chatOpen: true })}>{tr("Today: {0} new{1}", num(today.came.ids.length), today.notes.n > 0 && tr(", {0} to review", count(today.notes.n, tr("note"), tr("notes"))))}</button>;
}
