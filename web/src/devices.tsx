/** Your other devices: connecting them, and how far they are in step. */
import { type ReactNode, useEffect, useState } from "react";
import { HERE, MAC, PHONE } from "./device.ts";
import { type MainState, api, clock, count, day, fail, set, toast, useApp } from "./store.ts";

interface Spot { id: string; name: string; host: string; port: number }
const when = (t: number) => (!t ? "not yet" : Date.now() - t < 90_000 ? "just now" : day(t) === day(Date.now()) ? `today at ${clock(t)}` : `${day(t, false)} at ${clock(t)}`);
const changes = (n: number) => `${count(n, "change waits", "changes wait")} on this ${HERE}`;

/** One line about where this device stands with the main copy. */
export const standing = (m: MainState) =>
  m.now === "syncing" ? (m.part === 1 ? "Putting everything in order" : m.part !== null ? `Syncing, ${Math.round(m.part * 100)}%` : "Syncing")
    : m.now === "dropped" ? "It no longer knows this device. Connect it again."
    : m.now === "away" ? `Can't be reached right now. ${m.waiting ? `${changes(m.waiting)}.` : m.at ? `Last synced ${when(m.at)}.` : "Not synced yet."}`
    : m.waiting ? `${changes(m.waiting)}.` : m.why ? m.why : `Up to date, ${when(m.at)}.`;
export const syncNow = () => api("main/sync", {}).then(() => toast("Up to date")).catch(fail);

/** The six digits, large enough to compare at a glance. */
const Number6 = ({ n }: { n: string }) => <p className="six" aria-label={[...n].join(" ")}><b>{n.slice(0, 3)}</b><b>{n.slice(3)}</b></p>;
const Steps = ({ children }: { children: ReactNode }) => <div className="joining">{children}</div>;

