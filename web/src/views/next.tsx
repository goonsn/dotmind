import { type FormEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { SOURCE_NAMES, type LinkSide, type Linked, type Question } from "../../../shared/types.ts";
import { colorOf } from "../../../shared/palette.ts";
import { hue, turned } from "../brain/hue.ts";
import { brainCloud } from "../brain/shape.ts";
import { fetchScan, ready } from "../brain/scans.ts";
import { engineName } from "../chat.tsx";
import { PHONE } from "../device.ts";
import { calm } from "../flight.ts";
import { Back } from "../phone.tsx";
import { api, count, day, fail, get, go, loadNexts, open, set, signIn, tintOf, toast, useApp } from "../store.ts";
import { Dot, PeekTip, Popover, useSize } from "../ui.tsx";

type Rgb = number[];
const rgb = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), mix = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => v + (b[i] - v) * t);
const list = (words: string[]) => words.slice(0, 3).join(", ").replace(/, ([^,]*)$/, " and $1");
/** What can be said without any AI. */
const plain = (l: Linked) => (l.words.length ? `The same ${l.words.length === 1 ? "word comes" : "words come"} up in both: ${list(l.words)}.` : "Your notes on these two share no unusual words.");
/** The colour its dots have right now, also while the colours of the brain slowly shift. */
const colour = (s: LinkSide): Rgb => {
  const c = rgb(colorOf(tintOf(s.folderId)));
  return hue ? turned(c.map((v) => v / 255), hue[0], hue[1], 1).map((v) => Math.round(v * 255)) : c;
};

// ---- the split brain ----

interface Spot { x: number; y: number; z: number; side: 0 | 1; shade: number; /** Where it lies while the brain is still whole. */ from: number }
interface Joined { x: number; y: number; id: number }

