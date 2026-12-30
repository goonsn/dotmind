import "@fontsource-variable/inter-tight";
import { type KeyboardEvent as Key, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { parseLook } from "../../shared/look.ts";
import { colorOf } from "../../shared/palette.ts";
import { drop, flush, keep, kept } from "./drafts.ts";
import { applyLook } from "./theme.ts";
import "./style.css";
import { type Lang, tr } from "../../shared/lang.ts";
import { respeak } from "./speak.ts";

/** The box that opens over other programs. It is a page of its own, without the brain, so that it is there at once. */
interface Project { id: number; name: string; color: number }
const WORDS = "quick:anywhere", NONE = -1, SOON = 1100;
async function ask<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api/${path}`, body === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json", "x-dotmind": "1" }, body: JSON.stringify(body) }), j = await r.json();
  if (!r.ok) throw new Error(j.error ?? tr("That didn't work."));
  return j;
}
const dress = () => applyLook(parseLook(localStorage.look ?? ""));
const Tint = ({ color }: { color?: number }) => <i className="dot" style={{ background: colorOf(color ?? -1), width: 8, height: 8 }} />;

function Jot() {
  const [text, setText] = useState(() => kept(WORDS)?.text ?? ""), [guess, setGuess] = useState<Project | null>(null), [pick, setPick] = useState(0), [list, setList] = useState(false);
  const [say, setSay] = useState(""), [all, setAll] = useState<Project[]>([]), [sample, setSample] = useState(false), [there, setThere] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null), box = useRef<HTMLElement>(null), sending = useRef(false), leave = useRef(0);
  const write = (t: string) => { setText(t); if (t.trim()) keep(WORDS, { text: t }); else drop(WORDS); };
  const hide = () => { flush(); window.desktop?.jot?.hide(); };

  useEffect(() => window.desktop?.jot?.shown((on) => {
    clearTimeout(leave.current); setThere(on); setList(false); setSay("");
    if (!on) return flush();
    dress(); field.current!.focus();
    void ask<{ folders: Project[]; record: string; lang?: Lang }>("state").then((s) => { if (respeak(s.lang)) return; setAll(s.folders); setSample(s.record === "sample"); }, () => {});
    void ask("hint?text=").catch(() => {});
  }), []);
  useLayoutEffect(() => { const el = field.current!; el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; }, [text]);
  // The window is as tall as the page. A window out of sight draws nothing, so this can't wait for a picture.
  const fit = () => window.desktop?.jot?.high(box.current!.offsetHeight);
  useLayoutEffect(fit);
  useEffect(() => { void document.fonts.ready.then(fit); }, []);
  useEffect(() => {
    if (sample || text.trim().length < 12) { setGuess(null); return; }
    let live = true;
    const t = setTimeout(() => ask<{ folder: Project | null }>(`hint?text=${encodeURIComponent(text.trim().slice(0, 1200))}`).then((h) => { if (live) setGuess(h.folder); }, () => {}), 250);
    return () => { live = false; clearTimeout(t); };
  }, [text, sample]);
  useEffect(() => { if (list) box.current!.querySelector<HTMLElement>(".jot-list [aria-current], .jot-list button")?.focus(); }, [list]);

  const to = pick === NONE ? undefined : all.find((f) => f.id === pick) ?? guess ?? undefined;
  const send = async () => {
    const words = field.current!.value;
    if (!words.trim() || sending.current) return;
    sending.current = true;
    try {
      const r = await ask<{ id?: number; folder?: number | null; own?: boolean }>("act", { name: "remember", args: { text: words, quiet: true, ...(!sample && { folder: pick === NONE ? null : to?.name }) } });
      if (!r.id && !r.own) return setSay(tr("One of your rules keeps these words out, so nothing was kept."));
      // What was typed while it was on its way is the start of the next one.
      const more = field.current!.value.startsWith(words) ? field.current!.value.slice(words.length) : "";
      write(more); setPick(0); setGuess(null);
      setSay(r.own ? tr("Kept in your own record.") : tr("Kept in {0}.", all.find((f) => f.id === r.folder)?.name ?? tr("Unsorted")));
      if (!more) leave.current = window.setTimeout(hide, SOON);
    } catch (e) { setSay(e instanceof TypeError ? tr("Mindspeck didn't answer, so this isn't kept yet.") : tr("This isn't kept yet. {0}", (e as Error).message)); }
    finally { sending.current = false; }
  };
  const key = (e: Key<HTMLTextAreaElement>) => { if (!e.nativeEvent.isComposing && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (!e.repeat) void send(); } };
  const back = () => { setList(false); field.current!.focus(); };
  const walk = (e: Key) => {
    if (e.key === "Escape") { e.preventDefault(); if (list) back(); else hide(); return; }
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!by || !list) return;
    e.preventDefault();
    const b = [...box.current!.querySelectorAll<HTMLElement>(".jot-list button")], i = b.indexOf(document.activeElement as HTMLElement);
    b[(i + by + b.length) % b.length].focus();
  };
  return (
    <section className="jot" ref={box} role="dialog" aria-label={tr("Write a thought")} onKeyDown={walk}>
      <div className="quick-top">
        <textarea ref={field} rows={1} value={text} placeholder={tr("What's on your mind?")} aria-label={tr("Your thought")} dir="auto" onChange={(e) => { clearTimeout(leave.current); setSay(""); write(e.target.value); }} onKeyDown={key} />
        <div className="quick-to">{say && !text ? null : sample ? <span className="quick-tag">{tr("Your own record")}</span> : <button className="quick-tag" aria-expanded={list} aria-label={tr("Goes to {0}. Pick another project", to?.name ?? tr("Unsorted"))} onClick={() => (list ? back() : setList(true))}><Tint color={to?.color} /><span>{to?.name ?? tr("Unsorted")}</span></button>}</div>
      </div>
      <p className="quick-line" aria-live="polite"><span>{say || (there && sample ? tr("This goes into your own record, not into the sample.") : tr("Enter keeps it. Esc puts it away."))}</span></p>
      {list && <ul className="jot-list">{[...all, { id: NONE, name: tr("Unsorted"), color: -1 }].map((f) => <li key={f.id}><button aria-current={(to?.id ?? NONE) === f.id || undefined} onClick={() => { setPick(f.id); back(); }}><Tint color={f.color} /><span>{f.name}</span></button></li>)}</ul>}
    </section>
  );
}
dress();
createRoot(document.getElementById("root")!).render(<Jot />);
