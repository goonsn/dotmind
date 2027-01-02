import { useEffect, useMemo, useRef, useState } from "react";
import type { Counts, Swing, SwingSide } from "../../../shared/types.ts";
import { bestTurn, brainCloud } from "../brain/shape.ts";
import { fetchScan, ready } from "../brain/scans.ts";
import { engineName } from "../chat.tsx";
import { PHONE } from "../device.ts";
import { calm, door } from "../flight.ts";
import { Back } from "../phone.tsx";
import { api, count, day, fail, folderOf, get, go, loadNexts, num, open, set, setSight, setSpace, tintOf, useApp } from "../store.ts";
import { Dot, PeekTip, Together, useSize } from "../ui.tsx";
import { tr } from "../../../shared/lang.ts";
import { Busy, Halves, type Rgb, Trouble, Wants, colour, follow, mix, rgb, stacked, think } from "./next.tsx";

const title = (s: Swing) => (s.about || tr("Changed my mind")).replace(/^./u, (c) => c.toUpperCase());
/** The side that no longer counts. */
const lost = (s: Swing) => (s.pick === "newer" ? 0 : s.pick === "first" ? 1 : -1);

// ---- the two dots ----

type Body = { pos: Float32Array; n: number; mid: number[]; tall: number; wide: number; at: number[][]; front: number };
/** How big each body is, so it fills the picture. */
function measured(dots: Float32Array) {
  const lo = [9, 9, 9], hi = [-9, -9, -9];
  for (let i = 0; i < dots.length; i++) { const c = i % 3; if (dots[i] < lo[c]) lo[c] = dots[i]; if (dots[i] > hi[c]) hi[c] = dots[i]; }
  return { mid: lo.map((v, c) => (v + hi[c]) / 2), tall: hi[1] - lo[1], wide: Math.hypot(hi[0] - lo[0], hi[2] - lo[2]) };
}
/** The body from the brain page with the two entries where they really are. The line goes from the older to the newer one. */
function Two({ s }: { s: Swing }) {
  const [box, { w, h }] = useSize<HTMLDivElement>(), canvas = useRef<HTMLCanvasElement>(null), names = [useRef<HTMLSpanElement>(null), useRef<HTMLSpanElement>(null)];
  const [here, setHere] = useState(ready("folds")), [tries, setTries] = useState(0), [tip, setTip] = useState<{ id: number; x: number; y: number } | null>(null);
  const look = useApp((a) => `${a.look.palette}${a.look.one}${a.look.oneAll}${JSON.stringify(a.look.own)}${a.look.page}${a.look.vivid}${a.look.body}${a.sight.mode}`);
  const spots = useRef<{ x: number; y: number; id: number }[]>([]), turn = useRef<number | null>(null);
  useEffect(() => { let live = true; if (!here) fetchScan("folds").then(() => live && setHere(true)).catch(() => {}); return () => { live = false; }; }, []);
  const body = useMemo<Body | null>(() => {
    if (!here || !w) return null;
    const many = w < 500 ? 2200 : 3800, got = door.places([s.then.id, s.now.id]);
    if (got?.at.every(Boolean)) {
      const step = Math.max(1, got.dots.length / 3 / many), n = Math.floor(got.dots.length / 3 / step), pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) pos[i * 3 + c] = got.dots[Math.floor(i * step) * 3 + c];
      return { pos, n, ...measured(got.dots), at: got.at as number[][], front: got.front };
    }
    if (tries < 6) return null;
    const cloud = brainCloud(many);
    // The page can be open before the brain is. Then they get a place that stays the same for each.
    const some = (id: number) => { let i = (id * 7919) % cloud.n; for (let k = 0; k < cloud.n && !(cloud.shade[i] > 0.5 && cloud.pos[i * 3 + 1] > -0.2); k++) i = (i + 1) % cloud.n; return [0, 1, 2].map((c) => cloud.pos[i * 3 + c]); };
    return { pos: cloud.pos, n: cloud.n, ...measured(cloud.pos), at: [some(s.then.id), some(s.now.id)], front: 0.27 };
  }, [here, w > 0, w < 500, s.key, tries, look]);
  useEffect(() => { if (body || !here || !w) return; const t = setTimeout(() => setTries((n) => n + 1), 300); return () => clearTimeout(t); }, [body, here, w, tries]);

  const off = lost(s), was = useRef("");
  useEffect(() => {
    const c = canvas.current;
    if (!c || !body) return;
    const D = Math.min(2, devicePixelRatio || 1), g = c.getContext("2d")!, css = getComputedStyle(document.documentElement), hex = (v: string) => rgb(css.getPropertyValue(v).trim().replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3"));
    const ink = hex("--ink"), bg = hex("--bg"), tint: Rgb[] = [s.then, s.now].map(colour), small = w < 500;
    c.width = w * D; c.height = h * D;
    const size = Math.min((h * 0.84) / body.tall, (w * 0.82) / body.wide);
    const order = new Uint32Array(body.n).map((_, i) => i), depth = new Float32Array(body.n);
    const draw = (yaw: number, grown: number) => {
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      const see = (p: ArrayLike<number>, i = 0) => { const X = p[i] - body.mid[0], Y = p[i + 1] - body.mid[1], Z = p[i + 2] - body.mid[2], d = Z * cos - X * sin; return [w / 2 + (X * cos + Z * sin) * size, h * 0.5 - (Y * 0.98 - d * 0.14) * size, d * 0.98 + Y * 0.14]; };
      g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, w, h);
      const at = new Float32Array(body.n * 2);
      for (let i = 0; i < body.n; i++) { const [x, y, z] = see(body.pos, i * 3); at[i * 2] = x; at[i * 2 + 1] = y; depth[i] = z; }
      order.sort((a, b) => depth[a] - depth[b]);
      g.fillStyle = `rgb(${ink})`;
      const deep = 2 / Math.max(0.6, body.wide);
      for (const i of order) {
        const f = Math.max(0, Math.min(1, (depth[i] * deep + 1) / 2));
        g.globalAlpha = 0.06 + 0.5 * f * f;
        g.beginPath(); g.arc(at[i * 2], at[i * 2 + 1], (small ? 0.7 : 0.8) + 0.5 * f, 0, 7); g.fill();
      }
      const [p, q] = body.at.map((a) => see(a)), long = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(long / 4.6));
      for (let k = 1; k < n; k++) {
        const t = k / n;
        if (t > grown) break;
        g.fillStyle = `rgb(${bg})`; g.globalAlpha = 0.8; g.beginPath(); g.arc(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, 2.4, 0, 7); g.fill();
        g.globalAlpha = 1; g.fillStyle = `rgb(${mix(ink, mix(tint[0], tint[1], t), 0.35).map(Math.round)})`; g.beginPath(); g.arc(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, 1.25, 0, 7); g.fill();
      }
      // The one that no longer counts keeps its place and is only an outline.
      [p, q].forEach((o, i) => {
        const r = small ? 4.2 : 4.6;
        g.globalAlpha = 1; g.fillStyle = `rgb(${bg})`; g.beginPath(); g.arc(o[0], o[1], r + 2, 0, 7); g.fill();
        g.fillStyle = g.strokeStyle = `rgb(${tint[i]})`; g.lineWidth = 1.5; g.beginPath(); g.arc(o[0], o[1], off === i ? r - 0.75 : r, 0, 7); if (off === i) g.stroke(); else g.fill();
        const el = names[i].current!, out = o[0] === [p, q][1 - i][0] ? i === 0 : o[0] < [p, q][1 - i][0], wide = el.offsetWidth, x = out ? o[0] - wide - 11 : o[0] + 11;
        el.style.transform = `translate(${Math.round(Math.max(6, Math.min(w - wide - 6, x)))}px, ${Math.round(Math.max(6, Math.min(h - 30, o[1] - 12)))}px)`; el.style.opacity = "1";
      });
      spots.current = [{ x: p[0], y: p[1], id: s.then.id }, { x: q[0], y: q[1], id: s.now.id }];
    };
    const to = bestTurn(body.at.map((a) => a.map((v, c) => v - body.mid[c])), body.front), from = turn.current ?? body.front, again = was.current === s.key;
    if (calm() || again) { turn.current = to; was.current = s.key; draw(to, 1); return; }
    let raf = 0;
    const t0 = performance.now(), step = (now: number) => {
      const u = Math.min(1, (now - t0) / 800), e = u * u * (3 - 2 * u), k = Math.max(0, Math.min(1, (now - t0 - 560) / 620));
      draw(turn.current = from + (to - from) * e, k);
      if (k < 1) raf = requestAnimationFrame(step); else was.current = s.key;
    };
    step(t0);
    return () => cancelAnimationFrame(raf);
  }, [body, w, h, look, off]);

  const at = (e: { clientX: number; clientY: number }) => {
    const r = canvas.current!.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    return spots.current.map((p) => ({ p, d: Math.hypot(p.x - x, p.y - y) })).filter((o) => o.d < (PHONE ? 24 : 14)).sort((a, b) => a.d - b.d)[0]?.p;
  };
  return (
    <div className="halves" ref={box}>
      <canvas ref={canvas} className={tip ? "over" : ""} aria-hidden="true" onMouseMove={PHONE ? undefined : (e) => { const p = at(e); setTip(p ? { id: p.id, x: e.clientX, y: e.clientY } : null); }} onMouseLeave={() => setTip(null)}
        onClick={(e) => { const p = at(e); if (p) { setTip(null); open(p.id); } }} />
      <span className="dot-name" ref={names[0]} aria-hidden="true">{tr("Then")}</span><span className="dot-name" ref={names[1]} aria-hidden="true">{tr("Now¦the newer of two things you said")}</span>
      {tip && <PeekTip {...tip} />}
    </div>
  );
}

