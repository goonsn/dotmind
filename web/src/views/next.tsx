import { type FormEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { SOURCE_NAMES, type LinkSide, type Linked, type Question } from "../../../shared/types.ts";
import { colorOf } from "../../../shared/palette.ts";
import { keyOf } from "../../../shared/keyed.ts";
import { hue, turned } from "../brain/hue.ts";
import { brainCloud } from "../brain/shape.ts";
import { fetchScan, ready } from "../brain/scans.ts";
import { engineName } from "../chat.tsx";
import { RaiseLimit } from "../keys.tsx";
import { PHONE } from "../device.ts";
import { calm } from "../flight.ts";
import { Swings } from "./swings.tsx";
import { Back } from "../phone.tsx";
import { api, count, day, fail, get, go, loadNexts, open, set, signIn, tintOf, toast, useApp } from "../store.ts";
import { Dot, PeekTip, Popover, Together, useSize } from "../ui.tsx";
import { tr } from "../../../shared/lang.ts";

export type Rgb = number[];
export const rgb = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), mix = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => v + (b[i] - v) * t);
/** Nothing is claimed about two subjects until an AI has read them. */
const UNREAD = tr("Your AI hasn't read these two yet.");
const says = (l: Linked) => l.told?.say ?? UNREAD;
/** The colour its dots have right now, also while the colours of the brain slowly shift. */
export const colour = (s: Pick<LinkSide, "folderId">): Rgb => {
  const c = rgb(colorOf(tintOf(s.folderId)));
  return hue ? turned(c.map((v) => v / 255), hue[0], hue[1], 1).map((v) => Math.round(v * 255)) : c;
};

// ---- the split brain ----

interface Spot { x: number; y: number; z: number; side: 0 | 1; shade: number; /** Its place in the brain itself. */ at: [number, number, number] }
interface Joined { x: number; y: number; id: number }

