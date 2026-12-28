import { type ReactNode, useEffect, useRef, useState } from "react";
import { get, api, ask, fail, go, set, signIn, useApp } from "./store.ts";
import { MODELS, modelName } from "../../shared/models.ts";
import { Popover } from "./ui.tsx";
import { HERE, PHONE } from "./device.ts";

export const engineName = (e: string, model?: string) => (e === "none" ? "No AI" : e === "claude" ? model ? modelName(model) : "Claude" : e === "gemini" ? "Gemini" : e.split("/").pop()!.split(":")[0]);

/** Signing in happens in the browser, between you and Claude or Google. */
export function SignIn({ children, who = "claude" }: { children?: ReactNode; who?: "claude" | "gemini" }) {
  const waiting = useApp((a) => a.server![who].signing), name = who === "gemini" ? "Google" : "Claude";
  return waiting ? (
    <div className="signing">
      <p role="status"><b>Finish in your browser</b>Sign in on {name}'s page. Mindspeck carries on by itself when you are done.</p>
      <div className="row"><button className="line" onClick={() => void api("claude/cancel", {}).catch(fail)}>Cancel</button><button className="link" onClick={() => void signIn(true, who)}>It gave me a code</button></div>
    </div>
  ) : <div className="row"><button className="solid" onClick={() => void signIn(false, who)}>Sign in to {name}</button>{children}</div>;
}

