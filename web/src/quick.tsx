import { type KeyboardEvent as Key, type TouchEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { PHONE } from "./device.ts";
import { drop, keep, kept as draftOf } from "./drafts.ts";
import { calm, door } from "./flight.ts";
import { api, day, fail, folderNow, folderOf, get, open, refresh, renumbered, set, tintOf, toast, useApp } from "./store.ts";
import { Dot, Popover, useFocusBack } from "./ui.tsx";

/** A project picked by hand, by number. This one is Unsorted, also by hand. */
const NONE = -1, WORDS = "quick", SENT = "quick:sent", STAYS = 6000;
interface Hint { folder: { id: number; name: string; color: number } | null; close: { id: number; text: string; ts: number; near: number[] } | null }
interface Thought { words: string; folder: number; into?: string | null }
interface Kept { id?: number; folder: number; changes: number[]; was: Thought; own?: boolean }
const NOTHING: Hint = { folder: null, close: null };
const hintOf = (words: string) => api<Hint>(`hint?text=${encodeURIComponent(words.trim().slice(0, 1200))}`);
const both = (a: string, b: string) => (a.trim() && b.trim() ? `${a}\n\n${b}` : a.trim() ? a : b);

/** Opens the box. New words go under what was half written there before. */
export function openQuick(more: { text?: string } = {}) {
  const had = draftOf(WORDS);
  if (more.text) keep(WORDS, { ...had, text: both(had?.text ?? "", more.text) });
  set({ quick: get().quick + 1, palette: false, ...(PHONE && { more: false, chatOpen: false, viewMenu: false }) });
}
const shut = () => { if (get().quick) set({ quick: 0 }); };

/** The projects, to pick one of. */
function Projects({ at, pick, close }: { at: number; pick: (id: number) => void; close: () => void }) {
  const folders = useApp((a) => a.server!.folders), list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const now = (list.current!.querySelector<HTMLElement>("[aria-current]") ?? list.current!.querySelector("button"))!;
    if (PHONE) now.scrollIntoView({ block: "nearest" }); else now.focus();
  }, []);
  const key = (e: Key) => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!by) return;
    e.preventDefault();
    const all = [...list.current!.querySelectorAll("button")], i = all.indexOf(document.activeElement as HTMLButtonElement);
    all[(i + by + all.length) % all.length].focus();
  };
  return (
    <Popover close={close} className="projects">
      <ul ref={list} onKeyDown={key}>
        {[...folders.map((f) => [f.id, f.name] as const), [NONE, "Unsorted"] as const].map(([id, name]) => <li key={id}><button aria-current={at === id || undefined} onClick={() => pick(id)}><Dot color={id === NONE ? -1 : tintOf(id)} /><span>{name}</span></button></li>)}
      </ul>
    </Popover>
  );
}

// ---- how it lands ----

let quietly: (() => void) | null = null;
/** A thought is being sent. */
let busy = false;
const seen = () => { const a = get(); return a.view.screen === "brain" && !document.hidden && !a.past && !a.flying && !a.palette && !a.intro && !calm() && a.server?.record === "mine"; };
/** One dot goes from where the words began to its place in the brain, which may well be moving. Another one that sets off lets this one arrive at once. `before` were kept just before it and are simply there. */
function land(from: { x: number; y: number }, id: number, words: string, says: string, before: number[]) {
  const near = hintOf(words).then(({ close: c }) => (c ? [c.id, ...c.near].filter((x) => x !== id && !before.includes(x)).slice(0, 3) : [])).catch(() => [] as number[]), asked = performance.now();
  const dot = document.createElement("i"), tag = document.createElement("span");
  let raf = 0, began = 0, landed = 0, others: number[] = [], to: ReturnType<typeof door.spot>;
  dot.className = "thought"; tag.className = "thought-to"; tag.textContent = says;
  void near.then((l) => { others = l; });
  // On a phone that follows a computer it gets its lasting number a few seconds later, maybe on the way.
  const moved = (now?: <T>(v: T) => T) => { if (now) [id, others, before] = now([id, others, before] as const); };
  renumbered.add(moved);
  const end = () => { cancelAnimationFrame(raf); clearTimeout(late); renumbered.delete(moved); dot.remove(); tag.remove(); before.forEach((x) => door.letIn(x)); door.letIn(id); if (landed) door.tie(null); quietly = null; if (!busy) door.letIn(); };
  // A window that went out of sight draws no pictures, so this doesn't wait for one.
  const late = setTimeout(() => quietly?.(), 5000);
  quietly?.();
  quietly = end;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    to = door.spot(id) ?? to;
    if (!seen() || (!to && now - (landed || asked) > 2500)) return end();
    if (!to) return;
    if (!began) { began = now; before.forEach((x) => door.letIn(x)); document.body.append(dot); }
    const u = Math.min(1, (now - began) / 700), e = u < 0.5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2;
    if (!landed) {
      const dx = to.x - from.x, dy = to.y - from.y, bend = Math.sin(Math.PI * e) * 0.12, r = 4 + (Math.max(2, to.r) - 4) * e;
      dot.style.background = to.c;
      dot.style.transform = `translate(${from.x + dx * e - dy * bend}px, ${from.y + dy * e + dx * bend}px) scale(${r / 4})`;
      if (u < 1) return;
      landed = now; dot.remove(); door.letIn(busy ? id : undefined); door.pulse(id); door.tie(id, others); document.body.append(tag);
    }
    // The name stands beside its dot, inside the window and never on the box.
    const w = tag.offsetWidth, h = tag.offsetHeight, box = document.querySelector(".quick:not(.gone)")?.getBoundingClientRect(), left = to.x + 12 + w > innerWidth - 8 ? to.x - 12 - w : to.x + 12;
    let top = to.y - h / 2;
    if (box && left < box.right + 6 && left + w > box.left - 6 && top < box.bottom + 6 && top + h > box.top - 6) top = PHONE ? box.top - h - 8 : box.bottom + 8;
    tag.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    if (now - landed > 1500) end();
  };
  raf = requestAnimationFrame(frame);
}

