/** Answering with an API key: putting one in, what it may spend, and what it has spent. */
import { type ReactNode, useEffect, useRef, useState } from "react";
import { HERE, PHONE } from "./device.ts";
import { api, fail, go, set, toast, useApp } from "./store.ts";
import { Together } from "./ui.tsx";
import { DOLLAR, type KeyState, ORDER, SERVICES, type Service, amountOf, dollars, modelLabel } from "../../shared/keyed.ts";
import { tr } from "../../shared/lang.ts";

const typed = (n: number | null) => (n === null ? "" : String(n / DOLLAR));
const Out = ({ to, children }: { to: string; children: ReactNode }) => <a href={to} target="_blank" rel="noreferrer">{children}</a>;

/** The two limits. Both may stay empty. */
function Limits({ month, day, onMonth, onDay }: { month: string; day: string; onMonth: (t: string) => void; onDay: (t: string) => void }) {
  const box = (label: string, value: string, set: (t: string) => void) => (
    <label><span>{label}</span><span className="dollars"><i>$</i><input inputMode="decimal" autoComplete="off" value={value} placeholder={tr("No limit")} onChange={(e) => set(e.target.value)} /></span></label>
  );
  return <div className="key-limits">{box(tr("At most in a month"), month, onMonth)}{box(tr("At most in a day"), day, onDay)}</div>;
}
/** Keeps what was typed and says what is wrong with it. */
function useLimits(m: string, d: string) {
  const [month, onMonth] = useState(m), [day, onDay] = useState(d);
  const read = () => { const to = { month: amountOf(month), day: amountOf(day) }; if (Number.isNaN(to.month) || Number.isNaN(to.day)) throw new Error(tr("Write the limit as a number, like 5 or 2.50.")); return to; };
  return { fields: { month, day, onMonth, onDay }, read };
}

/** From the service's own page to a key that works. */
export function AddKey({ service, close, done }: { service: Service; close?: () => void; done?: () => void }) {
  const s = SERVICES[service], [key, setKey] = useState(""), [busy, setBusy] = useState(false), [wrong, setWrong] = useState(""), limits = useLimits("5", "");
  const save = async () => {
    setBusy(true); setWrong("");
    try {
      await api("keys", { service, key, ...limits.read() });
      setKey(""); toast(tr("The key works. {0} answers in the chat now.", s.name)); close?.(); done?.();
    } catch (e) { setWrong((e as Error).message); }
    setBusy(false);
  };
  return (
    <form className="joining key-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <h3>{tr("A key for {0}", s.name)}</h3>
      <ol className="todo">
        <li><Out to={s.page}>{tr("Open the page for keys at {0}", s.company)}</Out></li>
        <li>{tr("Make a new key there and copy it. {0} charges you for each answer.", s.company)}</li>
        <li><label htmlFor={`key-${service}`}>{tr("Paste it here")}</label>
          <input id={`key-${service}`} type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} /></li>
        <li>{tr("Say how much it may spend")}<Limits {...limits.fields} /></li>
      </ol>
      <p>{PHONE ? tr("The key stays on this phone, locked by Android, and only ever goes to {0}.", s.company) : tr("The key stays on this computer, locked by the system, and only ever goes to {0}.", s.company)}{" "}{tr("What the AI reads to answer you goes there too. Private entries never do.")}{service === "gemini" && ` ${tr("With a free key, Google may use what you send to improve its products.")}`}{service === "openrouter" && ` ${tr("OpenRouter passes it on to the company that made the model.")}`}</p>
      {wrong && <p className="err" role="alert">{wrong}</p>}
      <div className="row"><button className="solid" disabled={busy || !key.trim()}>{busy ? tr("Checking") : tr("Check and save")}</button>{close && <button type="button" className="line" onClick={close}>{tr("Cancel")}</button>}</div>
    </form>
  );
}

/** Money that is gone, as a thin line that fills. */
function Spent({ now, limit, day }: { now: number; limit: number | null; day?: boolean }) {
  const part = limit === null ? 0 : limit ? Math.min(1, now / limit) : 1;
  return (
    <div className={`spent ${part >= 0.8 ? "near" : ""}`}>
      <p>{limit === null ? day ? tr("{0} today", dollars(now)) : tr("{0} this month", dollars(now)) : day ? tr("{0} of {1} today", dollars(now), dollars(limit)) : tr("{0} of {1} this month", dollars(now), dollars(limit))}</p>
      {limit !== null && <div className="line-bar" role="progressbar" aria-label={day ? tr("Spent today") : tr("Spent this month")} aria-valuenow={Math.round(part * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ transform: `scaleX(${part})` }} /></div>}
    </div>
  );
}

/** Which model answers, and about what a question costs with it. */
export function KeyModel({ service, k }: { service: Service; k: KeyState }) {
  const [other, setOther] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const pick = (model: string) => { setBusy(true); api("keys/set", { service, model }).then(() => setOther(null)).catch(fail).finally(() => setBusy(false)); };
  return (
    <div className="models">
      <Together className="seg" aria-label={tr("Which model answers")}>{k.models.map((m) => <button type="button" key={m} disabled={busy} aria-pressed={k.model === m} onClick={() => k.model !== m && pick(m)}>{modelLabel(service, m)}</button>)}</Together>
      <p>{k.typical === null ? tr("Nobody told Mindspeck what this one costs, so it only works without a limit.") : tr("A question costs about {0}.", dollars(k.typical))}{" "}{other === null && <button type="button" className="link" onClick={() => setOther("")}>{tr("Another model")}</button>}</p>
      {other !== null && <form className="other-model" onSubmit={(e) => { e.preventDefault(); pick(other); }}><input autoFocus value={other} autoComplete="off" spellCheck={false} placeholder={SERVICES[service].models.at(-1)!.id} aria-label={tr("The exact name of the model")} onChange={(e) => setOther(e.target.value)} /><button className="line" disabled={busy || !other.trim()}>{tr("Use")}</button></form>}
    </div>
  );
}

