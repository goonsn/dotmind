/** Starts before the window. What the window asks the server for, it gets from the phone itself. */
import "./words.ts";
import { type Handed, readHanded } from "../shared/handed.ts";
import { type Latest, type UpdateState, newer, readLatest } from "../shared/release.ts";
import { key, lang, tr } from "../shared/lang.ts";

interface Droid {
  about(): string; tint(color: string, dark: boolean): void;
  post(id: number, url: string, body: string, wait: number): void; find(id: number, text: string): void;
  /** Where the second copies lie, the newest first, or nothing when there are none. */
  load(id: number): void;
  /** The second copy, in pieces. The last one makes it count, and `alone` takes the older one away. */
  part(id: number, body: string, first: boolean, last: boolean, alone: boolean): void;
  /** The same in one go. */
  save?(id: number, body: string): void;
  /** One sentence about what went missing when Android ended the app, once. */
  missed?(): string;
  /** What other apps shared since the last time this was asked. */
  handed?(): string;
  /** What stands there when the page ended again and again, and can't say it itself. */
  tired?(text: string): void;
  /** Keeps the screen on. */
  stay?(on: boolean): void;
  /** Asks where a file should go, and writes it there. */
  write(id: number, name: string, body: string): void;
  /** Lets other devices reach this phone while the app is open. */
  listen(id: number): void; unlisten(): void;
  reply(knock: number, status: number, body: string): void; say(heard: number, text: string): void;
  /** Which services have a key on this phone. No key ever comes back from here. */
  keys(): string;
  /** Locks a key away, or forgets it. */
  keep(id: number, service: string, key: string): void; drop(id: number, service: string): void;
  /** Asks a service with the key that is kept, or with one that is only being tried. The answer comes in parts to `tell`, under the number in `flow`. */
  ask(id: number, flow: number, service: string, path: string, body: string, key: string): void; halt(flow: number): void;
  /** Fetches the note about the newest version, or that version itself. Both report to `fresh`. */
  look(): void; renew(size: number, sha512: string): void;
}
/** The same three things the window knows from the computer. */
interface Updater { version: string; updates(hear: (u: UpdateState) => void): void; checkUpdate(): void; installUpdate(): void }
interface Phone { tint(color: string, ink: string): void; back?: () => boolean; answer(id: number, ok: boolean, value: string): void; tell(m: object): void; goBack(): boolean; /** Another app shared something, and what it is. */ came(): void; handed(): Handed[]; updater: Updater; fresh(what: string, value: string): void; /** When the second copy was made, and why there is no newer one. */ copy: { at: number; why: string } }
declare global { interface Window { Droid: Droid; dotmindPhone?: Phone } }

/** What the next start should do: "look" reads the notes through, because part of them is damaged, and "empty" begins with nothing. */
const wish = localStorage.getItem("dotmind.start") ?? "";
if (wish === "empty") localStorage.removeItem("dotmind.start");
const worker = new Worker(`/worker.js?${[wish, localStorage.getItem("dotmind.behind") ?? "", lang === "en" ? "" : `lang=${lang}`].filter(Boolean).join("&")}`, { type: "module" }), waiting = new Map<number, (m: any) => void>(), ears = new Set<Ear>();
let n = 0, broken = "";

/** What Android's side says, in English. It is said here in the language of the window. */
const NATIVE: string[] = [key("The update list is too long."), key("The new version is not the file it should be, so it was not installed."), key("The new version could not be downloaded."), key("There is not enough room on this phone for the new version."), key("Android did not install the new version. You can try again."), key("The download stopped. Check your internet and try again."), key("The new version did not install."), key("This phone does not let Mindspeck install the new version."),
  key("That did not work."), key("The copy could not be kept."), key("The older copy could not be taken away."), key("This phone has no app for saving files."), key("Nothing can be saved there."), key("An older file is still in there. Save it under another name."), key("That address is not in the home network."), key("Too big."),
  key("The file was not saved, because the phone closed Mindspeck in between. Please save it again."), key("That file didn't come in, because the phone closed Mindspeck in between. Please choose it again.")];