// ---- the box ----

export function Quick() {
  const asked = useApp((a) => a.quick), over = useApp((a) => a.palette || a.intro || a.flying || a.tour > 0 || !!a.review || !!a.checks?.open || a.talk > 0);
  const [there, setThere] = useState(false);
  if (asked && !there) setThere(true);
  useEffect(() => { if (asked && over) shut(); }, [asked, over]);
  // Without motion there is no slide whose end could be heard.
  useEffect(() => { if (asked || !there) return; const t = setTimeout(() => setThere(false), calm() ? 0 : 240); return () => clearTimeout(t); }, [asked, there]);
  // What is on its way when the box closes still arrives, so the sending lives out here.
  const sending = useSending();
  return there ? <Box gone={!asked} asked={asked} {...sending} /> : null;
}

/** Keeps thoughts one after another, in the order they were typed. */
function useSending() {
  const [kept, setKept] = useState<Kept | null>(null), [say, setSay] = useState("");
  const before = useRef<number[]>([]), wait = useRef<{ t: Thought; from: { x: number; y: number } }[]>([]), back = useRef<(words: string, folder?: number) => void>(() => {});
  useEffect(() => { const f = (now?: <T>(v: T) => T) => { if (now) before.current = now(before.current); setKept(now ?? null); }; renumbered.add(f); return () => { renumbered.delete(f); }; }, []);
  const note = () => { const w = wait.current.map((x) => x.t.words); if (w.length) keep(SENT, { text: w.reduce(both) }); else drop(SENT); };
  /** Stands in the box until something else is typed. With the box away it is a message. */
  const tell = (text: string) => { setSay(text); if (!get().quick) toast(text, () => openQuick(), { label: "Open it" }); };
  const send = async (t: Thought, from: { x: number; y: number }) => {
    wait.current.push({ t, from }); note(); setSay(""); quietly?.();
    if (busy) return;
    busy = true;
    try {
      while (wait.current.length) {
        const { t, from } = wait.current[0], fly = seen();
        if (fly) door.expect();
        const r = await api<{ id?: number; folder?: number | null; changeId?: number; own?: boolean }>("act", { name: "remember", args: { text: t.words, quiet: true, ...(t.into !== undefined && { folder: t.into }) } });
        wait.current.shift(); note();
        if (!r.id && !r.own) { back.current(t.words, t.folder); setKept(null); tell("One of your rules keeps these words out, so nothing was kept."); continue; }
        setKept({ id: r.id, folder: r.folder || NONE, changes: r.changeId ? [r.changeId] : [], was: t, own: r.own });
        if (!r.id) continue;
        // Of several in a row only the last one travels, and the brain is asked for once.
        if (wait.current.length) { before.current.push(r.id); continue; }
        if (fly && seen()) land(from, r.id, t.words, `Kept in ${folderOf(r.folder)?.name ?? "Unsorted"}`, before.current);
        before.current = [];
        void refresh().catch(() => {});
      }
    } catch (e) {
      // Nothing is lost: what was not kept goes back to where it was typed.
      const left = wait.current.splice(0).map((x) => x.t);
      back.current(left.map((x) => x.words).reduce(both), left.length === 1 ? left[0].folder : undefined);
      note(); setKept(null); tell(e instanceof TypeError ? "Mindspeck didn't answer, so this isn't kept yet. Your words are still here." : `This isn't kept yet. ${(e as Error).message}`);
    } finally { busy = false; before.current = []; if (!quietly) door.letIn(); }
  };
  return { kept, setKept, say, setSay, send, back, waiting: () => busy };
}

