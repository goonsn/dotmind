/** Your other devices: connecting them, and how far they are in step. */
import { type ReactNode, useEffect, useState } from "react";
import { HERE, MAC, PHONE } from "./device.ts";
import { type MainState, api, clock, count, day, fail, num, set, toast, useApp } from "./store.ts";
import { tr } from "../../shared/lang.ts";
import { rich } from "./rich.tsx";

interface Spot { id: string; name: string; host: string; port: number }
const when = (t: number) => (!t ? tr("not yet") : Date.now() - t < 90_000 ? tr("just now") : day(t) === day(Date.now()) ? tr("today at {0}", clock(t)) : tr("{0} at {1}", day(t, false), clock(t)));
const changes = (n: number) => n === 1 ? tr("1 change waits on this {0}", HERE) : tr("{0} changes wait on this {1}", num(n), HERE);

/** One line about where this device stands with the main copy. */
export const standing = (m: MainState) =>
  m.now === "syncing" ? (m.part === 1 ? tr("Putting everything in order") : m.part !== null ? tr("Syncing, {0}%", Math.round(m.part * 100)) : tr("Syncing"))
    : m.now === "dropped" ? tr("It no longer knows this device. Connect it again.")
    : m.now === "away" ? tr("Can't be reached right now. {0}", m.waiting ? `${changes(m.waiting)}.` : m.at ? tr("Last synced {0}.", when(m.at)) : tr("Not synced yet."))
    : m.waiting ? `${changes(m.waiting)}.` : m.why ? m.why : tr("Up to date, {0}.", when(m.at));
export const syncNow = () => api("main/sync", {}).then(() => toast(tr("Up to date"))).catch(fail);

/** The six digits, large enough to compare at a glance. */
const Number6 = ({ n }: { n: string }) => <p className="six" aria-label={[...n].join(" ")}><b>{n.slice(0, 3)}</b><b>{n.slice(3)}</b></p>;
const Steps = ({ children }: { children: ReactNode }) => <div className="joining">{children}</div>;

/** This device keeps the main copy, and another one is joining it. */
function Hosting({ close }: { close: () => void }) {
  const host = useApp((a) => a.devices?.host), [had] = useState(() => host?.devices.length ?? 0);
  const n = host?.devices.length ?? 0, [long, setLong] = useState(false);
  useEffect(() => { const t = setTimeout(() => setLong(true), 30_000); return () => clearTimeout(t); }, []);
  useEffect(() => { api("devices/pair", { on: true }).then((h) => { if (h.failed) toast(h.failed); }).catch((e) => { fail(e); close(); }); return () => { void api("devices/pair", { on: false }).catch(() => {}); }; }, []);
  useEffect(() => { if (n > had) { toast(tr("{0} is connected", host!.devices.at(-1)!.name)); close(); } }, [n]);
  if (!host) return null;
  if (host.number) return (
    <Steps>
      <h3>{tr("Does {0} show this number?", host.name)}</h3>
      <Number6 n={host.number} />
      <div className="row"><button className="solid" onClick={() => api("devices/match", { yes: true }).catch(fail)}>{tr("Yes, the same")}</button><button className="line" onClick={() => api("devices/match", { yes: false }).catch(fail)}>{tr("No")}</button></div>
    </Steps>
  );
  if (host.failed || !host.open) return <Steps><h3>{tr("Nothing was connected")}</h3><p>{host.failed || tr("No device asked to join in the last three minutes.")}</p><div className="row"><button className="solid" onClick={() => api("devices/pair", { on: true }).catch(fail)}>{tr("Try again")}</button><button className="line" onClick={close}>{tr("Close")}</button></div></Steps>;
  return (
    <Steps>
      <h3>{tr("Waiting for the other device")}</h3>
      <ol className="todo">
        <li>{tr("Open Mindspeck on it, on the same Wi-Fi.")}</li>
        <li>{rich("Press <0>Join another device</0>. On a phone it is under More, then Devices.", [(x) => <b>{x}</b>])}</li>
        <li>{tr("Pick this {0} there. Both then show a number.", HERE)}</li>
      </ol>
      {host.address.length > 0 && <p>{tr("If it can't find this {0}, type", HERE)}{" "}{host.address.slice(0, 2).map((a, i) => <span key={a}>{i > 0 && ` ${tr("or")} `}<b className="spot">{a}{host.port !== 47475 && `:${host.port}`}</b></span>)}.</p>}
      {!PHONE && <p>{MAC ? tr("Your Mac may ask whether Mindspeck may find devices on your network. Allow it, or the other device can't reach this one.") : long ? <>{rich("Still nothing? Windows Firewall may be blocking it. Search Windows for <0>Allow an app through Windows Firewall</0> and tick both boxes for Mindspeck.", [(x) => <b className="spot">{x}</b>])}</> : tr("Windows may ask whether Mindspeck may use the network. Allow it, or the other device can't reach this one.")}</p>}
      {PHONE && <p>{tr("Keep Mindspeck open here until it is done.")}</p>}
      <div className="row"><button className="line" onClick={close}>{tr("Cancel")}</button></div>
    </Steps>
  );
}

