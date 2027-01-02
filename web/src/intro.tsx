import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { SignIn, engineName, localName } from "./chat.tsx";
import { FirstKey } from "./keys.tsx";
import { ORDER, SERVICES, dollars, keyOf } from "../../shared/keyed.ts";
import { HERE, PHONE } from "./device.ts";
import { calm } from "./flight.ts";
import { LOGO_DOTS } from "./logo.ts";
import { SETUP, api, count, detect, fail, go, importVault, num, set, useApp } from "./store.ts";
import { AutoSave } from "./views/auto-save.tsx";
import { ClaudeChats } from "./views/claude-chats.tsx";
import { useFiles } from "./views/files.tsx";
import { Switch } from "./ui.tsx";
import { Language } from "./language.tsx";
import { Export } from "./views/steps.tsx";
import { tr } from "../../shared/lang.ts";

type Ai = "claude" | "chatgpt" | "gemini" | "others" | "notes";
/** Which assistants there are, and the ways people use each. */
const ASK: { id: Ai; name: string; about: string; ways: [string, string][] }[] = [
  { id: "claude", name: "Claude", about: tr("by Anthropic"), ways: [["claude", tr("Website or phone")], ["claude-app", tr("Claude app on the computer")], ["claude-code", "Claude Code"]] },
  { id: "chatgpt", name: "ChatGPT", about: tr("by OpenAI"), ways: [["chatgpt", tr("Chat")], ["codex", "Codex"]] },
  { id: "gemini", name: "Gemini", about: tr("by Google"), ways: [["gemini", tr("Website or phone")], ["antigravity", "Antigravity"], ["gemini-cli", "Gemini CLI"]] },
  { id: "others", name: tr("Others"), about: tr("Cursor, Windsurf and more"), ways: [] },
  { id: "notes", name: tr("My own notes"), about: tr("Obsidian or a folder"), ways: [] },
];
/** Exports take hours to arrive, so what was picked and the page one was on wait for the next time. */
const kept = (): { who: Ai[]; ways: string[]; at: number } => { try { return { who: [], ways: [], at: 0, ...JSON.parse(localStorage.getItem(SETUP) ?? "{}") }; } catch { return { who: [], ways: [], at: 0 }; } };
const sample = () => { set({ intro: false }); void api("setting", { key: "greeted", value: "on" }).then(() => api("setting", { key: "sample", value: "on" })).catch(fail); };
const DOTS = [...LOGO_DOTS.matchAll(/M(\d+) (\d+)h0/g)].map((m) => [+m[1], +m[2]]).sort((a, b) => b[1] - a[1] || a[0] - b[0]);

/** The logo as a measure of how far along you are: its dots light up from the stem to the top. */
function Fill({ part }: { part: number }) {
  const lit = Math.round(DOTS.length * part), was = useRef(0), from = was.current;
  useEffect(() => { was.current = lit; }, [lit]);
  return (
    <svg className="fill" viewBox="2 3 60 58" aria-hidden="true">
      {DOTS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="0.78" className={i < lit ? "lit" : ""} style={{ "--late": `${Math.max(0, i - from) * 1.6}ms` } as CSSProperties} />)}
    </svg>
  );
}

