/** The copies Mindspeck makes by itself, and the way back to an earlier day. */
import { useEffect, useState } from "react";
import { api, clock, count, day, fail } from "./store.ts";
import { tr } from "../../shared/lang.ts";

interface Copy { file: string; at: number; entries: number; notes: number }
/** The record starts again with the copy in its place, and so does the page. */
async function back(file: string) {
  await api("copies/use", { file });
  for (let i = 0; i < 100; i++) {
    await new Promise((r) => setTimeout(r, i ? 300 : 1200));
    try { const r = await fetch("/api/state"); if (r.ok) return location.reload(); } catch { /* it is starting */ }
  }
  throw new Error(tr("Close Mindspeck and open it again to finish."));
}
export function Copies() {
  const [d, setD] = useState<{ copies: Copy[]; follows: string; devices: number }>(), [open, setOpen] = useState(false), [sure, setSure] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { api("copies").then(setD).catch(() => {}); }, []);
  if (!d) return null;
  const when = (c: Copy) => `${day(c.at, false)}, ${clock(c.at)}`;
  return (
    <ul className="sources-list">
      <li><div><b>{tr("Go back to an earlier day")}</b><p>{d.follows ? tr("This computer follows {0}. Go back there instead.", d.follows) : d.copies.length ? tr("Mindspeck keeps a few copies of your notes on this computer. The last one is from {0}.", when(d.copies[0])) : tr("Mindspeck copies your notes once a day. The first copy is made in a few minutes.")}</p></div>{!d.follows && d.copies.length > 0 && <button className="line" aria-expanded={open} disabled={busy} onClick={() => { setOpen(!open); setSure(""); }}>{open ? tr("Close") : tr("Show copies")}</button>}</li>
      {open && d.copies.map((c) => <li key={c.file}>
        <div><b>{when(c)}</b><p>{sure === c.file ? tr("Everything goes back to how it was then. What you have now is kept as a copy too.{0}", d.devices ? ` ${tr("Your other devices bring newer things back when they sync. Disconnect them first if you don't want that.")}` : "") : `${count(c.entries)}, ${count(c.notes, tr("note"), tr("notes"))}`}</p></div>
        {sure === c.file ? <span className="row"><button className="solid" disabled={busy} onClick={() => { setBusy(true); back(c.file).catch((e) => { fail(e); setBusy(false); setSure(""); }); }}>{busy ? tr("Going back") : tr("Go back")}</button>{!busy && <button className="line" onClick={() => setSure("")}>{tr("Cancel")}</button>}</span> : <button className="line" disabled={busy} onClick={() => setSure(c.file)}>{tr("Go back to this")}</button>}
      </li>)}
    </ul>
  );
}