function Edit({ service, k, close }: { service: Service; k: KeyState; close: () => void }) {
  const limits = useLimits(typed(k.month), typed(k.day)), [wrong, setWrong] = useState("");
  const save = async () => { try { await api("keys/set", { service, ...limits.read() }); close(); } catch (e) { setWrong((e as Error).message); } };
  return (
    <form className="key-edit" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Limits {...limits.fields} />
      {wrong && <p className="err" role="alert">{wrong}</p>}
      <div className="row"><button className="solid">{tr("Save")}</button><button type="button" className="line" onClick={close}>{tr("Cancel")}</button></div>
    </form>
  );
}

function Key({ service, k }: { service: Service; k: KeyState }) {
  const s = SERVICES[service], [now, setNow] = useState<"" | "edit" | "drop">("");
  const drop = () => api("keys/drop", { service }).then(() => toast(tr("The key is gone from this {0}. To end it for good, delete it on {1}'s page too.", HERE, s.company))).catch(fail);
  return (
    <div className="a-key">
      <div className="key-head"><b>{s.name}</b><span>{tr("Key ending in {0}", k.last4)}</span></div>
      {!k.kept && <p className="amiss">{tr("There is no safe place for keys here, so this one is forgotten when Mindspeck closes.")}</p>}
      <KeyModel service={service} k={k} />
      <div className="spents"><Spent now={k.spentMonth} limit={k.month} /><Spent now={k.spentDay} limit={k.day} day /></div>
      {now === "edit" ? <Edit service={service} k={k} close={() => setNow("")} /> : now === "drop" ? (
        <div className="row"><button className="solid" onClick={() => void drop()}>{tr("Remove the key")}</button><button className="line" onClick={() => setNow("")}>{tr("Keep it")}</button></div>
      ) : <div className="row"><button className="line" onClick={() => setNow("edit")}>{tr("Change the limits")}</button><button className="line" onClick={() => setNow("drop")}>{tr("Remove")}</button></div>}
      <p className="soft small">{tr("This is Mindspeck's own count of what goes through Mindspeck. An answer you stop counts as the most it could have cost.")}{" "}<Out to={s.own}>{tr("{0} has limits of its own", s.company)}</Out></p>
    </div>
  );
}

/** All four of them, on the page with the connections. */
export function Keys() {
  const keys = useApp((a) => a.server!.keys), asked = useApp((a) => a.keying), [adding, setAdding] = useState<Service | "">(""), top = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (asked) { top.current?.scrollIntoView({ block: "start" }); set({ keying: false }); } }, [asked]);
  return (
    <>
      <h2 ref={top} className="keys-top">{tr("API keys")}</h2>
      <p className="soft keys-what">{tr("With a key you pay for each answer instead of a monthly plan. It stops at the limit you set.")}</p>
      <ul className="sources-list keys-list">
        {ORDER.map((s) => keys?.[s] ? <li key={s} className="has-key"><Key service={s} k={keys[s]} /></li>
          : adding === s ? <li key={s} className="has-key"><AddKey service={s} close={() => setAdding("")} /></li>
          : <li key={s}><div><b>{SERVICES[s].name}</b><p>{s === "openrouter" ? tr("Models from many companies with one key.") : tr("A key from {0}.", SERVICES[s].company)}</p></div><button className="line" onClick={() => setAdding(s)}>{tr("Add a key")}</button></li>)}
      </ul>
    </>
  );
}

/** The same in the welcome, where one is enough. */
export function FirstKey({ close }: { close: () => void }) {
  const [service, setService] = useState<Service>("claude");
  return <div className="first-key"><Together className="seg" aria-label={tr("Which service")}>{ORDER.map((s) => <button type="button" key={s} aria-pressed={s === service} onClick={() => setService(s)}>{SERVICES[s].name}</button>)}</Together><AddKey key={service} service={service} close={close} /></div>;
}

/** Shown right under "this was not sent", so nobody has to look for the limit. */
export function RaiseLimit({ service, again }: { service: Service; again?: () => void }) {
  const k = useApp((a) => a.server!.keys?.[service]), lender = useApp((a) => (a.server!.engine.startsWith("lent:") ? a.server!.main?.name ?? "" : "")), [now, setNow] = useState<"" | "edit" | "done">("");
  // The limits of a key on the computer are only changed there.
  if (lender) return <p className="soft small">{tr("You can change the limit on {0}, under Connections.", lender)}</p>;
  if (!k) return null;
  if (now === "edit") return <Edit service={service} k={k} close={() => setNow("done")} />;
  return <div className="row">{now === "done" && again && <button className="solid" onClick={again}>{tr("Ask again")}</button>}<button className="line" onClick={() => setNow("edit")}>{tr("Change the limits")}</button></div>;
}
export const toKeys = () => { set({ keying: true, engines: false, ...(PHONE && { chatOpen: false }) }); go({ screen: "connections" }); };