/** The first thing someone sees: which assistants they use, and then only the steps that belong to those. */
export function Intro() {
  const s = useApp((a) => a.server)!;
  const found = useApp((a) => a.found);
  const [was] = useState(kept), [who, setWho] = useState(was.who), [ways, setWays] = useState(was.ways);
  const [at, setAt] = useState(Math.min(was.at, was.who.length + 1)), [back, setBack] = useState(false);
  const files = useFiles(), top = useRef<HTMLHeadingElement>(null), body = useRef<HTMLDivElement>(null);
  useEffect(() => { void detect(); }, []);
  useEffect(() => { try { localStorage.setItem(SETUP, JSON.stringify({ who, ways, at })); } catch { /* then it starts at the beginning */ } }, [who, ways, at]);
  // What is already on this computer is ticked for you once you pick its maker.
  const here = useMemo(() => new Set([found?.claudeCode && "claude-code", found?.claudeApp && "claude-app", found?.codex && "codex", found?.google.antigravity && "antigravity", found?.gemini && "gemini-cli"].filter(Boolean) as string[]), [found]);
  const flip = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const pick = (a: (typeof ASK)[number]) => {
    const on = !who.includes(a.id), all = a.ways.map(([w]) => w);
    setWho((w) => flip(w, a.id));
    setWays((w) => [...w.filter((x) => !all.includes(x)), ...(on ? all.filter((x) => here.has(x)) : [])]);
  };
  const open = who.filter((a) => { const w = ASK.find((x) => x.id === a)!.ways; return w.length && !w.some(([k]) => ways.includes(k)); });
  const pages = [...ASK.filter((a) => who.includes(a.id)).map((a) => a.id), "last" as const];
  const page = at ? pages[at - 1] : "ask";
  const move = (to: number) => { setBack(to < at); setAt(to); };
  useEffect(() => { body.current?.scrollTo(0, 0); if (at) top.current?.focus({ preventScroll: true }); }, [at]);
  const leave = () => { set({ intro: false }); void api("setting", { key: "greeted", value: "on" }).catch(fail); };
  const join = () => { leave(); set({ pairing: "join" }); go({ screen: "connections" }); };
  const joined = PHONE && !!s.main?.id;
  const has = (...w: string[]) => w.some((x) => ways.includes(x));

  const steps = { choose: files.choose, reading: files.reading, over: files.over };
  /** Programs on a computer can't be read from a phone, but the computer passes on what it saves. */
  const away = (what: string) => <div className="callout"><p>{what} {tr("Get Mindspeck there too and connect it, and those chats come to this phone by themselves.")}</p><button className="line" onClick={join}>{tr("Connect your computer")}</button></div>;
  const show: Record<string, () => ReactNode> = {
    claude: () => <>
      <Head ref={top} title={tr("Bring in Claude")} />
      {PHONE ? has("claude-app", "claude-code") && !joined && away(has("claude-app") && has("claude-code") ? tr("The Claude app and Claude Code are on your computer.") : has("claude-code") ? tr("{0} is on your computer.", "Claude Code") : tr("The Claude app is on your computer.")) : has("claude-app", "claude-code") && <><h2>{tr("Saved by itself from now on")}</h2><AutoSave only={["claude-code", "claude-app"].filter((w) => has(w))} /></>}
      {has("claude", "claude-app") && (PHONE ? <><h2>{tr("Your chats so far")}</h2><ol className="steps">
        <li><span className="n">1</span><div><b>{tr("Do this one on your computer")}</b><p>{tr("Claude sends its export as a list of links, which only the computer version can follow. In Mindspeck there, press Add. {0}", joined ? tr("Your chats then come to this phone by themselves.") : tr("Your chats come to this phone once the two are connected."))}</p></div>{!joined && !has("claude-app", "claude-code") && <button className="line" onClick={join}>{tr("Connect your computer")}</button>}</li>
      </ol></> : <ClaudeChats {...steps} title={tr("Your chats so far")} />)}
    </>,
    chatgpt: () => <>
      <Head ref={top} title={tr("Bring in ChatGPT")} />
      {has("codex") && (PHONE ? away(tr("{0} is on your computer.", "Codex")) : <><h2>{tr("Saved by itself from now on")}</h2><AutoSave only={["codex"]} /></>)}
      {has("chatgpt") && <><h2>{tr("Your chats so far")}</h2><Export from="chatgpt" {...steps} /></>}
    </>,
    gemini: () => <>
      <Head ref={top} title={tr("Bring in Gemini")} />
      {has("antigravity", "gemini-cli") && (PHONE ? away(has("antigravity") ? tr("{0} is on your computer.", "Antigravity") : tr("{0} is on your computer.", "Gemini CLI")) : <><h2>{tr("Saved by itself from now on")}</h2><AutoSave only={["antigravity", "gemini-cli"].filter((w) => has(w))} /></>)}
      {has("gemini") && <><h2>{tr("Your chats so far")}</h2><Export from="gemini" {...steps} /></>}
    </>,
    others: () => <>
      <Head ref={top} title={tr("Connect another assistant")} />
      {PHONE ? away(tr("Assistants like Cursor and Windsurf are on your computer.")) : <Paste />}
    </>,
    notes: () => <>
      <Head ref={top} title={tr("Bring in your notes")} />
      {PHONE ? <button className="drop" disabled={!!files.reading} onClick={files.choose}><b>{files.reading ? tr("Reading {0}", files.reading) : tr("Choose your notes")}</b><span>{tr("Notes, Word files, web pages and tables: .md, .txt, .docx, .html, .csv, .enex, or a .zip of them.")}</span></button> : <Vaults />}
    </>,
    last: () => <Last top={top} join={join} />,
  };
  return (
    <div className={`intro ${at ? "going" : ""}`} role="dialog" aria-modal="true" aria-label={tr("Set up Mindspeck")}>
      <div className="intro-side"><Fill part={at ? 0.22 + (0.78 * at) / pages.length : 0.07 + 0.03 * who.length} /></div>
      <div className="intro-main">
        <div className="intro-body" ref={body}>
          <div className={`intro-page ${calm() ? "" : back ? "from-left" : "from-right"}`} key={page}>
            {page === "ask" ? <>
              <Head ref={top} title={tr("Which AIs do you use?")} text={tr("Your chats and thoughts become dots in a brain you can ask about. Pick every AI you use, and the next pages show how to bring its chats in. Everything stays on this {0}.", HERE)} />
              <Language />
              <ul className="ais">
                {ASK.map((a) => {
                  const on = who.includes(a.id);
                  return (
                    <li key={a.id} className={on ? "on" : ""}>
                      <button aria-pressed={on} onClick={() => pick(a)}><b>{a.name}</b><span>{a.about}</span><Tick on={on} /></button>
                      {a.ways.length > 0 && <div className="ways" inert={!on}><div role="group" aria-label={tr("How do you use {0}?", a.name)}>
                        {a.ways.map(([id, label]) => <button key={id} aria-pressed={ways.includes(id)} onClick={() => setWays((w) => flip(w, id))}>{label}</button>)}
                      </div></div>}
                    </li>
                  );
                })}
              </ul>
            </> : show[page]()}
          </div>
        </div>
        <footer>
          {at > 0 ? <button className="line" onClick={() => move(at - 1)}>{tr("Back")}</button> : <button className="quiet" onClick={leave}>{tr("Skip")}</button>}
          {(at === 0 && !open.length) || (page === "last" && !s.ownCount && !s.importing) ? <button className="quiet" onClick={sample}>{PHONE && at ? tr("See a sample") : tr("Look around a sample")}</button> : <span className="soft" role="status">{at === 0 ? open.length > 1 ? tr("Say how you use them") : tr("How do you use {0}?", ASK.find((a) => a.id === open[0])!.name) : s.importing ? tr("Bringing in {0} of {1}", num(s.importing.done), num(s.importing.total)) : s.ownCount ? tr("{0} so far", count(s.ownCount)) : tr("{0} of {1}", at, pages.length)}</span>}
          {page === "last" ? <button className="solid" onClick={() => { setAt(0); leave(); go({ screen: "brain", filter: {} }); }}>{tr("Open my brain")}</button>
            : <button className="solid" disabled={at === 0 && (!who.length || open.length > 0)} onClick={() => move(at + 1)}>{tr("Next")}</button>}
        </footer>
      </div>
      {files.input}
    </div>
  );
}

