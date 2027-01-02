import { type ReactNode, useEffect, useRef } from "react";
import { count, get, go, importVault, refresh, set, toast, useApp } from "../store.ts";
import { PHONE } from "../device.ts";
import { isOneFile } from "../one-file.tsx";
import { tr } from "../../../shared/lang.ts";

/** What became of a file. `skipped` holds the files in it that couldn't be read, each with words that go after its name. */
export interface Lost { name: string; why: string }
export interface Came { kept: number; changed?: number; skipped?: Lost[]; links?: unknown[]; own?: boolean; empty?: boolean; back?: number }
/** The server puts the name before what is wrong. Other faults are sentences of their own. */
export const lostOf = (name: string, e: unknown): Lost => { const m = (e as Error).message; return m.startsWith(`${name} `) ? { name, why: m.slice(name.length + 1) } : { name, why: tr("could not be read. {0}", m) }; };
const lineOf = ({ name, why }: Lost) => `${name} ${why}${/[.!?]$/.test(why) ? "" : "."}`;
/** One true sentence about everything that was brought in. */
export function tell(all: Came[], lost: Lost[] = []) {
  const sum = (f: (c: Came) => number) => all.reduce((n, c) => n + f(c), 0), kept = sum((c) => c.kept), changed = sum((c) => c.changed ?? 0), back = sum((c) => c.back ?? 0);
  const out = [...lost, ...all.flatMap((c) => c.skipped ?? [])];
  if (!kept && !changed && out.length === 1) return toast(lineOf(out[0]));
  const said = [kept && tr("{0} came in.", count(kept)), changed && tr("{0} changed.", changed), back && (back === 1 ? tr("1 entry you had taken out is back.") : tr("{0} entries you had taken out are back.", back)), out.length && (out.length === 1 ? tr("1 could not be read: {0}.", out[0].name) : tr("{0} could not be read.", out.length)), all.some((c) => c.own) && tr("This is your own record now.")].filter(Boolean);
  if (!said.length) return toast(all.some((c) => c.links?.length) ? tr("That is Claude's list of links. Step 4 now has the one with your chats.") : all.every((c) => c.empty) ? tr("There were no messages or notes in there.") : tr("Everything in there was already in your record."));
  if (out.length) toast(said.join(" "), () => set({ lost: out }), { label: out.length === 1 ? tr("Show why") : tr("Show them") }); else toast(said.join(" "));
}

/** From here on the record reads a file from its place, rather than being handed all of it. */
const LARGE = 200e6, MOST = 1.2e9;
const change = (patch: Partial<ReturnType<typeof get>["intake"]>) => set({ intake: { ...get().intake, ...patch } });
let line: File[] | null = null;
/** `gone` are files that could not even be opened. They are told about together with the rest. */
export async function take(all: FileList | File[], gone: Lost[] = []) {
  const list = [...all].filter((f) => !isOneFile(f)), whole = [...all].find(isOneFile);
  if (whole) {
    change({ pack: whole });
    if (get().view.screen !== "bring-in" && !get().intro) toast(tr("That file holds a whole record. It is opened on the page Add."), () => go({ screen: "bring-in" }), { label: tr("Open it") });
  }
  if (!list.length) { if (gone.length) tell([], gone); return; }
  // More of them, while the first are still being read.
  if (line) { line.push(...list); if (gone.length) tell([], gone); return; }
  line = list;
  const came: Came[] = [], lost: Lost[] = [...gone]; let locked = false;
  for (const f of list) {
    change({ reading: f.name });
    try {
      const path = window.desktop?.pathOf(f) ?? "", large = f.size > LARGE && !!path;
      if (f.size > MOST && !large) throw new Error(tr("{0} is too big to be read here", f.name));
      const r = await fetch(`/api/file?name=${encodeURIComponent(f.name)}&ts=${f.lastModified}`, { method: "POST", headers: { "x-dotmind": "1", "x-from": encodeURIComponent(path), ...(large && { "x-large": "1" }) }, body: large ? "" : f });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      // A whole record under another name, with a password on it.
      if (j.locked) { change({ pack: f }); if (get().view.screen !== "bring-in" && !get().intro) go({ screen: "bring-in" }); locked = true; continue; }
      came.push(j);
    } catch (e) { lost.push(lostOf(f.name, e)); }
  }
  line = null;
  change({ reading: "" });
  // Going from the sample to the own record takes messages away, so this one comes after it.
  await refresh().catch(() => {});
  if (!locked || came.length || lost.length) tell(came, lost);
}
/** A folder isn't read once, it is followed. Only the computer app is told where it lies. */
function drop(d: DataTransfer) {
  const all = [...d.items].filter((i) => i.kind === "file").map((i) => ({ file: i.getAsFile(), folder: !!i.webkitGetAsEntry()?.isDirectory }));
  const files = all.filter((x) => !x.folder && x.file).map((x) => x.file!), folders = all.filter((x) => x.folder);
  for (const { file } of folders) {
    const path = file && window.desktop?.pathOf(file);
    if (path) void importVault(path); else toast(tr("A folder can't be dropped here. Give its path on the page Add, under Obsidian and other notes."));
  }
  if (files.length) void take(files);
}

/** Reading files the person drops or picks, the same way on every page that takes them. */
export function useFiles(): { reading: string; over: boolean; pack: File | undefined; setPack: (f?: File) => void; choose: () => void; input: ReactNode } {
  const { reading, over, pack } = useApp((a) => a.intake), files = useRef<HTMLInputElement>(null);
  const input = <input ref={files} type="file" multiple hidden accept={PHONE ? undefined : ".zip,.json,.html,.htm,.md,.markdown,.txt,.docx,.csv,.enex,.mindspeck,.dotmind"} onChange={(e) => { if (e.target.files?.length) void take(e.target.files); e.target.value = ""; }} />;
  return { reading, over, pack, setPack: (f) => change({ pack: f }), choose: () => files.current!.click(), input };
}

/** Files can be dropped anywhere in the window. */
export function Drops() {
  const over = useApp((a) => a.intake.over), lost = useApp((a) => a.lost);
  useEffect(() => {
    const holds = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files"), on = (v: boolean) => { if (get().intake.over !== v) change({ over: v }); };
    const acts: [string, (e: DragEvent) => void][] = [
      ["dragover", (e) => { if (holds(e)) { e.preventDefault(); on(true); } }],
      ["dragleave", (e) => { if (!e.relatedTarget) on(false); }],
      ["drop", (e) => { on(false); if (holds(e)) { e.preventDefault(); drop(e.dataTransfer!); } }],
    ];
    for (const [k, f] of acts) addEventListener(k, f as (e: Event) => void);
    return () => { for (const [k, f] of acts) removeEventListener(k, f as (e: Event) => void); };
  }, []);
  const close = () => set({ lost: null });
  return <>
    {over && <div className="dropping" aria-hidden="true" />}
    {lost && (
      <div className="veil review-veil lost" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
        <div className="review-box" role="dialog" aria-modal="true" aria-label={tr("Could not be read")} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } if (e.key === "Tab") e.preventDefault(); }}>
          <header><h2>{tr("Could not be read")}</h2><p>{count(lost.length, tr("file"), tr("files"))}</p></header>
          <ul className="review-list">{lost.map((l, i) => <li key={i}>{lineOf(l)}</li>)}</ul>
          <footer><span className="grow" /><button className="solid" autoFocus onClick={close}>{tr("Close")}</button></footer>
        </div>
      </div>
    )}
  </>;
}
