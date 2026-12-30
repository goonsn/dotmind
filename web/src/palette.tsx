import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import type { Screen } from "../../shared/types.ts";
import { type Entry, api, ask, count, day, filterBy, tintOf, get, go, playYear, set, useApp } from "./store.ts";
import { season, yearOf } from "./year.ts";
import { PHONE } from "./device.ts";
import { openQuick } from "./quick.tsx";
import { hereAgain } from "./today.tsx";
import { Dot, useFocusBack, whoOf } from "./ui.tsx";
import { place, tr } from "../../shared/lang.ts";

const VIEWS: [string, Screen][] = [[tr("Brain"), "brain"], [tr("Timeline"), "timeline"], [tr("Notes"), "notes"], [tr("Write a note"), "write"], [tr("What's next"), "next"], [tr("Review notes"), "review"], [tr("Add"), "bring-in"], [tr("Connections"), "connections"], [tr("Save your record to a file"), "connections"]];
/** Pages the menu only shows once they are asked for. Typing their name is asking. */
const ASKED: [string, Screen][] = [[tr("Table"), "table"], [tr("Your focus over time"), "waves"]];
type Marks = [number, number][];
interface Found {
  /** What was typed when this was found. */
  q: string;
  entries: (Entry & { part: string; hits: Marks; inThread: number })[]; notes: { id: number; title: string; folderId: number | null; line: string; hits?: Marks; exact: boolean }[];
  exact: boolean; /** How many of the first rows are conversations with that title. */ named: number; total: number; count: number; first: number; words: string[]; fixed?: { from: string; to: string; as: string }; /** The last word isn't known, and may only be half typed. */ unsure?: boolean; ids?: number[];
}
const none = (q: string): Found => ({ q, entries: [], notes: [], exact: false, named: 0, total: 0, count: 0, first: 0, words: [] });
interface Item { key: string; label: ReactNode; under?: string; hint?: string; dot?: number; more?: number; exact?: boolean; run: () => void }

/** The found words stand out by weight alone. */
function Marked({ text, hits = [] }: { text: string; hits?: Marks }) {
  const out: ReactNode[] = [];
  let at = 0;
  for (const [a, b] of hits) { if (a > at) out.push(text.slice(at, a)); out.push(<b key={a}>{text.slice(a, b)}</b>); at = b; }
  return <>{out}{text.slice(at)}</>;
}
const hitsOf = (text: string, hits: Marks = []) => [...new Set(hits.map(([a, b]) => text.slice(a, b).toLowerCase()))];
const wordsOf = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/** 2 when a name has every word that was typed, 1 when it has their beginnings. */
function named(name: string, q: string): number {
  const has = wordsOf(name), want = wordsOf(q), low = q.toLowerCase();
  if (want.length && want.every((w) => has.includes(w))) return 2;
  return (want.length && want.every((w) => has.some((h) => h.startsWith(w)))) || (low.length > 3 || !want.length) && name.toLowerCase().includes(low) ? 1 : 0;
}

