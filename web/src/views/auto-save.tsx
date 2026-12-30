import { useState } from "react";
import { api, clock, day, detect, fail, go, num, toast, useApp } from "../store.ts";
import { Switch } from "../ui.tsx";
import { tr } from "../../../shared/lang.ts";
import { rich } from "../rich.tsx";

const when = (t: number) => (day(t) === day(Date.now()) ? tr("today at {0}", clock(t)) : tr("{0} at {1}", day(t, false), clock(t)));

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
        <div><b>{tr("Claude Code")}</b><p>{s.live["claude-code"] ? tr("Every chat is saved a few seconds after each reply.") : found?.claudeCode ? tr("{0} chats are on this computer. Turn this on and they come in, and new ones follow by themselves.", num(found.claudeCode)) : tr("Turn this on and every chat is saved by itself.")}</p></div>
        <Switch on={s.live["claude-code"]} label={tr("Save Claude Code chats")} onChange={(v) => live("claude-code", v)} />
      </li>}
      {has("claude-app") && <li className={found && !found.claudeApp ? "dim" : ""}>
        <div>
          <b>{tr("Claude app")}</b>
          <p>{met && !waiting ? !s.live["claude-app"] ? tr("Connected, but not saving.")
              : saved ? tr("Claude saves each chat as you talk. Last saved {0}.", when(saved)) : tr("Connected. Say something to Claude and it turns up here.")
            : found && !found.claudeApp ? tr("Not installed on this computer.")
            : waiting ? tr("Two things to do in Claude, once.") : tr("Adds a small Mindspeck extension to Claude, so Claude saves each chat as you talk.")}</p>
          {waiting && <ol className="todo">
            <li>{stuck ? <>{rich("Open Claude's settings, then Extensions, then Advanced settings. Press <0>Install Extension</0> and pick Mindspeck.mcpb.", [(x) => <b>{x}</b>])}</> : <>{rich("Claude asks if you want the Mindspeck extension. Press <0>Install</0>.", [(x) => <b>{x}</b>])}</>}</li>
            <li>{rich("The first time Claude saves a chat it asks you. Choose <0>Always allow</0>.", [(x) => <b>{x}</b>])}</li>
          </ol>}
          {waiting && !stuck && <button className="link" onClick={() => void show()}>{tr("Claude didn't ask")}</button>}
          {!!met && !waiting && <button className="link" onClick={connect}>{tr("Set it up again")}</button>}
        </div>
        {met && !waiting ? <Switch on={s.live["claude-app"]} label={tr("Save chats from the Claude app")} onChange={(v) => live("claude-app", v)} />
          : found?.claudeApp && <button className={waiting ? "line" : "solid"} onClick={connect}>{waiting ? tr("Try again") : tr("Connect")}</button>}
      </li>}
      {(only ? has("codex") : !!found?.codex || s.live.codex) && <li>
        <div><b>{tr("Codex")}</b><p>{s.live.codex ? tr("Every chat is saved a few seconds after each reply.") : found?.codex ? tr("{0} chats are on this computer.", num(found.codex)) : tr("Turn this on and every chat is saved by itself.")}</p></div>
        <Switch on={s.live.codex} label={tr("Save Codex chats")} onChange={(v) => live("codex", v)} />
      </li>}
      {(only ? has("antigravity") : google?.antigravity) && <li className={google && !google.antigravity ? "dim" : ""}>
        <div>
          <b>{tr("Antigravity")}</b>
          <p>{google && !google.antigravity ? tr("Not installed on this computer.")
            : !google?.antigravityLinked ? tr("Adds Mindspeck to Antigravity's tools, so it saves each chat as you talk.")
            : !s.live.antigravity ? tr("Connected, but not saving.")
            : anti.saved ? tr("Antigravity saves each chat as you talk. Last saved {0}.", when(anti.saved)) : anti.met ? tr("Connected. Say something in Antigravity and it turns up here.") : tr("Two things to do in Antigravity, once.")}</p>
          {google?.antigravityLinked && s.live.antigravity && !anti.met && <ol className="todo"><li>{tr("Close Antigravity and open it again.")}</li><li>{tr("The first time it saves a chat it may ask you. Allow it for good.")}</li></ol>}
        </div>
        {google?.antigravityLinked ? <Switch on={s.live.antigravity} label={tr("Save Antigravity chats")} onChange={(v) => live("antigravity", v)} /> : google?.antigravity && <button className="solid" onClick={() => void link()}>{tr("Connect")}</button>}
      </li>}
      {(only ? has("gemini-cli") : !!found?.gemini || s.live["gemini-cli"]) && <li>
        <div><b>{tr("Gemini CLI")}</b><p>{s.live["gemini-cli"] ? tr("Every chat is saved a few seconds after each reply.") : found?.gemini ? tr("{0} chats are on this computer.", num(found.gemini)) : tr("Turn this on and every chat is saved by itself.")}</p></div>
        <Switch on={s.live["gemini-cli"]} label={tr("Save Gemini CLI chats")} onChange={(v) => live("gemini-cli", v)} />
      </li>}
      {website && !only && <li>
        <div><b>{tr("Claude, ChatGPT and Gemini websites")}</b><p>{tr("These can't reach this computer. Bring them in with an export whenever you like. Chats that are already here don't come in twice.")}</p></div>
        <button className="line" onClick={() => go({ screen: "bring-in" })}>{tr("Import an export")}</button>
      </li>}
    </ul>
  );
}
