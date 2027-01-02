import { useEffect, useRef } from "react";
import type { Screen, View } from "../../shared/types.ts";
import { Icon, type IconName } from "./icons.tsx";
import { engineName } from "./chat.tsx";
import { PHONE, UPDATER } from "./device.ts";
import { standing, syncNow } from "./devices.tsx";
import { leavePast, picture } from "./past.ts";
import { endYear, filterBy, get, go, isFiltered, set, stepBack, useApp } from "./store.ts";
import { openQuick } from "./quick.tsx";
import { closeTalk } from "./talk.tsx";
import { useSheet } from "./pull.ts";
import { kept } from "./drafts.ts";
import { place, tr } from "../../shared/lang.ts";

if (PHONE) document.documentElement.classList.add("phone");

/** The pages one came through, for the back button. A tab at the bottom starts anew. */
let trail: View[] = [], still = false;
function walked(from: View, to: View) {
  const quiet = still, same = (v: View) => v.screen === to.screen && v.note === to.note;
  still = false;
  if (quiet || same(from)) return;
  const at = trail.findIndex(same);
  // What was saved or thrown away is not a page to go back to.
  if (at >= 0) trail.length = at; else if (from.screen !== "write" || kept(from.note ? `note:${from.note}` : from.begin ? `write:${from.begin.toLowerCase()}` : "write")) trail.push(from);
}
function walkBack() {
  const { view, server } = get();
  for (let v = trail.pop(); v; v = trail.pop()) {
    if (v.note && !server!.notes.some((n) => n.id === v!.note) || v.screen === "table" && !view.table) continue;
    still = true;
    go({ screen: v.screen, note: v.note, begin: v.begin, filter: v.filter, entry: undefined });
    return true;
  }
  return false;
}

/** The bar at the bottom, in reach of a thumb. */
export function Tabs() {
  const screen = useApp((a) => a.view.screen), chat = useApp((a) => a.chatOpen), menu = useApp((a) => a.viewMenu);
  const stale = useApp((a) => a.server!.notes.filter((n) => n.stale).length);
  const view = useApp((a) => a.view), record = useApp((a) => a.server!.record), was = useRef(view);
  useEffect(() => { walked(was.current, view); was.current = view; }, [view]);
  useEffect(() => { trail = []; }, [record]);
  const more = useApp((a) => a.more), setMore = (on: boolean) => set({ more: on });
  useEffect(() => { setMore(false); }, [screen, menu]);
  const at = more ? "more" : chat ? "ask" : screen === "notes" ? "notes" : screen === "write" ? "write" : screen === "next" ? "next" : screen === "brain" || screen === "waves" ? "brain" : "more";
  const to = (s: Screen) => { set({ chatOpen: false, viewMenu: false }); setMore(false); trail = []; still = true; go({ screen: s, entry: undefined, note: undefined }); };
  // The chat comes up over the page that is there, and leaves it as it was.
  const ask = () => { const open = !chat || more; if (open && view.entry) go({ entry: undefined }); set({ chatOpen: open, viewMenu: false, more: false }); };
  const tab = (id: IconName, label: string, act: () => void, n = 0) => (
    <button key={id} aria-current={at === id ? "page" : undefined} onClick={act}><Icon of={id} size={24} /><span>{label}</span>{n > 0 && <em>{n}</em>}</button>
  );
  return (
    <>
      {more && <More to={to} ask={ask} stale={stale} close={() => setMore(false)} />}
      <nav className="tabbar">
        {tab("brain", tr("Brain"), () => to("brain"))}
        {tab("notes", tr("Notes"), () => to("notes"))}
        {tab("write", tr("Write"), () => to("write"))}
        {tab("next", tr("Next¦the phone's short tab name for What's next"), () => { set({ nextOpen: "", swingOpen: "" }); to("next"); })}
        {tab("ask", tr("Ask"), ask)}
        {tab("more", tr("More"), () => { set({ chatOpen: false, viewMenu: false }); setMore(!more); }, more ? 0 : stale)}
      </nav>
    </>
  );
}

/** Whether the notes are safe if this phone breaks or is lost, said once and quietly. */
function Kept({ to, alone }: { to: (s: Screen) => void; alone: boolean }) {
  const { at, why } = window.dotmindPhone?.copy ?? { at: 0, why: "" };
  if (!alone && !why) return null;
  return (
    <div className="only">
      {why && <p>{at ? `${tr("The second copy is from {0}.", new Date(at).toLocaleDateString(place("en-GB"), { day: "numeric", month: "long" }))} ` : `${tr("There is no second copy yet.")} `}{why}</p>}
      {alone && <><p>{tr("Your notes are only on this phone.")}</p><button className="link" onClick={() => { to("connections"); set({ pairing: "join" }); }}>{tr("Connect a computer")}</button><button className="link" onClick={() => to("connections")}>{tr("Keep a file")}</button></>}
    </div>
  );
}