/** This device keeps the main copy, and another one is joining it. */
function Hosting({ close }: { close: () => void }) {
  const host = useApp((a) => a.devices?.host), [had] = useState(() => host?.devices.length ?? 0);
  const n = host?.devices.length ?? 0, [long, setLong] = useState(false);
  useEffect(() => { const t = setTimeout(() => setLong(true), 30_000); return () => clearTimeout(t); }, []);
  useEffect(() => { api("devices/pair", { on: true }).then((h) => { if (h.failed) toast(h.failed); }).catch((e) => { fail(e); close(); }); return () => { void api("devices/pair", { on: false }).catch(() => {}); }; }, []);
  useEffect(() => { if (n > had) { toast(`${host!.devices.at(-1)!.name} is connected`); close(); } }, [n]);
  if (!host) return null;
  if (host.number) return (
    <Steps>
      <h3>Does {host.name} show this number?</h3>
      <Number6 n={host.number} />
      <div className="row"><button className="solid" onClick={() => api("devices/match", { yes: true }).catch(fail)}>Yes, the same</button><button className="line" onClick={() => api("devices/match", { yes: false }).catch(fail)}>No</button></div>
    </Steps>
  );
  if (host.failed || !host.open) return <Steps><h3>Nothing was connected</h3><p>{host.failed || "No device asked to join in the last three minutes."}</p><div className="row"><button className="solid" onClick={() => api("devices/pair", { on: true }).catch(fail)}>Try again</button><button className="line" onClick={close}>Close</button></div></Steps>;
  return (
    <Steps>
      <h3>Waiting for the other device</h3>
      <ol className="todo">
        <li>Open Mindspeck on it, on the same Wi-Fi.</li>
        <li>Press <b>Join another device</b>. On a phone it is under More, then Devices.</li>
        <li>Pick this {HERE} there. Both then show a number.</li>
      </ol>
      {host.address.length > 0 && <p>If it can't find this {HERE}, type {host.address.slice(0, 2).map((a, i) => <span key={a}>{i > 0 && " or "}<b className="spot">{a}{host.port !== 47475 && `:${host.port}`}</b></span>)}.</p>}
      {!PHONE && <p>{MAC ? "Your Mac may ask whether Mindspeck may find devices on your network. Allow it, or the other device can't reach this one." : long ? <>Still nothing? Windows Firewall may be blocking it. Search Windows for <b className="spot">Allow an app through Windows Firewall</b> and tick both boxes for Mindspeck.</> : "Windows may ask whether Mindspeck may use the network. Allow it, or the other device can't reach this one."}</p>}
      {PHONE && <p>Keep Mindspeck open here until it is done.</p>}
      <div className="row"><button className="line" onClick={close}>Cancel</button></div>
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
    api("main/match", { yes: true }).then((r) => { if (r.ok) toast(`Connected to ${met!.name}`); close(); }).catch((e) => { setMet(null); setSaid(false); setWrong((e as Error).message); });
  };
  if (met && said) return (
    <Steps>
      <h3>{main?.id ? `Syncing with ${met.name}` : `Now press Yes on ${met.name}`}</h3>
      {main?.id ? <><div className="bar"><i style={{ transform: `scaleX(${main.part ?? 0})` }} /></div><p>Keep Mindspeck open on both.</p></> : <Number6 n={met.number} />}
    </Steps>
  );
  if (met) return (
    <Steps>
      <h3>Does {met.name} show this number?</h3>
      <Number6 n={met.number} />
      <p>{own ? `Your ${count(own)} on this ${HERE} ${own === 1 ? "is" : "are"} added to the ones on ${met.name}. Nothing is replaced.` : `Everything on ${met.name} comes to this ${HERE}.`}</p>
      <div className="row"><button className="solid" onClick={yes}>Yes, the same</button><button className="line" onClick={() => { void api("main/match", { yes: false }).catch(() => {}); setMet(null); }}>No</button></div>
    </Steps>
  );
  return (
    <Steps>
      <h3>{spots?.length ? "Pick the other device" : "Looking on this Wi-Fi"}</h3>
      {wrong && <p className="err" role="alert">{wrong}</p>}
      {spots?.length ? <div className="spots">{spots.map((s) => <button key={s.id} className="line" disabled={busy} onClick={() => meet(s.host, s.port)}><b>{s.name}</b><span>{s.host}</span></button>)}</div> : (
        <ol className="todo">
          <li>Open Mindspeck on the device that has your notes.</li>
          <li>{PHONE ? <>On a computer press <b>More</b>, then <b>Connections</b>. On a phone press <b>More</b>, then <b>Devices</b>.</> : <>Go to <b>More</b>, then <b>Connections</b>.</>}</li>
          <li>Press <b>Connect a device</b>. It shows up here by itself.</li>
        </ol>
      )}
      {typing ? (
        <form onSubmit={(e) => { e.preventDefault(); if (address.trim()) meet(address.trim()); }}>
          <input value={address} inputMode="decimal" autoFocus placeholder="192.168.1.20" aria-label="Address of the other device" onChange={(e) => setAddress(e.target.value)} />
          <button className="solid" disabled={busy || !address.trim()}>{busy ? "One moment" : "Join"}</button>
        </form>
      ) : <button className="link" onClick={() => setTyping(true)}>It doesn't show up</button>}
      {typing && <p>Type the address the other device shows.</p>}
      <div className="row"><button className="line" onClick={close}>Cancel</button></div>
    </Steps>
  );
}

/** Everything about your other devices, in one place on every device. */
export function Devices() {
  const main = useApp((a) => a.server!.main), all = useApp((a) => a.devices), mode = useApp((a) => a.pairing);
  const [sure, setSure] = useState("");
  const close = () => set({ pairing: "" });
  useEffect(() => { void api("devices").then((devices) => set({ devices })).catch(() => {}); return close; }, []);
  const list = all?.host.devices ?? [], leave = () => { setSure(""); void api("main/leave", {}).then(() => toast("Disconnected. Your notes stay here.")).catch(fail); };
  const drop = (id: string) => { setSure(""); void api("devices/drop", { id }).catch(fail); };
  // The very first sync still belongs to connecting.
  if (mode === "join") return <Joining close={close} />;
  if (mode === "host") return <Hosting close={close} />;
  const off = (key: string, go: () => void) => sure === key ? <span className="row"><button className="solid" onClick={go}>Disconnect</button><button className="line" onClick={() => setSure("")}>Keep</button></span> : <button className="line" onClick={() => setSure(key)}>Disconnect</button>;
  if (main?.id) return (
    <ul className="sources-list">
      <li>
        <div><b>{main.name}</b><p role="status">{standing(main)}</p></div>
        <span className="row">{!sure && (main.now === "dropped" ? <button className="solid" onClick={() => set({ pairing: "join" })}>Connect again</button> : <button className="line" disabled={main.now === "syncing"} onClick={syncNow}>Sync now</button>)}{off("main", leave)}</span>
      </li>
      <li><div><b>Other devices</b><p>{main.name} keeps the main copy. Connect more devices to it, and they all stay in step.</p></div></li>
    </ul>
  );
  return (
    <ul className="sources-list">
      {list.map((d) => <li key={d.id}><div><b>{d.name}</b><p>{d.seen ? `Synced ${when(d.seen)}.` : "Connected."}</p></div>{off(d.id, () => drop(d.id))}</li>)}
      <li><div><b>Your notes are on this {HERE}</b><p>{PHONE ? "Another phone gets everything that is on this one. Mindspeck has to be open here while they sync." : "A phone or a laptop gets everything that is on this computer. They sync over your own Wi-Fi, and nothing goes online."}</p></div><button className={PHONE || list.length ? "line" : "solid"} onClick={() => set({ pairing: "host" })}>Connect a device</button></li>
      {!list.length && <li><div><b>Your notes are on another device</b><p>{PHONE ? "They come here from your computer or another phone, over your own Wi-Fi, and nothing goes online." : "They come here from that computer or phone, and both stay in step."}</p></div><button className={PHONE ? "solid" : "line"} onClick={() => set({ pairing: "join" })}>Join another device</button></li>}
    </ul>
  );
}
