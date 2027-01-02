import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { get, api, ask, blind, fail, go, letRead, set, signIn, useApp } from "./store.ts";
import { MODELS, modelName } from "../../shared/models.ts";
import { Cite, Popover, useSources, Together } from "./ui.tsx";
import { HERE, PHONE } from "./device.ts";
import { useSheet } from "./pull.ts";
import { keep, kept } from "./drafts.ts";
import { TodayBlock, useToday } from "./today.tsx";
import { place, tr } from "../../shared/lang.ts";
import { rich } from "./rich.tsx";
import { KeyModel, RaiseLimit, toKeys } from "./keys.tsx";
import { ORDER, SERVICES, dollars, keyOf, modelLabel } from "../../shared/keyed.ts";

export const localName = (e: string) => e.split("/").pop()!.split(":")[0];
/** Names of local models can be very long. What tells them apart comes first. */
const brief = (name: string) => name.split("-").reduce((s, part) => (s.endsWith(" ") || s.length + part.length > 16 ? s.trim() + " " : `${s}-${part}`)).trim();
export const engineName = (e: string, model?: string) => (e === "none" ? tr("No AI") : keyOf(e) ? SERVICES[keyOf(e)!].name : e === "claude" ? model ? modelName(model) : "Claude" : e === "gemini" ? "Gemini" : brief(localName(e)));

/** Signing in happens in the browser, between you and Claude or Google. */
export function SignIn({ children, who = "claude" }: { children?: ReactNode; who?: "claude" | "gemini" }) {
  const waiting = useApp((a) => a.server![who].signing), name = who === "gemini" ? "Google" : "Claude";
  return waiting ? (
    <div className="signing">
      <p role="status">{rich("<0>Finish in your browser</0>Sign in on {0}'s page. Mindspeck carries on by itself when you are done.", [(x) => <b>{x}</b>], name)}</p>
      <div className="row"><button className="line" onClick={() => void api("claude/cancel", {}).catch(fail)}>{tr("Cancel")}</button><button className="link" onClick={() => void signIn(true, who)}>{tr("It gave me a code")}</button></div>
    </div>
  ) : <div className="row"><button className="solid" onClick={() => void signIn(false, who)}>{tr("Sign in to {0}", name)}</button>{children}</div>;
}