const Tick = ({ on }: { on: boolean }) => <i className="ai-tick" aria-hidden="true">{on && <svg width="11" height="9" viewBox="0 0 11 9"><path d="M1 4.5l3 3L10 1" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>}</i>;
const Head = ({ title, text, ref }: { title: string; text?: string; ref: React.Ref<HTMLHeadingElement> }) => <header><h1 ref={ref} tabIndex={-1}>{title}</h1>{text && <p>{text}</p>}</header>;

/** The settings other assistants want pasted in. */
export function usePaste() {
  const found = useApp((a) => a.found);
  return found && JSON.stringify({ mcpServers: { mindspeck: { ...found.mcp, env: { ...found.mcp.env, DOTMIND_KEEP: "1" } } } }, null, 2);
}
function Paste() {
  const text = usePaste(), [done, setDone] = useState(false);
  return (
    <ol className="steps">
      <li className={done ? "done" : "now"}><span className="n">1</span><div><b>{tr("Copy the settings")}</b><p>{tr("They tell your assistant how to reach Mindspeck on this computer.")}</p></div><button className={done ? "line" : "solid"} disabled={!text} onClick={() => navigator.clipboard.writeText(text!).then(() => setDone(true), () => fail(new Error(tr("It could not be copied. Click in the window once and try again."))))}>{done ? tr("Copied") : tr("Copy settings")}</button></li>
      <li className={done ? "now" : ""}><span className="n">2</span><div><b>{tr("Paste them in your assistant")}</b><p>{tr("In Cursor: Settings, then MCP. In Windsurf: Settings, then Cascade, then MCP servers. If there is already something in that file, add only the “mindspeck” part to it.")}</p></div></li>
      <li><span className="n">3</span><div><b>{tr("Start a new chat there")}</b><p>{tr("Your assistant is asked to save each chat here as you talk. If it wants to know whether it may, allow it.")}</p></div></li>
    </ol>
  );
}
function Vaults() {
  const s = useApp((a) => a.server)!, found = useApp((a) => a.found);
  const name = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p, has = (p: string) => s.follow.some((f) => f.path.toLowerCase() === p.toLowerCase());
  const [path, setPath] = useState("");
  return (
    <ul className="sources-list">
      {s.follow.filter((f) => !found?.vaults.some((v) => v.path.toLowerCase() === f.path.toLowerCase())).map((f) => <li key={f.path}><div><b>{name(f.path)}</b><p>{tr("Imported, and followed as you edit it.")}</p></div></li>)}
      {found?.vaults.map((v) => <li key={v.path}><div><b>{name(v.path)}</b><p>{has(v.path) ? tr("Imported, and followed as you edit it.") : v.notes ? tr("Obsidian vault with {0}.", count(v.notes, tr("note"), tr("notes"))) : tr("Empty Obsidian vault.")}</p></div>{!has(v.path) && <button className={v.notes ? "solid" : "line"} onClick={() => void importVault(v.path)}>{tr("Import")}</button>}</li>)}
      <li>{window.desktop ? <><div><b>{found?.vaults.length ? tr("Another vault or folder") : tr("A vault or folder")}</b><p>{tr("Any folder of .md or .txt files.")}</p></div><button className="line" onClick={() => void window.desktop!.pickFolder().then((p) => { if (p) void importVault(p); })}>{tr("Choose a folder")}</button></>
        : <form onSubmit={(e) => { e.preventDefault(); if (path.trim()) void importVault(path).then(() => setPath("")); }}><input value={path} placeholder={tr("Path of a vault or folder of notes")} aria-label={tr("Folder path")} onChange={(e) => setPath(e.target.value)} /><button className="line" disabled={!path.trim()}>{tr("Import")}</button></form>}</li>
    </ul>
  );
}