/** Each subject is half of the same brain, and every line joins two notes that really go together. */
function Halves({ link }: { link: Linked }) {
  const [box, { w, h }] = useSize<HTMLDivElement>(), canvas = useRef<HTMLCanvasElement>(null);
  const [here, setHere] = useState(ready("folds")), [tip, setTip] = useState<{ id: number; x: number; y: number } | null>(null);
  const joined = useRef<Joined[]>([]), whole = useRef(true);
  const look = useApp((a) => `${a.look.palette}${a.look.one}${a.look.oneAll}${JSON.stringify(a.look.own)}${a.look.page}${a.look.vivid}${a.sight.mode}`);
  useEffect(() => { let live = true; if (!here) fetchScan("folds").then(() => live && setHere(true)).catch(() => {}); return () => { live = false; }; }, []);
  const spots = useMemo(() => {
    if (!here || !w) return [];
    const { n, pos, shade } = brainCloud(w < 500 ? 1900 : 3400), out: Spot[] = [], r = h * (w < 500 ? 0.42 : 0.43), apart = w * (w < 500 ? 0.255 : 0.27);
    // Seen from the front and a little above. Each half is turned open towards the other.
    for (let i = 0; i < n; i++) {
      const X = pos[i * 3], Y = pos[i * 3 + 1], Z = pos[i * 3 + 2], s = Z < 0 ? -1 : 1, a = s * 0.95;
      const u = (Z - s * 0.3) * Math.cos(a) - X * Math.sin(a), d = X * Math.cos(a) - (Z - s * 0.3) * Math.sin(a);
      out.push({ x: w / 2 + s * apart + u * r, from: w / 2 + s * r * 0.42 + u * r * 0.8, y: h * 0.53 - (Y * 0.96 - d * 0.18) * r, z: d * 0.96 + Y * 0.18, side: s < 0 ? 0 : 1, shade: shade[i] });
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
    const n = places.map((p) => p.length), ties = link.ties.filter(([i, j]) => link.a.entries[i] && link.b.entries[j]), left = [...new Set(ties.map((t) => t[0]))].slice(0, n[0]), right = new Map<number, number>();
    for (const j of new Set(ties.map((t) => t[1]))) { const of = ties.filter((t) => t[1] === j && left.includes(t[0])).map((t) => left.indexOf(t[0])); if (of.length) right.set(j, of.reduce((s, v) => s + v, 0) / of.length); }
    const other = [...right].sort((p, q) => p[1] - q[1]).map(([j]) => j).slice(0, n[1]);
    // Only notes that are joined get a dot of their own.
    const lay = (k: 0 | 1, on: number[]) => new Map(on.map((i, at) => { const p = places[k][on.length < 2 ? n[k] >> 1 : Math.round((at * (n[k] - 1)) / (on.length - 1))]; return [i, { x: p.x, y: p.y, id: (k ? link.b : link.a).entries[i].id }]; }));
    return [lay(0, left), lay(1, other)];
  }, [spots, link]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !spots.length) return;
    const D = Math.min(2, devicePixelRatio || 1), g = c.getContext("2d")!, L = colour(link.a), R = colour(link.b), css = getComputedStyle(document.documentElement);
    const ink = rgb(css.getPropertyValue("--ink").trim().replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3")), small = w < 500, ties = link.ties.flatMap(([i, j]) => { const p = ends[0].get(i), q = ends[1].get(j); return p && q ? [[p, q]] : []; }), dots = ends.flatMap((m) => [...m.values()]);
    c.width = w * D; c.height = h * D;
    joined.current = dots;
    const draw = (split: number, grown: number) => {
      const go = 1 - (1 - split) ** 3;
      g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, w, h);
      for (const p of spots) {
        const f = Math.max(0, Math.min(1, (p.z + 1) / 2)), c = p.side ? R : L;
        g.globalAlpha = (0.1 + 0.9 * f * f) * (0.35 + 0.65 * p.shade); g.fillStyle = `rgb(${c})`;
        g.beginPath(); g.arc(p.from + (p.x - p.from) * go, p.y, (small ? 0.75 : 0.85) + 0.55 * f, 0, 7); g.fill();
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
    if (calm()) { whole.current = false; draw(1, 1); return; }
    let raf = 0;
    const t0 = performance.now(), opens = whole.current ? 900 : 0, step = (now: number) => {
      const t = now - t0, split = opens ? Math.min(1, t / opens) : 1, grown = Math.max(0, Math.min(1, (t - opens * 0.75) / 650));
      draw(split, grown);
      if (split < 1 || grown < 1) raf = requestAnimationFrame(step); else whole.current = false;
    };
    step(t0); raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [spots, ends, look]);

  const at = (e: { clientX: number; clientY: number }) => {
    const r = canvas.current!.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    return joined.current.map((p) => ({ p, d: Math.hypot(p.x - x, p.y - y) })).filter((o) => o.d < (PHONE ? 22 : 12)).sort((a, b) => a.d - b.d)[0]?.p;
  };
  return (
    <div className="halves" ref={box}>
      <canvas ref={canvas} className={tip ? "over" : ""} aria-hidden="true" onMouseMove={PHONE ? undefined : (e) => { const p = at(e); setTip(p ? { id: p.id, x: e.clientX, y: e.clientY } : null); }} onMouseLeave={() => setTip(null)}
        onClick={(e) => { const p = at(e); if (p) { setTip(null); open(p.id); } }} />
      <span className="half-name">{link.a.name}</span><span className="half-name right">{link.b.name}</span>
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
  const take = (v: string) => { onChange(v); setOn(false); setTyped(false); setAt(-1); };
  const known = folders.find((f) => f.name.toLowerCase() === value.trim().toLowerCase());
  const list = useId(), one = (i: number) => ({ id: `${list}-${i}`, role: "option", "aria-selected": at === i, tabIndex: -1, className: at === i ? "at" : "" });
  return (
    <div className="subject-pick">
      {known && <Dot color={tintOf(known.id)} size={9} />}
      <input value={value} placeholder={label} aria-label={label} spellCheck={false} role="combobox" aria-expanded={on && all.length > 0} aria-controls={list} aria-autocomplete="list" aria-activedescendant={on && at >= 0 ? `${list}-${at}` : undefined} onFocus={(e) => { setOn(true); e.target.select(); }} onClick={() => setOn(true)}
        onChange={(e) => { onChange(e.target.value); setTyped(true); setOn(true); setAt(-1); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOn(true); const to = Math.max(-1, Math.min(all.length - 1, at + (e.key === "ArrowDown" ? 1 : -1))); setAt(to); document.getElementById(`${list}-${to}`)?.scrollIntoView({ block: "nearest" }); }
          if (e.key === "Enter" && on && at >= 0) { e.preventDefault(); take(all[at]); }
          if (e.key === "Tab") setOn(false);
        }} />
      {on && all.length > 0 && (
        <Popover close={() => setOn(false)} className="picks"><div id={list} role="listbox" aria-label={label}>
          {mine.length > 0 && <h3>Projects</h3>}
          {mine.map((f, i) => <button type="button" key={f.id} {...one(i)} onClick={() => take(f.name)}><Dot color={tintOf(f.id)} /><span>{f.name}</span><em>{count(f.count)}</em></button>)}
          {more.length > 0 && <h3>Names that come up often</h3>}
          {more.map((t, i) => <button type="button" key={t} {...one(mine.length + i)} onClick={() => take(t)}><span>{t}</span></button>)}
        </div></Popover>
      )}
    </div>
  );
}

/** Asks the person's AI for something. What comes of it arrives by itself. */
const think = (a: { doing: "ask" | "tell" | "research"; key?: string; q?: string; ask?: string }) => { set({ nextError: null }); return api("next/think", a).catch(fail); };
const hasAi = () => get().server!.engine !== "none";

function AskRow({ own }: { own: boolean }) {
  const [a, setA] = useState(""), [b, setB] = useState(""), [q, setQ] = useState(""), [busy, setBusy] = useState(false);
  const job = useApp((s) => s.nextJob);
  const go = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (own ? !q.trim() : !a.trim() || !b.trim()) { toast(own ? "Type your question first" : "Pick two subjects first"); return; }
    setBusy(true); set({ nextError: null });
    try {
      if (own && hasAi()) { await api("next/think", { doing: "ask", ask: q }); return; }
      const { key } = await api<{ key: string }>("next/find", own ? { ask: q } : { a, b });
      set({ nextOpen: key });
      await loadNexts();
      if (hasAi() && !get().nextJob && !get().nexts?.asked.find((l) => l.key === key)?.told) await think({ doing: "tell", key });
    } catch (e) { set({ nextError: { text: (e as Error).message } }); } finally { setBusy(false); }
  };
  return (
    <form className="ask-row" onSubmit={go}>
      {own ? <input className="own" autoFocus value={q} maxLength={300} placeholder="What do my notes on sleep and school have in common?" aria-label="Your question" onChange={(e) => setQ(e.target.value)} />
        : <div className="two-picks"><span>Find a connection between</span><Pick value={a} onChange={setA} label="one subject" /><span>and</span><Pick value={b} onChange={setB} label="another" /></div>}
      <button className="solid" disabled={busy || !!job}>{busy || job?.doing === "ask" ? "Looking" : "Find it"}</button>
    </form>
  );
}

// ---- one connection ----

const Pair = ({ link: { a, b } }: { link: Linked }) => <span className="pair"><span><Dot color={tintOf(a.folderId)} size={9} /><b>{a.name}</b><i /></span><span><Dot color={tintOf(b.folderId)} size={9} /><b>{b.name}</b></span></span>;
const Busy = ({ text }: { text: string }) => <div className="next-busy" role="status"><span className="thinking"><i /><i /><i /></span><span>{text}</span><button className="link" onClick={() => void api("next/stop", {}).catch(fail)}>Stop</button></div>;

function Trouble() {
  const e = useApp((a) => a.nextError), who = e?.signedOut;
  if (!e) return null;
  return <p className="trouble" role="alert">{e.text}{who && !PHONE && <> <button className="link" onClick={() => { set({ nextError: null }); void signIn(false, who === "gemini" ? "gemini" : "claude"); }}>Sign in</button></>}</p>;
}

function Side({ s }: { s: LinkSide }) {
  const [all, setAll] = useState(false), few = PHONE ? 2 : 3;
  return (
    <div>
      <h3><Dot color={tintOf(s.folderId)} size={9} />From {s.name}</h3>
      {s.entries.slice(0, all ? 99 : few).map((e) => <button key={e.id} className="from" onClick={() => open(e.id)}><time>{day(e.ts)}, {e.source === "written" ? "written here" : `${e.speaker === "me" ? "you" : "AI"} in ${SOURCE_NAMES[e.source] ?? e.source}`}</time><span>{e.text}</span></button>)}
      {s.entries.length > few && <button className="link small" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show ${s.entries.length - few} more`}</button>}
    </div>
  );
}

const host = (url: string) => new URL(url).hostname.replace(/^www\./, "");
function Ask({ link, q, first, who, web }: { link: Linked; q: Question; first: boolean; who: string; web: boolean }) {
  const job = useApp((a) => a.nextJob), busy = job?.doing === "research" && job.key === link.key && job.q === q.q;
  return (
    <li>
      <div className="ask-line"><span>{q.q}</span>{!busy && web && <button className={first && !q.found ? "solid" : "line"} disabled={!!job} onClick={() => void think({ doing: "research", key: link.key, q: q.q })}>{q.found ? "Look again" : "Research it for me"}</button>}</div>
      {busy && <Busy text={`${who} is searching the web`} />}
      {q.found && !busy && (
        <div className="found-out">
          {q.found.text.split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}
          {q.found.sources.length > 0 ? <ol>{q.found.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a> <span>{host(s.url)}</span></li>)}</ol> : <p className="soft small">It named no pages for this, so check it before you rely on it.</p>}
          <p className="soft small">Looked up by {q.found.by}, {day(q.found.at)}</p>
        </div>
      )}
    </li>
  );
}

function Open({ link }: { link: Linked }) {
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
    try { setNote((await api<{ id: number }>("note", { title: `${a.name} and ${b.name}`, lines, folderId: a.folderId })).id); toast("Saved as a note"); } catch (e) { fail(e); }
  };
  return (
    <article className="open-link">
      <Halves link={link} />
      <div className="link-body">
        {link.ask && <p className="soft asked">You asked: {link.ask}</p>}
        <p className="say">{link.told?.say ?? plain(link)}</p>
        {telling ? <Busy text={`${who || "Your AI"} is reading your notes on both`} /> : !link.told && (ai
          ? <div className="explain"><button className="solid" disabled={!!job} onClick={() => void think({ doing: "tell", key: link.key })}>Explain it with {who}</button><span className="soft small">{who} reads up to {count(reads, "matching entry", "matching entries")}. Private ones are never sent.</span></div>
          : <div className="explain"><button className="solid" onClick={() => go({ screen: "connections" })}>{PHONE ? "Connect your computer" : "Connect an AI"}</button><span className="soft small">An AI can say what the connection is and look things up for you.</span></div>)}
        <Trouble />
        <div className="two"><Side key={`a${link.key}`} s={a} /><Side key={`b${link.key}`} s={b} /></div>
        {link.next.length > 0 && <section className="look-into"><h3>You could look into</h3><ul>{link.next.map((q, i) => <Ask key={q.q} link={link} q={q} first={i === link.next.findIndex((x) => !x.found)} who={who} web={web} />)}</ul>
          {!web && <p className="soft small">Looking things up online needs Claude or Gemini.</p>}</section>}
        <footer>
          {link.told && <button className="line" onClick={() => (note ? go({ screen: "notes", note }) : void keep())}>{note ? "Open the note" : "Save as a note"}</button>}
          {link.told && ai && !telling && <button className="link" disabled={!!job} onClick={() => void think({ doing: "tell", key: link.key })}>Explain it again</button>}
          <button className="link" onClick={drop}>{link.mine ? "Remove this" : "Hide this"}</button>
          {link.told && <span className="soft small">Explained by {link.told.by}, {day(link.told.at)}</span>}
        </footer>
      </div>
    </article>
  );
}

// ---- the page ----

const Item = ({ link, on }: { link: Linked; on: boolean }) => (
  <button className={`link-item ${on ? "on" : ""}`} aria-current={on} onClick={(e) => {
    set({ nextOpen: link.key, nextError: null });
    const cols = e.currentTarget.closest<HTMLElement>(".next-cols")!;
    requestAnimationFrame(() => stacked(cols) && follow(cols));
  }}>
    <Pair link={link} /><span className="link-says">{link.told?.say ?? plain(link)}</span>{link.fresh && <em className="tag">New</em>}
  </button>
);

/** In a narrow window the connection opens under the list. */
const stacked = (cols: HTMLElement) => { const [list, panel] = cols.children; return !!panel && panel.getBoundingClientRect().left < list.getBoundingClientRect().right; };
const follow = (cols: HTMLElement, smooth = !calm()) => { const page = cols.closest(".view")!; page.scrollBy({ top: cols.children[1].getBoundingClientRect().top - page.getBoundingClientRect().top - 12, behavior: smooth ? "smooth" : "auto" }); };

export function Next() {
  const nexts = useApp((a) => a.nexts), at = useApp((a) => a.nextOpen), job = useApp((a) => a.nextJob), server = useApp((a) => a.server!), error = useApp((a) => a.nextError);
  const [own, setOwn] = useState(false), page = useRef<HTMLElement>(null);
  useEffect(() => { void loadNexts(); }, []);
  const all = nexts ? [...nexts.asked, ...nexts.found] : [], link = all.find((l) => l.key === at) ?? (PHONE ? undefined : all[0]);
  const fresh = nexts?.found.filter((l) => l.fresh).length ?? 0;
  useEffect(() => {
    if (PHONE) page.current?.scrollTo(0, 0);
    if (!link?.fresh) return;
    const t = setTimeout(() => void api("next/seen", { key: link.key }).then(loadNexts).catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, [link?.key]);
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
  if (PHONE && link) return <section className="view next" ref={page}><Back label="What's next" to={() => set({ nextOpen: "", nextError: null })} /><Open key={link.key} link={link} /></section>;
  return (
    <section className="view next" ref={page}>
      <div className="next-page">
        <h1>What's next</h1>
        <p className="next-sub">{own ? "Ask in your own words, or " : "Pick two subjects, or "}<button className="link" onClick={() => setOwn(!own)}>{own ? "pick two subjects" : "ask in your own words"}</button>. It searches everything you have saved.</p>
        <AskRow own={own} />
        {job?.doing === "ask" && <Busy text="Your AI is working out which subjects you mean" />}
        {error && !link && <Trouble />}
        {!nexts ? <div className="next-busy"><span className="thinking"><i /><i /><i /></span><span>Looking through your record</span></div> : !all.length ? (
          <p className="next-none">{server.folders.filter((f) => f.count).length < 2 ? "Connections show up here once you have saved notes or chats about a few different subjects." : "No connection has turned up by itself yet. Ask for two subjects above."}</p>
        ) : (
          <div className="next-cols" ref={cols}>
            <div className="link-list">
              {nexts.asked.length > 0 && <><h2>You asked</h2>{nexts.asked.map((l) => <Item key={l.key} link={l} on={l === link} />)}</>}
              {nexts.found.length > 0 && <><h2>Found in your record{fresh > 0 && <span>{fresh} new</span>}</h2>{nexts.found.map((l) => <Item key={l.key} link={l} on={l === link} />)}</>}
            </div>
            {link && <Open key={link.key} link={link} />}
          </div>
        )}
      </div>
    </section>
  );
}