/** This device follows another one from now on. */
function Joining({ close }: { close: () => void }) {
  const main = useApp((a) => a.server!.main), own = useApp((a) => a.server!.ownCount);
  const [spots, setSpots] = useState<Spot[] | null>(null), [typing, setTyping] = useState(false), [address, setAddress] = useState("");
  const [met, setMet] = useState<{ number: string; name: string } | null>(null), [said, setSaid] = useState(false), [busy, setBusy] = useState(false), [wrong, setWrong] = useState("");
  const looking = !met && !busy;
  useEffect(() => {
    if (!looking) return;
    let on = true, t = 0;
    const look = () => api<Spot[]>("main/find", {}).then((s) => { if (on) setSpots(s); }).catch(() => {}).finally(() => { if (on) t = window.setTimeout(look, 1800); });
    void look();
    return () => { on = false; clearTimeout(t); };
  }, [looking]);
  useEffect(() => () => { void api("main/match", { yes: false }).catch(() => {}); }, []);
  const meet = (host: string, port?: number) => { setBusy(true); setWrong(""); api("main/meet", { host, port }).then(setMet).catch((e) => setWrong((e as Error).message)).finally(() => setBusy(false)); };
  const yes = () => {
    setSaid(true);
    api("main/match", { yes: true }).then((r) => { if (r.ok) toast(tr("Connected to {0}", met!.name)); close(); }).catch((e) => { setMet(null); setSaid(false); setWrong((e as Error).message); });
  };
  if (met && said) return (
    <Steps>
      <h3>{main?.id ? tr("Syncing with {0}", met.name) : tr("Now press Yes on {0}", met.name)}</h3>
      {main?.id ? <><div className="bar"><i style={{ transform: `scaleX(${main.part ?? 0})` }} /></div><p>{tr("Keep Mindspeck open on both.")}</p></> : <Number6 n={met.number} />}
    </Steps>
  );
  if (met) return (
    <Steps>
      <h3>{tr("Does {0} show this number?", met.name)}</h3>
      <Number6 n={met.number} />
      <p>{own ? own === 1 ? tr("Your 1 entry on this {0} is added to the ones on {1}. Nothing is replaced.", HERE, met.name) : tr("Your {0} entries on this {1} are added to the ones on {2}. Nothing is replaced.", num(own), HERE, met.name) : tr("Everything on {0} comes to this {1}.", met.name, HERE)}</p>
      <div className="row"><button className="solid" onClick={yes}>{tr("Yes, the same")}</button><button className="line" onClick={() => { void api("main/match", { yes: false }).catch(() => {}); setMet(null); }}>{tr("No")}</button></div>
    </Steps>
  );
  return (
    <Steps>
      <h3>{spots?.length ? tr("Pick the other device") : tr("Looking on this Wi-Fi")}</h3>
      {wrong && <p className="err" role="alert">{wrong}</p>}
      {spots?.length ? <div className="spots">{spots.map((s) => <button key={s.id} className="line" disabled={busy} onClick={() => meet(s.host, s.port)}><b>{s.name}</b><span>{s.host}</span></button>)}</div> : (
        <ol className="todo">
          <li>{tr("Open Mindspeck on the device that has your notes.")}</li>
          <li>{PHONE ? <>{rich("On a computer press <0>More</0>, then <1>Connections</1>. On a phone press <2>More</2>, then <3>Devices</3>.", [(x) => <b>{x}</b>, (x) => <b>{x}</b>, (x) => <b>{x}</b>, (x) => <b>{x}</b>])}</> : <>{rich("Go to <0>More</0>, then <1>Connections</1>.", [(x) => <b>{x}</b>, (x) => <b>{x}</b>])}</>}</li>
          <li>{rich("Press <0>Connect a device</0>. It shows up here by itself.", [(x) => <b>{x}</b>])}</li>
        </ol>
      )}
      {typing ? (
        <form onSubmit={(e) => { e.preventDefault(); if (address.trim()) meet(address.trim()); }}>
          <input value={address} inputMode="decimal" autoFocus placeholder="192.168.1.20" aria-label={tr("Address of the other device")} onChange={(e) => setAddress(e.target.value)} />
          <button className="solid" disabled={busy || !address.trim()}>{busy ? tr("One moment") : tr("Join")}</button>
        </form>
      ) : <button className="link" onClick={() => setTyping(true)}>{tr("It doesn't show up")}</button>}
      {typing && <p>{tr("Type the address the other device shows.")}</p>}
      <div className="row"><button className="line" onClick={close}>{tr("Cancel")}</button></div>
    </Steps>
  );
}