const native = (text: string) => (NATIVE.includes(text) ? tr(text) : text);
if (lang !== "en") window.Droid.tired?.(tr("This phone ran out of memory. Your notes are safe. Tap to open them again."));
const hears = (id: number, ok: boolean, value: string) => worker.postMessage(ok ? { native: id, value } : { native: id, error: native(value) });
const light = (c: string) => { const [r, g, b] = c.match(/[0-9a-f]{2}/gi)?.map((x) => parseInt(x, 16)) ?? [0, 0, 0]; return r * 0.3 + g * 0.6 + b * 0.1 > 140; };

// ---- new versions ----

const version: string = JSON.parse(window.Droid.about()).version ?? "0.0.0", hearing = new Set<(u: UpdateState) => void>();
let update: UpdateState = { version, now: "none" }, found: Latest | null = null, asked = false, lookedAt = 0;
const say = (u: Partial<UpdateState>) => { update = { version, now: update.now, to: update.to, news: update.news, ...u }; for (const h of hearing) h(update); };
const busy = () => ["checking", "fetching", "starting"].includes(update.now);
function look(byHand: boolean) {
  if (busy()) return;
  asked = byHand; lookedAt = Date.now();
  if (byHand) say({ now: "checking" });
  window.Droid.look();
}
function fresh(what: string, value: string) {
  if (what === "list") {
    try {
      const l = readLatest(value, "apk");
      if (newer(l.version, version)) { found = l; say({ now: "found", to: l.version, news: l.news }); } else if (asked) say({ now: "newest" });
    } catch (e) { if (asked) say({ now: "failed", to: undefined, why: (e as Error).message }); }
  } else if (what === "nolist") { if (asked) say({ now: "failed", to: undefined, why: tr("Could not look for updates. Check your internet and try again.") }); }
  else if (what === "part") say({ now: "fetching", part: +value });
  else if (what === "ready") say({ now: "starting" });
  else if (what === "stopped") say({ now: "found" });
  else if (what === "failed") say({ now: "failed", why: native(value) });
}
// Said once, the first time a new version runs.
const before = localStorage.getItem("dotmind.version");
if (before && newer(version, before)) update = { version, now: "updated" };
localStorage.setItem("dotmind.version", version);
setTimeout(() => look(false), 6000);

window.dotmindPhone = {
  fresh,
  updater: {
    version,
    updates: (hear) => { hearing.add(hear); hear(update); },
    checkUpdate: () => look(true),
    installUpdate: () => {
      if (!found || busy()) return;
      const { size, sha512 } = found;
      say({ now: "fetching", part: 0 });
      // Android closes the app to replace it, so the second copy comes first.
      const go = () => { clearTimeout(late); window.Droid.renew(size, sha512); }, late = setTimeout(() => { keeping.length = 0; go(); }, 30_000);
      keeping.push(go); worker.postMessage({ save: true });
    },
  },
  tint: (color) => window.Droid.tint(color, !light(color)),
  answer: hears,
  /** Another device is at the door. */
  tell: (m) => worker.postMessage(m),
  goBack: () => window.dotmindPhone!.back?.() ?? false,
  came: () => { dispatchEvent(new Event("handed")); },
  handed: () => readHanded(window.Droid.handed?.() ?? "[]"),
  copy: { at: +(localStorage.getItem("dotmind.copied") ?? 0), why: "" },
};

