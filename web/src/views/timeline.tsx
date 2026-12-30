import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Speaker } from "../../../shared/types.ts";
import { Heading } from "../stage.tsx";
import { type Entry, type Folder, api, clock, filterBy, folderOf, go, isFiltered, matcher, num, open, tintOf, useApp } from "../store.ts";
import { PeriodStrip } from "../strip.tsx";
import { readTalk } from "../talk.tsx";
import { Dot, sourceOf, whoOf, Together } from "../ui.tsx";
import { bare } from "../words.tsx";
import { place, tr } from "../../../shared/lang.ts";

/** What is on the page: everything the filter leaves in, from the newest down to the last one here. `size` is how long each was when it was read. */
interface Got { list: Entry[]; size: Map<number, number> }
/** Where one was in each list, for coming back to it. */
const places = new Map<string, Got & { top: number; row: { id: string; y: number } | null }>();
let before: Got | null = null;
const PAGE = 60;

export function Timeline() {
  const filter = useApp((a) => a.view.filter), record = useApp((a) => a.server!.record), key = `${record} ${JSON.stringify(filter)}`;
  const say = (speaker?: Speaker) => filterBy({ ...filter, speaker });
  useEffect(() => () => { before = null; }, [record]);
  return (
    <section className="view timeline">
      <Heading />
      <div className="build">
        <Together className="seg" aria-label={tr("Whose words")}>
          {([[undefined, tr("All words")], ["me", tr("Yours")], ["ai", tr("AI")], ["other", tr("Other people")]] as [Speaker | undefined, string][]).map(([s, n]) => <button key={n} aria-pressed={filter.speaker === s} onClick={() => say(s)}>{n}</button>)}
        </Together>
      </div>
      <PeriodStrip />
      <Days key={key} id={key} />
    </section>
  );
}

