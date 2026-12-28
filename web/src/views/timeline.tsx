import { useEffect, useRef, useState } from "react";
import type { Speaker } from "../../../shared/types.ts";
import { Heading } from "../stage.tsx";
import { type Entry, api, clock, filterBy, folderOf, get, matcher, open, tintOf, useApp } from "../store.ts";
import { PeriodStrip } from "../strip.tsx";
import { Dot, sourceOf, whoOf } from "../ui.tsx";

export function Timeline() {
  const filter = useApp((a) => a.view.filter);
  const brain = useApp((a) => a.brain);
  const entry = useApp((a) => a.view.entry);
  const [list, setList] = useState<Entry[] | null>(null);
  const [total, setTotal] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const key = JSON.stringify(filter);
  // A space and the switches under Show are known only here, so what they leave is asked for by number.
  const load = (offset: number) => {
    const d = get().brain!, m = matcher(d, filter);
    return api<{ total: number; entries: Entry[] }>("list", { offset, filter: d === get().whole && !filter.ids ? filter : { ids: d.ids.filter((_, i) => !m || m(i)) } });
  };
  useEffect(() => {
    let live = true;
    load(0).then((r) => { if (live) { setList(r.entries); setTotal(r.total); } }).catch(() => live && setList([]));
    return () => { live = false; };
  }, [key, brain]);
  useEffect(() => { top.current?.scrollTo(0, 0); }, [key]);
  useEffect(() => {
    if (!list || list.length >= total) return;
    let busy = false, live = true;
    const o = new IntersectionObserver(([x]) => {
      if (!x.isIntersecting || busy) return;
      busy = true;
      load(list.length).then((r) => { if (live) setList((l) => { const have = new Set(l!.map((e) => e.id)); return [...l!, ...r.entries.filter((e) => !have.has(e.id))]; }); }).catch(() => { busy = false; });
    }, { root: top.current, rootMargin: "800px" });
    o.observe(end.current!);
    return () => { live = false; o.disconnect(); };
  }, [list, total, key]);

  const days: { t: number; groups: Entry[][] }[] = [];
  for (const e of list ?? []) {
    const d = new Date(e.ts).setHours(0, 0, 0, 0);
    if (days.at(-1)?.t !== d) days.push({ t: d, groups: [] });
    const g = days.at(-1)!.groups;
    if (e.threadId && g.at(-1)?.[0].threadId === e.threadId) g.at(-1)!.push(e); else g.push([e]);
  }
  const say = (speaker?: Speaker) => filterBy({ ...filter, speaker });
  return (
    <section className="view timeline">
      <Heading />
      <div className="build">
        <div className="seg" role="group" aria-label="Whose words">
          {([[undefined, "All words"], ["me", "Yours"], ["ai", "AI"], ["other", "Other people"]] as [Speaker | undefined, string][]).map(([s, n]) => <button key={n} aria-pressed={filter.speaker === s} onClick={() => say(s)}>{n}</button>)}
        </div>
      </div>
      <PeriodStrip />
      <div className="days" ref={top}>
        {list && !list.length && <p className="center soft">No entries here. Clear the filter to see the rest.</p>}
        {days.map((d, i) => {
          const date = new Date(d.t);
          const year = !i || new Date(days[i - 1].t).getFullYear() !== date.getFullYear();
          return (
            <div className="day" key={d.t}>
              <h2><b>{date.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</b><span>{date.toLocaleDateString("en-GB", { weekday: "short" })}{year ? `, ${date.getFullYear()}` : ""}</span></h2>
              <div>
                {d.groups.map((g) => {
                  const f = folderOf(g[0].folderId);
                  return (
                    <article key={g[0].id}>
                      <header><Dot color={tintOf(g[0].folderId)} /><b>{g[0].threadTitle || f?.name || "Unsorted"}</b><span>{g[0].threadTitle ? `${f?.name ?? "Unsorted"}, ` : ""}{sourceOf(g[0])}</span></header>
                      {[...g].reverse().map((e) => <button key={e.id} className={`said ${e.speaker} ${entry === e.id ? "on" : ""}`} onClick={() => open(e.id)}><span className="meta"><b>{whoOf(e)}</b><time>{clock(e.ts)}</time></span><span className="body">{e.text}</span></button>)}
                    </article>
                  );
                })}
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
    </section>
  );
}