function Box({ gone, asked, kept, setKept, say, setSay, send, back, waiting }: { gone: boolean; asked: number } & ReturnType<typeof useSending>) {
  useFocusBack();
  const sample = useApp((a) => a.server!.record === "sample"), folders = useApp((a) => a.server!.folders);
  const [text, setText] = useState(""), [folder, setFolder] = useState(0), [hint, setHint] = useState(NOTHING), [list, setList] = useState<"" | "tag" | "kept">(""), [over, setOver] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null), box = useRef<HTMLElement>(null), now = useRef({ text, folder });
  now.current = { text, folder };
  /** Puts words in the field and in the draft, which are always the same. */
  const write = (text: string, folder = now.current.folder) => { now.current = { text, folder }; setText(text); setFolder(folder); keep(WORDS, { text, folder }); };
  back.current = (words, f) => { const cur = get().quick ? now.current : draftOf(WORDS); write(both(words, cur?.text ?? ""), cur?.folder || f || 0); };

  useLayoutEffect(() => {
    // While it slides away it takes no more letters, so N opens it again.
    if (!asked) { field.current!.blur(); return; }
    const d = draftOf(WORDS), lost = waiting() ? undefined : draftOf(SENT);
    // The window closed before it could hear whether these were kept. Twice is better than never.
    if (lost) { drop(SENT); write(both(lost.text, d?.text ?? ""), d?.folder ?? 0); } else { setText(d?.text ?? ""); setFolder(d?.folder ?? 0); now.current = { text: d?.text ?? "", folder: d?.folder ?? 0 }; }
    setList("");
    const el = field.current!; el.focus({ preventScroll: true });
    requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length));
  }, [asked]);
  useEffect(() => { if (asked && !sample) void api("hint?text=").catch(() => {}); }, [asked, sample]);
  useEffect(() => { const f = (to?: <T>(v: T) => T) => { if (to) { now.current.folder = to(now.current.folder); setFolder(now.current.folder); } }; renumbered.add(f); return () => { renumbered.delete(f); }; }, []);

  const long = text.trim().length > 11;
  useEffect(() => {
    if (!long || sample) { setHint(NOTHING); return; }
    let live = true;
    const t = setTimeout(() => hintOf(text).then((h) => { if (live) setHint(h); }).catch(() => {}), 250);
    return () => { live = false; clearTimeout(t); };
  }, [text, long, sample]);
  useEffect(() => { if (!kept || list === "kept" || over) return; const t = setTimeout(() => setKept(null), STAYS); return () => clearTimeout(t); }, [kept, list, over]);
  // As high as what is in it, up to eight lines.
  useLayoutEffect(() => { const el = field.current!; el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; }, [text, asked]);
  useEffect(() => {
    // On the phone the shade behind it takes that touch, so nothing under it is pressed.
    if (!asked || PHONE) return;
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node) && !(e.target as Element).closest?.(".toast")) shut(); };
    document.addEventListener("pointerdown", out, true); return () => document.removeEventListener("pointerdown", out, true);
  }, [asked]);

  const chosen = folder > 0 ? folderOf(folderNow(folder)) : undefined, guess = folder === NONE || chosen ? undefined : folderOf(hint.folder?.id), to = chosen ?? guess;
  const shutList = () => { setList(""); field.current?.focus({ preventScroll: true }); };
  const start = () => { const el = field.current!, r = el.getBoundingClientRect(), s = getComputedStyle(el); return { x: r.left + parseFloat(s.paddingLeft) + 4, y: r.top + parseFloat(s.paddingTop) + parseFloat(s.lineHeight) / 2 }; };
  const enter = () => {
    // What the field holds now, since the keys may be ahead of the page.
    const words = field.current!.value;
    if (!words.trim()) return;
    void send({ words, folder, into: sample ? undefined : folder === NONE ? null : to?.name }, start());
    setKept(null); setHint(NOTHING); write("", 0); field.current!.focus({ preventScroll: true });
  };
  const undoing = useRef(false);
  const undo = async () => {
    if (!kept || undoing.current) return;
    const { changes, was } = kept;
    undoing.current = true; setList("");
    try {
      for (const id of [...changes].reverse()) await api("undo", { id, record: "mine", quiet: true });
      quietly?.(); setKept((k) => (k === kept ? null : k));
      if (!now.current.text.trim()) { write(was.words, was.folder); setSay("Taken back. Your words are in the box again."); } else setSay("Taken back.");
    } catch (e) { fail(e); } finally { undoing.current = false; }
    field.current?.focus({ preventScroll: true });
  };
  const move = async (id: number) => {
    setList(""); field.current?.focus({ preventScroll: true });
    if (!kept || kept.folder === id) return;
    try {
      const r = await api<{ changeId?: number }>("act", { name: "file_entries", args: { ids: [`e${kept.id}`], folder: folderOf(id)?.name ?? "Unsorted", quiet: true } });
      setKept({ ...kept, folder: id, changes: [...kept.changes, ...(r.changeId ? [r.changeId] : [])] });
    } catch (e) { fail(e); }
  };
  const key = (e: Key<HTMLTextAreaElement>) => {
    // While letters are still being put together, Enter only picks one.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "Enter" && !e.shiftKey && (!PHONE || e.ctrlKey)) { e.preventDefault(); if (!e.repeat) enter(); }
    else if (e.key.toLowerCase() === "z" && (e.ctrlKey || e.metaKey) && !e.shiftKey && !text && kept?.changes.length) { e.preventDefault(); void undo(); }
  };
  // A finger that pulls the sheet down puts it away.
  const pull = useRef<number | null>(null);
  const touch = PHONE ? {
    onTouchStart: (e: TouchEvent) => { const el = e.target as Element; pull.current = el.closest(".projects") || (el === field.current && field.current!.scrollHeight > field.current!.clientHeight + 1) ? null : e.touches[0].clientY; },
    onTouchMove: (e: TouchEvent) => { if (pull.current !== null) box.current!.style.transform = `translateY(${Math.max(0, e.touches[0].clientY - pull.current)}px)`; },
    onTouchEnd: (e: TouchEvent) => { if (pull.current === null) return; const by = e.changedTouches[0].clientY - pull.current; pull.current = null; if (by > 70) shut(); else box.current!.style.transform = ""; },
  } : {};

  const tag = (
    <div className="quick-to">
      {sample ? <span className="quick-tag">Your own record</span> : <button className="quick-tag" aria-haspopup="true" aria-expanded={list === "tag"} aria-label={`Goes to ${to?.name ?? "Unsorted"}. Pick another project`} title="Pick another project" onClick={() => setList(list === "tag" ? "" : "tag")}><Dot color={to ? tintOf(to.id) : -1} /><span>{to?.name ?? "Unsorted"}</span></button>}
      {list === "tag" && <Projects at={to?.id ?? NONE} close={shutList} pick={(id) => { write(field.current!.value, id); setList(""); field.current!.focus({ preventScroll: true }); }} />}
    </div>
  );
  const line = (
    <p className="quick-line" aria-live={say || kept ? "polite" : "off"} onPointerEnter={() => setOver(true)} onPointerLeave={() => setOver(false)}>
      {say ? <span>{say}</span> : kept?.own ? <span>{text.trim() ? "The last one is" : "Kept"} in your own record.</span>
        : kept ? <><span>{text.trim() ? "The last one is" : "Kept"} in {folders.find((f) => f.id === kept.folder)?.name ?? "Unsorted"}.</span><span className="quick-change"><button className="link" aria-expanded={list === "kept"} onClick={() => setList(list === "kept" ? "" : "kept")}>Change</button>{list === "kept" && <Projects at={kept.folder} close={shutList} pick={(id) => void move(id)} />}</span><button className="link" onClick={() => void undo()}>Undo</button></>
        : hint.close ? <button className="quick-close" title="Open it" onClick={() => { const { id } = hint.close!; shut(); open(id); }}><span>Close to: “{hint.close.text}”</span><time>{day(hint.close.ts)}</time></button>
        : <span>{sample ? "This goes into your own record, not into the sample." : PHONE ? "It becomes a dot in your brain." : "Enter keeps it. Esc puts it away."}</span>}
    </p>
  );
  const words = <textarea ref={field} rows={PHONE ? 3 : 1} value={text} placeholder="What's on your mind?" aria-label="Your thought" dir="auto" onChange={(e) => { if (say) setSay(""); write(e.target.value); }} onKeyDown={key} />;
  // The field keeps the focus whatever is pressed here, or the keyboard would go down and come up again.
  if (PHONE) return (
    <>
      {!gone && <button className="shade bare" aria-label="Close" onClick={shut} />}
      <section className={`sheet-up quick ${gone ? "gone" : ""}`} role="dialog" aria-label="Write a thought" ref={box} {...touch} onPointerDown={(e) => { if (e.target !== field.current) e.preventDefault(); }}>{words}{line}<div className="quick-does">{tag}<button className="solid" disabled={!text.trim()} onClick={enter}>Keep</button></div></section>
    </>
  );
  return <section className={`quick ${gone ? "gone" : ""}`} role="dialog" aria-label="Write a thought" ref={box}><div className="quick-top">{words}{tag}</div>{line}</section>;
}
