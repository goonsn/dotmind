import { useEffect, useRef, useState } from "react";
import type { Air } from "./brain/scene.ts";
import { day, folderOf, num, open, set, tintOf, useApp, useGroups } from "./store.ts";
import { kindOf } from "../../shared/sight.ts";
import { leavePast } from "./past.ts";
import { Dot, usePeek } from "./ui.tsx";
import { tr } from "../../shared/lang.ts";
import { rich } from "./rich.tsx";

export function FlyButton() {
  return (
    <button className="fly-in" aria-label={tr("Fly inside")} title={tr("Fly through what you see, full screen")} onClick={() => { leavePast(); open(undefined); set({ flying: true, viewMenu: false }); }}>
      <svg width="18" height="18" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="miter"><path d="M1.2 7.2L13.6 1.4 9.4 13.6 6.8 8.4z" /><path d="M6.8 8.4L13.6 1.4" /></svg>
      <span>{tr("Fly inside")}</span>
    </button>
  );
}

function Card({ id }: { id: number | null }) {
  const e = usePeek(id);
  if (!e) return null;
  return <><div className="tip-head"><Dot color={tintOf(e.folderId)} /> {folderOf(e.folderId)?.name ?? tr("Unsorted")} <span>{day(e.ts)}</span></div><p>{e.text.replace(/\*\*|`/g, "")}</p></>;
}

/** Everything that floats over the brain during a flight. Its places change with every picture, so they are set directly. */
export function Cockpit({ hear, scene }: { hear: React.RefObject<((a: Air) => void) | null>; scene: () => { steer(key: string, held: boolean): void; letGoKeys(): void } | null }) {
  const entry = useApp((a) => a.view.entry), title = useApp((a) => (a.sight.mix >= 0.5 ? tr(kindOf(a.sight.kind).name) : tr("Your brain"))), big = useGroups(), folders = useApp((a) => a.server!.folders), sets = big?.folders ?? folders;
  const [cards, setCards] = useState<(number | null)[]>([null, null, null]), [inside, setInside] = useState<number | null>(null), [held, setHeld] = useState(false), [aim, setAim] = useState(false), [pace, setPace] = useState(1), [fresh, setFresh] = useState(true);
  const boxes = useRef<(HTMLDivElement | null)[]>([]), names = useRef<HTMLDivElement>(null), slots = useRef<(number | null)[]>([null, null, null]), root = useRef<HTMLDivElement>(null), fast = useRef(false);
  fast.current = !fresh && held;

  useEffect(() => {
    hear.current = (a) => {
      const { clientWidth: W, clientHeight: H } = root.current!, foot = H - (fast.current ? 16 : 132);
      // A card keeps its place in the list for as long as its dot is close.
      const s = slots.current, now = s.map((id) => (a.near.some((n) => n.id === id) ? id : null));
      for (const n of a.near) if (!now.includes(n.id)) { const i = now.indexOf(null); if (i >= 0) now[i] = n.id; }
      if (now.some((id, i) => id !== s[i])) { slots.current = now; setCards(now); }
      now.forEach((id, i) => {
        const el = boxes.current[i], n = a.near.find((q) => q.id === id); if (!el) return;
        el.style.opacity = n ? String(Math.min(1, n.close * 1.6)) : "0";
        if (!n) return;
        // Cards stay in the window and clear of the keys. Near the right edge one stands on the other side of its dot.
        const k = 0.74 + n.close * 0.26, w = 262 * k, x = n.x + 16 + w > W - 12 ? n.x - 16 - w : n.x + 16;
        el.style.transform = `translate(${Math.max(12, x).toFixed(1)}px, ${Math.max(70, Math.min(foot - el.offsetHeight * k, n.y - 12)).toFixed(1)}px) scale(${k.toFixed(3)})`;
      });
      for (const n of a.names) {
        const el = names.current?.querySelector<HTMLElement>(`[data-id="${n.id}"]`); if (!el) continue;
        // A name that would be cut by the edge steps back.
        const k = 0.7 + n.close * 0.9, half = (el.offsetWidth * k) / 2, out = Math.min(n.x - half - 10, W - 10 - n.x - half, n.y - 84, foot - 14 - n.y);
        el.style.opacity = (n.seen * Math.max(0, Math.min(1, 1 + out / 30))).toFixed(2);
        if (n.seen > 0.01) el.style.transform = `translate(${n.x.toFixed(1)}px, ${n.y.toFixed(1)}px) translate(-50%, -50%) scale(${(0.7 + n.close * 0.9).toFixed(3)})`;
      }
      setInside(a.inside); setAim(a.aim !== null); setPace(a.pace);
    };
    return () => { hear.current = null; };
  }, []);

  useEffect(() => {
    const main = root.current!.closest<HTMLElement>(".main")!, canvas = main.querySelector("canvas")!;
    const catchPointer = () => { try { void Promise.resolve(canvas.requestPointerLock()).catch(() => {}); } catch { /* a click catches it later */ } };
    let was = false, over = false;
    const full = () => { if (document.fullscreenElement) was = true; else if (was) set({ flying: false }); };
    const lock = () => { const on = document.pointerLockElement === canvas; setHeld(on); if (!on) scene()?.letGoKeys(); };
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.("input, textarea") || e.ctrlKey || e.metaKey) return;
      // Space on a button presses it.
      if (e.code === "Space" && (e.target as HTMLElement).closest?.("button, select")) return;
      if (/^(Key[WASDQEC]|Space|Shift(Left|Right)|Arrow\w+)$/.test(e.code)) { e.preventDefault(); scene()?.steer(e.code, e.type === "keydown"); }
    };
    const away = () => scene()?.letGoKeys();
    document.addEventListener("fullscreenchange", full); document.addEventListener("pointerlockchange", lock);
    addEventListener("keydown", key); addEventListener("keyup", key); addEventListener("blur", away);
    // The pointer first: going full screen uses up the click that allows both.
    catchPointer();
    // Full screen can come after the flight has ended already.
    main.requestFullscreen().then(() => { if (over) return void document.exitFullscreen().catch(() => {}); const k = (navigator as any).keyboard; void k?.lock?.(["Escape"])?.catch?.(() => {}); }).catch(() => {});
    const t = setTimeout(() => setFresh(false), 11000);
    return () => {
      over = true; clearTimeout(t);
      document.removeEventListener("fullscreenchange", full); document.removeEventListener("pointerlockchange", lock);
      removeEventListener("keydown", key); removeEventListener("keyup", key); removeEventListener("blur", away);
      (navigator as any).keyboard?.unlock?.();
      if (document.pointerLockElement) document.exitPointerLock();
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);
  // An open note needs the pointer. Closing it gives the pointer back to the flight.
  const read = useRef(false);
  useEffect(() => {
    if (entry) { read.current = true; scene()?.letGoKeys(); if (document.pointerLockElement) document.exitPointerLock(); }
    else if (read.current) { read.current = false; const c = root.current!.closest(".main")!.querySelector("canvas")!; try { void Promise.resolve(c.requestPointerLock()).catch(() => {}); } catch { /* a click catches it */ } }
  }, [entry]);

  const at = sets.find((f) => f.id === inside);
  return (
    <div className={`cockpit ${entry ? "reading" : ""}`} ref={root}>
      <div className="regions" ref={names}>{sets.filter((f) => f.count).map((f) => <span key={f.id} data-id={f.id}>{f.name}</span>)}</div>
      {cards.map((id, i) => <div key={i} className="near" ref={(el) => { boxes.current[i] = el; }}><Card id={id} /></div>)}
      <svg className={`sight-mark ${aim ? "on" : ""}`} width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor"><path d="M13 3v6M13 17v6M3 13h6M17 13h6" /></svg>
      <div className="heading"><h1>{at?.name ?? title}</h1>{at && <span>{num(at.count)} {at.count === 1 ? tr("entry") : tr("entries")}</span>}</div>
      <button className="line leave" onClick={() => { open(undefined); set({ flying: false }); }}>{tr("Leave")}</button>
      <p className={`keys ${fresh || !held ? "" : "gone"}`}>
        {!held && !entry && <b>{tr("Click to look around with the mouse")}</b>}
        <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>{" "}{tr("fly")}</span><span><kbd>{tr("Space")}</kbd><kbd>C</kbd>{" "}{tr("up and down")}</span><span>{rich("<0>Shift</0> faster", [(x) => <kbd>{x}</kbd>])}</span><span>{tr("Click opens an entry")}</span><span>{rich("<0>Esc</0> leaves", [(x) => <kbd>{x}</kbd>])}</span>
      </p>
      {Math.abs(pace - 1) > 0.04 && <p className="pace">{tr("Speed {0}×", pace.toFixed(1))}</p>}
    </div>
  );
}
