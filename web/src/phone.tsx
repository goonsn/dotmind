import { useEffect } from "react";
import type { Screen } from "../../shared/types.ts";
import { Icon, type IconName } from "./icons.tsx";
import { engineName } from "./chat.tsx";
import { PHONE, UPDATER } from "./device.ts";
import { standing, syncNow } from "./devices.tsx";
import { leavePast } from "./past.ts";
import { get, go, set, useApp } from "./store.ts";

if (PHONE) document.documentElement.classList.add("phone");

/** The bar at the bottom, in reach of a thumb. */
export function Tabs() {
  const screen = useApp((a) => a.view.screen), chat = useApp((a) => a.chatOpen), menu = useApp((a) => a.viewMenu);
  const stale = useApp((a) => a.server!.notes.filter((n) => n.stale).length);
  const more = useApp((a) => a.more), setMore = (on: boolean) => set({ more: on });
  useEffect(() => { setMore(false); }, [screen, menu]);
  const at = more ? "more" : chat ? "ask" : screen === "notes" ? "notes" : screen === "write" ? "write" : screen === "next" ? "next" : screen === "brain" || screen === "waves" ? "brain" : "more";
  const to = (s: Screen) => { set({ chatOpen: false, viewMenu: false }); setMore(false); go({ screen: s, entry: undefined, note: undefined }); };
  const tab = (id: IconName, label: string, act: () => void, n = 0) => (
    <button key={id} aria-current={at === id ? "page" : undefined} onClick={act}><Icon of={id} size={24} /><span>{label}</span>{n > 0 && <em>{n}</em>}</button>
  );
  return (
    <>
      {more && <More to={to} stale={stale} close={() => setMore(false)} />}
      <nav className="tabbar">
        {tab("brain", "Brain", () => to("brain"))}
        {tab("notes", "Notes", () => to("notes"))}
        {tab("write", "Write", () => to("write"))}
        {tab("next", "Next", () => { set({ nextOpen: "" }); to("next"); })}
        {tab("ask", "Ask", () => { const open = !chat; to("brain"); set({ chatOpen: open }); })}
        {tab("more", "More", () => { set({ chatOpen: false, viewMenu: false }); setMore(!more); }, more ? 0 : stale)}
      </nav>
    </>
  );
}

function More({ to, stale, close }: { to: (s: Screen) => void; stale: number; close: () => void }) {
  const server = useApp((a) => a.server!), main = server.main, followed = useApp((a) => !!a.devices?.host.devices.length);
  const row = (icon: IconName, label: string, about: string, act: () => void, n = 0) => <button key={label} onClick={act}><Icon of={icon} size={24} /><b>{label}</b><span>{about}</span>{n > 0 && <em>{n}</em>}</button>;
  return (
    <>
      <button className="shade" aria-label="Close" onClick={close} />
      <section className="sheet-up more" aria-label="More">
        {main?.id ? (
          <div className="pc">
            <i className={main.now === "ok" || main.now === "syncing" ? "" : "off"} /><div><b>{main.name}</b><span>{standing(main)}</span></div>
            {main.now !== "dropped" && <button className="line" disabled={main.now === "syncing"} onClick={syncNow}>Sync now</button>}
          </div>
        ) : null}
        {row("connections", "Devices", main?.id || followed ? "What it syncs with, and all your notes in one file" : "Sync, or move all your notes in one file", () => to("connections"))}
        {row("timeline", "Timeline", "Everything by day", () => to("timeline"))}
        {row("review", "Review", "Notes with newer entries", () => to("review"), stale)}
        {row("bring-in", "Add", "A chat export or a file", () => to("bring-in"))}
        {row("ask", "AI", server.engine !== "none" ? `${engineName(server.engine, server.claudeModel)}, through ${main!.name}` : main?.id ? "Off. Plain commands still work" : "Connect your computer to use its Claude", () => { to("brain"); set({ chatOpen: true }); })}
        {UPDATER?.checkUpdate && row("update", "Check for updates", `You have version ${window.dotmindPhone?.updater.version}`, () => { close(); UPDATER!.checkUpdate!(); })}
      </section>
    </>
  );
}

/** What the phone's back button closes, one thing at a time. Says no when there is nothing left. */
export function back(): boolean {
  const a = get(), v = a.view;
  if (a.pairing) set({ pairing: "" }); else if (a.palette) set({ palette: false }); else if (a.review) set({ review: null }); else if (a.checks?.open) set({ checks: { ...a.checks, open: false } }); else if (a.more) set({ more: false });
  else if (a.tour) set({ tour: 0 }); else if (a.chatOpen) set({ chatOpen: false }); else if (a.viewMenu && !v.entry) set({ viewMenu: false });
  else if (v.entry) go({ entry: undefined }); else if (v.note && v.screen === "notes") go({ note: undefined }); else if (a.past) leavePast();
  else if (v.screen === "next" && a.nextOpen) set({ nextOpen: "" }); else if (v.screen !== "brain") go({ screen: "brain" }); else return false;
  return true;
}
if (window.dotmindPhone) window.dotmindPhone.back = back;

/** Search, beside the button for the view menu. */
export const SearchButton = () => (
  <button className="sliders find" aria-label="Search" onClick={() => set({ palette: true })}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="6.8" cy="6.8" r="5" /><path d="M10.6 10.6L15 15" /></svg></button>
);
export const Back = ({ to, label }: { to: () => void; label: string }) => <button className="back-to" onClick={to}><svg width="8" height="13" viewBox="0 0 8 13" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M7 1L1.5 6.5 7 12" /></svg>{label}</button>;