// ---- one change of mind ----

const CHOICES: [Counts, string][] = [["first", tr("The first")], ["newer", tr("The newer one")], ["both", tr("Both¦which one still counts")], ["no", tr("Not a real change")]];
const MEANS: Record<Counts, string> = { first: tr("Every AI you ask goes by the first one now. The newer one says so in its entry."), newer: tr("Every AI you ask goes by the newer one now. The first one says so in its entry."), both: tr("Every AI you ask goes by both."), no: tr("It is out of the list. Your entries stay as they are.") };
const pick = (s: Swing, p: Counts) => void api("next/swing", { key: s.key, pick: s.pick === p ? "" : p }).then(loadNexts).catch(fail);

/** What leaves one of them out of the picture, a space or a switch under Show, goes off first. */
const show = (s: Swing) => {
  const ids = [s.then.id, s.now.id], out = () => !ids.every((id) => get().brain?.ids.includes(id));
  if (out()) setSpace("all");
  if (out()) setSight({ notes: true, record: true, only: "", unsorted: true });
  go({ screen: "brain", entry: undefined, filter: { ids, tied: true, label: title(s) } });
};

const Said = ({ name, side, off }: { name: string; side: SwingSide; off: boolean }) => (
  <div className={off ? "off" : ""}>
    <h3>{name}<time>{day(side.ts)}</time></h3>
    <button className="from" onClick={() => open(side.id)}><span>“{side.quote}”</span><small><Dot color={tintOf(side.folderId)} size={8} />{folderOf(side.folderId)?.name ?? tr("Unsorted")}{off && <em>{tr("no longer counts")}</em>}</small></button>
  </div>
);
function Open({ s }: { s: Swing }) {
  const off = lost(s);
  return (
    <article className="open-link">
      <Two s={s} />
      <div className="link-body swing">
        <p className="say">{title(s)}</p>
        {s.change && <p className="soft">{s.change}</p>}
        <div className="two"><Said name={tr("Then")} side={s.then} off={off === 0} /><Said name={tr("Now¦the newer of two things you said")} side={s.now} off={off === 1} /></div>
        <section className="counts">
          <h3 id="counts">{tr("Which one still counts?")}</h3>
          <Together className="seg" aria-labelledby="counts">{CHOICES.map(([p, name]) => <button key={p} aria-pressed={s.pick === p} onClick={() => pick(s, p)}>{name}</button>)}</Together>
          <p className="soft small" role="status">{s.pick ? <>{MEANS[s.pick]} <button className="link" onClick={() => pick(s, s.pick!)}>{tr("Undo")}</button></> : tr("The other one keeps its place, and you can change this at any time.")}</p>
        </section>
        <footer>
          <button className="line" onClick={() => show(s)}>{tr("Show in the brain")}</button>
          {s.by && <span className="soft small">{tr("Found by {0}, {1}", s.by, day(s.at))}</span>}
        </footer>
      </div>
    </article>
  );
}

