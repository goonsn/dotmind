import { useEffect, useMemo, useRef, useState } from "react";
import { passes, weekStart } from "../../shared/table.ts";
import { count, day, filterBy, useApp } from "./store.ts";
import { onPast, scrub } from "./past.ts";
import { Tip, useSize } from "./ui.tsx";
import { place as locale, tr } from "../../shared/lang.ts";

const WEEK = 7 * 86400000;

/** Every week of the record as one bar. Drag across it to set the period for all views. */
export function PeriodStrip() {
  const past = useApp((a) => a.past), head = useRef<HTMLElement>(null), place = useRef<(t: number) => number>(() => 0);
  useEffect(() => onPast((t) => { if (head.current && t !== null) head.current.style.transform = `translateX(${place.current(t).toFixed(1)}px)`; }), []);
  const brain = useApp((a) => a.brain)!;
  const filter = useApp((a) => a.view.filter);
  const [box, { w }] = useSize<HTMLDivElement>();
  const [drag, setDrag] = useState<[number, number] | null>(null);
  const [tip, setTip] = useState<{ i: number; x: number; y: number } | null>(null);
  const live = useRef<[number, number] | null>(null);

  const weeks = useMemo(() => {
    if (!brain.ids.length) return [];
    let lo = Infinity, hi = -Infinity;
    for (const t of brain.ts) { if (t < lo) lo = t; if (t > hi) hi = t; }
    const out: { t: number; n: number; lit: number }[] = [];
    for (let t = weekStart(lo); t <= hi; t = weekStart(t + 7.5 * 86400000)) out.push({ t, n: 0, lit: 0 });
    while (out.length < 26) out.unshift({ t: weekStart(out[0].t - WEEK / 2), n: 0, lit: 0 });
    const f = { ...filter, period: undefined };
    const ids = filter.ids ? new Set(filter.ids) : null;
    const at = new Map(out.map((x, i) => [x.t, i]));
    brain.ts.forEach((t, i) => { const x = out[at.get(weekStart(t)) ?? 0]; x.n++; if (passes(brain, i, f, ids)) x.lit++; });
    return out;
  }, [brain, filter]);
  if (!weeks.length) return null;

  const H = 22;
  const max = Math.max(...weeks.map((x) => x.n));
  const step = w / weeks.length;
  const bar = Math.max(1, Math.floor(step) - 1);
  const p = filter.period;
  const sel: [number, number] | null = drag ? [Math.min(...drag), Math.max(...drag)]
    : p ? [Math.max(0, weeks.findIndex((x) => x.t + WEEK > p.from)), Math.max(0, weeks.findLastIndex((x) => x.t <= p.to))] : null;
  const span = weeks.length * WEEK;
  place.current = (t) => Math.max(0, Math.min(w - 1, ((t - weeks[0].t) / span) * w));
  const seek = (e: React.PointerEvent) => scrub(weeks[0].t + ((e.clientX - box.current!.getBoundingClientRect().left) / w) * span);
  const index = (e: React.PointerEvent) => Math.max(0, Math.min(weeks.length - 1, Math.floor((e.clientX - box.current!.getBoundingClientRect().left) / step)));
  const label = (a: number, b: number) => tr("{0} to {1}", day(weeks[a].t, false), day(weeks[b].t + WEEK - 1));
  const finish = () => {
    const d = live.current;
    live.current = null;
    setDrag(null);
    if (!d) return;
    const [a, b] = [Math.min(...d), Math.max(...d)];
    if (a === b && sel && p) { filterBy({ ...filter, period: undefined }); return; }
    filterBy({ ...filter, period: { from: weeks[a].t, to: weeks[b].t + WEEK - 1, label: label(a, b) } });
  };
  let lastX = -99;
  const months = weeks.flatMap((x, i) => {
    const d = new Date(x.t + 3 * 86400000);
    const prev = i ? new Date(weeks[i - 1].t + 3 * 86400000) : null;
    if (prev && prev.getMonth() === d.getMonth()) return [];
    const px = i * step;
    if (px - lastX < 36 || px > w - (d.getMonth() === 0 || !prev ? 32 : 20)) return [];
    lastX = px;
    return [{ x: px, name: d.getMonth() === 0 || !prev ? `${d.toLocaleString(locale("en"), { month: "short" })} ${String(d.getFullYear()).slice(2)}` : d.toLocaleString(locale("en"), { month: "short" }) }];
  });
  return (
    <div className={`strip ${past ? "past" : ""}`} ref={box}>
      {past && <i className="playhead" ref={head} style={{ transform: `translateX(${place.current(past.t).toFixed(1)}px)` }} />}
      <svg width={w} height={H + 15} role="slider" aria-label={tr("Period")} aria-valuemin={0} aria-valuemax={weeks.length - 1} aria-valuenow={sel?.[0] ?? 0} aria-valuetext={p?.label ?? tr("All of it")} tabIndex={0}
        onKeyDown={(e) => {
          // Shift with an arrow moves only the end, Home and End go all the way.
          if (!past && sel && (e.shiftKey ? /^Arrow(?:Left|Right)$/.test(e.key) : false)) {
            e.preventDefault();
            const b = Math.max(sel[0], Math.min(weeks.length - 1, sel[1] + (e.key === "ArrowRight" ? 1 : -1)));
            filterBy({ ...filter, period: { from: weeks[sel[0]].t, to: weeks[b].t + WEEK - 1, label: label(sel[0], b) } });
            return;
          }
          if (!past && (e.key === "Home" || e.key === "End")) {
            e.preventDefault();
            const n = sel ? sel[1] - sel[0] : 3, a = e.key === "Home" ? 0 : Math.max(0, weeks.length - 1 - n), b = Math.min(weeks.length - 1, a + n);
            filterBy({ ...filter, period: { from: weeks[a].t, to: weeks[b].t + WEEK - 1, label: label(a, b) } });
            return;
          }
          const move = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
          if (!move) return;
          e.preventDefault();
          if (past) { scrub(past.t + move * WEEK); return; }
          const a = Math.max(0, Math.min(weeks.length - 4, (sel?.[0] ?? weeks.length - 5) + move));
          const b = a + (sel ? sel[1] - sel[0] : 3);
          if (b < weeks.length) filterBy({ ...filter, period: { from: weeks[a].t, to: weeks[b].t + WEEK - 1, label: label(a, b) } });
        }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); if (past) { seek(e); return; } const i = index(e); live.current = [i, i]; setDrag([i, i]); }}
        onPointerMove={(e) => { if (past) { if (e.buttons & 1) seek(e); return; } const i = index(e); setTip({ i, x: e.clientX, y: e.clientY }); if (live.current) { live.current = [live.current[0], i]; setDrag([...live.current]); } }}
        onPointerUp={finish} onPointerLeave={() => setTip(null)}>
        <rect width={w} height={H + 15} fill="transparent" />
        {sel && <rect x={sel[0] * step} y={0} width={(sel[1] - sel[0] + 1) * step} height={H} className="brush" />}
        {weeks.map((x, i) => {
          const h = (n: number) => (n ? Math.max(2, Math.round((n / max) * (H - 2))) : 0);
          const inside = past ? x.t <= past.t : !sel || (i >= sel[0] && i <= sel[1]);
          return (
            <g key={x.t} transform={`translate(${Math.round(i * step)} 0)`}>
              {!x.n && <rect y={H - 1} width={bar} height={1} className="none" />}
              <rect y={H - h(x.n)} width={bar} height={h(x.n)} className="all" />
              <rect y={H - h(x.lit)} width={bar} height={h(x.lit)} className={inside ? "in" : "out"} />
            </g>
          );
        })}
        {months.map((m) => <text key={m.x} x={Math.round(m.x)} y={H + 12}>{m.name}</text>)}
      </svg>
      {tip && weeks[tip.i] && <Tip x={tip.x} y={tip.y - 78}><div className="tip-head">{drag && drag[0] !== drag[1] ? label(Math.min(...drag), Math.max(...drag)) : tr("Week of {0}", day(weeks[tip.i].t))}</div><div className="tip-foot">{count(drag ? weeks.slice(Math.min(...drag), Math.max(...drag) + 1).reduce((n, x) => n + x.lit, 0) : weeks[tip.i].lit)}</div></Tip>}
    </div>
  );
}