function Engine() {
  const claude = useApp((a) => a.server!.claude), gemini = useApp((a) => a.server!.gemini);
  const engine = useApp((a) => a.server!.engine);
  const model = useApp((a) => a.server!.claudeModel);
  const found = useApp((a) => a.found);
  const lender = useApp((a) => a.server!.main?.name ?? "");
  const [open, setOpen] = useState(false);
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
              {!gemini.signing && <p>{gemini.in ? "You are signed in to Google. " : "Your browser opens on Google's own sign-in page. Mindspeck never sees your password. "}What Gemini reads to answer you is sent to Google. Private entries never are.</p>}
              {gemini.in ? <div className="row"><button className="solid" onClick={() => pick("gemini")}>Use Gemini</button><button className="quiet" onClick={() => setSure("")}>Back</button></div>
                : <SignIn who="gemini"><button className="quiet" onClick={() => setSure("")}>Back</button></SignIn>}
            </div>
          ) : (sure === "claude" || claude.signing) && !(PHONE && !claude.in) ? (
            <div className="consent">
              {!claude.signing && <p>{claude.in ? `You are signed in${claude.plan && ` on Claude ${claude.plan}`}. ` : "Your browser opens on Claude's own sign-in page. Mindspeck never sees your password. "}What Claude reads to answer you is sent to Anthropic. Private entries never are.</p>}
              {claude.in ? <div className="row"><button className="solid" onClick={() => pick("claude")}>Use Claude</button><button className="quiet" onClick={() => setSure("")}>Back</button></div>
                : <SignIn><button className="quiet" onClick={() => setSure("")}>Back</button></SignIn>}
            </div>
          ) : (
            <>
              <button className="opt" aria-pressed={engine === "none"} onClick={() => pick("none")}><b>No AI</b><span>Understands plain commands. Nothing leaves this {HERE}.</span></button>
              {found?.claude && <button className="opt" aria-pressed={engine === "claude"} disabled={PHONE && !claude.in} onClick={() => (engine === "claude" && claude.in ? close() : setSure("claude"))}><b>Claude</b><span>{PHONE ? claude.in ? `Answers through ${lender}, on your ${claude.plan ? `${claude.plan} ` : ""}plan.` : `Sign in to Claude on ${lender} first.` : claude.in ? `Reads and reasons, on your ${claude.plan ? `${claude.plan} ` : ""}plan.` : "Reads and reasons, on your own plan. Sign in first."}</span></button>}
              {engine === "claude" && claude.in && (
                <div className="models">
                  <div className="seg" role="group" aria-label="Which Claude answers">{MODELS.map((m) => <button key={m} aria-pressed={model === m} onClick={() => void api("setting", { key: "claudeModel", value: m }).catch(fail)}>{modelName(m).slice(7)}</button>)}</div>
                  <p>{model === "haiku" ? "The lightest on your plan." : model === "sonnet" ? "Thinks harder and uses more of your plan." : "The strongest, and uses the most of your plan."}</p>
                </div>
              )}
              {found?.google.agy && <button className="opt" aria-pressed={engine === "gemini"} disabled={PHONE && !gemini.in} onClick={() => (engine === "gemini" && gemini.in ? close() : setSure("gemini"))}><b>Gemini</b><span>{PHONE ? gemini.in ? `Answers through ${lender}, on your Google account.` : `Sign in to Google on ${lender} first.` : gemini.in ? "Reads and reasons, on your Google account." : "Reads and reasons, once you sign in to Google."}</span></button>}
              {PHONE && !lender && <button className="opt" onClick={() => { set({ chatOpen: false, pairing: "join" }); go({ screen: "connections" }); }}><b>Claude</b><span>Connect your computer, and its Claude or Gemini answers here too.</span></button>}
              {found?.ollama.map((m) => <button key={m} className="opt" aria-pressed={engine === m} onClick={() => pick(m)}><b>{engineName(m)}</b><span>Runs on {PHONE ? lender : "this computer"} with Ollama.</span></button>)}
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
  const [text, setText] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" }); }, [chat]);
  useEffect(() => { const t = box.current; if (t) { t.style.height = "0"; t.style.height = `${Math.min(150, t.scrollHeight)}px`; } }, [text, isOpen]);
  const send = (t = text) => { if (t.trim() && !busy) { ask(t); setText(""); } };

  if (!isOpen) return <button className="chat-tab" onClick={() => set({ chatOpen: true })}>Your AI</button>;
  const tries = folders.length ? [
    `Show me everything about ${folders[Math.min(1, folders.length - 1)].name.toLowerCase().replace(/^the /, "the ")}`,
    "Make a table of projects by month",
    "How has my focus changed over time?",
    stale ? "Bring my notes up to date" : `When did I first mention ${folders[0].name.toLowerCase()}?`,
  ] : ["Remember that I want to try this every day for a week"];
  return (
    <aside className="chat" aria-label="Your AI">
      <header>
        <h2>Your AI</h2>
        {chat.length > 0 && !busy && <button className="quiet" onClick={() => { set({ chat: [] }); void api("chat/new", {}); }}>New chat</button>}
        <button className="quiet icon" aria-label="Close the chat" onClick={() => set({ chatOpen: false })}><svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.4" /></svg></button>
      </header>
      <div className="msgs" ref={list} aria-live="polite">
        {!chat.length && (
          <div className="tries">
            <p>Ask, and the window shows it. For example:</p>
            {tries.map((t) => <button key={t} onClick={() => send(t)}>{t}<svg width="7" height="11" viewBox="0 0 7 11" fill="none" stroke="currentColor" strokeWidth="1.3"><path d="M1 1l4.5 4.5L1 10" /></svg></button>)}
          </div>
        )}
        {chat.map((m) => m.who === "me" ? <div className="msg me" key={m.id}>{m.text}</div> : (
          <div className="msg ai" key={m.id}>
            {m.chips.map((c, i) => <div className="chip" key={i}>{c}</div>)}
            {m.text && <Reply text={m.text} />}
            {m.error && <p className="err">{m.error}</p>}
            {!!m.review?.n && <button className="line to-review" onClick={() => set({ review: { ids: m.review!.ids, by: m.review!.by } })}>Review {m.review.n === 1 ? "the change" : `${m.review.n} changes`}</button>}
            {m.signedOut && !PHONE && m === chat.at(-1) && <SignIn who={m.signedOut === "gemini" ? "gemini" : "claude"} />}
            {!m.done && !m.text && <div className="thinking"><i /><i /><i /></div>}
            {m.done && m.yes && m === chat.at(-1) && <div className="row"><button className="solid" onClick={() => send("Yes")}>Yes</button><button className="line" onClick={() => send("Not now")}>Not now</button></div>}
          </div>
        ))}
        {waiting > 0 && !busy && <button className="line to-review" onClick={() => set({ checks: { ...get().checks!, open: true } })}>Look at {waiting === 1 ? "the checked note" : `the ${waiting} checked notes`}</button>}
      </div>
      <form className="ask" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea ref={box} rows={1} value={text} placeholder="Ask anything about your record" aria-label="Message"
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <div className="ask-foot">
          <Engine />
          {busy ? <button type="button" className="send" aria-label="Stop" onClick={() => void api("chat/stop", {})}><svg width="10" height="10"><rect width="10" height="10" fill="currentColor" /></svg></button>
            : <button className="send" aria-label="Send" disabled={!text.trim()}><svg width="14" height="14" viewBox="0 0 14 14"><path d="M7 12V2.5M2.8 6.5L7 2.3l4.2 4.2" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg></button>}
        </div>
      </form>
    </aside>
  );
}

/** Paragraphs, bullets and bold are all a reply needs. */
function Reply({ text }: { text: string }) {
  const bold = (s: string) => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((p, i) => p.startsWith("**") ? <b key={i}>{p.slice(2, -2)}</b> : p.startsWith("`") ? <code key={i}>{p.slice(1, -1)}</code> : p);
  return <>{text.trim().split(/\n+/).map((l, i) => {
    const li = l.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/);
    return li ? <p className="li" key={i}>{bold(li[1])}</p> : <p key={i}>{bold(l.replace(/^#+\s*/, ""))}</p>;
  })}</>;
}
