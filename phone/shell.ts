/** Starts before the window. What the window asks the server for, it gets from the phone itself. */
interface Droid {
  about(): string; tint(color: string, dark: boolean): void;
  post(id: number, url: string, body: string, wait: number): void; find(id: number, text: string): void;
  load(id: number): void; save(id: number, body: string): void;
  /** Asks where a file should go, and writes it there. */
  write(id: number, name: string, body: string): void;
  /** Lets other devices reach this phone while the app is open. */
  listen(id: number): void; unlisten(): void;
  reply(knock: number, status: number, body: string): void; say(heard: number, text: string): void;
}
interface Phone { tint(color: string, ink: string): void; back?: () => boolean; answer(id: number, ok: boolean, value: string): void; tell(m: object): void; goBack(): boolean }
declare global { interface Window { Droid: Droid; dotmindPhone?: Phone } }

const worker = new Worker("/worker.js", { type: "module" }), waiting = new Map<number, (m: any) => void>(), ears = new Set<Ear>();
let n = 0, broken = "";

const hears = (id: number, ok: boolean, value: string) => worker.postMessage(ok ? { native: id, value } : { native: id, error: value });
const light = (c: string) => { const [r, g, b] = c.match(/[0-9a-f]{2}/gi)?.map((x) => parseInt(x, 16)) ?? [0, 0, 0]; return r * 0.3 + g * 0.6 + b * 0.1 > 140; };
window.dotmindPhone = {
  tint: (color) => window.Droid.tint(color, !light(color)),
  answer: hears,
  /** Another device is at the door. */
  tell: (m) => worker.postMessage(m),
  goBack: () => window.dotmindPhone!.back?.() ?? false,
};

worker.onmessage = ({ data: m }) => {
  if (m.native) {
    const [a, b, c] = m.args;
    try {
      if (m.what === "about") hears(m.native, true, window.Droid.about());
      else if (m.what === "post") window.Droid.post(m.native, a, b, c);
      else if (m.what === "find") window.Droid.find(m.native, a);
      else if (m.what === "load") window.Droid.load(m.native);
      else if (m.what === "listen") window.Droid.listen(m.native);
      else if (m.what === "save") window.Droid.save(m.native, a);
      else if (m.what === "write") window.Droid.write(m.native, a, b);
      else {
        if (m.what === "unlisten") window.Droid.unlisten();
        else if (m.what === "reply") window.Droid.reply(a, b, c);
        else window.Droid.say(a, b);
        hears(m.native, true, "");
      }
    } catch (e) { hears(m.native, false, (e as Error).message); }
  } else if (m.event) for (const e of ears) e.hear(m.event, m.data);
  else if (m.broken) { broken = m.broken; for (const w of waiting.values()) w({ error: "stopped" }); waiting.clear(); fallen(); }
  else if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); }
};
worker.onerror = (e) => { broken ||= e.message || "The app could not start."; fallen(); };

/** Very old phones lack what the record needs. Better to say so than to show nothing. */
function fallen() {
  const show = () => {
    const p = document.createElement("div");
    p.style.cssText = "position:fixed;inset:0;z-index:99;background:#000;color:#fff;font:16px/1.5 sans-serif;padding:64px 28px;user-select:text";
    p.textContent = "Dotmind could not open your notes on this phone. Update “Android System WebView” and Chrome in the Play Store, then open Dotmind again.";
    const why = document.createElement("p");
    why.style.cssText = "margin-top:24px;font-size:13px;opacity:.6"; why.textContent = broken; p.append(why);
    document.body.append(p);
  };
  if (document.body) show(); else addEventListener("DOMContentLoaded", show, { once: true });
}

const real = window.fetch.bind(window);
window.fetch = async (what: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof what === "string" ? what : what instanceof URL ? what.href : what.url, location.href);
  if (!url.pathname.startsWith("/api/")) return real(what, init);
  const at = url.pathname, id = ++n;
  let body: any = {};
  if (at === "/api/file") body = { name: url.searchParams.get("name"), ts: +(url.searchParams.get("ts") ?? Date.now()), pass: decodeURIComponent(new Headers(init?.headers).get("x-pass") ?? ""), bytes: new Uint8Array(await new Response(init?.body).arrayBuffer()) };
  else if (typeof init?.body === "string") body = JSON.parse(init.body);
  else if (url.search) body = Object.fromEntries(url.searchParams);
  if (broken) throw new Error(broken);
  const m = await new Promise<any>((ok) => { waiting.set(id, ok); worker.postMessage({ id, path: `${init?.method ?? "GET"} ${at}`, body }); });
  return new Response(JSON.stringify(m.error === undefined ? m.data : { error: m.error }), { status: m.error === undefined ? 200 : 400, headers: { "content-type": "application/json" } });
};
class Ear extends EventTarget {
  onerror: (() => void) | null = null; onopen: (() => void) | null = null;
  constructor() { super(); ears.add(this); }
  hear(type: string, data: unknown) { this.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(data) })); }
  close() { ears.delete(this); }
}
(window as any).EventSource = Ear;

document.addEventListener("visibilitychange", () => worker.postMessage(document.hidden ? { save: true } : { tick: true }));
setInterval(() => { if (!document.hidden) worker.postMessage({ tick: true }); }, 60_000);
setTimeout(() => worker.postMessage({ tick: true }), 1200);
export {};