worker.onmessage = ({ data: m }) => {
  if (m.native) {
    const [a, b, c, d, e] = m.args;
    try {
      if (m.what === "about") hears(m.native, true, window.Droid.about());
      else if (m.what === "post") window.Droid.post(m.native, a, b, c);
      else if (m.what === "find") window.Droid.find(m.native, a);
      else if (m.what === "load") window.Droid.load(m.native);
      else if (m.what === "listen") window.Droid.listen(m.native);
      else if (m.what === "part") window.Droid.part(m.native, a, b, c, d);
      else if (m.what === "save") window.Droid.save!(m.native, a);
      else if (m.what === "write") window.Droid.write(m.native, a, b);
      else if (m.what === "keep") window.Droid.keep(m.native, a, b);
      else if (m.what === "drop") window.Droid.drop(m.native, a);
      else if (m.what === "ask") window.Droid.ask(m.native, a, b, c, d, e);
      else if (m.what === "keys") hears(m.native, true, window.Droid.keys());
      else {
        if (m.what === "halt") window.Droid.halt(a);
        else if (m.what === "unlisten") window.Droid.unlisten();
        else if (m.what === "reply") window.Droid.reply(a, b, c);
        else window.Droid.say(a, b);
        hears(m.native, true, "");
      }
    } catch (e) { hears(m.native, false, (e as Error).message); }
  } else if (m.event) {
    // The first sync takes minutes on a phone, and stops when the screen goes dark.
    if (m.event === "main" && window.Droid.stay) { const long = m.data.part !== null; if (long !== lit) window.Droid.stay(lit = long); }
    for (const e of ears) e.hear(m.event, m.data);
  }
  else if (m.broken) { broken = m.broken; for (const w of waiting.values()) w({ error: "stopped" }); waiting.clear(); if (m.how === "stale" && mend()) { if (wish) localStorage.setItem("dotmind.start", wish); } else fallen(m.how); }
  else if (m.slow) note(tr("Still opening your notes. This can take a minute."));
  else if (m.ready) { note(""); localStorage.removeItem("dotmind.start"); }
  else if (m.hurt) { localStorage.setItem("dotmind.start", "look"); if (!m.quiet) mend(); }
  else if ("behind" in m && !("kept" in m)) localStorage.setItem("dotmind.behind", "behind");
  else if ("kept" in m) {
    const c = window.dotmindPhone!.copy;
    if (m.kept) { c.at = Date.now(); c.why = ""; localStorage.setItem("dotmind.copied", String(c.at)); if (!m.behind) localStorage.removeItem("dotmind.behind"); } else c.why = m.why;
    for (const f of keeping.splice(0)) f();
  } else if ("handed" in m) handed?.(m);
  else if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); }
};
worker.onerror = (e) => { broken ||= e.message || tr("The app could not start."); fallen(); };

/** Those who wait for the second copy. */
const keeping: (() => void)[] = [];
let lit = false, handed: ((m: { handed: string; why?: string }) => void) | null = null;
/** Starts over, to read the notes through and open what can be opened. Not again and again, so it says whether it does. */
function mend(): boolean {
  if (Date.now() - +(localStorage.getItem("dotmind.mended") ?? 0) < 60_000) return false;
  localStorage.setItem("dotmind.mended", String(Date.now())); location.reload(); return true;
}
const shown = (f: () => void) => { if (document.body) f(); else addEventListener("DOMContentLoaded", f, { once: true }); };
let line: HTMLElement | null = null;
/** One line at the bottom while opening takes long. */
const note = (text: string) => shown(() => {
  line?.remove(); line = null;
  if (!text) return;
  line = document.createElement("div");
  line.style.cssText = "position:fixed;left:0;right:0;bottom:48px;z-index:98;text-align:center;color:#fff;font:15px/1.5 sans-serif;padding:0 28px"; line.textContent = text; line.role = "status";
  document.body.append(line);
});

/** What helps depends on what happened. */
const HELP: Record<string, string> = {
  held: key("Your notes are still open in another window. They are safe."),
  stale: key("Your notes could not be opened just now. Nothing was changed."),
  copy: key("Your notes could not be read just now. They are still on this phone, and nothing was changed."),
  broken: key("Your notes on this phone are damaged, and the second copy did not open either. If you connected a computer, everything this phone sent is still there."),
  full: key("This phone is full, so your notes can't be opened. Make some room, then try again."),
  "": key("Your notes could not be opened on this phone. Update “Android System WebView” and Chrome in the Play Store, then try again."),
};
function fallen(how = "") {
  shown(() => {
    note("");
    const p = document.createElement("div"), again = () => location.reload();
    p.style.cssText = "position:fixed;inset:0;z-index:99;background:#000;color:#fff;font:17px/1.5 sans-serif;padding:72px 28px;user-select:text;overflow:auto";
    const text = document.createElement("p"), why = document.createElement("p"); text.style.margin = "0 0 28px"; text.textContent = tr(HELP[how] ?? HELP[""]);
    const button = (label: string, main: boolean, run: (b: HTMLButtonElement) => void) => { const b = document.createElement("button"); b.style.cssText = `display:block;width:100%;max-width:320px;height:48px;margin:0 0 12px;border:1px solid #fff;border-radius:0;padding:0 16px;text-align:center;font:600 16px sans-serif;${main ? "background:#fff;color:#000" : "background:#000;color:#fff"}`; b.textContent = label; b.onclick = () => run(b); return b; };
    p.append(text, button(tr("Try again"), true, again));
    if (how === "broken") {
      p.append(button(tr("Keep the damaged file"), false, (b) => { b.disabled = true; handed = (m) => { b.disabled = false; b.textContent = m.handed === "saved" ? tr("Kept") : m.why ?? tr("Keep the damaged file"); }; worker.postMessage({ hand: true }); }));
      let sure = false;
      p.append(button(tr("Start with nothing"), false, (b) => { if (!sure) { sure = true; b.textContent = tr("Tap again to start with nothing"); return; } localStorage.setItem("dotmind.start", "empty"); again(); }));
    }
    why.style.cssText = "margin-top:20px;font-size:13px;color:#aaa;overflow-wrap:anywhere"; why.textContent = broken; if (!HELP[how] || !how) p.append(why);
    document.body.append(p);
  });
}
/** What a phone can take in at once, as in record.ts. */
const MOST = 25_000_000, MOST_PACK = 120_000_000;