/** Who answers questions in the chat. Nothing is sent to anyone until one is picked here. */
function Last({ top, join }: { top: React.Ref<HTMLHeadingElement>; join: () => void }) {
  const s = useApp((a) => a.server)!, found = useApp((a) => a.found);
  const use = (value: string) => void api("setting", { key: "engine", value }).catch(fail), [adding, setAdding] = useState(false), some = ORDER.filter((x) => s.keys?.[x]);
  const row = (id: string, name: string, text: string, ready: ReactNode) => (
    <li key={id}><div><b>{name}</b><p>{text}</p></div>{s.engine === id && !ready ? <span className="soft">{tr("In use")}</span> : ready || <button className="line" onClick={() => use(id)}>{tr("Use")}</button>}</li>
  );
  return <>
    <Head ref={top} title={tr("Who should answer in the chat?")} text={tr("Ask things about your own record, and the brain shows the answer. You can change this at any time.")} />
    {PHONE && !s.main?.id ? <div className="callout"><p>{tr("Connect your computer, and its Claude or Gemini answers here too. Until then plain commands work, like “show me everything about” a project.")}</p><button className="line" onClick={join}>{tr("Connect your computer")}</button></div> : (
      <ul className="sources-list">
        {row("none", tr("No AI"), tr("Finds and shows things when you ask with plain commands. It can't chat. Nothing leaves this {0}.", HERE), null)}
        {found?.claude && row("claude", "Claude", tr("{0} What it reads to answer you is sent to Anthropic.", s.claude.in ? tr("On your own plan.") : tr("Sign in on Claude's own page. Mindspeck never sees your password.")), !s.claude.in && !PHONE && <SignIn />)}
        {found?.google.agy && row("gemini", "Gemini", tr("{0} What it reads to answer you is sent to Google.", s.gemini.in ? tr("On your own Google account.") : tr("Sign in on Google's own page. Mindspeck never sees your password.")), !s.gemini.in && !PHONE && <SignIn who="gemini" />)}
        {found?.ollama.map((m) => row(m, localName(m), PHONE ? tr("Runs on your computer with Ollama.") : tr("Runs on this computer with Ollama."), null))}
      </ul>
    )}
    <ul className={`sources-list ${PHONE && !s.main?.id ? "" : "key-rows"}`}>
      {some.map((x) => row(`key:${x}`, tr("{0} with your key", SERVICES[x].name), s.keys![x]!.month === null ? tr("You pay for each answer.") : tr("You pay for each answer, at most {0} a month.", dollars(s.keys![x]!.month!)), null))}
      {!adding && <li><div><b>{some.length ? tr("Another API key") : tr("An API key")}</b><p>{tr("For Claude, ChatGPT, Gemini or OpenRouter. You pay for each answer, up to a limit you set.")}</p></div><button className="line" onClick={() => setAdding(true)}>{tr("Add a key")}</button></li>}
    </ul>
    {adding && <FirstKey close={() => setAdding(false)} />}
    {!PHONE && (s.engine === "claude" ? s.claude.in : s.engine === "gemini" ? s.gemini.in : !!keyOf(s.engine)) && <ul className="sources-list allow">
      <li><div><b>{tr("Let assistants read my record")}</b><p>{tr("{0} needs this to answer from your notes and chats. It goes for every assistant you connect. Private entries are never given out.", engineName(s.engine))}</p></div><Switch on={s.reading} label={tr("Let assistants read my record")} onChange={(on) => { api("setting", { key: "reading", value: on ? "on" : "off" }).catch(fail); }} /></li>
    </ul>}
    {!PHONE && found && !found.claude && !found.google.agy && <p className="soft small intro-note">{tr("Mindspeck works without an AI, and you can add one later. To let Claude answer here, this computer needs Claude Code, which is a separate program from the Claude app. It shows up here by itself once it is installed.")}</p>}
  </>;
}