// ---- letting an AI look ----

function Seek({ some }: { some: boolean }) {
  const job = useApp((a) => a.nextJob), server = useApp((a) => a.server!), none = useApp((a) => a.swingNone), wrong = useApp((a) => a.nextError?.swings);
  const ai = server.engine !== "none", who = ai ? engineName(server.engine, server.claudeModel).split(" ")[0] : tr("Your AI"), on = job?.doing === "swings", looks = on ? job.looks ?? [] : [];
  const names = (l: string[]) => (l.length > 3 ? tr("{0} and {1} more", l.slice(0, 2).join(", "), l.length - 2) : l.join(", "));
  return (
    <div className={`seek ${some && !on ? "less" : ""}`}>
      <div className="seek-words" aria-live="polite">
        {on ? <>
          <h2>{job.checks ? tr("{0} is reading the likely ones closely", who) : job.reads ? tr("{0} is reading {1} things you said", who, num(job.reads)) : tr("Gathering what you said")}</h2>
          <ul>
            {looks.map((l, i) => <li key={i}><span>{names(l.names)}</span><em>{l.found === undefined ? tr("Reading¦what an AI does right now") : l.found ? count(l.found, tr("place to check"), tr("places to check")) : tr("Nothing here")}</em></li>)}
            {!!job.checks && <li><span>{tr("Both sides, word for word")}</span><em>{tr("Checking {0}", job.checks)}</em></li>}
          </ul>
          <Busy text={tr("This takes a minute or two. You can do something else meanwhile.")} />
        </> : <>
          <h2>{none ? tr("No change of mind this time") : some ? tr("Do you want to look for more?") : tr("Do you want to see where you changed your mind?")}</h2>
          <p>{none ? tr("{0} compared what you said at different times and found nothing you turned around.", who) : tr("{0} looks for places where you said one thing and later the opposite. It only reads your own words, and private entries are never sent.", who)}</p>
          {ai ? <div className="seek-go"><button className="solid" disabled={!!job} onClick={() => { set({ swingOpen: "" }); void think({ doing: "swings" }); }}>{none ? tr("Search again") : tr("Yes, search")}</button></div> : <Wants />}
          {wrong && <Trouble />}
        </>}
      </div>
      <Halves link={null} seeks={on} />
    </div>
  );
}

