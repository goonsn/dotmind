/** Keeps this device's record in step with the one that has the main copy. The computer and the phone both use it. */
import { type About, Away, Dropped, Link, type Pc, type Wire, defaultPort, greet, look } from "./link.ts";
import type { Replica } from "./replica.ts";
import type { Host } from "./host.ts";
import { tr } from "../shared/lang.ts";

/** What the window shows about the device this one follows. */
export interface MainState { id: string; name: string; now: "none" | "syncing" | "ok" | "away" | "dropped"; at: number; waiting: number; part: number | null; why: string }
interface Options {
  copy: Replica; wire: Wire; name: string; id: string; host: Host;
  send(type: string, data: unknown): void;
  /** Something is being written, so nothing should move under it. */
  busy(): boolean;
  /** Just before this device starts to follow another. */
  before?(): void;
  /** Rows got the main copy's numbers. */
  moved(): void;
  /** Where the key to the main device is kept, when not with the notes. */
  key?: { load(): string; save(text: string): void };
}

export function join({ copy, wire, name, id, host, send, busy, before, moved, key = { load: () => copy.kv("pc"), save: (t) => { if (t !== copy.kv("pc")) copy.set("pc", t); } } }: Options) {
  let held = false, link: Link | null = null, now: MainState["now"] = "none", part: number | null = null, why = "", lastAt = +(copy.kv("synced") || 0);
  let about: About | null = JSON.parse(copy.kv("about") || "null");
  const state = (): MainState => ({ id: link?.pc.id ?? "", name: link?.pc.name ?? "", now, at: lastAt, waiting: link ? copy.waiting() : 0, part, why });
  const said = () => send("main", state());
  function use(to: Pc) {
    link = new Link(wire, to, name, (a, p) => { about = a; copy.jot("about", JSON.stringify(a)); key.save(JSON.stringify(p)); send("changed", {}); });
    now = "away";
  }
  // A computer that lost its power while it wrote this can leave half a file behind. Then the two are connected anew.
  try { const saved = key.load(); if (saved) use(JSON.parse(saved)); } catch { /* not connected */ }

  copy.progress = (done, of) => { part = of > 2 ? done / of : null; said(); };
  copy.moved = (pairs) => { moved(); send("moved", { pairs }); };
  copy.anew = () => { moved(); send("changed", {}); };
  let timer: ReturnType<typeof setTimeout> | undefined, running: Promise<void> | null = null;
  /** Soon after a change, and once for many. */
  const soon = () => { if (!link || now === "dropped") return; said(); clearTimeout(timer); timer = setTimeout(() => void sync().catch(() => {}), 2500); (timer as { unref?(): void }).unref?.(); };
  function sync(all = false): Promise<void> {
    if (!link || now === "dropped") return Promise.reject(link ? new Dropped(link.pc.name) : new Error(tr("Connect another device first.")));
    if (running) return all ? running.catch(() => {}).then(() => sync(true)) : running;
    const to = link;
    return (running = (async () => {
      now = "syncing"; said();
      try {
        const wrong = await copy.push(to);
        // The computer has an older Mindspeck, which does not know what the phone can do.
        const old = wrong.some((w) => w.includes("There is no tool called"));
        if (old) send("change", { by: "You", undone: true, summary: tr("Update Mindspeck on your computer to do that from here. It could not be kept") });
        else if (wrong.length) send("change", { by: "You", undone: true, summary: wrong.length === 1 ? tr("One change could not be kept: {0}", wrong[0]) : tr("{0} changes could not be kept. {1}", wrong.length, wrong[0]) });
        const came = all || !busy() ? await copy.pull(to) : null;
        now = "ok"; held = came === null;
        if (held) { why = tr("New things come in when you close this note."); return; }
        if (came) send("changed", {});
        why = ""; lastAt = Date.now(); copy.jot("synced", String(lastAt));
      } catch (e) {
        now = e instanceof Dropped ? "dropped" : "away"; why = (e as Error).message;
        throw e;
      } finally { part = null; running = null; if (link !== to) now = link ? "away" : "none"; said(); }
    })());
  }
  function leave() {
    link = null; about = null; now = "none"; why = ""; held = false;
    key.save(""); copy.set("about", ""); copy.shelf?.clear();
    send("changed", {}); said();
  }

  let meeting: Awaited<ReturnType<typeof greet>> | null = null;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const routes: Record<string, (a: any) => unknown> = {
    "GET /api/devices": () => ({ name, main: state(), host: host.state() }),
    // This device has the main copy, and others join it.
    "POST /api/devices/pair": (a) => {
      if (a.on && link) throw new Error(tr("This one follows {0}. Connect the new device to {0} instead.", link.pc.name));
      if (a.on) copy.settle();
      return host.pair(!!a.on);
    },
    "POST /api/devices/match": (a) => host.match(!!a.yes),
    "POST /api/devices/drop": (a) => host.drop(String(a.id)),
    // This device follows another one.
    "POST /api/main/sync": async () => { link?.fresh(); await sync(true); return state(); },
    "POST /api/main/awake": () => { tick(); return {}; },
    "POST /api/main/find": () => look(wire),
    "POST /api/main/meet": async (a) => {
      if (host.busy) throw new Error(tr("Other devices follow this one. Disconnect them first, and connect them to the main one afterwards."));
      await host.pair(false);
      const [at, port] = String(a.host).trim().split(":");
      meeting = await greet(wire, at, +port || a.port || defaultPort, id, name);
      return { number: meeting.number, name: meeting.pc.name };
    },
    "POST /api/main/match": async (a) => {
      const m = meeting;
      if (!m || !a.yes) { meeting = null; return { ok: false }; }
      for (let i = 0; meeting === m; i++) {
        const said = await m.answer();
        if (said === "no") { meeting = null; throw new Error(tr("{0} said the numbers were different, so nothing was connected.", m.pc.name)); }
        if (said === "yes") break;
        if (i > 170) { meeting = null; throw new Error(tr("Nobody answered on {0}. Try again.", m.pc.name)); }
        await wait(1000);
      }
      if (meeting !== m) return { ok: false };
      meeting = null;
      before?.();
      copy.follow(m.pc.id);
      moved();
      key.save(JSON.stringify(m.pc));
      use(m.pc);
      send("changed", {});
      await sync(true);
      return { ok: true };
    },
    "POST /api/main/leave": async () => { await link?.ask("bye", {}, 4000).catch(() => {}); leave(); await copy.alone(); moved(); send("changed", {}); return {}; },
  };
  const tick = () => { if (link && !running && now !== "dropped") void sync().catch(() => {}); };

  /** The window went somewhere else. What had to wait can come in now. */
  const free = () => { if (held && !busy()) tick(); };
  return { routes, state, sync, soon, tick, free, get link() { return link; }, get about() { return about; } };
}
export { Away };