function Engine() {
  const claude = useApp((a) => a.server!.claude), gemini = useApp((a) => a.server!.gemini);
  const engine = useApp((a) => a.server!.engine);
  const model = useApp((a) => a.server!.claudeModel);
  const found = useApp((a) => a.found);
  const lender = useApp((a) => a.server!.main?.name ?? "");
  const keys = useApp((a) => a.server!.keys), lent = useApp((a) => a.server!.lent);
  const open = useApp((a) => a.engines), setOpen = (engines: boolean) => set({ engines });
  const [sure, setSure] = useState<"" | "claude" | "gemini">("");
  const pick = (value: string) => { setOpen(false); setSure(""); api("setting", { key: "engine", value }).catch(fail); };
  const close = () => { setOpen(false); setSure(""); };
  // Signing in turns the assistant on, so there is nothing left to ask.
  useEffect(() => { if ((engine === "claude" && claude.in) || (engine === "gemini" && gemini.in)) close(); }, [engine, claude.in, gemini.in]);
  const google = gemini.signing || (sure === "gemini" && !claude.signing);
  return (
    <div className="engine">
      <button className="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>{engineName(engine, model)}<svg width="8" height="5" viewBox="0 0 8 5"><path d="M1 1l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg></button>
      {open && (
        <Popover close={close} className="up">
          {google && !(PHONE && !gemini.in) ? (
            <div className="consent">
              {!gemini.signing && <p>{tr("{0}What Gemini reads to answer you is sent to Google. Private entries never are.", gemini.in ? `${tr("You are signed in to Google.")} ` : `${tr("Your browser opens on Google's own sign-in page. Mindspeck never sees your password.")} `)}</p>}
              {gemini.in ? <div className="row"><button className="solid" onClick={() => pick("gemini")}>{tr("Use Gemini")}</button><button className="quiet" onClick={() => setSure("")}>{tr("Back")}</button></div>
                : <SignIn who="gemini"><button className="quiet" onClick={() => setSure("")}>{tr("Back")}</button></SignIn>}
            </div>
          ) : (sure === "claude" || claude.signing) && !(PHONE && !claude.in) ? (
            <div className="consent">
              {!claude.signing && <p>{tr("{0}What Claude reads to answer you is sent to Anthropic. Private entries never are.", claude.in ? `${tr("You are signed in{0}.", claude.plan && ` ${tr("on Claude {0}", claude.plan)}`)} ` : `${tr("Your browser opens on Claude's own sign-in page. Mindspeck never sees your password.")} `)}</p>}
              {claude.in ? <div className="row"><button className="solid" onClick={() => pick("claude")}>{tr("Use Claude")}</button><button className="quiet" onClick={() => setSure("")}>{tr("Back")}</button></div>
                : <SignIn><button className="quiet" onClick={() => setSure("")}>{tr("Back")}</button></SignIn>}
            </div>
          ) : (
            <>
              <button className="opt" aria-pressed={engine === "none"} onClick={() => pick("none")}><b>{tr("No AI")}</b><span>{tr("Understands plain commands. Nothing leaves this {0}.", HERE)}</span></button>
              {found?.claude && <button className="opt" aria-pressed={engine === "claude"} disabled={PHONE && !claude.in} onClick={() => (engine === "claude" && claude.in ? close() : setSure("claude"))}><b>{tr("Claude")}</b><span>{PHONE ? claude.in ? tr("Answers through {0}, on your {1}plan.", lender, claude.plan ? `${claude.plan} ` : "") : tr("Sign in to Claude on {0} first.", lender) : claude.in ? tr("Reads and reasons, on your {0}plan.", claude.plan ? `${claude.plan} ` : "") : tr("Reads and reasons, on your own plan. Sign in first.")}</span></button>}
              {engine === "claude" && claude.in && (
                <div className="models">
                  <Together className="seg" aria-label={tr("Which Claude answers")}>{MODELS.map((m) => <button key={m} aria-pressed={model === m} onClick={() => void api("setting", { key: "claudeModel", value: m }).catch(fail)}>{modelName(m).slice(7)}</button>)}</Together>
                  <p>{model === "haiku" ? tr("The lightest on your plan.") : model === "sonnet" ? tr("Thinks harder and uses more of your plan.") : tr("The strongest, and uses the most of your plan.")}</p>
                </div>
              )}
              {found?.google.agy && <button className="opt" aria-pressed={engine === "gemini"} disabled={PHONE && !gemini.in} onClick={() => (engine === "gemini" && gemini.in ? close() : setSure("gemini"))}><b>{tr("Gemini")}</b><span>{PHONE ? gemini.in ? tr("Answers through {0}, on your Google account.", lender) : tr("Sign in to Google on {0} first.", lender) : gemini.in ? tr("Reads and reasons, on your Google account.") : tr("Reads and reasons, once you sign in to Google.")}</span></button>}
              {PHONE && !lender && <button className="opt" onClick={() => { set({ chatOpen: false, pairing: "join" }); go({ screen: "connections" }); }}><b>{tr("Your computer's AI")}</b><span>{tr("Connect your computer, and its Claude or Gemini answers here too.")}</span></button>}
              {found?.ollama.map((m) => <button key={m} className="opt" aria-pressed={engine === m} onClick={() => pick(m)}><b>{localName(m)}</b><span>{PHONE ? tr("Runs on {0} with Ollama.", lender) : tr("Runs on this computer with Ollama.")}</span></button>)}
              {ORDER.map((s) => { const k = keys?.[s], on = engine === `key:${s}`; return k && <Fragment key={s}>
                <button className="opt" aria-pressed={on} onClick={() => (on ? close() : pick(`key:${s}`))}><b>{tr("{0} with your key", SERVICES[s].name)}</b><span>{k.month === null ? tr("{0} this month", dollars(k.spentMonth)) : tr("{0} of {1} this month", dollars(k.spentMonth), dollars(k.month))}</span></button>
                {on && <KeyModel service={s} k={k} />}
              </Fragment>; })}
              {lent?.map(({ service: s, model: m }) => <button key={s} className="opt" aria-pressed={engine === `lent:${s}`} onClick={() => pick(`lent:${s}`)}><b>{tr("{0} with the key on {1}", SERVICES[s].name, lender)}</b><span>{modelLabel(s, m)}</span></button>)}
              <button className="opt" onClick={toKeys}><b>{tr("Use an API key")}</b><span>{tr("Claude, ChatGPT, Gemini or OpenRouter, with a limit you set.")}</span></button>
            </>
          )}
        </Popover>
      )}
    </div>
  );
}

