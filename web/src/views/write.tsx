import { useEffect, useMemo, useRef, useState } from "react";
import { type Entry, api, count, fail, get, go, toast, undo, useApp } from "../store.ts";
import { PHONE } from "../device.ts";
import { Dot, whoOf } from "../ui.tsx";
import { day, folderNow, tintOf } from "../store.ts";
import { bare } from "../words.tsx";
import { type FullNote, useNote } from "./notes.tsx";

import { relinked } from "../../../shared/links.ts";
import { CITE, type Edit, bold, carryOn, firstLine, fromText, indent, toText } from "../note-text.ts";
import { agree, drop, fate, follow, keep, kept, printOf, startOver, turns, useDrafts } from "../drafts.ts";
import { tr } from "../../../shared/lang.ts";

/** Undo opens the page again with the words, and what was typed there meanwhile can be had back the same way. */
function clear(key: string, note?: number, begin?: string) {
  const { record } = get().server!;
  let undo = startOver(key);
  const back = () => {
    const here = get().server!.record === record, newer = here && kept(key);
    undo = undo();
    if (here) go({ screen: "write", note, begin });
    if (newer) toast(tr("The draft is back"), back);
  };
  toast(tr("Draft cleared"), back);
}

const asText = (n: FullNote) => ({ title: n.title, text: toText(n.lines), folder: n.folderId ?? 0 });
const same = (a: string, b: string) => agree(a, b, (f) => folderNow(f) ?? 0);

export function Write() {
  const id = useApp((a) => a.view.note), begin = useApp((a) => (a.view.note ? undefined : a.view.begin)), record = useApp((a) => a.server!.record), turn = useDrafts(turns);
  return <Paper key={`${record} ${id ?? 0} ${begin ?? ""} ${turn}`} id={id} begin={begin} />;
}

/** Puts words in as if they were typed, so Ctrl+Z still knows every step before them. */
function type(el: HTMLTextAreaElement, e: Edit) {
  el.focus({ preventScroll: true });
  el.setSelectionRange(e.a, e.b);
  const done = e.a === e.b && !e.put || document.execCommand(e.put ? "insertText" : "delete", false, e.put);
  if (!done) { el.setRangeText(e.put); el.dispatchEvent(new Event("input", { bubbles: true })); }
  el.setSelectionRange(e.from, e.to);
}

