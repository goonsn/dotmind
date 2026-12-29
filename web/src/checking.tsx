import { useEffect, useRef, useState } from "react";
import type { Check } from "../../shared/types.ts";
import { rows } from "../../shared/diff.ts";
import { Changes, Line } from "./reviewing.tsx";
import { calm } from "./flight.ts";
import { api, count, fail, get, set, tintOf, toast, useApp, writing } from "./store.ts";
import { Dot, forgetPeeks, useEarly, useFocusBack } from "./ui.tsx";

const FEW = 3;
/** The first few lines that are new or different, to see at a glance what a note gets. */
function Glance({ it }: { it: Check }) {
  const steps = rows(it.before.map((l) => l.text), it.after.map((l) => l.text)).filter((r) => r.is !== "same" && (r.is === "cut" ? r.was : r.now).trim());
  return <>{steps.slice(0, FEW).map((r, i) => <Line key={i} kind={r.is === "cut" ? "cut" : "added"} text={r.is === "cut" ? r.was : r.now} />)}{steps.length > FEW && <p className="soft small">and {count(steps.length - FEW, "more line", "more lines")}</p>}</>;
}

/** Slides in from the left while notes are brought up to date: each one as it is checked, and at the very end the question whether it looks right. */
export function Checking() {
  const { items, working, total } = useApp((a) => a.checks!);
  const [shown, setShown] = useState(0), [wrong, setWrong] = useState(false), [out, setOut] = useState(new Set<number>()), [busy, setBusy] = useState(false), [gone, setGone] = useState(false);
  const list = useRef<HTMLDivElement>(null), yes = useRef<HTMLButtonElement>(null), hands = useRef(false);
  const all = shown >= items.length && !working, kept = items.filter((i) => !out.has(i.id)), still = calm();

  // One after the other, and a long list a little quicker.
  useEffect(() => {
    if (shown >= items.length) return;
    const t = setTimeout(() => setShown(shown + 1), still ? 0 : shown ? Math.max(70, Math.min(420, 9000 / items.length)) : 650);
    return () => clearTimeout(t);
  }, [shown, items.length]);
  // Glides down to the newest line by itself, until you scroll.
  useEffect(() => {
    const el = list.current;
    if (!el || wrong) return;
    let at = el.scrollTop, on = 0, last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000), left = el.scrollHeight - el.clientHeight - at;
      last = now;
      if (hands.current) return;
      if (left > 0.5) { at = still ? at + left : at + Math.min(left, Math.max(60, Math.min(left * 2.2, 620)) * dt); el.scrollTop = at; }
      on = requestAnimationFrame(step);
    };
    on = requestAnimationFrame(step);
    return () => cancelAnimationFrame(on);
  }, [wrong]);
  const early = useEarly(all), { record } = get().server!;
  useFocusBack();
  useEffect(() => { if (all && !wrong && !writing()) yes.current?.focus({ preventScroll: true }); }, [all, wrong]);

  const leave = (then?: () => void) => { setGone(true); setTimeout(() => { set({ checks: get().checks && { ...get().checks!, open: false } }); then?.(); }, still ? 0 : 420); };
  const done = async () => {
    if (early()) return;
    setBusy(true);
    try {
      const r = await api<{ ids: number[]; updated: number; held: number; missed: string[] }>("checks", { items: kept });
      forgetPeeks();
      const said = [r.updated && `${count(r.updated, "note", "notes")} updated`, r.held && `${r.held} still ${r.held === 1 ? "holds" : "hold"}`].filter(Boolean).join(", ") || "Your notes stayed as they were";
      leave(() => { set({ checks: null }); toast(r.missed.length ? `${said}. ${r.missed.join(", ")} changed in the meantime, so check again.` : said, r.ids.length ? () => { void api("review", { ids: r.ids, undo: kept.map((k) => `note:${k.id}`), record }).then(forgetPeeks, fail); } : undefined); });
    } catch (e) { fail(e); setBusy(false); }
  };
  return (
    <aside className={`checking ${gone ? "gone" : ""}`} aria-label="Your notes, checked" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); leave(); } }}>
      <header>
        <h2>{all ? "Your notes, checked" : "Checking your notes"}</h2>
        <p>{all ? count(items.length, "note", "notes") : `${shown} of ${Math.max(total, items.length)}`}</p>
        <button className="quiet icon" aria-label="Close" title="Close and decide later" onClick={() => leave()}><svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.4" /></svg></button>
      </header>
      <i className={`along ${all ? "full" : ""}`} style={{ transform: `scaleX(${all ? 1 : shown / Math.max(total, items.length, 1)})` }} />
      <div className="checked-list" ref={list} onWheel={() => { hands.current = true; }} onPointerDown={() => { hands.current = true; }}>
        {items.slice(0, shown).map((it) => (
          <article key={it.id} className={out.has(it.id) ? "off" : ""}>
            <header>
              <Dot color={tintOf(it.folderId)} size={9} />
              <h3>{it.title} <em className={it.holds ? "holds" : ""}>{it.holds ? "still holds" : "updated"}</em></h3>
              {wrong && !it.holds && <button className="line" aria-pressed={out.has(it.id)} onClick={() => setOut((o) => { const n = new Set(o); if (!n.delete(it.id)) n.add(it.id); return n; })}>{out.has(it.id) ? "Put it back" : "Leave it out"}</button>}
            </header>
            {!it.holds && <div className="diffs">{wrong ? <Changes before={it.before} after={it.after} /> : <Glance it={it} />}</div>}
          </article>
        ))}
        {!all && <div className="thinking"><i /><i /><i /></div>}
        {all && (
          <footer>
            {wrong && <p className="soft">Leave out what is wrong. {kept.length < items.length ? "Those notes stay as they are." : "You can also tell your AI in the chat what it should say."}</p>}
            {!wrong && <button className="line" onClick={() => { hands.current = true; setWrong(true); list.current?.scrollTo({ top: 0, behavior: still ? "auto" : "smooth" }); }}>Something looks wrong</button>}
            <button ref={yes} className="solid right" disabled={busy} onClick={() => void done()}>{kept.length === items.length ? "Everything looks right" : kept.length ? "The rest looks right" : "Leave my notes as they are"}</button>
          </footer>
        )}
      </div>
    </aside>
  );
}