/** Two subjects in the brain, or the whole brain while nothing is compared. */
type Split = { a: Pick<LinkSide, "name" | "folderId"> & Partial<LinkSide>; b: Pick<LinkSide, "name" | "folderId"> & Partial<LinkSide>; ties?: Linked["ties"] };
/** Each subject is half of the same brain, and every line joins two notes that really go together. */
export function Halves({ link, seeks }: { link: Split | null; /** An AI is still reading. */ seeks?: boolean }) {
  const [box, { w, h }] = useSize<HTMLDivElement>(), canvas = useRef<HTMLCanvasElement>(null);
  const [here, setHere] = useState(ready("folds")), [tip, setTip] = useState<{ id: number; x: number; y: number } | null>(null);
  const joined = useRef<Joined[]>([]), whole = useRef(true), apart = useRef(false);
  const look = useApp((a) => `${a.look.palette}${a.look.one}${a.look.oneAll}${JSON.stringify(a.look.own)}${a.look.page}${a.look.vivid}${a.sight.mode}`);
  useEffect(() => { let live = true; if (!here) fetchScan("folds").then(() => live && setHere(true)).catch(() => {}); return () => { live = false; }; }, []);
  const spots = useMemo(() => {
    if (!here || !w) return [];
    const { n, pos, shade } = brainCloud(w < 500 ? 1900 : 3400), out: Spot[] = [], r = Math.min(h * 0.43, w * 0.26), apart = w * (w < 500 ? 0.255 : 0.27);
    // Seen from the front and a little above. Each half is turned open towards the other.
    for (let i = 0; i < n; i++) {
      const X = pos[i * 3], Y = pos[i * 3 + 1], Z = pos[i * 3 + 2], s = Z < 0 ? -1 : 1, a = s * 0.95;
      const u = (Z - s * 0.3) * Math.cos(a) - X * Math.sin(a), d = X * Math.cos(a) - (Z - s * 0.3) * Math.sin(a);
      out.push({ x: w / 2 + s * apart + u * r, at: [X, Y, Z], y: h * 0.53 - (Y * 0.96 - d * 0.18) * r, z: d * 0.96 + Y * 0.18, side: s < 0 ? 0 : 1, shade: shade[i] });
    }
    return out.sort((a, b) => a.z - b.z);
  }, [here, w, h]);
  const ends = useMemo(() => {
    const places = ([0, 1] as const).map((side) => {
      const near = w < 500 ? 17 : 26, got: Spot[] = [];
      let seed = 7 + side;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const may = spots.filter((p) => p.side === side && p.shade > 0.5 && p.z > 0 && (side ? p.x < w * 0.73 : p.x > w * 0.27) && Math.abs(p.y - h * 0.5) < h * 0.3);
      for (let i = 0; may.length && i < 900 && got.length < (w < 500 ? 5 : 8); i++) { const p = may[Math.floor(rnd() * may.length)]; if (got.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > near)) got.push(p); }
      return got;
    });
    for (const p of places) p.sort((p, q) => p.y - q.y);
    // Partners lie at about the same height, so the lines don't cross more than they have to.
    if (!link?.ties) return [new Map(), new Map()] as Map<number, Joined>[];
    const A = link.a.entries!, B = link.b.entries!, n = places.map((p) => p.length), ties = link.ties.filter(([i, j]) => A[i] && B[j]), left = [...new Set(ties.map((t) => t[0]))].slice(0, n[0]), right = new Map<number, number>();
    for (const j of new Set(ties.map((t) => t[1]))) { const of = ties.filter((t) => t[1] === j && left.includes(t[0])).map((t) => left.indexOf(t[0])); if (of.length) right.set(j, of.reduce((s, v) => s + v, 0) / of.length); }
    const other = [...right].sort((p, q) => p[1] - q[1]).map(([j]) => j).slice(0, n[1]);
    // Only notes that are joined get a dot of their own.
    const lay = (k: 0 | 1, on: number[]) => new Map(on.map((i, at) => { const p = places[k][on.length < 2 ? n[k] >> 1 : Math.round((at * (n[k] - 1)) / (on.length - 1))]; return [i, { x: p.x, y: p.y, id: (k ? B : A)[i].id }]; }));
    return [lay(0, left), lay(1, other)];
  }, [spots, link]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !spots.length) return;
    const D = Math.min(2, devicePixelRatio || 1), g = c.getContext("2d")!, css = getComputedStyle(document.documentElement), ink = rgb(css.getPropertyValue("--ink").trim().replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3")), L = link ? colour(link.a) : ink, R = link ? colour(link.b) : ink, small = w < 500, ties = (link?.ties ?? []).flatMap(([i, j]) => { const p = ends[0].get(i), q = ends[1].get(j); return p && q ? [[p, q]] : []; }), dots = ends.flatMap((m) => [...m.values()]);
    c.width = w * D; c.height = h * D;
    joined.current = dots;
    /** While it reads, a bright line goes through the dots from left to right. */
    const draw = (split: number, grown: number, sweep = -1) => {
      // Whole, it is seen from the side. The halves turn away from each other as it opens.
      const go = split < 1 ? split * split * (3 - 2 * split) : 1, r = Math.min(h * 0.43, w * (0.36 - 0.1 * go)), apart = w * (w < 500 ? 0.255 : 0.27) * go, big = 1 + 0.12 * (1 - go);
      const turn = [-1, 1].map((s) => { const a = -1.3 + (s * 0.95 + 1.3) * go; return { s, cos: Math.cos(a), sin: Math.sin(a) }; });
      g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, w, h);
      for (const p of spots) {
        let { x, y, z } = p;
        if (go < 1) { const { s, cos, sin } = turn[p.side], [X, Y, Z] = p.at, out = Z - s * 0.3 * go, d = X * cos + out * sin * (1 - 2 * go); x = w / 2 + s * apart + (out * cos - X * sin) * r * big; y = h * 0.53 - (Y * 0.96 - d * 0.18) * r * big; z = d * 0.96 + Y * 0.18; }
        const f = Math.max(0, Math.min(1, (z + 1) / 2)), c = p.side ? R : L;
        g.globalAlpha = (0.1 + 0.9 * f * f) * (0.35 + 0.65 * p.shade); g.fillStyle = `rgb(${c})`;
        const near = sweep < 0 ? 0 : Math.max(0, 1 - Math.abs(x / w - sweep) * 14);
        if (near) { g.globalAlpha = Math.max(g.globalAlpha, near * 0.95); g.fillStyle = `rgb(${mix(c, ink, near * 0.75).map(Math.round)})`; }
        g.beginPath(); g.arc(x, y, (small ? 0.75 : 0.85) + 0.55 * f + near * 0.5, 0, 7); g.fill();
      }
      if (!grown) return;
      // A line starts at both notes and meets in the middle.
      for (const [p, q] of ties) {
        const n = Math.max(1, Math.round(Math.hypot(q.x - p.x, q.y - p.y) / 3.6));
        for (let k = 0; k <= n; k++) {
          const t = k / n, e = Math.abs(t - 0.5) * 2;
          if (1 - e > grown) continue;
          g.globalAlpha = 0.3 + 0.6 * e * e; g.fillStyle = `rgb(${mix(mix(L, R, t), ink, 0.6 * e ** 4).map(Math.round)})`;
          g.beginPath(); g.arc(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t, 0.95 + 0.45 * e, 0, 7); g.fill();
        }
      }
      g.globalAlpha = Math.min(1, grown * 3); g.fillStyle = `rgb(${ink})`;
      for (const p of dots) { g.beginPath(); g.arc(p.x, p.y, 2.7, 0, 7); g.fill(); }
    };
    if (calm()) { whole.current = !link; draw(link ? 1 : 0, link ? 1 : 0); return; }
    if (!link && !seeks) { const was = !whole.current; whole.current = true; if (!was) { draw(0, 0); return; } }
    let raf = 0;
    // It opens for the first pair, and closes again when there is none.
    const t0 = performance.now(), opens = !link ? (apart.current ? 700 : 0) : whole.current ? 900 : 0, step = (now: number) => {
      const t = now - t0, part = opens ? Math.min(1, t / opens) : 1, split = link ? part : opens ? 1 - part : 0, grown = link ? Math.max(0, Math.min(1, (t - opens * 0.75) / 650)) : 0;
      apart.current = split > 0.01;
      draw(split, grown, seeks ? ((t / 2600) % 1.3) - 0.15 : -1);
      if (link && split >= 1) whole.current = false;
      if (seeks || part < 1 || (link && grown < 1)) raf = requestAnimationFrame(step);
    };
    step(t0);
    return () => cancelAnimationFrame(raf);
  }, [spots, ends, look, seeks]);

  const at = (e: { clientX: number; clientY: number }) => {
    const r = canvas.current!.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    return joined.current.map((p) => ({ p, d: Math.hypot(p.x - x, p.y - y) })).filter((o) => o.d < (PHONE ? 22 : 12)).sort((a, b) => a.d - b.d)[0]?.p;
  };
  return (
    <div className="halves" ref={box}>
      <canvas ref={canvas} className={tip ? "over" : ""} aria-hidden="true" onMouseMove={PHONE ? undefined : (e) => { const p = at(e); setTip(p ? { id: p.id, x: e.clientX, y: e.clientY } : null); }} onMouseLeave={() => setTip(null)}
        onClick={(e) => { const p = at(e); if (p) { setTip(null); open(p.id); } }} />
      {link && <><span className="half-name">{link.a.name}</span><span className="half-name right">{link.b.name}</span></>}
      {tip && <PeekTip {...tip} />}
    </div>
  );
}

