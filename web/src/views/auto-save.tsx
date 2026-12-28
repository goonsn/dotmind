import { useState } from "react";
import { api, clock, day, detect, fail, go, num, toast, useApp } from "../store.ts";
import { Switch } from "../ui.tsx";

const when = (t: number) => (day(t) === day(Date.now()) ? `today at ${clock(t)}` : `${day(t, false)} at ${clock(t)}`);

/** Which chats end up here without anyone doing anything. */
export function AutoSave({ website = true, only }: { website?: boolean; only?: string[] }) {
  const s = useApp((a) => a.server)!;
  const found = useApp((a) => a.found);
  const [asked, setAsked] = useState(0), [stuck, setStuck] = useState(false);
  const live = (key: string, on: boolean) => api("setting", { key: `live:${key}`, value: on ? "on" : "off" }).catch(fail);
  const { met, saved } = s.claudeApp;
  // Claude says hello once the extension runs, which can be some time after it was handed over.
  const waiting = asked > 0 && met < asked;
  const connect = () => {
    setStuck(false);
    api<{ opened: boolean }>("claude-app", {}).then((r) => { setAsked(Date.now()); setStuck(!r.opened); void detect(); }).catch(fail);
  };
  const has = (id: string) => !only || only.includes(id), anti = s.antigravity, google = found?.google;
  const link = () => api("google/link", { app: "antigravity" }).then(() => detect()).catch(fail);
  const show = () => api("claude-app/show", {}).then(() => setStuck(true)).catch(fail);
  return (
    <ul className="sources-list">
      {has("claude-code") && <li>
        <div><b>Claude Code</b><p>{s.live["claude-code"] ? "Every chat is saved a few seconds after each reply." : found?.claudeCode ? `${num(found.claudeCode)} chats are on this computer. Turn this on and they come in, and new ones follow by themselves.` : "Turn this on and every chat is saved by itself."}</p></div>
        <Switch on={s.live["claude-code"]} label="Save Claude Code chats" onChange={(v) => live("claude-code", v)} />
      </li>}
      {has("claude-app") && <li className={found && !found.claudeApp ? "dim" : ""}>
        <div>
          <b>Claude app</b>
          <p>{met && !waiting ? !s.live["claude-app"] ? "Connected, but not saving."
              : saved ? `Claude saves each chat as you talk. Last saved ${when(saved)}.` : "Connected. Say something to Claude and it turns up here."
            : found && !found.claudeApp ? "Not installed on this computer."
            : waiting ? "Two things to do in Claude, once." : "Adds a small Mindspeck extension to Claude, so Claude saves each chat as you talk."}</p>
          {waiting && <ol className="todo">
            <li>{stuck ? <>Open Claude's settings, then Extensions, then Advanced settings. Press <b>Install Extension</b> and pick Mindspeck.mcpb.</> : <>Claude asks if you want the Mindspeck extension. Press <b>Install</b>.</>}</li>
            <li>The first time Claude saves a chat it asks you. Choose <b>Always allow</b>.</li>
          </ol>}
          {waiting && !stuck && <button className="link" onClick={() => void show()}>Claude didn't ask</button>}
          {!!met && !waiting && <button className="link" onClick={connect}>Set it up again</button>}
        </div>
        {met && !waiting ? <Switch on={s.live["claude-app"]} label="Save chats from the Claude app" onChange={(v) => live("claude-app", v)} />
          : found?.claudeApp && <button className={waiting ? "line" : "solid"} onClick={connect}>{waiting ? "Try again" : "Connect"}</button>}
      </li>}
      {(only ? has("codex") : !!found?.codex || s.live.codex) && <li>
        <div><b>Codex</b><p>{s.live.codex ? "Every chat is saved a few seconds after each reply." : found?.codex ? `${num(found.codex)} chats are on this computer.` : "Turn this on and every chat is saved by itself."}</p></div>
        <Switch on={s.live.codex} label="Save Codex chats" onChange={(v) => live("codex", v)} />
      </li>}
      {(only ? has("antigravity") : google?.antigravity) && <li className={google && !google.antigravity ? "dim" : ""}>
        <div>
          <b>Antigravity</b>
          <p>{google && !google.antigravity ? "Not installed on this computer."
            : !google?.antigravityLinked ? "Adds Mindspeck to Antigravity's tools, so it saves each chat as you talk."
            : !s.live.antigravity ? "Connected, but not saving."
            : anti.saved ? `Antigravity saves each chat as you talk. Last saved ${when(anti.saved)}.` : anti.met ? "Connected. Say something in Antigravity and it turns up here." : "Two things to do in Antigravity, once."}</p>
          {google?.antigravityLinked && s.live.antigravity && !anti.met && <ol className="todo"><li>Close Antigravity and open it again.</li><li>The first time it saves a chat it may ask you. Allow it for good.</li></ol>}
        </div>
        {google?.antigravityLinked ? <Switch on={s.live.antigravity} label="Save Antigravity chats" onChange={(v) => live("antigravity", v)} /> : google?.antigravity && <button className="solid" onClick={() => void link()}>Connect</button>}
      </li>}
      {(only ? has("gemini-cli") : !!found?.gemini || s.live["gemini-cli"]) && <li>
        <div><b>Gemini CLI</b><p>{s.live["gemini-cli"] ? "Every chat is saved a few seconds after each reply." : found?.gemini ? `${num(found.gemini)} chats are on this computer.` : "Turn this on and every chat is saved by itself."}</p></div>
        <Switch on={s.live["gemini-cli"]} label="Save Gemini CLI chats" onChange={(v) => live("gemini-cli", v)} />
      </li>}
      {website && !only && <li>
        <div><b>Claude, ChatGPT and Gemini websites</b><p>These can't reach this computer. Bring them in with an export whenever you like. Chats that are already here don't come in twice.</p></div>
        <button className="line" onClick={() => go({ screen: "bring-in" })}>Import an export</button>
      </li>}
    </ul>
  );
}
