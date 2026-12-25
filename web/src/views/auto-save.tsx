import { useState } from "react";
import { api, clock, day, detect, fail, go, num, toast, useApp } from "../store.ts";
import { Switch } from "../ui.tsx";

const when = (t: number) => (day(t) === day(Date.now()) ? `today at ${clock(t)}` : `${day(t, false)} at ${clock(t)}`);

/** Which chats end up here without anyone doing anything. */
export function AutoSave({ website = true }: { website?: boolean }) {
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
  const show = () => api("claude-app/show", {}).then(() => setStuck(true)).catch(fail);
  return (
    <ul className="sources-list">
      <li>
        <div><b>Claude Code</b><p>{s.live["claude-code"] ? "Every chat is saved a few seconds after each reply." : found?.claudeCode ? `${num(found.claudeCode)} chats are on this computer. Turn this on and they come in, and new ones follow by themselves.` : "Turn this on and every chat is saved by itself."}</p></div>
        <Switch on={s.live["claude-code"]} label="Save Claude Code chats" onChange={(v) => live("claude-code", v)} />
      </li>
      <li className={found && !found.claudeApp ? "dim" : ""}>
        <div>
          <b>Claude app</b>
          <p>{met && !waiting ? !s.live["claude-app"] ? "Connected, but not saving."
              : saved ? `Claude saves each chat as you talk. Last saved ${when(saved)}.` : "Connected. Say something to Claude and it turns up here."
            : found && !found.claudeApp ? "Not installed on this computer."
            : waiting ? "Two things to do in Claude, once." : "Adds a small Dotmind extension to Claude, so Claude saves each chat as you talk."}</p>
          {waiting && <ol className="todo">
            <li>{stuck ? <>Open Claude's settings, then Extensions, then Advanced settings. Press <b>Install Extension</b> and pick Dotmind.mcpb.</> : <>Claude asks if you want the Dotmind extension. Press <b>Install</b>.</>}</li>
            <li>The first time Claude saves a chat it asks you. Choose <b>Always allow</b>.</li>
          </ol>}
          {waiting && !stuck && <button className="link" onClick={() => void show()}>Claude didn't ask</button>}
          {!!met && !waiting && <button className="link" onClick={connect}>Set it up again</button>}
        </div>
        {met && !waiting ? <Switch on={s.live["claude-app"]} label="Save chats from the Claude app" onChange={(v) => live("claude-app", v)} />
          : found?.claudeApp && <button className={waiting ? "line" : "solid"} onClick={connect}>{waiting ? "Try again" : "Connect"}</button>}
      </li>
      {(!!found?.codex || s.live.codex) && <li>
        <div><b>Codex</b><p>{s.live.codex ? "Every chat is saved a few seconds after each reply." : `${num(found!.codex)} chats are on this computer.`}</p></div>
        <Switch on={s.live.codex} label="Save Codex chats" onChange={(v) => live("codex", v)} />
      </li>}
      {website && <li>
        <div><b>Claude website and phone</b><p>These can't reach this computer. Bring them in with an export whenever you like. Chats that are already here don't come in twice.</p></div>
        <button className="line" onClick={() => go({ screen: "bring-in" })}>Import an export</button>
      </li>}
    </ul>
  );
}
