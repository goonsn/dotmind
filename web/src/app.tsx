import type { UpdateState } from "../../shared/release.ts";
import { leavePast, play } from "./past.ts";
import { Icon, type IconName } from "./icons.tsx";
import { Component, type ReactNode, useEffect, useState } from "react";
import { SPACES } from "../../shared/spaces.ts";
import type { Screen } from "../../shared/types.ts";
import { Chat, engineName } from "./chat.tsx";
import { EntryPanel } from "./entry.tsx";
import { Intro } from "./intro.tsx";
import { Checking } from "./checking.tsx";
import { Reviewing } from "./reviewing.tsx";
import { Palette } from "./palette.tsx";
import { MAC, PHONE, UPDATER } from "./device.ts";
import { Tabs } from "./phone.tsx";
import { brain, calm, clear, setSky } from "./flight.ts";
import { Stage, type Trip } from "./stage.tsx";
import { api, closeTable, fail, get, go, num, run, set, setSpace, setSpaces, useApp } from "./store.ts";
import { Dot, Mark, Popover } from "./ui.tsx";
import { BringIn } from "./views/bring-in.tsx";
import { Connections } from "./views/connections.tsx";
import { Next } from "./views/next.tsx";
import { Notes } from "./views/notes.tsx";
import { Review } from "./views/review.tsx";
import { TableView } from "./views/table.tsx";
import { Timeline } from "./views/timeline.tsx";
import { Waves } from "./views/waves.tsx";
import { Write } from "./views/write.tsx";