function More({ to, ask, stale, close }: { to: (s: Screen) => void; ask: () => void; stale: number; close: () => void }) {
  const server = useApp((a) => a.server!), table = useApp((a) => !!a.view.table), main = server.main, followed = useApp((a) => !!a.devices?.host.devices.length);
  const box = useRef<HTMLElement>(null); useSheet(box, close);
  const row = (icon: IconName, label: string, about: string, act: () => void, n = 0) => <button key={label} onClick={act}><Icon of={icon} size={24} /><b>{label}</b><span>{about}</span>{n > 0 && <em>{n}</em>}</button>;
  return (
    <>
      <button className="shade" aria-label={tr("Close")} onClick={close} />
      <section className="sheet-up more" ref={box} aria-label={tr("More")}>
        {main?.id ? (
          <div className="pc">
            <i className={main.now === "ok" || main.now === "syncing" ? "" : "off"} /><div><b>{main.name}</b><span>{standing(main)}</span></div>
            {main.now !== "dropped" && <button className="line" disabled={main.now === "syncing"} onClick={syncNow}>{tr("Sync now")}</button>}
          </div>
        ) : null}
        {row("connections", tr("Devices"), main?.id || followed ? tr("What it syncs with, and all your notes in one file") : tr("Sync, or move all your notes in one file"), () => to("connections"))}
        {row("timeline", tr("Timeline"), tr("Everything by day"), () => to("timeline"))}
        {table && row("table", tr("Table"), tr("The one you made last"), () => to("table"))}
        {row("review", tr("Review"), tr("Notes with newer entries"), () => to("review"), stale)}
        {row("bring-in", tr("Add"), tr("A chat export or a file"), () => to("bring-in"))}
        {row("ask", tr("AI"), server.engine.startsWith("key:") ? tr("{0} with your key", engineName(server.engine)) : server.engine !== "none" ? tr("{0}, through {1}", engineName(server.engine, server.claudeModel), main!.name) : main?.id ? tr("Off. Plain commands still work") : tr("Your computer's Claude, or an API key"), () => { ask(); if (server.engine === "none") set({ engines: true }); })}
        {UPDATER?.checkUpdate && row("update", tr("Check for updates"), tr("You have version {0}", window.dotmindPhone?.updater.version), () => { close(); UPDATER!.checkUpdate!(); })}
        <Kept to={to} alone={!main?.id && !followed && server.record === "mine" && server.ownCount + server.notes.length >= 20} />
      </section>
    </>
  );
}

/** A list or a small window that lies over the page. It listens for Escape. */
const shutPop = () => !!document.querySelector(".pop") && (document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })), true);

/** What the phone's back button closes, one thing at a time. Says no when there is nothing left. */
export function back(): boolean {
  const a = get(), v = a.view;
  if (a.pairing) set({ pairing: "" }); else if (a.quick) set({ quick: 0 }); else if (a.handed.length) set({ handed: [] }); else if (a.palette) set({ palette: false }); else if (a.review) set({ review: null }); else if (a.checks?.open) set({ checks: { ...a.checks, open: false } }); else if (a.more) set({ more: false }); else if (shutPop()) { /* it is closed */ } else if (a.talk) closeTalk(); else if (a.shot) { if (!document.querySelector(".studio[aria-busy=true]")) set({ shot: null }); } else if (a.year) endYear(); else if (a.alone) set({ alone: false });
  else if (a.tour) set({ tour: 0 }); else if (v.entry) go({ entry: undefined }); else if (a.chatOpen) set({ chatOpen: false }); else if (v.pickup) go({ pickup: undefined }); else if (a.viewMenu) set({ viewMenu: false });
  else if (a.past) leavePast();
  else if (v.screen === "next" && (v.part ? a.swingOpen : a.nextOpen)) set(v.part ? { swingOpen: "" } : { nextOpen: "" }); else if (walkBack()) { /* the page before */ } else if (v.note && v.screen === "notes") { still = true; go({ note: undefined }); } else if (v.screen !== "brain") { still = true; go({ screen: "brain" }); }
  else if (a.sight.on && !a.shut) set({ shut: true }); else if (v.filter.part || v.filter.small) stepBack(); else if (isFiltered(v.filter)) filterBy({}); else return picture.whole();
  return true;
}
if (window.dotmindPhone) window.dotmindPhone.back = back;

/** A thought in passing, in reach of the thumb. */
const useBusy = () => useApp((a) => !!(a.view.entry || a.view.pickup || a.past || a.flying || a.tour || a.palette || a.quick || a.more || a.chatOpen || a.viewMenu || a.talk));
export function Plus() {
  return useBusy() ? null : <button className="plus" aria-label={tr("Write a thought")} onClick={() => openQuick()}><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 1v16M1 9h16" stroke="currentColor" strokeWidth="1.5" /></svg></button>;
}

/** Search, beside the plus. */
export const SearchButton = () => useBusy() ? null : (
  <button className="plus find" aria-label={tr("Search")} onClick={() => set({ palette: true })}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="6.8" cy="6.8" r="5" /><path d="M10.6 10.6L15 15" /></svg></button>
);
export const Back = ({ to, label }: { to: () => void; label: string }) => <button className="back-to" onClick={to}><svg width="8" height="13" viewBox="0 0 8 13" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M7 1L1.5 6.5 7 12" /></svg>{label}</button>;