function Days({ id }: { id: string }) {
  const filter = useApp((a) => a.view.filter), brain = useApp((a) => a.brain), entry = useApp((a) => a.view.entry), back = useApp((a) => a.back), folders = useApp((a) => a.server!.folders), look = useApp((a) => a.look);
  // What was there before stays until the new list is here, so nothing blinks.
  const [got, setGot] = useState<Got | null>(() => places.get(id) ?? before), own = useRef(places.has(id));
  const [wrong, setWrong] = useState(false), [again, setAgain] = useState(0), [news, setNews] = useState(0);
  const end = useRef<HTMLDivElement>(null), top = useRef<HTMLDivElement>(null), y = useRef(places.get(id)?.top ?? 0), hold = useRef<{ id: string; y: number } | null>(null);
  const now = useRef(got); now.current = got;
  // Which entries belong here and in what order is known already. Only their words are asked for.
  const all = useMemo(() => {
    const d = brain!, m = matcher(d, filter), at: number[] = [];
    for (let i = 0; i < d.ids.length; i++) if (!m || m(i)) at.push(i);
    at.sort((a, b) => d.ts[b] - d.ts[a] || a - b);
    return { ids: at.map((i) => d.ids[i]), of: new Map(at.map((i, n) => [d.ids[i], { n, size: d.size[i], folder: d.folder[i] || null }])) };
  }, [brain]);
  const latest = useRef(all); latest.current = all;
  const read = async (ids: number[]) => (await Promise.all(Array.from({ length: Math.ceil(ids.length / PAGE) }, (_, i) => api<{ entries: Entry[] }>("list", { filter: { ids: ids.slice(i * PAGE, (i + 1) * PAGE) } })))).flatMap((r) => r.entries);
  const joined = (list: Entry[], more: Entry[], drop?: Set<number>): Got => {
    const { of } = latest.current, by = new Map([...list.filter((e) => !drop?.has(e.id)), ...more].filter((e) => of.has(e.id)).map((e) => { const { folder } = of.get(e.id)!; return [e.id, e.folderId === folder ? e : { ...e, folderId: folder }]; }));
    const size = new Map(now.current?.size);
    for (const e of more) size.set(e.id, of.get(e.id)?.size ?? 0);
    return { list: [...by.values()].sort((a, b) => of.get(a.id)!.n - of.get(b.id)!.n), size };
  };
  /** Remembers the row at the top edge, so that it stays there whatever comes in around it. */
  const stay = () => {
    const el = top.current;
    if (!el || el.scrollTop < 4) return;
    const edge = el.getBoundingClientRect().top, below = (r: Element) => r.getBoundingClientRect().bottom > edge;
    const days = [...el.querySelectorAll(".day")], first = days.findIndex(below);
    for (const day of first < 0 ? [] : days.slice(first)) for (const row of day.querySelectorAll<HTMLElement>("[data-id]")) if (below(row) && all.of.has(+row.dataset.id!)) { hold.current = { id: row.dataset.id!, y: row.getBoundingClientRect().top - edge }; return; }
  };
  const settle = () => {
    const h = hold.current, row = h && top.current?.querySelector(`[data-id="${h.id}"]`);
    if (row) top.current!.scrollTop += row.getBoundingClientRect().top - top.current!.getBoundingClientRect().top - h!.y;
    hold.current = null;
  };
  useLayoutEffect(settle, [got]);
  useLayoutEffect(() => {
    // The row says it better than the height, which is only guessed for the days out of sight.
    top.current!.scrollTop = y.current;
    const row = places.get(id)?.row ?? null;
    let frames = 0, on = 0;
    // The days around it get their real height only once they are on the page.
    const again = () => { hold.current = row; settle(); if (row && ++frames < 6) on = requestAnimationFrame(again); };
    again();
    return () => {
      cancelAnimationFrame(on);
      if (!own.current || !now.current) return;
      stay();
      before = now.current;
      places.delete(id);
      places.set(id, { ...now.current, top: y.current, row: hold.current });
      if (places.size > 6) places.delete(places.keys().next().value!);
    };
  }, []);
  useEffect(() => {
    let live = true;
    const { ids, of } = all, old = own.current ? now.current! : null, kept = old?.list.filter((e) => of.has(e.id)) ?? [], had = new Set(kept.map((e) => e.id));
    // Down to the last one that is here, some may be missing now, and some may have got other words.
    const reach = kept.length ? of.get(kept.at(-1)!.id)!.n + 1 : 0, lacks = ids.slice(0, reach).filter((n) => !had.has(n)), far = top.current!.scrollTop > 200;
    const put = (f: () => Got) => { if (!live) return; setWrong(false); own.current = true; stay(); setGot(f()); };
    if (old && (kept.length || !ids.length) && lacks.length > 300) {
      // Too much came in to put around what is being read. It waits behind the button.
      if (far) { setNews(lacks.length); put(() => joined(kept, [])); return () => { live = false; }; }
    } else if (old && (kept.length || !ids.length)) {
      const other = kept.filter((e) => old.size.get(e.id) !== of.get(e.id)!.size).map((e) => e.id).slice(0, 300), up = kept.length ? of.get(kept[0].id)!.n : 0;
      read([...lacks, ...other]).then((more) => { if (live && far && up) setNews((n) => n + up); put(() => joined(now.current!.list, more, new Set(other))); }, () => live && setWrong(true));
      return () => { live = false; };
    }
    read(ids.slice(0, PAGE)).then((first) => put(() => joined([], first)), () => live && setWrong(true));
    return () => { live = false; };
  }, [all, back, again]);
  const last = own.current ? got?.list.at(-1)?.id : undefined, next = last === undefined ? 0 : (all.of.get(last)?.n ?? all.ids.length) + 1, more = last !== undefined && next < all.ids.length;
  useEffect(() => {
    if (!more) return;
    let busy = false, live = true;
    const o = new IntersectionObserver(([x]) => {
      if (!x.isIntersecting || busy) return;
      busy = true;
      read(all.ids.slice(next, next + PAGE)).then((r) => { if (live && r.length) { stay(); setGot(joined(now.current!.list, r)); } }, () => { busy = false; });
    }, { root: top.current, rootMargin: "800px" });
    o.observe(end.current!);
    return () => { live = false; o.disconnect(); };
  }, [got, all, more]);

  const days = useMemo(() => {
    const out: { t: number; groups: Entry[][] }[] = [];
    for (const e of got?.list ?? []) {
      const d = new Date(e.ts).setHours(0, 0, 0, 0);
      if (out.at(-1)?.t !== d) out.push({ t: d, groups: [] });
      const g = out.at(-1)!.groups;
      if (e.threadId && g.at(-1)?.[0].threadId === e.threadId) g.at(-1)!.push(e); else g.push([e]);
    }
    return out;
  }, [got]);
  const none = got && own.current && !got.list.length;
  return (
    <div className="days" ref={top} onScroll={() => { y.current = top.current!.scrollTop; if (news && y.current < 40 && got?.list[0]?.id === all.ids[0]) setNews(0); }}>
      {news > 0 && <div className="news"><button className="line" onClick={() => { setNews(0); y.current = 0; own.current = false; setAgain((n) => n + 1); top.current!.scrollTo(0, 0); }}>{tr("{0} new", num(news))}</button></div>}
      {wrong && !got?.list.length ? <p className="center soft"><span>{tr("Couldn't open the timeline.")}{" "}<button className="link" onClick={() => setAgain((n) => n + 1)}>{tr("Try again")}</button></span></p>
        : none && (brain!.ids.length || isFiltered(filter) ? <p className="center soft"><span>{tr("Nothing matches.")}{" "}<button className="link" onClick={() => filterBy({})}>{tr("Clear the filter")}</button></span></p>
          : <p className="center soft"><span>{tr("Nothing in here yet.")}{" "}<button className="link" onClick={() => go({ screen: "bring-in" })}>{tr("Add something")}</button></span></p>)}
      {days.map((d, i) => <Day key={d.t} {...d} year={!i || new Date(days[i - 1].t).getFullYear() !== new Date(d.t).getFullYear()} on={d.groups.some((g) => g.some((e) => e.id === entry)) ? entry : undefined} folders={folders} look={look} />)}
      <div ref={end} />
    </div>
  );
}