// ---- asking ----

let topicsKnown: string[] = [];
/** One of the two subjects: a project, a name that comes up often, or anything else you type. */
function Pick({ value, label, onChange }: { value: string; label: string; onChange: (v: string) => void }) {
  const folders = useApp((a) => a.server!.folders), [on, setOn] = useState(false), [typed, setTyped] = useState(false), [topics, setTopics] = useState(topicsKnown), [at, setAt] = useState(-1);
  useEffect(() => { if (on) api<[string, number[]][]>("topics").then((t) => setTopics(topicsKnown = t.map((x) => x[0]))).catch(() => {}); }, [on]);
  const low = typed ? value.trim().toLowerCase() : "", mine = folders.filter((f) => f.count && f.name.toLowerCase().includes(low)).slice(0, 40), had = new Set(folders.map((f) => f.name.toLowerCase()));
  const more = topics.filter((t) => t.toLowerCase().includes(low) && !had.has(t.toLowerCase())).slice(0, 12), all = [...mine.map((f) => f.name), ...more];
  const box = useRef<HTMLInputElement>(null);
  const take = (v: string) => { onChange(v); setOn(false); setTyped(false); setAt(-1); if (PHONE) box.current?.blur(); };
  const known = folders.find((f) => f.name.toLowerCase() === value.trim().toLowerCase());
  const list = useId(), one = (i: number) => ({ id: `${list}-${i}`, role: "option", "aria-selected": at === i, tabIndex: -1, className: at === i ? "at" : "" });
  return (
    <div className="subject-pick">
      {known && <Dot color={tintOf(known.id)} size={9} />}
      <input ref={box} value={value} placeholder={label} aria-label={label} spellCheck={false} role="combobox" aria-expanded={on && all.length > 0} aria-controls={list} aria-autocomplete="list" aria-activedescendant={on && at >= 0 ? `${list}-${at}` : undefined} onFocus={(e) => e.target.select()} onClick={() => setOn(true)}
        onChange={(e) => { onChange(e.target.value); setTyped(true); setOn(true); setAt(-1); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOn(true); const to = Math.max(-1, Math.min(all.length - 1, at + (e.key === "ArrowDown" ? 1 : -1))); setAt(to); document.getElementById(`${list}-${to}`)?.scrollIntoView({ block: "nearest" }); }
          if (e.key === "Enter" && on && at >= 0) { e.preventDefault(); take(all[at]); }
          if (e.key === "Tab") setOn(false);
        }} />
      {on && all.length > 0 && (
        <Popover close={() => setOn(false)} className="picks" back={false}><div id={list} role="listbox" aria-label={label} onMouseDown={(e) => e.preventDefault()}>
          {mine.length > 0 && <h3>{tr("Projects")}</h3>}
          {mine.map((f, i) => <button type="button" key={f.id} {...one(i)} onClick={() => take(f.name)}><Dot color={tintOf(f.id)} /><span>{f.name}</span><em>{count(f.count)}</em></button>)}
          {more.length > 0 && <h3>{tr("Names that come up often")}</h3>}
          {more.map((t, i) => <button type="button" key={t} {...one(mine.length + i)} onClick={() => take(t)}><span>{t}</span></button>)}
        </div></Popover>
      )}
    </div>
  );
}