export function Chat() {
  const chat = useApp((a) => a.chat);
  const busy = useApp((a) => a.busy);
  const isOpen = useApp((a) => a.chatOpen);
  const folders = useApp((a) => a.server!.folders);
  const stale = useApp((a) => a.server!.notes.some((n) => n.stale));
  const waiting = useApp((a) => (a.checks && !a.checks.open ? a.checks.items.length : 0));
  const record = useApp((a) => a.server!.record), boxed = useApp((a) => a.boxed);
  const last = useApp((a) => (a.server!.folders.length ? 0 : (a.whole ?? a.brain)?.ts.reduce((m, t) => Math.max(m, t), 0) ?? 0)), cant = useApp((a) => !PHONE && blind(a.server!)), engine = useApp((a) => a.server!.engine);
  const [text, setText] = useState("");
  const write = (t: string) => { setText(t); keep("chat", { text: t }); };
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null), sheet = useRef<HTMLElement>(null);
  useSheet(sheet, () => set({ chatOpen: false }), { on: isOpen });
  // Whoever scrolled up to read stays there. What they send themselves brings them down again.
  const low = useRef(true), mine = chat.findLast((m) => m.who === "me")?.id, said = useRef(mine);
  useEffect(() => {
    if (said.current !== mine) { said.current = mine; low.current = true; }
    // With nothing said yet the day stands at the top.
    if (!chat.length) list.current?.scrollTo({ top: 0 }); else if (low.current) list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [chat]);
  const top = useRef(0), scrolled = (el: HTMLElement) => {
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 40) low.current = true; else if (el.scrollTop < top.current) low.current = false;
    top.current = el.scrollTop;
  };
  useEffect(() => setText(kept("chat")?.text ?? ""), [record, boxed]);
  useEffect(() => { const t = box.current; if (t) { t.style.height = "0"; t.style.height = `${Math.min(150, t.scrollHeight)}px`; } }, [text, isOpen]);
  const send = (t = text) => { if (t.trim() && !busy) { ask(t); if (t === text) write(""); } };

  const today = useToday();
  // Opened or closed with a key, the focus goes along.
  const tab = useRef<HTMLButtonElement>(null), flip = (chatOpen: boolean) => (e: { detail: number }) => { set({ chatOpen }); if (!e.detail) setTimeout(() => (chatOpen ? box : tab).current?.focus()); };
  if (!isOpen) return <button className="chat-tab" ref={tab} onClick={flip(true)}>{tr("Your AI")}</button>;
  const tries = folders.length ? [
    tr("Show me everything about {0}", folders[Math.min(1, folders.length - 1)].name.replace(/^The /, "the ")),
    tr("Make a table of projects by month"),
    tr("How has my focus changed over time?"),
    stale ? tr("Bring my notes up to date") : tr("When did I first mention {0}?", folders[0].name.replace(/^The /, "the ")),
  ] : last ? [
    tr("Show me everything from {0}", new Date(last).toLocaleDateString(place("en"), { month: "long", year: "numeric" })),
    tr("Make a table of sources by month"),
    tr("Sort my chats into projects"),
    `${tr("Remember that")} `,
  ] : [`${tr("Remember that")} `];
  return (
    <aside className="chat" ref={sheet} aria-label={tr("Your AI")}>
      <header>
        <h2>{tr("Your AI")}</h2>
        {chat.length > 0 && !busy && <button className="quiet" onClick={() => { set({ chat: [] }); void api("chat/new", {}); }}>{tr("New chat")}</button>}
        <button className="quiet icon" aria-label={tr("Close the chat")} onClick={flip(false)}><svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.4" /></svg></button>
      </header>
      <div className="msgs" ref={list} aria-live="polite" onScroll={(e) => scrolled(e.currentTarget)}>
        <TodayBlock today={today} out={!!chat.length || !!text.trim()} />
        {!chat.length && today !== undefined && (
          <div className="tries">
            <p>{tr("Ask, and the window shows it. For example:")}</p>
            {(!today ? tries : PHONE ? tries.slice(0, 1) : tries.filter((_, i) => !i || i === tries.length - 1)).map((t) => <button key={t} onClick={() => { if (!t.endsWith(" ")) return send(t); write(t); box.current?.focus(); }}>{t.endsWith(" ") ? `${t}...` : t}<svg width="7" height="11" viewBox="0 0 7 11" fill="none" stroke="currentColor" strokeWidth="1.3"><path d="M1 1l4.5 4.5L1 10" /></svg></button>)}
          </div>
        )}
        {chat.map((m) => m.who === "me" ? <div className="msg me" key={m.id}>{m.text}</div> : (
          <div className="msg ai" key={m.id}>
            {m.chips.map((c, i) => <div className="chip" key={i}>{c}</div>)}
            {m.text && <Reply text={m.text} />}
            {m.error && <p className="err">{m.error}</p>}
            {!!m.review?.n && <button className="line to-review" onClick={() => set({ review: { ids: m.review!.ids, by: m.review!.by } })}>{m.review.n === 1 ? tr("Review the change") : tr("Review {0} changes", m.review.n)}</button>}
            {m.signedOut && !PHONE && m === chat.at(-1) && <SignIn who={m.signedOut === "gemini" ? "gemini" : "claude"} />}
            {m.limit && m === chat.at(-1) && <RaiseLimit key={m.id} service={m.limit} again={() => send(chat.findLast((x) => x.who === "me")?.text)} />}
            {!m.done && !m.text && <div className="thinking"><i /><i /><i /></div>}
            {m.done && m.yes && m === chat.at(-1) && <div className="row"><button className="solid" onClick={() => send(tr("Yes"))}>{tr("Yes")}</button><button className="line" onClick={() => send(tr("Not now"))}>{tr("Not now")}</button></div>}
          </div>
        ))}
        {waiting > 0 && !busy && <button className="line to-review" onClick={() => set({ checks: { ...get().checks!, open: true } })}>{waiting === 1 ? tr("Look at the checked note") : tr("Look at the {0} checked notes", waiting)}</button>}
      </div>
      {cant && <p className="cant">{tr("{0} can't read your record yet. If you allow it, every assistant you connect can read it. Private entries are never given out.", engineName(engine))}{" "}<button className="link" onClick={letRead}>{tr("Let it read")}</button></p>}
      <form className="ask" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea ref={box} rows={1} value={text} placeholder={tr("Ask anything about your record")} aria-label={tr("Message")}
          onChange={(e) => write(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        <div className="ask-foot">
          <Engine />
          {busy ? <button type="button" className="send" aria-label={tr("Stop")} onClick={() => void api("chat/stop", {})}><svg width="10" height="10"><rect width="10" height="10" fill="currentColor" /></svg></button>
            : <button className="send" aria-label={tr("Send")} disabled={!text.trim()}><svg width="14" height="14" viewBox="0 0 14 14"><path d="M7 12V2.5M2.8 6.5L7 2.3l4.2 4.2" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg></button>}
        </div>
      </form>
    </aside>
  );
}

const SOURCES = /(\s*\[e\d+(?:[,;]? ?e\d+)*\])/;
/** Paragraphs, bullets, bold and small numbers that open the entries it names are all a reply needs. */
function Reply({ text }: { text: string }) {
  // A mark that is still being written waits for its end.
  const now = text.trim().replace(/\s*\[(?:e[\d,; e]*)?$/, ""), ids = [...new Set([...now.matchAll(/\[e\d+(?:[,;]? ?e\d+)*\]/g)].flatMap((m) => m[0].match(/\d+/g)!.map(Number)))];
  const found = useSources(ids), numbered = ids.filter((id) => found.get(id));
  const marked = (s: string) => s.split(SOURCES).map((p, i) => (i % 2 ? [...new Set(p.match(/\d+/g)!.map(Number))].filter((id) => found.get(id)).map((id) => <Cite key={`${i} ${id}`} id={id} entry={found.get(id)!} n={numbered.indexOf(id) + 1} />) : p));
  const bold = (s: string) => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((p, i) => p.startsWith("**") ? <b key={i}>{marked(p.slice(2, -2))}</b> : p.startsWith("`") ? <code key={i}>{p.slice(1, -1)}</code> : <Fragment key={i}>{marked(p)}</Fragment>);
  return <>{now.split(/\n+/).map((l, i) => {
    const li = l.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/);
    return li ? <p className="li" key={i}>{bold(li[1])}</p> : <p key={i}>{bold(l.replace(/^#+\s*/, ""))}</p>;
  })}</>;
}
