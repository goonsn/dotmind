/** Your whole record as one file: saved here, opened on another device. */
import { useEffect, useRef, useState } from "react";
import { HERE, PHONE } from "./device.ts";
import { api, count, fail, refresh, toast, useApp } from "./store.ts";
import { tr } from "../../shared/lang.ts";

/** Files from when the app was called Dotmind end in .dotmind. */
export const isOneFile = (f: File) => /\.(?:mindspeck|dotmind)$/i.test(f.name);

async function save(password: string): Promise<boolean> {
  // The phone asks where to put it, and its own list of places has Drive in it.
  if (PHONE) return (await api<{ saved: boolean }>("pack", { password })).saved;
  const r = await fetch("/api/pack", { method: "POST", headers: { "content-type": "application/json", "x-dotmind": "1" }, body: JSON.stringify({ password }) });
  if (!r.ok) throw new Error((await r.json()).error);
  const url = URL.createObjectURL(await r.blob()), a = document.createElement("a");
  a.href = url; a.download = decodeURIComponent(r.headers.get("x-name") ?? "Mindspeck.mindspeck"); a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return false;
}
async function open(f: File, password: string): Promise<{ locked: boolean; kept: number; notes: number; updated: number; erased?: number; both?: number }> {
  const r = await fetch(`/api/file?name=${encodeURIComponent(f.name)}&ts=${f.lastModified}`, { method: "POST", headers: { "x-dotmind": "1", "x-pass": encodeURIComponent(password) }, body: f }), j = await r.json();
  if (!r.ok) throw new Error(j.error);
  if (typeof j.locked !== "boolean") throw new Error(tr("That is not a file from Mindspeck."));
  return j;
}

/** `given` is a file that was dropped somewhere else on the page. */
export function OneFile({ saves = true, given, done }: { saves?: boolean; given?: File; done?: () => void }) {
  const own = useApp((a) => a.server!.ownCount), [now, setNow] = useState<"" | "save" | "locked">(""), [password, setPassword] = useState(""), [busy, setBusy] = useState(""), [wrong, setWrong] = useState(""), [show, setShow] = useState(false);
  const [file, setFile] = useState<File>(), pick = useRef<HTMLInputElement>(null);
  const close = () => { setNow(""); setPassword(""); setShow(false); setWrong(""); setFile(undefined); done?.(); };
  const read = (f: File, pass = "") => {
    setBusy(tr("Opening")); setWrong("");
    open(f, pass).then((r) => {
      if (r.locked) { setFile(f); setNow("locked"); return; }
      close();
      const came = [r.kept && count(r.kept), r.notes && count(r.notes, tr("note"), tr("notes"))].filter(Boolean).join(` ${tr("and")} `);
      const more = [r.both && tr("{0} had other words. Both are kept, the older ones in the history.", count(r.both)), r.erased && (r.erased === 1 ? tr("1 entry was erased there. Yours is still here.") : tr("{0} entries were erased there. Yours are still here.", r.erased))].filter(Boolean).join(" ");
      toast(`${came ? tr("{0} came in", came) : r.updated ? tr("Brought up to date") : tr("Everything in that file was already here")}${came || r.updated ? more && "." : "."}${more && ` ${more}`}`);
      void refresh();
    }).catch((e) => { if (pass) setWrong((e as Error).message); else { fail(e); done?.(); } }).finally(() => setBusy(""));
  };
  useEffect(() => { if (given) read(given); }, [given]);
  const write = () => { setBusy(tr("Saving")); save(password).then((saved) => { if (saved) toast(tr("Saved. Open it in Mindspeck on your other device.")); close(); }).catch((e) => setWrong((e as Error).message)).finally(() => setBusy("")); };

  if (now) return (
    <form className="joining one-file" onSubmit={(e) => { e.preventDefault(); if (now === "save") write(); else read(file!, password); }}>
      <h3>{now === "save" ? tr("Save everything") : tr("This file has a password")}</h3>
      {now === "save" && <p>{tr("Everything goes into one file, private entries too. Without a password, anyone who gets the file can read it.")}</p>}
      <input type={show ? "text" : "password"} autoFocus={!PHONE || now === "locked"} autoComplete="off" value={password} placeholder={now === "save" ? tr("Password, if you want one") : tr("Password")} aria-label={tr("Password")} onChange={(e) => setPassword(e.target.value)} />
      {!!password && <button type="button" className="quiet" aria-pressed={show} onClick={() => setShow(!show)}>{show ? tr("Hide the password") : tr("Show the password")}</button>}
      {now === "save" && !!password && password.length < 8 && <p>{tr("This is easy to guess. Four words are better.")}</p>}
      {wrong && <p className="err" role="alert">{wrong}</p>}
      {now === "save" && !!password && <p>{tr("Write it down. A file can't be opened without its password, not even by Mindspeck.")}</p>}
      <div className="row"><button className="solid" disabled={!!busy || (now === "locked" && !password)}>{busy || (now === "save" ? tr("Save") : tr("Open"))}</button><button type="button" className="line" onClick={close}>{tr("Cancel")}</button></div>
    </form>
  );
  return (
    <ul className="sources-list">
      {saves && <li><div><b>{tr("Save everything")}</b><p>{tr("{0}One file with every entry, note and project. Put it on Drive or send it to yourself, then open it on your other device.", own ? "" : `${tr("Only for your own record.")} `)}</p></div><button className="line" disabled={!own || !!busy} onClick={() => setNow("save")}>{tr("Save a file")}</button></li>}
      <li><div><b>{tr("Open a file from Mindspeck")}</b><p>{tr("What is in it gets added to this {0}. What you already have doesn't come in twice.", HERE)}</p></div><button className="line" disabled={!!busy} onClick={() => pick.current!.click()}>{busy || tr("Open a file")}</button></li>
      <input ref={pick} type="file" hidden accept={PHONE ? undefined : ".mindspeck,.dotmind"} onChange={(e) => { const f = e.target.files?.[0]; if (f) read(f); e.target.value = ""; }} />
    </ul>
  );
}