/** Asks the person's AI for something. What comes of it arrives by itself. */
export const think = (a: { doing: "search" | "ask" | "tell" | "research" | "swings"; key?: string; q?: string; ask?: string }) => { set({ nextError: null, ...(a.doing === "swings" ? { swingNone: false } : { nextNone: false }) }); return api("next/think", a).catch(fail); };
const hasAi = () => get().server!.engine !== "none";

function AskRow({ own }: { own: boolean }) {
  const [a, setA] = useState(""), [b, setB] = useState(""), [q, setQ] = useState(""), [busy, setBusy] = useState(false);
  const job = useApp((s) => s.nextJob);
  const go = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (own ? !q.trim() : !a.trim() || !b.trim()) { toast(own ? tr("Type your question first") : tr("Pick two subjects first")); return; }
    setBusy(true); set({ nextError: null });
    try {
      if (own && hasAi()) { await api("next/think", { doing: "ask", ask: q }); return; }
      const { key } = await api<{ key: string }>("next/find", own ? { ask: q } : { a, b });
      set({ nextOpen: key });
      await loadNexts();
      if (hasAi() && !get().nextJob && !get().nexts?.asked.find((l) => l.key === key)?.told) await think({ doing: "tell", key });
    } catch (e) { set({ nextError: { text: (e as Error).message, seek: true } }); } finally { setBusy(false); }
  };
  return (
    <form className="ask-row" onSubmit={go}>
      {own ? <input className="own" autoFocus value={q} maxLength={300} placeholder={tr("What do my notes on sleep and school have in common?")} aria-label={tr("Your question")} onChange={(e) => setQ(e.target.value)} />
        : <div className="two-picks"><span>{tr("Find a connection between")}</span><Pick value={a} onChange={setA} label={tr("one subject")} /><span>{tr("and")}</span><Pick value={b} onChange={setB} label={tr("another")} /></div>}
      <button className="solid" disabled={busy || !!job}>{busy || job?.doing === "ask" ? tr("Looking") : tr("Find it")}</button>
    </form>
  );
}