const real = window.fetch.bind(window);
window.fetch = async (what: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof what === "string" ? what : what instanceof URL ? what.href : what.url, location.href);
  if (!url.pathname.startsWith("/api/")) return real(what, init);
  const at = url.pathname, id = ++n;
  let body: any = {};
  // Looked at before it is read: a very large file would end the page.
  if (at === "/api/file" && init?.body instanceof Blob && init.body.size > (/\.(mindspeck|dotmind)$/i.test(url.searchParams.get("name") ?? "") ? MOST_PACK : MOST)) return Response.json({ error: tr("{0} is too big for the phone. Bring it in on your computer, and it comes here once the two are connected.", url.searchParams.get("name")) }, { status: 400 });
  if (at === "/api/file" || at === "/api/picture") body = { name: url.searchParams.get("name"), ts: +(url.searchParams.get("ts") ?? Date.now()), pass: decodeURIComponent(new Headers(init?.headers).get("x-pass") ?? ""), bytes: new Uint8Array(await new Response(init?.body).arrayBuffer()) };
  else if (typeof init?.body === "string") body = JSON.parse(init.body);
  else if (url.search) body = Object.fromEntries(url.searchParams);
  if (broken) throw new Error(broken);
  const m = await new Promise<any>((ok) => { waiting.set(id, ok); worker.postMessage({ id, path: `${init?.method ?? "GET"} ${at}`, body }, body.bytes instanceof Uint8Array ? [body.bytes.buffer] : []); lately = Date.now(); });
  return new Response(JSON.stringify(m.error === undefined ? m.data : { error: m.error }), { status: m.error === undefined ? 200 : 400, headers: { "content-type": "application/json" } });
};
class Ear extends EventTarget {
  onerror: (() => void) | null = null; onopen: (() => void) | null = null;
  constructor() { super(); ears.add(this); }
  hear(type: string, data: unknown) { this.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(data) })); }
  close() { ears.delete(this); }
}
(window as any).EventSource = Ear;

document.addEventListener("visibilitychange", () => {
  worker.postMessage(document.hidden ? { save: true } : { tick: true });
  if (document.hidden) { keeping.push(() => { if (document.hidden && localStorage.getItem("dotmind.start") === "look") mend(); }); return; }
  // Back here without the new version, so whoever holds the phone thought better of it.
  if (update.now === "starting") setTimeout(() => { if (update.now === "starting" && !document.hidden) say({ now: "found" }); }, 2500);
  else if (Date.now() - lookedAt > 6 * 3600_000) look(false);
});
let lately = 0, minutes = 0;
// The second copy is made on leaving, and about every ten minutes for whoever writes on and on, in a moment when nothing is asked.
setInterval(() => {
  if (document.hidden) return;
  worker.postMessage({ tick: true });
  if (++minutes >= 10 && Date.now() - lately > 5000) { minutes = 0; worker.postMessage({ save: true }); }
}, 60_000);
setTimeout(() => worker.postMessage({ tick: true }), 1200);
setTimeout(() => { const summary = native(window.Droid.missed?.() ?? ""); if (summary) for (const e of ears) e.hear("change", { by: "You", undone: true, summary }); }, 4000);
export {};