interface DayProps { t: number; groups: Entry[][]; year: boolean; on?: number; folders: Folder[]; look: object }
/** A day is drawn again only when something in it changed, so a long page stays quick. */
const Day = memo(function Day({ t, groups, year, on }: DayProps) {
  const date = new Date(t);
  const said = (e: Entry) => <button key={e.id} data-id={e.id} className={`said ${e.speaker} ${on === e.id ? "on" : ""}`} onClick={() => open(e.id)}><span className="meta"><b>{whoOf(e)}</b><time>{clock(e.ts)}</time></span><span className="body" dir="auto">{bare(e.text)}</span></button>;
  return (
    <div className="day">
      <h2><b>{date.toLocaleDateString(place("en-GB"), { day: "numeric", month: "short" })}</b><span>{date.toLocaleDateString(place("en-GB"), { weekday: "short" })}{year ? `, ${date.getFullYear()}` : ""}</span></h2>
      <div>
        {groups.map((g) => {
          const f = folderOf(g[0].folderId), l = [...g].reverse(), more = l.length > 8 ? l.length - 6 : 0;
          return (
            <article key={g[0].id}>
              <header><Dot color={tintOf(g[0].folderId)} />{g[0].threadId ? <button className="link" title={tr("Read the whole conversation")} onClick={() => readTalk(l[0].id)}><b dir="auto">{g[0].threadTitle || tr("Conversation")}</b></button> : <b>{f?.name || tr("Unsorted")}</b>}<span>{g[0].threadId ? `${f?.name ?? tr("Unsorted")}, ` : ""}{sourceOf(g[0])}</span></header>
              {more ? <>{l.slice(0, 3).map(said)}<button className="line rest" onClick={() => readTalk(l[3].id)}>{tr("{0} more", num(more))}</button>{l.slice(-3).map(said)}</> : l.map(said)}
            </article>
          );
        })}
      </div>
    </div>
  );
}, (a, b) => a.on === b.on && a.year === b.year && a.folders === b.folders && a.look === b.look && a.groups.length === b.groups.length && a.groups.every((g, i) => g.length === b.groups[i].length && g.every((e, n) => e === b.groups[i][n])));