// ---- one connection ----

const Pair = ({ link: { a, b } }: { link: Linked }) => <span className="pair"><span><Dot color={tintOf(a.folderId)} size={9} /><b>{a.name}</b><i /></span><span><Dot color={tintOf(b.folderId)} size={9} /><b>{b.name}</b></span></span>;
export const Busy = ({ text }: { text: string }) => <div className="next-busy" role="status"><span className="thinking"><i /><i /><i /></span><span>{text}</span><button className="link" onClick={() => void api("next/stop", {}).catch(fail)}>{tr("Stop")}</button></div>;

export function Trouble() {
  const e = useApp((a) => a.nextError), who = e?.signedOut;
  if (!e) return null;
  return <div className="trouble" role="alert"><p>{e.text}{who && !PHONE && <> <button className="link" onClick={() => { set({ nextError: null }); void signIn(false, who === "gemini" ? "gemini" : "claude"); }}>{tr("Sign in")}</button></>}</p>{e.limit && <RaiseLimit key={e.text} service={e.limit} />}</div>;
}

function Side({ s }: { s: LinkSide }) {
  const [all, setAll] = useState(false), few = PHONE ? 2 : 3;
  return (
    <div>
      <h3><Dot color={tintOf(s.folderId)} size={9} />{tr("From {0}", s.name)}</h3>
      {s.entries.slice(0, all ? 99 : few).map((e) => <button key={e.id} className="from" onClick={() => open(e.id)}><time>{day(e.ts)}, {e.source === "written" ? tr("written here") : e.speaker === "me" ? tr("you in {0}", tr(SOURCE_NAMES[e.source] ?? e.source)) : tr("AI in {0}", tr(SOURCE_NAMES[e.source] ?? e.source))}</time><span>{e.text}</span></button>)}
      {s.entries.length > few && <button className="link small" onClick={() => setAll(!all)}>{all ? tr("Show fewer") : tr("Show {0} more", s.entries.length - few)}</button>}
    </div>
  );
}

const host = (url: string) => new URL(url).hostname.replace(/^www\./, "");
function Ask({ link, q, first, who, web }: { link: Linked; q: Question; first: boolean; who: string; web: boolean }) {
  const job = useApp((a) => a.nextJob), busy = job?.doing === "research" && job.key === link.key && job.q === q.q;
  return (
    <li>
      <div className="ask-line"><span>{q.q}</span>{!busy && web && <button className={first && !q.found ? "solid" : "line"} disabled={!!job} onClick={() => void think({ doing: "research", key: link.key, q: q.q })}>{q.found ? tr("Look again") : tr("Research it for me")}</button>}</div>
      {busy && <Busy text={tr("{0} is searching the web", who)} />}
      {q.found && !busy && (
        <div className="found-out">
          {q.found.text.split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}
          {q.found.sources.length > 0 ? <ol>{q.found.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a> <span>{host(s.url)}</span></li>)}</ol> : <p className="soft small">{tr("It named no pages for this, so check it before you rely on it.")}</p>}
          <p className="soft small">{tr("Looked up by {0}, {1}", q.found.by, day(q.found.at))}</p>
        </div>
      )}
    </li>
  );
}

