import type { UpdateState } from "../../shared/release.ts";
import { leavePast, play } from "./past.ts";
import { Icon, type IconName } from "./icons.tsx";
import { Component, type ReactNode, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { SPACES } from "../../shared/spaces.ts";
import type { Screen } from "../../shared/types.ts";
import { Chat, engineName } from "./chat.tsx";
import { EntryPanel } from "./entry.tsx";
import { WhereWasI } from "./pickup.tsx";
import { Intro } from "./intro.tsx";
import { Checking } from "./checking.tsx";
import { Reviewing } from "./reviewing.tsx";
import { Palette } from "./palette.tsx";
import { aloneWith } from "./picture.tsx";
import { Quick, openQuick } from "./quick.tsx";
import { MAC, PHONE, UPDATER } from "./device.ts";
import { flush } from "./drafts.ts";
import { HandedOver } from "./handed.tsx";
import { Tabs } from "./phone.tsx";
import { brain, calm, clear, setSky } from "./flight.ts";
import { Stage, type Trip } from "./stage.tsx";
import { blind, closeTable, get, go, goHome, holdToast, num, run, set, setSpace, setSpaces, stepBack, useApp } from "./store.ts";
import { Talk, closeTalk } from "./talk.tsx";
import { Dot, Mark, Popover, Switch } from "./ui.tsx";
import { BringIn } from "./views/bring-in.tsx";
import { Drops } from "./views/files.tsx";
import { Connections } from "./views/connections.tsx";
import { Next } from "./views/next.tsx";
import { Notes } from "./views/notes.tsx";
import { Review } from "./views/review.tsx";
import { TableView } from "./views/table.tsx";
import { Timeline } from "./views/timeline.tsx";
import { Waves } from "./views/waves.tsx";
import { Write } from "./views/write.tsx";
import { tr } from "../../shared/lang.ts";

const NAV: [Screen, string][] = [["brain", tr("Brain")], ["notes", tr("Notes")], ["write", tr("Write")], ["next", tr("What's next")]];
const MORE: [Screen, string][] = [["timeline", tr("Timeline")], ["review", tr("Review")], ["connections", tr("Connections")]];
/** Waves open over the brain when they are asked for, so they have no page of their own. */
const onBrain = (s: Screen) => s === "waves";

/** The name in the corner. Each click moves on to the next space. */
function Brand() {
  const space = useApp((a) => a.space), at = Math.max(0, SPACES.findIndex((s) => s.id === space));
  const s = SPACES[at], next = SPACES[(at + 1) % SPACES.length];
  const [seen, setSeen] = useState({ now: s.id, old: "" });
  if (seen.now !== s.id) setSeen({ now: s.id, old: seen.now });
  const old = SPACES.find((x) => x.id === seen.old);
  const word = (x: typeof s, name: string) => <span key={name + x.id + seen.now} className={name} aria-hidden={name === "old" || undefined}>{[...x.word].map((c, i) => <b key={i} style={{ color: x.color ? `var(--one, ${x.color})` : undefined, animationDelay: `${i * 28 + (name === "new" ? 70 : 0)}ms` }}>{c}</b>)}</span>;
  return (
    <button className="brand" title={tr("{0}. Click for {1}.", tr(s.about), next.word ? tr("mindspeck {0}", next.word) : tr("everything"))} onClick={() => { setSpace(next.id); if (get().view.screen !== "brain") go({ screen: "brain" }); }}>
      <Mark /> <span>{tr("mindspeck")}<span className="word">{old && word(old, "old")}{old ? word(s, "new") : word(s, "still")}</span></span>
    </button>
  );
}
/** Which projects belong to the space you are in. */
function SpaceFoot() {
  const space = useApp((a) => a.space), spaces = useApp((a) => a.spaces), folders = useApp((a) => a.server?.folders), brain = useApp((a) => a.brain);
  const [pick, setPick] = useState(false);
  const s = SPACES.find((x) => x.id === space);
  if (!s || s.id === "all" || !folders) return null;
  const own = spaces[s.id] ?? [];
  return (
    <div className="space-foot">
      <span><b>{tr(s.about)}</b> {num(brain?.ids.length ?? 0)}</span>
      {s.hint && <button className="link" onClick={() => setPick(!pick)}>{tr("Choose projects")}</button>}
      <button className="link" onClick={() => setSpace("all")}>{tr("Show everything")}</button>
      {pick && s.hint && (
        <Popover close={() => setPick(false)} className="space-pick">
          <h2>{tr("In mindspeck {0}", s.word)}</h2>
          <ul>{folders.filter((f) => f.count).map((f) => <li key={f.id}><label><input type="checkbox" checked={own.includes(f.id)} onChange={() => setSpaces({ ...spaces, [s.id]: own.includes(f.id) ? own.filter((x) => x !== f.id) : [...own, f.id] })} /><Dot color={f.color} /><span>{f.name}</span></label></li>)}</ul>
        </Popover>
      )}
    </div>
  );
}

/** An error in one page shows here instead of leaving the page before it on screen. */
class Page extends Component<{ name: string; children: ReactNode }, { broke: string | null }> {
  state = { broke: null as string | null };
  static getDerivedStateFromError = (e: Error) => ({ broke: e.message });
  componentDidUpdate(before: { name: string }) { if (before.name !== this.props.name && this.state.broke) this.setState({ broke: null }); }
  render() { return this.state.broke ? <div className="empty"><h1>{tr("This page ran into a problem")}</h1><p>{tr("Your record is safe. Try again, or open another page.")}</p><button className="line" onClick={() => this.setState({ broke: null })}>{tr("Try again")}</button></div> : this.props.children; }
}

/** The table you asked for, until you close it. */
function TableTab() {
  const open = useApp((a) => !!a.view.table), here = useApp((a) => a.view.screen === "table");
  const [there, setThere] = useState(open);
  if (open && !there) setThere(true);
  // With no motion there is no end of it to wait for.
  if (!open && there && calm()) setThere(false);
  if (!there) return null;
  return (
    <div className={`nav-table ${open ? "" : "gone"}`} onAnimationEnd={(e) => { if (!open && e.target === e.currentTarget) setThere(false); }}>
      <div>
        <button aria-current={here ? "page" : undefined} onClick={() => go({ screen: "table" })}><Icon of="table" /><span>{tr("Table")}</span></button>
        <button className="x" aria-label={tr("Close the table")} title={tr("Close the table")} onClick={closeTable}><svg width="9" height="9" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.6" /></svg></button>
      </div>
    </div>
  );
}

const CROSS = <svg width="9" height="9" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.6" /></svg>;
/** What a restart would cut off, and what to wait for. */
const useDoing = () => useApp((a) => (a.server?.importing ? "import" : a.server?.sorting ? "sorting" : a.past?.film ? "film" : a.busy ? "answer" : ""));
const WAIT: Record<string, string> = { import: tr("Wait until your chats are in"), sorting: tr("Wait until your chats are sorted"), film: tr("Wait until your video is saved"), answer: tr("Wait until your AI has answered") };

/** Shows only when there is something to say about updates. */
function Update() {
  const [u, setU] = useState<UpdateState | null>(null), [shut, setShut] = useState(""), [all, setAll] = useState(false), doing = useDoing();
  useEffect(() => UPDATER?.updates?.(setU), []);
  const key = u ? `${u.now}${u.to ?? ""}` : "";
  // "Nothing new" goes away by itself.
  useEffect(() => { if (u?.now !== "newest") return; const t = setTimeout(() => setShut(key), 6000); return () => clearTimeout(t); }, [u]);
  useEffect(() => { if (u?.now === "checking") setShut(""); }, [u?.now]);
  if (!u || u.now === "none" || shut === key) return null;
  const going = u.now === "fetching" || u.now === "starting", p = u.now === "starting" ? 1 : u.part ?? 0, stop = u.now === "fetching" && !PHONE && window.desktop?.stopUpdate;
  const cross = stop ? tr("Stop the download") : tr("Close"), news = u.now === "found" ? u.news ?? [] : [], ready = u.now === "ready", offers = u.now === "found" || (u.now === "failed" && !!u.to);
  return (
    <div className={PHONE ? "update afloat" : "update"} role="status">
      {(!going || stop) && u.now !== "checking" && <button className="x" aria-label={cross} title={cross} onClick={() => (stop ? stop() : setShut(key))}>{CROSS}</button>}
      <b>{{ checking: tr("Looking for updates"), newest: tr("You have the newest version"), found: tr("Version {0} is here", u.to), fetching: u.to ? tr("Getting version {0}", u.to) : tr("Getting the new version"), ready: tr("Version {0} is ready", u.to), starting: PHONE ? tr("Ready to install") : tr("Closing to update"), updated: tr("Updated to {0}", u.version), failed: tr("Update problem"), none: "" }[u.now]}</b>
      {u.now === "newest" && <p>{tr("Mindspeck {0}", u.version)}</p>}
      {u.now === "failed" && <p>{u.why}</p>}
      {going && <><div className="bar"><i style={{ transform: `scaleX(${p})` }} /></div><p>{u.now === "starting" ? PHONE ? tr("Android asks you to confirm. If it says Mindspeck may not install apps, allow it there and go back.") : tr("It opens again by itself.") : `${Math.round(p * 100)}%`}</p></>}
      {offers && <button className="solid" onClick={() => UPDATER!.installUpdate!()}>{u.now === "failed" ? tr("Try again") : tr("Update")}</button>}
      {ready && <><button className="solid" disabled={!!doing} title={WAIT[doing]} onClick={() => { flush(); UPDATER!.installUpdate!(); }}>{tr("Restart now")}</button><p>{tr("{0}Or it installs when you close Mindspeck.", doing ? `${WAIT[doing]}. ` : "")}</p></>}
      {news.length > 0 && <ul>{(all ? news : news.slice(0, 3)).map((n) => <li key={n}>{n}</li>)}</ul>}
      {news.length > 3 && !all && <button className="link" onClick={() => setAll(true)}>{tr("See all")}</button>}
    </div>
  );
}

/** How large all words are, in the app's own window. */
function TextSize() {
  const [n, setN] = useState(1);
  useEffect(() => { void window.desktop!.textSize!(0).then(setN); return window.desktop!.sized!(setN); }, []);
  const step = (by: number, name: string, sign: string) => <button aria-label={name} title={name} disabled={by < 0 ? n <= 0.9 : n >= 1.5} onClick={() => void window.desktop!.textSize!(by).then(setN)}><svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true"><path d={sign} stroke="currentColor" strokeWidth="1.5" /></svg></button>;
  return <div className="text-size" role="group" aria-label={tr("Text size")} title={tr("How large all words are")}><Icon of="text" /><span>{tr("Text")}</span>{step(-1, tr("Smaller text"), "M1 6h10")}<b aria-live="polite">{Math.round(n * 100)}%</b>{step(1, tr("Larger text"), "M1 6h10M6 1v10")}</div>;
}

/** Keys that open a box for a thought in every program, in the app's own window. */
function Anywhere() {
  const [at, setAt] = useState({ on: false, held: false }), keys = <kbd>{MAC ? tr("⌘ Shift Space") : tr("Ctrl Shift Space")}</kbd>;
  useEffect(() => { void window.desktop!.anywhere!().then(setAt); }, []);
  return (
    <div className="anywhere">
      <div><Icon of="write" /><span>{tr("Quick thought")}</span><Switch on={at.on} label={tr("Quick thought in any program")} onChange={(on) => void window.desktop!.anywhere!(on).then(setAt)} /></div>
      <p>{at.held ? <>{tr("Another program already uses {0}.", keys)}</> : at.on ? <>{tr("Press {0} in any program.{1}", keys, !MAC && ` ${tr("Mindspeck stays by the clock when you close it.")}`)}</> : <>{tr("Write one in any program with {0}.", keys)}</>}</p>
    </div>
  );
}

const More = ({ row, close, children }: { row: boolean; close: () => void; children: ReactNode }) => (row ? <Popover className="nav-more" close={close}>{children}</Popover> : <div className="nav-more">{children}</div>);
/** Whether the window is so narrow that the menu is a row, as in the 760 px rules of the stylesheet. */
const ROW = matchMedia("(max-width: 760px)"), onRow = (f: () => void) => { ROW.addEventListener("change", f); return () => ROW.removeEventListener("change", f); };

function Nav() {
  const screen = useApp((a) => a.view.screen);
  const server = useApp((a) => a.server);
  const stale = server?.notes.filter((n) => n.stale).length ?? 0;
  const w = server?.working;
  const imp = server?.importing, sorting = server?.sorting;
  const ai = server?.engine ?? "none", owner = ai === "gemini" ? server?.gemini : server?.claude, ready = ai !== "none" && ((ai !== "claude" && ai !== "gemini") || !!owner?.in);
  const idle = ready && blind(server!) ? <>{tr("{0} can't read your record yet.", engineName(ai, server?.claudeModel))}{" "}<button className="link" onClick={() => set({ chatOpen: true })}>{tr("Change that")}</button></> : ready ? <><b>{engineName(ai, server?.claudeModel)}</b>{" "}{tr("is ready")}</> : ai === "none" ? tr("No AI running now") : owner?.signing ? tr("Signing in to {0}", ai === "gemini" ? "Google" : "Claude") : `${owner?.known ? "" : `${tr("Checking")} `}${ai === "gemini" ? "Gemini" : "Claude"}${owner?.known ? ` ${tr("is signed out")}` : ""}`;
  const inMore = MORE.some(([id]) => id === screen);
  const [wide, setWide] = useState(false), tour = useApp((a) => a.tour), toured = tour > 0 || !!localStorage.getItem("dotmind.toured");
  // In a row the rest hangs under it as a list, only while it is asked for.
  const row = useSyncExternalStore(onRow, () => ROW.matches), more = wide || (inMore && !row), shut = useCallback(() => setWide(false), []);
  useEffect(() => { if (row) setWide(false); }, [row, screen]);
  const page = (id: Screen, label: string, n = 0) => (
    <button key={id} aria-current={screen === id || (id === "brain" && onBrain(screen)) ? "page" : undefined} onClick={() => go(id === "write" && screen !== id ? { screen: id, note: undefined } : { screen: id })}>
      <Icon of={id as IconName} /><span>{label}</span>{n > 0 && <em>{n}</em>}
    </button>
  );
  return (
    <nav className="nav" aria-label={tr("Pages")}>
      <Brand />
      <button className="search-btn" onClick={() => set({ palette: true })}><span>{tr("Ask or search")}</span><kbd>{MAC ? "⌘ K" : tr("Ctrl K")}</kbd></button>
      <div className="nav-group">{NAV.map(([id, label]) => page(id, label))}<TableTab /></div>
      <div className="nav-group rest-of">
        {page("bring-in", tr("Add"))}
        <button aria-expanded={more} aria-current={row && inMore ? "true" : undefined} onClick={() => setWide(!wide)}><Icon of="more" /><span>{tr("More")}</span>{!more && stale > 0 && <em>{stale}</em>}</button>
        {more && <More row={row} close={shut}>
          {/* A small window has no foot, so its two ways out are here. */}
          {server?.record === "sample" && <button className="slim" title={tr("This is a sample record. None of it is yours.")} onClick={goHome}>{tr("Go to my record")}</button>}
          {ai === "none" && <button className="slim" onClick={() => set({ chatOpen: true, engines: true })}>{tr("Connect an AI")}</button>}
          {MORE.map(([id, label]) => page(id, label, id === "review" ? stale : 0))}{UPDATER?.checkUpdate && <button title={tr("Look for a new version of Mindspeck")} onClick={() => UPDATER!.checkUpdate!()}><Icon of="update" /><span>{tr("Check for updates")}</span></button>}{window.desktop?.showLog && <button title={tr("What Mindspeck wrote down about its own starts and errors. None of your words are in it.")} onClick={() => window.desktop!.showLog!()}><Icon of="log" /><span>{tr("Show the log")}</span></button>}{window.desktop?.textSize && <TextSize />}{window.desktop?.anywhere && <Anywhere />}</More>}
      </div>
      <div className="nav-foot">
        <Update />
        <SpaceFoot />
        {server?.record === "sample" && (
          <div className="sample">
            <p>{tr("This is a sample record. None of it is yours.")}</p>
            <button onClick={goHome}>{tr("Go to my record")}</button>
            {!toured && <button onClick={() => { localStorage.setItem("dotmind.toured", "1"); go({ screen: "brain", entry: undefined }); set({ tour: 1, viewMenu: false, shut: true }); }}>{tr("Show me around")}</button>}
          </div>
        )}
        <div className={`status ${w || imp || sorting || ready ? "busy" : ""}`} aria-live="polite">
          <i />
          <span>{imp ? tr("Bringing in {0} of {1}", num(imp.done), num(imp.total)) : sorting ? <><b>{sorting.by ?? "Claude"}</b> {sorting.stage === "folders" ? tr("is choosing projects") : sorting.stage === "chats" ? tr("sorting, {0} of {1}", num(sorting.done), num(sorting.total)) : tr("writing notes, {0} of {1}", num(sorting.done), num(sorting.total))}</> : w ? <><b>{w.agent}</b> {w.doing}</> : ready ? idle : <button className="link" onClick={() => set({ chatOpen: true, engines: true })}>{ai === "none" ? tr("Connect an AI") : idle}</button>}</span>
        </div>
      </div>
    </nav>
  );
}

export function App() {
  const view = useApp((a) => a.view);
  const server = useApp((a) => a.server);
  const offline = useApp((a) => a.offline);
  const toast = useApp((a) => a.toast);
  const palette = useApp((a) => a.palette);
  // Its own edits add to the changes it shows, so the first one names it.
  const reviewing = useApp((a) => a.review?.ids[0]);
  const checking = useApp((a) => !!a.checks?.open), intro = useApp((a) => a.intro);
  useApp((a) => `${a.look.palette}${a.look.one}${a.look.oneAll}${JSON.stringify(a.look.own)}${a.look.page}`);
  const chatOpen = useApp((a) => a.chatOpen), talk = useApp((a) => a.talk), doing = useDoing();
  useEffect(() => { window.desktop?.doing?.(doing); }, [doing]);
  // Between the brain and a table the dots themselves make the trip.
  const [way, setWay] = useState<{ now: Screen; trip: Trip }>({ now: view.screen, trip: null }), landed = () => setWay((w) => ({ ...w, trip: null }));
  if (way.now !== view.screen) setWay({ now: view.screen, trip: calm() ? null : way.now === "brain" && view.screen === "table" ? "out" : way.now === "table" && view.screen === "brain" ? "back" : null });
  useEffect(() => { if (!way.trip) { clear(); brain.away(false); } if (view.screen !== "brain") { if (get().past) leavePast(); if (get().flying) set({ flying: false }); } }, [view.screen]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (get().intro) return;
      if (get().quick && e.key === "Escape") { if (!e.isComposing) set({ quick: 0 }); return; }
      const at = e.target as HTMLElement, typing = !!at.closest?.("textarea, input:not([type=range], [type=checkbox], [type=radio], [type=color])");
      // The first Escape only leaves the field. What is open around it stays open.
      if (e.key === "Escape" && typing && !get().palette) { at.blur(); return; }
      if (get().review) { if (e.key === "Escape") set({ review: null }); return; }
      const a = get(), plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && !e.isComposing;
      if (plain && (e.key.toLowerCase() === "h" || (e.code === "KeyH" && /[^\x00-\x7f]/.test(e.key))) && !a.palette && !a.quick && !a.checks?.open && !a.flying && !at.closest("input:not([type=range], [type=checkbox], [type=radio], [type=color]), textarea, select, [contenteditable]")) { e.preventDefault(); aloneWith(); return; }
      if (a.alone && e.key === "Escape" && !a.palette && !a.quick) { set({ alone: false }); return; }
      if (get().flying) { if (e.key === "Escape") { if (get().view.entry) go({ entry: undefined }); else if (get().view.pickup) go({ pickup: undefined }); else set({ flying: false }); } return; }
      const past = get().past;
      if (past && !get().palette) {
        if (e.key === "Escape") { if (get().view.entry) go({ entry: undefined }); else if (get().view.pickup) go({ pickup: undefined }); else if (get().viewMenu) set({ viewMenu: false }); else leavePast(); return; }
        if (e.key === " " && !at.closest("input, textarea, select, button")) { e.preventDefault(); play(); return; }
      }
      // The key is the one with the N on it, also on a keyboard with other letters.
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && !e.isComposing && (e.key.toLowerCase() === "n" || (e.code === "KeyN" && /[^\x00-\x7f]/.test(e.key))) && !get().palette && !get().quick && !get().checks?.open && !get().tour && !(e.target as HTMLElement).closest("input:not([type=range], [type=checkbox], [type=radio], [type=color]), textarea, select, [contenteditable]")) { e.preventDefault(); openQuick(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); set({ palette: !get().palette }); }
      else if (e.key === "Escape" && !get().palette) {
        const v = get().view;
        if (get().chatOpen && !PHONE && innerWidth <= 1080) set({ chatOpen: false }); else if (get().tour) set({ tour: 0 }); else if (get().talk) closeTalk(); else if (get().viewMenu && v.screen === "brain" && !v.entry) set({ viewMenu: false }); else if (v.entry) go({ entry: undefined }); else if (v.pickup) go({ pickup: undefined }); else if (onBrain(v.screen) || v.screen === "table") go({ screen: "brain" }); else if (v.screen === "brain") stepBack();
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z" && get().view.screen !== "write" && !get().checks?.open && !get().palette && !(e.target as HTMLElement).closest("input, textarea, select")) { e.preventDefault(); void run("undo"); }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);

  useEffect(() => { document.title = `${[...NAV, ...MORE, ["bring-in", tr("Add")], ["table", tr("Table")], ["waves", tr("Your focus over time")]].find(([id]) => id === view.screen)?.[1] ?? tr("Brain")}, Mindspeck`; }, [view.screen]);

  if (!server) {
    return (
      <div className="cold">
        <Mark size={128} />
        {offline && <><p>{tr("Mindspeck isn't running.")}</p><p className="soft">{tr("Close this window and open Mindspeck again.")}</p></>}
      </div>
    );
  }
  const s = view.screen, sample = PHONE && server.record === "sample";
  const said = toast && (
    <div className="toast" key={toast.key} onMouseEnter={() => holdToast(true)} onMouseLeave={() => holdToast(false)} onFocus={() => holdToast(true)} onBlur={() => holdToast(false)}>
      <span>{toast.text}</span>
      {toast.undo && <button onClick={() => { set({ toast: null }); toast.undo!(); }}>{toast.label ?? tr("Undo")}</button>}
    </div>
  );
  return (
    <>
    <div className={`app ${chatOpen ? "with-chat" : ""} ${sample ? "sampled" : ""}`} inert={intro}>
      {PHONE ? <>{sample && <p className="sample-line">{tr("Sample record")}<button className="link" onClick={goHome}>{tr("Go to my record")}</button></p>}<Update /><Tabs /></> : <Nav />}
      <main className="main">
        {offline && <div className="offline" role="alert">{tr("Lost the connection to Mindspeck. Trying again.")}</div>}
        <Stage awake={s === "brain"} trip={way.trip} landed={landed} />
        <Page name={s}>
        {s === "table" && <TableView arriving={way.trip === "out"} landed={landed} />}
        {s === "waves" && <Waves />}
        {s === "timeline" && <Timeline />}
        {s === "notes" && <Notes />}
        {s === "write" && <Write key={view.note ?? 0} />}
        {s === "next" && <Next />}
        {s === "review" && <Review />}
        {s === "bring-in" && <BringIn />}
        {s === "connections" && <Connections />}
        </Page>
        <canvas className="sky" ref={setSky} aria-hidden="true" />
        {view.entry ? <EntryPanel id={view.entry} /> : view.pickup && <WhereWasI {...view.pickup} />}
        {talk > 0 && <Talk id={talk} />}
        {!intro && said}
      </main>
      <Chat />
      {palette && <Palette />}
      <Quick />
      {PHONE && <HandedOver />}
      {checking && <Checking />}
      {reviewing && <Reviewing key={reviewing} />}
    </div>
    {/* Nothing behind the introduction can be pressed, so its messages stand beside it. */}
    {intro && <><Intro />{said}</>}
    <Drops />
    {/* Always here, so a screen reader hears each message as it comes. */}
    <p className="heard" role="status">{toast?.text}</p>
    </>
  );
}