/** Everything about your other devices, in one place on every device. */
export function Devices() {
  const main = useApp((a) => a.server!.main), all = useApp((a) => a.devices), mode = useApp((a) => a.pairing);
  const [sure, setSure] = useState("");
  const close = () => set({ pairing: "" });
  useEffect(() => { void api("devices").then((devices) => set({ devices })).catch(() => {}); return close; }, []);
  const list = all?.host.devices ?? [], leave = () => { setSure(""); void api("main/leave", {}).then(() => toast(tr("Disconnected. Your notes stay here."))).catch(fail); };
  const drop = (id: string) => { setSure(""); void api("devices/drop", { id }).catch(fail); };
  // The very first sync still belongs to connecting.
  if (mode === "join") return <Joining close={close} />;
  if (mode === "host") return <Hosting close={close} />;
  const off = (key: string, go: () => void) => sure === key ? <span className="row"><button className="solid" onClick={go}>{tr("Disconnect")}</button><button className="line" onClick={() => setSure("")}>{tr("Keep")}</button></span> : <button className="line" onClick={() => setSure(key)}>{tr("Disconnect")}</button>;
  if (main?.id) return (
    <ul className="sources-list">
      <li>
        <div><b>{main.name}</b><p role="status">{standing(main)}</p></div>
        <span className="row">{!sure && (main.now === "dropped" ? <button className="solid" onClick={() => set({ pairing: "join" })}>{tr("Connect again")}</button> : <button className="line" disabled={main.now === "syncing"} onClick={syncNow}>{tr("Sync now")}</button>)}{off("main", leave)}</span>
      </li>
      <li><div><b>{tr("Other devices")}</b><p>{tr("{0} keeps the main copy. Connect more devices to it, and they all stay in step.", main.name)}</p></div></li>
    </ul>
  );
  return (
    <ul className="sources-list">
      {list.map((d) => <li key={d.id}><div><b>{d.name}</b><p>{d.seen ? tr("Synced {0}.", when(d.seen)) : tr("Connected.")}</p></div>{off(d.id, () => drop(d.id))}</li>)}
      <li><div><b>{tr("Your notes are on this {0}", HERE)}</b><p>{PHONE ? tr("Another phone gets everything that is on this one. Mindspeck has to be open here while they sync.") : tr("A phone or a laptop gets everything that is on this computer. They sync over your own Wi-Fi, and nothing goes online.")}</p></div><button className={PHONE || list.length ? "line" : "solid"} onClick={() => set({ pairing: "host" })}>{tr("Connect a device")}</button></li>
      {!list.length && <li><div><b>{tr("Your notes are on another device")}</b><p>{PHONE ? tr("They come here from your computer or another phone, over your own Wi-Fi, and nothing goes online.") : tr("They come here from that computer or phone, and both stay in step.")}</p></div><button className={PHONE ? "solid" : "line"} onClick={() => set({ pairing: "join" })}>{tr("Join another device")}</button></li>}
    </ul>
  );
}
