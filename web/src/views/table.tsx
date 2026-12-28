import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { colorOf } from "../../../shared/palette.ts";
import { buildTable } from "../../../shared/table.ts";
import type { Dim, Form, TableSpec } from "../../../shared/types.ts";
import * as flight from "../flight.ts";
import { FolderKey } from "../folder-key.tsx";
import { shade } from "../theme.ts";
import { Heading } from "../stage.tsx";
import { closeTable, count, go, num, open, useApp, useShown } from "../store.ts";
import { Dot, PeekTip, Tip, useSize } from "../ui.tsx";

const DIMS: [Dim, string][] = [["folder", "Projects"], ["month", "Months"], ["week", "Weeks"], ["weekday", "Weekdays"], ["hour", "Hours"], ["source", "Sources"], ["speaker", "Speakers"], ["tag", "Tags"]];
const name = (d: Dim) => DIMS.find((x) => x[0] === d)![1];
const FORMS: [Form, string][] = [["dots", "Dots"], ["heat", "Heat"], ["bars", "Bars"], ["numbers", "Numbers"]];
const HEAT = [26, 26, 26]; // from
const HOT = [255, 255, 255]; // to

const out = (u: number) => 1 - (1 - Math.max(0, Math.min(1, u))) ** 3;

export function TableView({ arriving, landed }: { arriving: boolean; landed: () => void }) {
  const spec: TableSpec = useApp((a) => a.view.table) ?? { rows: "folder", cols: "month", form: "dots" };
  const filter = useApp((a) => a.view.filter);
  const { brain, folders, only } = useShown();
  const t = useMemo(() => buildTable(brain, folders, spec.rows, spec.cols, only), [brain, folders, spec.rows, spec.cols, only]);
  const [box, size] = useSize<HTMLDivElement>();
  const [frame, room] = useSize<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<{ r: number; c: number; id: number | null; x: number; y: number } | null>(null);
  const change = (p: Partial<TableSpec>) => go({ table: { ...spec, ...p } });
  // The colours are the ones the brain shows at this moment, as they are in the list of projects.
  const hue = (slot: number) => flight.brain.tone(colorOf(slot)), colorIn = new Map(folders.map((f) => [f.id, hue(f.color)])), loose = hue(-1);
  const folderAt = useMemo(() => new Map(brain.ids.map((id, i) => [id, brain.folder[i]])), [brain]);

  const W = Math.max(size.w, t.cols.length * (spec.form === "numbers" ? 34 : 24));
  const cw = t.cols.length ? W / t.cols.length : 0;
  const even = Math.max(30, Math.min(spec.form === "heat" ? 52 : 68, t.rows.length ? (room.h - 52) / t.rows.length : 0));
  // One dot size and one row length for the whole table. Dots stay big enough to see, and a crowded row grows taller instead.
  const [pitch, perCell] = useMemo(() => {
    const across = (p: number) => Math.max(1, Math.floor((cw - 7) / p));
    let p = 6;
    while (p > 4 && across(p) * Math.floor((even - 8) / p) < t.max) p -= 0.1;
    const short = Math.min(12, across(p));
    return [p, short * Math.floor((even - 8) / p) >= t.max ? short : across(p)];
  }, [cw, even, t.max]);
  const high = t.cells.map((r) => (spec.form === "dots" ? Math.max(even, Math.ceil(Math.max(0, ...r.map((c) => c.length)) / perCell) * pitch + 9) : even));
  const top = high.reduce<number[]>((a, h) => [...a, a[a.length - 1] + h], [0]);
  const H = top[t.rows.length];
  const dotAt = (r: number, c: number, k: number) => [c * cw + 3 + ((k % perCell) + 0.5) * pitch, top[r] + 4 + (Math.floor(k / perCell) + 0.5) * pitch];

  // Where each entry's dot goes: its own place, or somewhere in the bar, square or number it is counted in.
  const spots = (): flight.Spots => {
    const all: flight.Spots = new Map(), el = canvas.current, main = el?.closest(".main");
    if (!el || !main) return all;
    const a = el.getBoundingClientRect(), b = main.getBoundingClientRect(), X = a.left - b.left, Y = a.top - b.top;
    t.cells.forEach((row, r) => row.forEach((ids, c) => ids.forEach((id, k) => {
      const color = colorIn.get(folderAt.get(id)!) ?? loose;
      let x: number, y: number, size = pitch * 0.36;
      if (spec.form === "dots") [x, y] = dotAt(r, c, k);
      else if (spec.form === "numbers") { x = c * cw + cw / 2; y = top[r] + even / 2; size = 2; }
      else {
        const bar = spec.form === "bars", w = bar ? Math.min(24, cw - 6) : cw - 2, h = bar ? Math.max(2, (ids.length / t.max) * (even - 9)) : even - 3;
        const across = Math.max(1, Math.round(Math.sqrt((ids.length * w) / h))), down = Math.ceil(ids.length / across);
        x = c * cw + (bar ? 3 : 1) + (((k % across) + 0.5) * w) / across;
        y = (bar ? top[r + 1] : top[r] + even - 1) - ((Math.floor(k / across) + 0.5) * h) / down;
        size = Math.max(1, Math.min(4, w / across / 2));
      }
      all.set(id, { x: X + x, y: Y + y, r: size, c: color });
    })));
    return all;
  };
  // A new entry only slips in. Another table can be heard.
  const what = JSON.stringify([spec, filter]), asked = useRef(what);
  const ready = size.w > 0 && room.h > 0 && H > 0;
  const key = JSON.stringify([spec, filter, brain.ids.length, folders.length]), was = useRef(arriving ? "" : key), goal = useRef<flight.Spots>(new Map());
  // While the dots are in the air the table draws only its lines.
  const air = useRef(arriving), since = useRef(-1e9), shown = useRef(-1e9), again = useRef(() => {}), here = useRef(spots);
  here.current = spots;
  useLayoutEffect(() => {
    if (!ready) return;
    goal.current = spots();
    if (was.current === key) { if (!air.current) flight.settle(goal.current); return; }
    const first = was.current === "";
    was.current = key;
    if (flight.calm()) return;
    const from = first ? flight.brain.spots() : flight.placed(), row = new Map(t.cells.flatMap((cells, r) => cells.flatMap((ids) => ids.map((id) => [id, r] as const)))), tall = Math.max(1, Math.min(H, room.h));
    if (first) { flight.brain.away(true); since.current = performance.now(); }
    air.current = true;
    flight.fly({
      from, to: () => goal.current, ms: first ? 1150 : 760, spread: first ? 800 : 260, heard: first || asked.current !== what, fade: spec.form === "dots" ? 0 : 260,
      // The top rows fill first.
      wait: (id) => Math.min(1, top[row.get(id) ?? 0] / tall) * 0.7 + (Math.abs(Math.sin(id * 78.233)) * 0.3),
      land: () => { air.current = false; shown.current = spec.form === "dots" ? -1e9 : performance.now(); again.current(); if (first) landed(); },
    });
    asked.current = what;
  }, [ready, key, W, H, room.h]);
  // On leaving, the dots start from where they were last seen, wherever the table was scrolled to.
  useLayoutEffect(() => () => { if (!air.current) flight.settle(here.current()); }, []);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !size.w || !H) return;
    const dpr = devicePixelRatio || 1;
    el.width = W * dpr; el.height = H * dpr;
    const g = el.getContext("2d")!;
    const paint = () => {
      const now = performance.now(), ink = out((now - shown.current) / 260);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      g.font = "500 12px 'Inter Tight Variable', sans-serif";
      g.textAlign = "center"; g.textBaseline = "middle";
      t.rows.forEach((row, r) => {
        g.fillStyle = shade(0.24);
        const line = W * out((now - since.current - 200 - Math.min(1, top[r] / (room.h || H)) * 700) / 700);
        g.globalAlpha = 1;
        g.fillRect(0, Math.round(top[r]), line, 1);
        if (r === t.rows.length - 1) g.fillRect(0, Math.floor(H) - 1, line, 1);
        if (air.current) return;
        g.globalAlpha = ink;
        t.cols.forEach((col, c) => {
          const ids = t.cells[r][c];
          if (!ids.length) { if (spec.form === "numbers") { g.fillStyle = shade(0.33); g.fillText("·", c * cw + cw / 2, top[r] + even / 2); } return; }
          const own = row.color !== undefined ? hue(row.color) : col.color !== undefined ? hue(col.color) : shade(1);
          if (spec.form === "dots") {
            ids.forEach((id, k) => {
              const [x, y] = dotAt(r, c, k);
              g.fillStyle = colorIn.get(folderAt.get(id)!) ?? loose;
              g.beginPath(); g.arc(x, y, pitch * (hover?.id === id ? 0.62 : 0.36), 0, 7); g.fill();
            });
          } else if (spec.form === "heat") {
            const k = 0.12 + 0.88 * Math.sqrt(ids.length / t.max);
            g.fillStyle = `rgb(${HEAT.map((a, i) => Math.round(a + (HOT[i] - a) * k)).join()})`;
            g.fillRect(Math.round(c * cw) + 1, Math.round(top[r]) + 2, Math.round(cw) - 2, Math.round(even) - 3);
          } else if (spec.form === "bars") {
            const h = Math.max(2, (ids.length / t.max) * (even - 9));
            const bw = Math.min(24, cw - 6);
            g.fillStyle = own;
            g.fillRect(Math.round(c * cw) + 3, Math.round(top[r + 1] - h), Math.round(bw), Math.round(h));
          } else {
            g.fillStyle = shade(1);
            g.fillText(num(ids.length), c * cw + cw / 2, top[r] + even / 2);
          }
        });
      });
      g.globalAlpha = 1;
      return now - since.current < 1700 || ink < 1;
    };
    let frame = 0;
    const step = () => { cancelAnimationFrame(frame); if (paint()) frame = requestAnimationFrame(step); };
    again.current = step;
    step();
    return () => cancelAnimationFrame(frame);
  });

  const locate = (e: React.PointerEvent | React.MouseEvent) => {
    const b = canvas.current!.getBoundingClientRect();
    const x = e.clientX - b.left, y = e.clientY - b.top;
    const c = Math.floor(x / cw), r = top.findIndex((v, i) => y >= v && y < top[i + 1]);
    const ids = t.cells[r]?.[c];
    if (!ids) return null;
    let id: number | null = null;
    if (spec.form === "dots") {
      let low = Math.max(6, pitch * 0.8);
      ids.forEach((v, k) => { const [px, py] = dotAt(r, c, k); const d = Math.hypot(px - x, py - y); if (d < low) { low = d; id = v; } });
    }
    return { r, c, id, x: e.clientX, y: e.clientY, n: ids.length };
  };
  const pick = (axis: "rows" | "cols", v: Dim) => change(axis === "rows" ? { rows: v, cols: v === spec.cols ? spec.rows : spec.cols } : { cols: v, rows: v === spec.rows ? spec.cols : spec.rows });
  // Where a year doesn't fit beside its month, January is called by the year. A name that would touch the one before it is left out.
  const every = Math.ceil(30 / Math.max(1, cw)), wide = (s: string) => s.length * 6.7, named = new Set<number>(); let end = -99;
  const names = t.cols.map((c, i) => (i && /^Jan \d\d$/.test(c.label) && wide(c.label) > cw - 4 ? `20${c.label.slice(4)}` : c.label));
  names.forEach((s, i) => { const mid = (i + 0.5) * cw, half = wide(s) / 2; if (i % every || mid - half < end + 4) return; named.add(i); end = mid + half; });
  return (
    <section className={`view table ${arriving ? "arriving" : ""}`}>
      <Heading title={`${name(spec.rows)} by ${spec.cols === "weekday" ? "day of the week" : name(spec.cols).toLowerCase().replace(/s$/, "")}`} close={closeTable} />
      <div className="build">
        <Pick label="Down" value={spec.rows} on={(v) => pick("rows", v)} />
        <button className="line icon" aria-label="Swap rows and columns" onClick={() => change({ rows: spec.cols, cols: spec.rows })}><svg width="14" height="12" viewBox="0 0 14 12"><path d="M1 3.5h11M9.5 1L12 3.5 9.5 6M13 8.5H2M4.5 6L2 8.5 4.5 11" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg></button>
        <Pick label="Across" value={spec.cols} on={(v) => pick("cols", v)} />
        <div className="seg" role="group" aria-label="Form">{FORMS.map(([f, n]) => <button key={f} aria-pressed={spec.form === f} onClick={() => change({ form: f })}>{n}</button>)}</div>
      </div>
      {!t.total ? <p className="center soft">No entries match. Clear the filter to see the rest.</p> : null}
      <div className="grid" ref={frame} style={{ visibility: t.total ? "visible" : "hidden" }}>
        <div className={`grid-rows ${spec.form}`} style={{ gridTemplateRows: high.map((h) => `${h}px`).join(" ") }}>
          {t.rows.map((r, i) => <div key={r.key} title={r.label} style={{ height: even, animationDelay: `${200 + Math.min(1, top[i] / (room.h || H || 1)) * 700}ms` }}>{r.color !== undefined && <Dot color={r.color} size={9} />}<span>{r.label}</span></div>)}
        </div>
        <div className="grid-scroll" ref={box}>
          <div className="grid-cols" style={{ width: W }}>{t.cols.map((c, i) => <span key={c.key} style={{ left: i * cw, width: cw }}>{named.has(i) ? names[i] : ""}</span>)}</div>
          <canvas ref={canvas} style={{ width: W, height: H }} aria-label={`Table of ${spec.rows} by ${spec.cols}`}
            onPointerMove={(e) => setHover(locate(e))} onPointerLeave={() => setHover(null)}
            onClick={(e) => {
              const h = locate(e);
              if (!h) return;
              if (h.id) open(h.id);
              else if (h.n) go({ screen: "timeline", filter: { ids: t.cells[h.r][h.c], label: `${t.rows[h.r].label}, ${t.cols[h.c].label}` } });
            }} />
        </div>
      </div>
      {spec.rows !== "folder" && spec.cols !== "folder" && spec.form === "dots" && <FolderKey />}
      {hover && hover.id === null && t.cells[hover.r]?.[hover.c]?.length > 0 && <Tip x={hover.x} y={hover.y}><div className="tip-head">{t.rows[hover.r].label}, {t.cols[hover.c].label}</div><div className="tip-foot">{count(t.cells[hover.r][hover.c].length)}. Click to read them.</div></Tip>}
      {hover?.id && <PeekTip id={hover.id} x={hover.x} y={hover.y} />}
    </section>
  );
}
const Pick = ({ label, value, on }: { label: string; value: Dim; on: (d: Dim) => void }) => (
  <label className="pick">{label}<select value={value} onChange={(e) => on(e.target.value as Dim)}>{DIMS.map(([d, n]) => <option key={d} value={d}>{n}</option>)}</select></label>
);