function Paper({ id, begin }: { id?: number; begin?: string }) {
  const note = useNote(id);
  const notes = useApp((a) => a.server!.notes);
  const folders = useApp((a) => a.server!.folders);
  const key = id ? `note:${id}` : begin ? `write:${begin.toLowerCase()}` : "write", stored = useDrafts(() => fate(key)), [busy, setBusy] = useState(false);
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const [had] = useState(() => kept(key)), [typed, setTyped] = useState(!!had);
  const [now, setNow] = useState({ title: had?.title ?? begin ?? "", text: had?.text ?? "", folder: had?.folder ?? 0 }), { title, text } = now;
  /** The folder can be merged into another, or go, while a draft waits. */
  const placed = () => now.folder && (folderNow(now.folder) ?? get().server!.notes.find((n) => n.id === id)?.folderId ?? 0), folder = placed();
  /** The note these words began from. */
  const [of, setOf] = useState(had?.of ?? "");
  const is = useMemo(() => note && asText(note), [note]), print = useMemo(() => (is ? printOf(is) : ""), [is]);
  const changed = typed && !!is && !same(print, of) && !busy, gone = !!id && !note && !notes.some((n) => n.id === id);
  const [near, setNear] = useState<Entry[]>([]);
  const [caret, setCaret] = useState(0), [pick, setPick] = useState(0), [shut, setShut] = useState(-1);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (is && !typed) { setNow(is); setOf(print); } }, [is]);
  // The caret waits in the text, unless a keyboard would slide in over it.
  const ready = !!is || (!id && !!begin);
  useEffect(() => { if (ready && !PHONE) area.current?.focus({ preventScroll: true }); }, [ready]);
  // Until the note is here there is nothing to write on.
  const waiting = !!id && !of && !gone;
  const change = (patch: Partial<typeof now>) => {
    if (waiting || busy) return;
    const next = { ...now, folder, ...patch }, plain = is && !gone ? next.title === is.title && next.text === is.text && next.folder === is.folder : (!next.title.trim() || next.title === begin) && !next.text.trim();
    setNow(next);
    setTyped(!plain);
    if (plain) { drop(key); setOf(print); } else keep(key, { ...next, of });
  };

  const line = useMemo(() => { const a = text.lastIndexOf("\n", caret - 1) + 1; const b = text.indexOf("\n", caret); return { a, b: b < 0 ? text.length : b, s: text.slice(a, b < 0 ? undefined : b) }; }, [text, caret]);
  const link = text.slice(0, caret).match(/\[\[([^\]\n]*)$/);
  const start = link ? caret - link[1].length : -1, half = link?.[1].trim().toLowerCase() ?? "";
  // The same title first, then those that begin with it, then the ones that hold it somewhere.
  const rank = (t: string) => (t === half ? 0 : t.startsWith(half) ? 1 : 2);
  const offers = link && start !== shut ? notes.filter((n) => n.id !== id && n.title.toLowerCase().includes(half)).sort((a, b) => rank(a.title.toLowerCase()) - rank(b.title.toLowerCase())).slice(0, 6).map((n) => ({ key: n.id, title: n.title, folder: n.folderId, fresh: false })) : [];
  if (offers.length || (link && start !== shut)) if (half && !offers.some((o) => o.title.toLowerCase() === half)) offers.push({ key: 0, title: link![1].trim(), folder: null, fresh: true });
  const chosen = Math.min(pick, offers.length - 1);
  useEffect(() => setPick(0), [link?.[1]]);
  const take = (i: number) => { const t = offers[i].title, over = text.startsWith("]]", caret) ? 2 : 0, to = start + t.length + 2; put({ a: start, b: caret + over, put: `${t}]]`, from: to, to }); };
  // A title typed out in full, right before the caret. One word alone has to be written the way its note writes it.
  const said = busy || waiting || link || !/^(?![\p{L}\p{N}])/u.test(text.slice(caret)) ? undefined : notes.filter((n) => {
    const t = n.title.trim(), at = caret - t.length;
    return n.id !== id && t.length > 3 && at >= line.a && !/[\p{L}\p{N}[]/u.test(text[at - 1] ?? "") && (/\s/.test(t) ? text.slice(at, caret).toLowerCase() === t.toLowerCase() : text.slice(at, caret) === t);
  }).sort((a, b) => b.title.length - a.title.length)[0];
  const join = () => { const t = said!.title.trim(); put({ a: caret - t.length, b: caret, put: `[[${t}]]`, from: caret + 4, to: caret + 4 }); };
  const query = (line.s.replace(CITE, "").trim() || title).slice(-300).trim();
  useEffect(() => {
    if (query.length < 4) { setNear([]); return; }
    let live = true;
    const t = setTimeout(() => api<{ entries: Entry[] }>(`find?q=${encodeURIComponent(query)}&typing=1`).then((r) => live && setNear(r.entries.slice(0, 8))).catch(() => {}), 220);
    return () => { live = false; clearTimeout(t); };
  }, [query]);

  const put = (e: Edit) => { if (waiting || busy) return; type(area.current!, e); setCaret(e.to); };
  const cited = line.s.match(CITE)?.[1].split(/,\s*/) ?? [];
  const cite = (e: Entry) => {
    const key = `e${e.id}`;
    const list = cited.includes(key) ? cited.filter((c) => c !== key) : [...cited, key];
    const body = line.s.replace(CITE, "");
    const at = Math.min(caret, line.a + body.length);
    put({ a: line.a + body.length, b: line.b, put: list.length ? ` [${list.join(", ")}]` : "", from: at, to: at });
  };
  const save = async () => {
    if (waiting || busy) return;
    const name = title.trim() || firstLine(text);
    if (!name) { toast(tr("Write something first.")); return; }
    if (changed) { toast(tr("Choose first which one to keep.")); return; }
    setBusy(true);
    const sent = kept(key);
    try {
      // The page can be older than the note, or not have it yet.
      const at = id && !gone ? await api<FullNote>(`note?id=${id}`) : undefined;
      if (at && !same(printOf(asText(at)), of)) { toast(typed ? tr("This note just changed. Choose which one to keep.") : tr("This note just changed. Look at it again before you save.")); return; }
      const r = await api("note", { id: at?.id, title: name, lines: fromText(text, at?.lines), folderId: placed() || null });
      if (kept(key) === sent) drop(key);
      const links: number[] = r.links ?? [], was = at?.title ?? "";
      if (links.length) {
        const after = new Map(await Promise.all(links.filter((n) => kept(`note:${n}`)).map(async (n) => [n, asText(await api<FullNote>(`note?id=${n}`))] as const)));
        follow(was, name, (n, of) => { const x = after.get(n); return x && same(printOf({ ...x, text: relinked(x.text, name, was) }), of) ? printOf(x) : undefined; });
        toast(tr("Renamed. {0}.", count(links.length, tr("link follows"), tr("links follow"))), () => undo(r.changeId));
      }
      if (here.current) go({ screen: "notes", note: r.own ? undefined : r.id ?? id });
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const saving = useRef(save); saving.current = save;
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const s = e.key.toLowerCase() === "s", on = (e.target as HTMLElement).closest?.(".write, .chat, .veil, .panel");
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || (!s && e.key !== "Enter")) return;
      if (s) e.preventDefault();
      // Something open over the page, or the chat beside it, has its own Enter.
      if (get().palette || get().review || get().checks?.open || (!s && on && !on.matches(".write"))) return;
      e.preventDefault();
      if (!e.repeat) void saving.current();
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, []);
  const twin = title.trim() && title !== is?.title ? notes.find((n) => n.id !== id && n.title.trim().toLowerCase() === title.trim().toLowerCase()) : undefined;
  return (
    <section className="view write">
      <div className="paper">
        <textarea rows={1} className="title" value={title} placeholder={tr("Title")} aria-label={tr("Title")} autoFocus={!id && !begin} dir="auto" readOnly={waiting || busy} onChange={(e) => change({ title: e.target.value.replace(/\s*\n\s*/g, " ") })}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.nativeEvent.isComposing) { e.preventDefault(); area.current?.focus(); } }} />
        <div className="sheet">
          <textarea ref={area} value={text} readOnly={waiting || busy} aria-label={tr("Note")} spellCheck dir="auto" placeholder={tr("Write here, one thought per line")}
            onChange={(e) => { change({ text: e.target.value }); setCaret(e.target.selectionStart); }} onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              const el = e.currentTarget, { selectionStart: a, selectionEnd: b } = el, held = e.ctrlKey || e.metaKey;
              const does = (x: Edit | null) => { if (x) { e.preventDefault(); put(x); } };
              if (held) { if (e.key.toLowerCase() === "b" && !e.altKey && !e.shiftKey) does(bold(el.value, a, b)); return; }
              if (offers.length && !e.shiftKey) {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setPick((chosen + (e.key === "ArrowDown" ? 1 : offers.length - 1)) % offers.length); return; }
                if (e.key === "Tab" || e.key === "Enter") { e.preventDefault(); take(chosen); return; }
                if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setShut(start); return; }
              }
              if (said && e.key === "Tab" && !e.shiftKey) { e.preventDefault(); join(); return; }
              if (e.key === "Tab") does(indent(el.value, a, b, e.shiftKey));
              if (e.key === "Enter" && !e.shiftKey && a === b) does(carryOn(el.value, a));
            }} />
          {offers.length > 0 && <div className="offers">{offers.map((n, i) => <button key={n.key} tabIndex={-1} aria-current={i === chosen ? "true" : undefined} onMouseDown={(e) => e.preventDefault()} onClick={() => take(i)}>{n.fresh ? <span>{tr("New note “{0}”", n.title)}</span> : <><Dot color={tintOf(n.folder)} /><span>{n.title}</span></>}</button>)}</div>}
        </div>
        <div className="kept" role="status">
          {busy ? <p key="busy" className="late">{tr("Saving")}</p>
            : changed ? <p key="changed">{tr("This note changed since you started writing.")}<span><button className="link" onClick={() => { setOf(print); keep(key, { ...now, of: print }); }}>{tr("Keep mine")}</button> <button className="link" onClick={() => clear(key, id)}>{tr("Use the new one")}</button></span></p>
            : gone && (title || text) ? <p key="gone">{tr("This note was removed. Saving makes it a new one.")}{typed && <span><button className="link" onClick={() => { clear(key, id); go({ screen: "notes", note: undefined }); }}>{tr("Throw it away")}</button></span>}</p>
              : typed && stored && <p key={stored}>{stored === "long" ? tr("Too long to keep as a draft. Save it to be safe.") : stored === "full" ? tr("No room left to keep a draft. Save it to be safe.") : stored === "older" ? tr("Kept as a draft, without your newest words. They didn't fit.") : tr("Kept as a draft")}<span><button className="link" onClick={() => clear(key, id, begin)}>{tr("Start over")}</button></span></p>}
          {twin && !busy && !changed && <p key="twin">{tr("There is already a note with this title.")}<span><button className="link" onClick={() => go({ screen: "notes", note: twin.id })}>{tr("Look at it")}</button></span></p>}
        </div>
        <footer>
          <label className="pick">{tr("Project")}<select value={folder} disabled={waiting || busy} onChange={(e) => change({ folder: +e.target.value })}><option value={0}>{tr("Unsorted")}</option>{folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
          {said ? <span className="grow"><button className="quiet-offer" onMouseDown={(e) => e.preventDefault()} onClick={join}><Dot color={tintOf(said.folderId)} /><span>{tr("Link to {0}", said.title.trim())}</span>{!PHONE && <kbd>{tr("Tab")}</kbd>}</button></span>
            : <span className="grow" />}
          <button className="line cancel" onClick={() => { if (busy) return; if (typed) clear(key, id, begin); go({ screen: "notes", note: id ?? get().server!.notes[0]?.id }); }}>{tr("Cancel")}</button>
          <button className="solid" onClick={() => void save()}>{tr("Save note")}</button>
        </footer>
      </div>
      <aside className="sources">
        <h2>{tr("From your record")}</h2>
        <p className="soft small">{tr("# makes a heading, - a point, [[ a link to a note.")}</p>
        <p className="soft small">{near.length ? tr("{0} one to cite it on the line you are writing.", PHONE ? tr("Tap") : tr("Click")) : tr("As you write, entries about the same thing appear here.")}</p>
        {near.map((e) => (
          <button key={e.id} aria-pressed={cited.includes(`e${e.id}`)} onMouseDown={(x) => x.preventDefault()} onClick={() => cite(e)}>
            <span className="entry-head"><Dot color={tintOf(e.folderId)} /><b>{whoOf(e)}</b><time>{day(e.ts)}</time></span>
            <span className="entry-text" dir="auto">{bare(e.text)}</span>
          </button>
        ))}
      </aside>
    </section>
  );
}