/** Without an AI there is nobody to look. */
export const Wants = () => <div className="explain"><button className="solid" onClick={() => go({ screen: "connections" })}>{PHONE ? tr("Connect your computer") : tr("Connect an AI")}</button><span className="soft small">{PHONE ? tr("Your AI searches through your computer.") : tr("This needs Claude, Gemini, a key of your own or an AI on this computer.")}</span></div>;

function Open({ link }: { link: Linked }) {
  const wrong = useApp((a) => a.nextError);
  const server = useApp((a) => a.server!), job = useApp((a) => a.nextJob), [note, setNote] = useState(0);
  const ai = server.engine !== "none", who = ai ? engineName(server.engine, server.claudeModel).split(" ")[0] : "", web = server.engine === "claude" || server.engine === "gemini", telling = job?.doing === "tell" && job.key === link.key;
  const [a, b] = [link.a, link.b], reads = Math.min(36, a.count) + Math.min(36, b.count);
  const drop = () => { set({ nextOpen: "" }); void api("next/drop", { key: link.key }).then(loadNexts).catch(fail); };
  const keep = async () => {
    const by = link.told!.by, lines = [
      { text: link.told!.say, cites: [...a.entries.slice(0, 4), ...b.entries.slice(0, 4)].map((e) => e.id), by },
      ...link.next.flatMap((q) => (q.found ? [{ text: `## ${q.q}`, cites: [], by }, ...q.found.text.split(/\n+/).map((text) => ({ text, cites: [], by })), ...q.found.sources.map((s) => ({ text: `- ${s.title}: ${s.url}`, cites: [], by }))] : [])),
      ...(link.next.some((q) => !q.found) ? [{ text: "## Still to look into", cites: [], by }, ...link.next.filter((q) => !q.found).map((q) => ({ text: `- ${q.q}`, cites: [], by }))] : []),
    ];
    try { setNote((await api<{ id: number }>("note", { title: `${a.name} and ${b.name}`, lines, folderId: a.folderId })).id); toast(tr("Saved as a note")); } catch (e) { fail(e); }
  };
  return (
    <article className="open-link">
      <Halves link={link} />
      <div className="link-body">
        {link.ask && <p className="soft asked">{tr("You asked: {0}", link.ask)}</p>}
        <p className="say">{says(link)}</p>
        {telling ? <Busy text={tr("{0} is reading your notes on both", who || tr("Your AI"))} /> : !link.told && (ai
          ? <div className="explain"><button className="solid" disabled={!!job} onClick={() => void think({ doing: "tell", key: link.key })}>{tr("Explain it with {0}", who)}</button><span className="soft small">{tr("{0} reads up to {1}. Private ones are never sent.", who, count(reads, tr("matching entry"), tr("matching entries")))}</span></div>
          : <Wants />)}
        {!wrong?.seek && !wrong?.swings && <Trouble />}
        <div className="two"><Side key={`a${link.key}`} s={a} /><Side key={`b${link.key}`} s={b} /></div>
        {link.next.length > 0 && <section className="look-into"><h3>{tr("You could look into")}</h3><ul>{link.next.map((q, i) => <Ask key={q.q} link={link} q={q} first={i === link.next.findIndex((x) => !x.found)} who={who} web={web} />)}</ul>
          {!web && <p className="soft small">{keyOf(server.engine) ? tr("Nobody can say beforehand what looking something up online costs, so it isn't done with a key. Claude and Gemini can do it when you sign in.") : tr("Looking things up online needs Claude or Gemini.")}</p>}</section>}
        <footer>
          {link.told && <button className="line" onClick={() => (note ? go({ screen: "notes", note }) : void keep())}>{note ? tr("Open the note") : tr("Save as a note")}</button>}
          {link.told && ai && !telling && <button className="link" disabled={!!job} onClick={() => void think({ doing: "tell", key: link.key })}>{tr("Explain it again")}</button>}
          <button className="link" onClick={drop}>{link.mine ? tr("Remove this") : tr("Hide this")}</button>
          {link.told && <span className="soft small">{tr("Explained by {0}, {1}", link.told.by, day(link.told.at))}</span>}
        </footer>
      </div>
    </article>
  );
}