export function Palette() {
  useFocusBack();
  const [q, setQ] = useState("");
  /** The row that was picked by hand. Until then it is the one that fits exactly, or the question for the AI. */
  const [pick, setPick] = useState<string | null>(null);
  const [got, setGot] = useState<Found & { failed?: boolean }>(() => none(""));
  const folders = useApp((a) => a.server!.folders), brain = useApp((a) => a.view.screen === "brain" && !a.flying);
  const today = useApp((a) => (a.look.today && !a.chatOpen ? a.today : null));
  const list = useRef<HTMLUListElement>(null), box = useRef<HTMLInputElement>(null), enter = useRef(false), mouse = useRef("");
  const close = () => set({ palette: false }), typed = q.trim();
  useEffect(() => {
    if (typed.length < 2 && !/[^\x00-\x7f]/.test(typed)) { setGot(none(typed)); return; }
    let live = true;
    const look = (more: string) => api<Found>(`find?q=${encodeURIComponent(q.trimStart())}${get().view.screen === "brain" ? "&lit=1" : ""}${more}`).then((r) => { if (live) setGot({ ...r, q: typed }); return r; }).catch(() => { if (live) setGot({ ...none(typed), failed: true }); });
    // A word is only taken for a slip once the typing has stopped for a moment.
    let t = setTimeout(() => void look("&typing=1").then((r) => { if (live && r?.unsure) t = setTimeout(() => void look(""), 450); }), 70);
    return () => { live = false; clearTimeout(t); };
  }, [q]);

  // What was found shines in the brain behind this, five times a second at most.
  const lit = useRef(0);
  useEffect(() => {
    const t = setTimeout(() => { lit.current = Date.now(); set({ glow: got.ids?.length ? new Set(got.ids) : null }); }, Math.max(0, lit.current + 200 - Date.now()));
    return () => clearTimeout(t);
  }, [got]);
  useEffect(() => () => set({ glow: null }), []);

  // Everything follows what was found, so the rows change all at once and never halfway.
  const items = useMemo(() => {
    const is = got.q, meant = got.fixed?.to ?? is, does = (f: () => void) => () => { close(); f(); };
    const out: Item[] = [];
    if (is) out.push({ key: "ask", label: "", hint: PHONE ? undefined : "Enter", run: () => {} });
    const was = is ? null : hereAgain(today);
    if (was) out.push({ key: "here", ...was, run: does(was.run) });
    if (!is) out.push({ key: "quick", label: tr("Write a thought"), hint: PHONE ? undefined : "N", run: does(() => openQuick()) });
    if ([tr("your year in dots"), tr("my year in dots"), tr("year in dots")].some((s) => meant.length > 2 && s.startsWith(meant.toLowerCase()))) out.push({ key: "year", label: tr("Your year"), hint: tr("Play"), exact: /year/i.test(meant), run: does(() => playYear(yearOf(season(Date.now()) ?? new Date().getFullYear()))) });
    for (const { f, fit } of folders.map((f) => ({ f, fit: is ? named(f.name, meant) : 1 })).filter((x) => x.fit).sort((a, b) => b.fit - a.fit).slice(0, 5)) out.push({ key: `f${f.id}`, label: f.name, hint: tr("Project"), dot: f.color, exact: fit > 1 && !got.fixed, run: does(() => go({ screen: get().view.screen, filter: { folders: [f.id] } })) });
    for (const n of got.notes) out.push({ key: `n${n.id}`, label: n.title, under: n.line, hint: tr("Note"), dot: tintOf(n.folderId) ?? -1, exact: n.exact, run: does(() => go({ screen: "notes", note: n.id, entry: undefined }, hitsOf(n.line, n.hits))) });
    for (const [label, screen] of is ? [...VIEWS, ...ASKED] : VIEWS) if (!is || named(label, meant)) out.push({ key: label, label, exact: !!is && label.toLowerCase() === is.toLowerCase(), run: does(() => go(screen === "write" ? { screen, note: undefined } : { screen })) });
    for (const e of got.entries) out.push({ key: `e${e.id}`, label: <Marked text={e.part} hits={e.hits} />, under: [whoOf(e), day(e.ts), e.threadTitle].filter(Boolean).join(", "), dot: tintOf(e.folderId) ?? -1, more: e.inThread, exact: got.exact, run: does(() => go({ entry: e.id }, hitsOf(e.part, e.hits), got.entries.map((x) => x.id))) });
    const all = `“${meant.replace(/^"([^"]*)"$/, "$1")}”`;
    // Exactly what was found here, since "show" by itself only takes whole words.
    const light = async () => { const ids = got.ids ?? (await api<Found>(`find?q=${encodeURIComponent(meant)}&lit=1`)).ids; await api("act", { name: "show", args: { ids, label: all } }); };
    if (got.total > 1) out.push({ key: "all", label: tr("Light everything that mentions {0}", all), hint: tr("Show"), run: does(() => void light().catch(() => filterBy({}))) });
    return out;
  }, [got, folders, today]);
  const by = pick === null ? -1 : items.findIndex((it) => it.key === pick), at = by >= 0 ? by : Math.max(0, items.findIndex((it) => it.exact));
  const run = (it?: Item) => (it?.key === "ask" ? ask(q) : it?.run());
  // Enter pressed before the answer is there waits for it, so it does the same however fast you type.
  useEffect(() => { if (enter.current && got.q === typed) { enter.current = false; run(items[at]); } }, [items]);
  useEffect(() => { list.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" }); }, [at, items]);
  const move = (by: number) => setPick(items[Math.max(0, Math.min(items.length - 1, at + by))]?.key ?? null);

  const first = items.findIndex((it) => it.key[0] === "e" || it.key === "all");
  const says = got.fixed ? <><span>{tr("Showing results for {0}", got.fixed.to)}</span> <button className="link" onClick={() => { setPick(null); setQ(got.fixed!.as); box.current?.focus(); }}>{tr("Search for {0} instead", got.fixed.from)}</button></>
    : got.failed ? <>{tr("Can't search right now. Try again in a moment.")}</> : got.unsure ? null : got.q.length > 1 && items.length === 1 ? <>{tr("Nothing mentions “{0}”.", got.q.replace(/^"([^"]*)"?$/, "$1"))}</>
    : got.count > 4 ? <>{tr("{0} mention {1}, the first on {2}", count(got.count), got.words.join(` ${tr("and")} `), new Date(got.first).toLocaleDateString(place("en-GB"), { day: "numeric", month: "long", year: "numeric" }))}</>
    : got.entries.length > 0 && !got.total && !got.named && got.words.length < 4 ? <>{tr("Nothing mentions all of that. These come closest.")}</> : null;
  const line = says && <li key="says" className="says" role="presentation">{says}</li>;
  return (
    <div className={`veil finds ${brain ? "bare" : ""}`} onPointerDown={(e) => e.target === e.currentTarget && close()} onKeyDown={(e) => {
      if (e.key === "Escape") { e.stopPropagation(); close(); }
      // Tab stays in the box, and there is little else to go to.
      if (e.key === "Tab") { const all = [...e.currentTarget.querySelectorAll<HTMLElement>("input, .link")], to = all.indexOf(document.activeElement as HTMLElement) + (e.shiftKey ? -1 : 1); e.preventDefault(); all.at(to % all.length)?.focus(); }
    }}>
      <div className="palette" role="dialog" aria-modal="true" aria-label={tr("Ask or search")}>
        <input autoFocus ref={box} value={q} placeholder={tr("Ask, search, or jump to a project")} aria-label={tr("Ask or search")} role="combobox" aria-expanded={items.length > 0} aria-controls="found" aria-autocomplete="list" aria-activedescendant={items[at] && `found-${items[at].key}`} onChange={(e) => { enter.current = false; setPick(null); setQ(e.target.value); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
            if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
            if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); if (by < 0 && got.q !== typed) enter.current = true; else run(items[at]); }
          }} />
        <ul ref={list} id="found" tabIndex={-1} role="listbox" aria-label={tr("Found")} onMouseDown={(e) => e.preventDefault()}>
          {items.map((it, i) => [
            i === first && line,
            <li key={it.key} id={`found-${it.key}`} role="option" aria-selected={i === at} className={it.under ? "tall" : undefined} onClick={() => run(it)}
              // Rows that move under a mouse that lies still are not pointed at.
              onMouseMove={(e) => { const p = `${e.screenX},${e.screenY}`, was = mouse.current; mouse.current = p; if (was && was !== p) setPick(it.key); }}>
              {it.dot !== undefined ? <Dot color={it.dot} /> : <i className="gap" />}
              <span>{it.key === "ask" ? tr("Ask your AI: “{0}”", typed) : it.label}{it.under && <small>{it.under}</small>}</span>
              {(it.more ?? 0) > 1 && <i className="many">{tr("{0} in this conversation", it.more)}</i>}
              {it.hint && (it.key !== "ask" || i === at) && <em>{it.hint}</em>}
            </li>,
          ])}
          {first < 0 && line}
        </ul>
      </div>
    </div>
  );
}
