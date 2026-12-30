import { useMemo, useState } from "react";
import { colorOf } from "../../../shared/palette.ts";
import { buildTable } from "../../../shared/table.ts";
import { Heading } from "../stage.tsx";
import * as flight from "../flight.ts";
import { go, count, day, filterBy, isFiltered, useApp, useShown } from "../store.ts";
import { Dot, Tip, useSize } from "../ui.tsx";
import { place, tr } from "../../../shared/lang.ts";

/** Each project as a band: how much you had to say about it, week by week. */
export function Waves() {
  const { brain, folders, only, inside } = useShown();
  const filter = useApp((a) => a.view.filter);
  const [box, { w, h }] = useSize<HTMLDivElement>();
  const [at, setAt] = useState<{ i: number; r: number | null; x: number; y: number } | null>(null);
  const t = useMemo(() => buildTable(brain, folders, "folder", "week", only), [brain, folders, only]);

  const { bands, max } = useMemo(() => {
    const n = t.cols.length;
    const raw = t.rows.map((_, r) => t.cells[r].map((c) => c.length));
    // A soft average over neighbouring weeks, so the bands flow. The tooltip gives real counts.
    const K = [0.05, 0.12, 0.2, 0.26, 0.2, 0.12, 0.05];
    const soft = raw.map((row) => row.map((_, i) => K.reduce((s, k, j) => s + k * (row[i + j - 3] ?? 0), 0)));
    const total = Array.from({ length: n }, (_, i) => soft.reduce((s, r) => s + r[i], 0));
    // Biggest in the middle, the rest outwards, so thin bands don't wobble.
    const order = t.rows.map((_, i) => i).reduce<number[]>((o, i) => (i % 2 ? [...o, i] : [i, ...o]), []);
    const base = total.map((x) => -x / 2);
    const bands = order.map((r) => { const lo = [...base]; soft[r].forEach((v, i) => { base[i] += v; }); return { r, lo, hi: [...base] }; });
    return { bands, max: Math.max(1, ...total) };
  }, [t]);

  const pad = 30;
  const n = t.cols.length;
  const X = (i: number) => (n > 1 ? 8 + (i / (n - 1)) * (w - 16) : w / 2);
  const Y = (v: number) => pad / 2 + (h - pad) / 2 + (v / max) * (h - pad - 40);
  const curve = (pts: [number, number][]) => pts.map(([x, y], i) => { if (!i) return `${x},${y}`; const [px, py] = pts[i - 1]; const m = (px + x) / 2; return `C${m},${py} ${m},${y} ${x},${y}`; }).join(" ");
  const hoverAt = (e: React.PointerEvent, r: number | null) => {
    const b = box.current!.getBoundingClientRect();
    setAt({ i: Math.max(0, Math.min(n - 1, Math.round(((e.clientX - b.left - 8) / (w - 16)) * (n - 1)))), r, x: e.clientX, y: e.clientY });
  };
  let last = -99;
  return (
    <section className="view waves">
      <Heading title={tr("Your focus over time")} close={() => go({ screen: "brain" })} />
      <p className="hint">{tr("Each colour is a project. The thicker its band, the more you wrote about it that week.")}</p>
      <div className="wave-box" ref={box}>
        {n > 1 && h > 0 ? (
          <svg width={w} height={h} role="img" aria-label={tr("How much you wrote about each project, week by week")} onPointerLeave={() => setAt(null)} onPointerMove={(e) => { if (e.target === e.currentTarget) hoverAt(e, null); }}>
            {t.cols.map((c, i) => {
              const d = new Date(+c.key);
              const first = !i || new Date(+t.cols[i - 1].key).getMonth() !== d.getMonth();
              if (!first || X(i) - last < 44 || X(i) > w - 30) return null;
              last = i ? X(i) : X(i) + 24;
              return <g key={c.key} className="tick"><line x1={X(i)} x2={X(i)} y1={0} y2={h - 20} /><text x={X(i)} y={h - 4} style={i ? undefined : { textAnchor: "start" }}>{d.toLocaleString(place("en"), { month: "short" })}{d.getMonth() === 0 || !i ? ` ${String(d.getFullYear()).slice(2)}` : ""}</text></g>;
            })}
            {bands.map(({ r, lo, hi }) => {
              const top = curve(hi.map((v, i) => [X(i), Y(v)]));
              const back = curve(lo.map((v, i) => [X(i), Y(v)] as [number, number]).reverse());
              return <path key={t.rows[r].key} d={`M${top} L${back} Z`} fill={flight.brain.tone(colorOf(t.rows[r].color))} opacity={at?.r != null && at.r !== r ? 0.3 : 1}
                onPointerMove={(e) => hoverAt(e, r)} onClick={() => filterBy({ ...filter, folders: filter.folders?.length ? undefined : inside(+t.rows[r].key) })} />;
            })}
            {bands.map(({ r, lo, hi }) => {
              // Name the band where it is thickest, if the name fits there.
              let best = -1, size = 0;
              const half = t.rows[r].label.length * 3.7;
              const reach = Math.ceil(half / Math.max(1, X(1) - X(0)));
              for (let i = reach; i < n - reach; i++) {
                // The band has to hold the name along its whole length, however it slopes.
                const mid = (Y(lo[i]) + Y(hi[i])) / 2;
                let room = Infinity;
                for (let j = i - reach; j <= i + reach; j++) room = Math.min(room, mid - Y(lo[j]), Y(hi[j]) - mid);
                if (room > size) { size = room; best = i; }
              }
              return size > 9 ? <text key={r} className="band" x={X(best)} y={(Y(lo[best]) + Y(hi[best])) / 2 + 4.5}>{t.rows[r].label}</text> : null;
            })}
            {at && <line className="cross" x1={X(at.i)} x2={X(at.i)} y1={0} y2={h - 20} />}
          </svg>
        ) : <p className="center soft"><span>{t.total ? tr("This needs at least two weeks of entries.") : isFiltered(filter) || brain.ids.length ? <>{tr("Nothing matches.")}{" "}<button className="link" onClick={() => filterBy({})}>{tr("Clear the filter")}</button></> : <>{tr("Nothing in here yet.")}{" "}<button className="link" onClick={() => go({ screen: "bring-in" })}>{tr("Add something")}</button></>}</span></p>}
      </div>
      <div className="legend">{t.rows.map((r, i) => <button key={r.key} aria-pressed={String(filter.folders) === String(inside(+r.key))} onMouseEnter={() => setAt(null)} className={at?.r != null && at.r !== i ? "off" : ""} onClick={() => { const of = inside(+r.key); filterBy({ ...filter, folders: String(filter.folders) === String(of) ? undefined : of }); }}><Dot color={r.color} />{r.label}</button>)}</div>
      {at && t.cols[at.i] && (
        <Tip x={at.x} y={at.y}>
          <div className="tip-head">{tr("Week of {0}", day(+t.cols[at.i].key))}</div>
          {(at.r != null ? [at.r] : t.rows.map((_, r) => r)).map((r) => ({ r, n: t.cells[r][at.i].length })).filter((x) => x.n || at.r != null).sort((a, b) => b.n - a.n).slice(0, 8).map(({ r, n: c }) => <div className="tip-row" key={r}><Dot color={t.rows[r].color} />{t.rows[r].label}<b>{at.r != null ? count(c) : c}</b></div>)}
        </Tip>
      )}
    </section>
  );
}