// ---- the page ----

const Item = ({ s, on }: { s: Swing; on: boolean }) => (
  <button className={`link-item ${on ? "on" : ""}`} aria-current={on} onClick={(e) => {
    set({ swingOpen: s.key, nextError: null });
    const cols = e.currentTarget.closest<HTMLElement>(".next-cols")!;
    requestAnimationFrame(() => stacked(cols) && follow(cols));
  }}>
    <span className="pair"><b>{title(s)}</b></span><em>{tr("{0}, then {1}", day(s.then.ts), day(s.now.ts))}</em>{s.fresh && <em className="tag">{tr("New")}</em>}
  </button>
);

export function Swings() {
  const all = useApp((a) => a.nexts?.swings), at = useApp((a) => a.swingOpen), seeks = useApp((a) => a.nextJob?.doing === "swings"), page = useRef<HTMLElement>(null), [hidden, setHidden] = useState(false);
  const list = all ?? [], ask = list.filter((s) => !s.pick), done = list.filter((s) => s.pick && s.pick !== "no"), no = list.filter((s) => s.pick === "no");
  const s = list.find((x) => x.key === at) ?? (PHONE ? undefined : ask[0] ?? done[0]);
  // What was just chosen moves to the other list, and stays open.
  useEffect(() => { if (!PHONE && s && s.key !== at) set({ swingOpen: s.key }); }, [s?.key]);
  useEffect(() => {
    if (PHONE) page.current?.scrollTo(0, 0);
    if (!s?.fresh || seeks) return;
    const t = setTimeout(() => void api("next/swing", { key: s.key, seen: true }).then(loadNexts).catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, [s?.key, seeks]);
  if (PHONE && s) return <section className="view next" ref={page}><Back label={tr("What's next")} to={() => set({ swingOpen: "", nextError: null })} /><Open key={s.key} s={s} /></section>;
  const group = (name: string, l: Swing[]) => l.length > 0 && <><h2>{name}<span>{num(l.length)}</span></h2>{l.map((x) => <Item key={x.key} s={x} on={x === s} />)}</>;
  return (
    <>
      <Seek some={list.length > 0} />
      {list.length > 0 && (
        <div className="next-cols">
          <div className="link-list">
            {group(tr("You haven't chosen yet"), ask)}
            {group(tr("You chose"), done)}
            {no.length > 0 && (hidden || no.some((x) => x === s) ? group(tr("No real change"), no) : <button className="link-more" onClick={() => setHidden(true)}>{tr("No real change")} <span>{num(no.length)}</span></button>)}
          </div>
          {s && <Open s={s} />}
        </div>
      )}
    </>
  );
}