const NAV: [Screen, string][] = [["brain", "Brain"], ["notes", "Notes"], ["write", "Write"], ["next", "What's next"]];
const MORE: [Screen, string][] = [["timeline", "Timeline"], ["review", "Review"], ["connections", "Connections"]];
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
    <button className="brand" title={`${s.about}. Click for ${next.word ? `mindspeck ${next.word}` : "everything"}.`} onClick={() => { setSpace(next.id); if (get().view.screen !== "brain") go({ screen: "brain" }); }}>
      <Mark /> <span>mindspeck<span className="word">{old && word(old, "old")}{old ? word(s, "new") : word(s, "still")}</span></span>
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
      <span><b>{s.about}</b> {num(brain?.ids.length ?? 0)}</span>
      {s.hint && <button className="link" onClick={() => setPick(!pick)}>Choose projects</button>}
      <button className="link" onClick={() => setSpace("all")}>Show everything</button>
      {pick && s.hint && (
        <Popover close={() => setPick(false)} className="space-pick">
          <h2>In mindspeck {s.word}</h2>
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
  render() { return this.state.broke ? <div className="empty"><h1>This page ran into a problem</h1><p>{this.state.broke}</p><button className="line" onClick={() => this.setState({ broke: null })}>Try again</button></div> : this.props.children; }
}

/** The table you asked for, until you close it. */
function TableTab() {
  const open = useApp((a) => !!a.view.table), here = useApp((a) => a.view.screen === "table");
  const [there, setThere] = useState(open);
  if (open && !there) setThere(true);
  if (!there) return null;
  return (
    <div className={`nav-table ${open ? "" : "gone"}`} onAnimationEnd={(e) => { if (!open && e.target === e.currentTarget) setThere(false); }}>
      <div>
        <button aria-current={here ? "page" : undefined} onClick={() => go({ screen: "table" })}><Icon of="table" /><span>Table</span></button>
        <button className="x" aria-label="Close the table" title="Close the table" onClick={closeTable}><svg width="9" height="9" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.6" /></svg></button>
      </div>
    </div>
  );
}

/** Shows only when there is something to say about updates. */
function Update({ busy }: { busy: boolean }) {
  const [u, setU] = useState<UpdateState | null>(null), [shut, setShut] = useState("");
  useEffect(() => UPDATER?.updates?.(setU), []);
  const key = u ? `${u.now}${u.to ?? ""}` : "";
  // "Nothing new" goes away by itself.
  useEffect(() => { if (u?.now !== "newest") return; const t = setTimeout(() => setShut(key), 6000); return () => clearTimeout(t); }, [u]);
  useEffect(() => { if (u?.now === "checking") setShut(""); }, [u?.now]);
  if (!u || u.now === "none" || shut === key) return null;
  const going = u.now === "fetching" || u.now === "starting", p = u.now === "starting" ? 1 : u.part ?? 0;
  return (
    <div className={PHONE ? "update afloat" : "update"} role="status">
      {!going && u.now !== "checking" && <button className="x" aria-label="Close" title="Close" onClick={() => setShut(key)}><svg width="9" height="9" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.6" /></svg></button>}
      <b>{{ checking: "Looking for updates", newest: "You have the newest version", found: `Version ${u.to} is here`, fetching: `Getting version ${u.to}`, starting: PHONE ? "Ready to install" : "Closing to update", updated: `Updated to ${u.version}`, failed: "Update problem", none: "" }[u.now]}</b>
      {u.now === "newest" && <p>Mindspeck {u.version}</p>}
      {u.now === "failed" && <p>{u.why}</p>}
      {u.now === "found" && !!u.news?.length && <ul>{u.news.map((n) => <li key={n}>{n}</li>)}</ul>}
      {going && <><div className="bar"><i style={{ transform: `scaleX(${p})` }} /></div><p>{u.now === "starting" ? PHONE ? "Android asks you to confirm. If it says Mindspeck may not install apps, allow it there and go back." : "It opens again by itself." : `${Math.round(p * 100)}%`}</p></>}
      {(u.now === "found" || (u.now === "failed" && u.to)) && <button className="solid" disabled={busy} title={busy ? "Wait until your chats are in" : undefined} onClick={() => UPDATER!.installUpdate!()}>{u.now === "failed" ? "Try again" : "Update"}</button>}
    </div>
  );
}

function Nav() {
  const screen = useApp((a) => a.view.screen);
  const server = useApp((a) => a.server);
  const stale = server?.notes.filter((n) => n.stale).length ?? 0;
  const w = server?.working;
  const imp = server?.importing, sorting = server?.sorting;
  const ai = server?.engine ?? "none", owner = ai === "gemini" ? server?.gemini : server?.claude, ready = ai !== "none" && ((ai !== "claude" && ai !== "gemini") || !!owner?.in);
  const idle = ready ? <><b>{engineName(ai, server?.claudeModel)}</b> is ready</> : ai === "none" ? "No AI running now" : owner?.signing ? `Signing in to ${ai === "gemini" ? "Google" : "Claude"}` : `${owner?.known ? "" : "Checking "}${ai === "gemini" ? "Gemini" : "Claude"}${owner?.known ? " is signed out" : ""}`;
  const inMore = MORE.some(([id]) => id === screen);
  const [wide, setWide] = useState(false);
  const more = wide || inMore;
  const page = (id: Screen, label: string, n = 0) => (
    <button key={id} aria-current={screen === id || (id === "brain" && onBrain(screen)) ? "page" : undefined} onClick={() => go(id === "write" && screen !== id ? { screen: id, note: undefined } : { screen: id })}>
      <Icon of={id as IconName} /><span>{label}</span>{n > 0 && <em>{n}</em>}
    </button>
  );
  return (
    <nav className="nav">
      <Brand />
      <button className="search-btn" onClick={() => set({ palette: true })}><span>Ask or search</span><kbd>{MAC ? "⌘ K" : "Ctrl K"}</kbd></button>
      <div className="nav-group">{NAV.map(([id, label]) => page(id, label))}<TableTab /></div>
      <div className="nav-group">
        {page("bring-in", "Add")}
        <button aria-expanded={more} onClick={() => setWide(!wide)}><Icon of="more" /><span>More</span>{!more && stale > 0 && <em>{stale}</em>}</button>
        {more && <div className="nav-more">{MORE.map(([id, label]) => page(id, label, id === "review" ? stale : 0))}{UPDATER?.checkUpdate && <button title="Look for a new version of Mindspeck" onClick={() => UPDATER!.checkUpdate!()}><Icon of="update" /><span>Check for updates</span></button>}</div>}
      </div>
      <div className="nav-foot">
        <Update busy={!!imp || !!sorting} />
        <SpaceFoot />
        {server?.record === "sample" && (
          <div className="sample">
            <p>This is a sample record. None of it is yours.</p>
            <button onClick={() => api("setting", { key: "sample", value: "off" }).catch(fail)}>Go to my record</button>
          </div>
        )}
        <div className={`status ${w || imp || sorting || ready ? "busy" : ""}`} aria-live="polite">
          <i />
          <span>{imp ? `Bringing in ${num(imp.done)} of ${num(imp.total)}` : sorting ? <><b>Claude Opus</b> {sorting.stage === "folders" ? "is choosing folders" : `${sorting.stage === "chats" ? "sorting" : "writing notes"}, ${num(sorting.done)} of ${num(sorting.total)}`}</> : w ? <><b>{w.agent}</b> {w.doing}</> : ready ? idle : <button className="link" onClick={() => go({ screen: "connections" })}>{ai === "none" ? "Connect an AI" : idle}</button>}</span>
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
  const chatOpen = useApp((a) => a.chatOpen);
  // Between the brain and a table the dots themselves make the trip.
  const [way, setWay] = useState<{ now: Screen; trip: Trip }>({ now: view.screen, trip: null }), landed = () => setWay((w) => ({ ...w, trip: null }));
  if (way.now !== view.screen) setWay({ now: view.screen, trip: calm() ? null : way.now === "brain" && view.screen === "table" ? "out" : way.now === "table" && view.screen === "brain" ? "back" : null });
  useEffect(() => { if (!way.trip) { clear(); brain.away(false); } if (view.screen !== "brain") { if (get().past) leavePast(); if (get().flying) set({ flying: false }); } }, [view.screen]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (get().intro) return;
      if (get().review) { if (e.key === "Escape") set({ review: null }); return; }
      if (get().flying) { if (e.key === "Escape") { if (get().view.entry) go({ entry: undefined }); else set({ flying: false }); } return; }
      const past = get().past;
      if (past && !get().palette && !(e.target as HTMLElement).closest("input, textarea, button")) {
        if (e.key === "Escape") { if (get().view.entry) go({ entry: undefined }); else leavePast(); return; }
        if (e.key === " ") { e.preventDefault(); play(); return; }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); set({ palette: !get().palette }); }
      else if (e.key === "Escape" && !get().palette) {
        const v = get().view;
        if (get().tour) set({ tour: 0 }); else if (get().viewMenu && v.screen === "brain" && !v.entry) set({ viewMenu: false }); else if (v.entry) go({ entry: undefined }); else if (onBrain(v.screen) || v.screen === "table") go({ screen: "brain" }); else if (v.screen === "brain") go({ filter: {} });
      } else if ((e.ctrlKey || e.metaKey) && e.key === "z" && !(e.target as HTMLElement).closest("input, textarea")) { e.preventDefault(); void run("undo"); }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);

  if (!server) {
    return (
      <div className="cold">
        <Mark size={128} />
        {offline && <><p>Mindspeck isn't running.</p><p className="soft">Close this window and open Mindspeck again.</p></>}
      </div>
    );
  }
  const s = view.screen;
  return (
    <div className={`app ${chatOpen ? "with-chat" : ""}`}>
      {PHONE ? <><Update busy={false} /><Tabs /></> : <Nav />}
      <main className="main">
        {offline && <div className="offline" role="alert">Lost the connection to Mindspeck. Trying again.</div>}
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
        {view.entry && <EntryPanel id={view.entry} />}
        {toast && (
          <div className="toast" key={toast.key} role="status">
            <span>{toast.text}</span>
            {toast.undo && <button onClick={() => { toast.undo!(); set({ toast: null }); }}>Undo</button>}
          </div>
        )}
      </main>
      <Chat />
      {palette && <Palette />}
      {intro && <Intro />}
      {checking && <Checking />}
      {reviewing && <Reviewing key={reviewing} />}
    </div>
  );
}