// ---- letting an AI look by itself ----

/** The question the page opens with, and what the AI is doing once you said yes. */
function Seek({ some }: { some: boolean }) {
  const job = useApp((a) => a.nextJob), server = useApp((a) => a.server!), none = useApp((a) => a.nextNone), error = useApp((a) => a.nextError);
  const [how, setHow] = useState<"" | "two" | "own">("");
  const ai = server.engine !== "none", who = ai ? engineName(server.engine, server.claudeModel).split(" ")[0] : tr("Your AI"), on = job?.doing === "search", steps = on ? job.steps ?? [] : [], now = steps.at(-1);
  const few = server.folders.filter((f) => f.count > 2).length < 2;
  return (
    <div className="seek">
      <div className="seek-words" aria-live="polite">
        {on ? <>
          <h2>{now && now.real === undefined ? tr("Comparing {0} and {1}", now.a.name, now.b.name) : now ? tr("Looking for the next pair") : job.reads ? tr("{0} is reading your {1} projects", who, job.reads) : tr("{0} is reading your projects", who)}</h2>
          {steps.length > 0 ? <ul>{steps.map((s, i) => <li key={i}><span>{tr("{0} and {1}", s.a.name, s.b.name)}</span><em>{s.real === undefined ? tr("Reading both") : s.real ? tr("Found one") : tr("Nothing real")}</em></li>)}</ul> : <p>{tr("First a little of everything, then the pairs that look promising.")}</p>}
          <Busy text={tr("This takes a minute or two. You can do something else meanwhile.")} />
        </> : <>
          <h2>{none ? tr("Nothing really belongs together this time") : some ? tr("Do you want to find another connection?") : tr("Do you want to find a connection?")}</h2>
          <p>{few ? tr("Once you have saved things about a few different subjects, your AI can look for what connects them.") : none ? tr("{0} compared the most promising pairs and found no true connection. Add more, or ask about two subjects yourself.", who) : tr("{0} reads through your projects and looks for ideas that belong together. Private entries are never sent.", who)}</p>
          {!few && (ai ? <div className="seek-go"><button className="solid" disabled={!!job} onClick={() => { set({ nextOpen: "" }); void think({ doing: "search" }); }}>{none ? tr("Search again") : tr("Yes, search")}</button>{!how && <button className="link" onClick={() => setHow("two")}>{tr("Ask about two subjects")}</button>}</div> : <Wants />)}
          {!few && ai && how && <><AskRow own={how === "own"} /><button className="link small" onClick={() => setHow(how === "own" ? "two" : "own")}>{how === "own" ? tr("Pick two subjects instead") : tr("Ask in your own words instead")}</button></>}
          {job?.doing === "ask" && <Busy text={tr("Your AI is working out which subjects you mean")} />}
          {error?.seek && <Trouble />}
        </>}
      </div>
      <Halves link={now ?? null} seeks={on} />
    </div>
  );
}

// ---- the page ----

const Item = ({ link, on }: { link: Linked; on: boolean }) => (
  <button className={`link-item ${on ? "on" : ""}`} aria-current={on} onClick={(e) => {
    set({ nextOpen: link.key, nextError: null });
    const cols = e.currentTarget.closest<HTMLElement>(".next-cols")!;
    requestAnimationFrame(() => stacked(cols) && follow(cols));
  }}>
    <Pair link={link} /><span className="link-says">{says(link)}</span>{link.fresh && <em className="tag">{tr("New")}</em>}
  </button>
);

/** In a narrow window the connection opens under the list. */
export const stacked = (cols: HTMLElement) => { const [list, panel] = cols.children; return !!panel && panel.getBoundingClientRect().left < list.getBoundingClientRect().right; };
export const follow = (cols: HTMLElement, smooth = !calm()) => { const page = cols.closest(".view")!; page.scrollBy({ top: cols.children[1].getBoundingClientRect().top - page.getBoundingClientRect().top - 12, behavior: smooth ? "smooth" : "auto" }); };

const parts = [[undefined, tr("Connections")], ["swings", tr("Changed my mind")]] as const;
/** The two halves of the page. What is new in the other one says so. */
function Parts({ at }: { at?: "swings" }) {
  const nexts = useApp((a) => a.nexts), fresh = (at ? nexts?.found : nexts?.swings)?.filter((l) => l.fresh).length ?? 0;
  return <Together className="tabs next-parts" role="tablist">{parts.map(([p, name]) => <button key={name} role="tab" aria-selected={at === p} onClick={() => go({ part: p })}>{name}{at !== p && fresh > 0 && <> <span>{tr("{0} new", fresh)}</span></>}</button>)}</Together>;
}

export function Next() {
  const part = useApp((a) => a.view.part), open = useApp((a) => PHONE && !!(a.view.part ? a.nexts?.swings?.some((s) => s.key === a.swingOpen) : a.nexts && [...a.nexts.asked, ...a.nexts.found].some((l) => l.key === a.nextOpen)));
  useEffect(() => { void loadNexts(); }, []);
  if (open) return part ? <Swings /> : <Links />;
  return <section className="view next"><div className="next-page"><h1>{tr("What's next")}</h1><Parts at={part} />{part ? <Swings /> : <Links />}</div></section>;
}

function Links() {
  const nexts = useApp((a) => a.nexts), at = useApp((a) => a.nextOpen), seeks = useApp((a) => a.nextJob?.doing === "search"), page = useRef<HTMLElement>(null);
  const all = nexts ? [...nexts.asked, ...nexts.found] : [], link = all.find((l) => l.key === at) ?? (PHONE ? undefined : all[0]);
  const fresh = nexts?.found.filter((l) => l.fresh).length ?? 0;
  useEffect(() => {
    if (PHONE) page.current?.scrollTo(0, 0);
    // While it is still searching, the newest one opens only because nothing else is chosen.
    if (!link?.fresh || seeks) return;
    const t = setTimeout(() => void api("next/seen", { key: link.key }).then(loadNexts).catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, [link?.key, seeks]);
  // When a note opens beside the page, the connection it belongs to stays in sight.
  const cols = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const at = cols.current;
    if (PHONE || !at) return;
    let was = stacked(at);
    const see = new ResizeObserver(() => { const now = stacked(at); if (now && !was) follow(at, false); was = now; });
    see.observe(at);
    return () => see.disconnect();
  }, [!!link]);
  if (PHONE && link) return <section className="view next" ref={page}><Back label={tr("What's next")} to={() => set({ nextOpen: "", nextError: null })} /><Open key={link.key} link={link} /></section>;
  return (
    <>
      <Seek some={all.length > 0} />
      {nexts && all.length > 0 && (
        <div className="next-cols" ref={cols}>
          <div className="link-list">
            {nexts!.asked.length > 0 && <><h2>{tr("You asked")}</h2>{nexts!.asked.map((l) => <Item key={l.key} link={l} on={l === link} />)}</>}
            {nexts!.found.length > 0 && <><h2>{tr("Your AI found")}{fresh > 0 && <span>{tr("{0} new", fresh)}</span>}</h2>{nexts!.found.map((l) => <Item key={l.key} link={l} on={l === link} />)}</>}
          </div>
          {link && <Open key={link.key} link={link} />}
        </div>
      )}
    </>
  );
}
