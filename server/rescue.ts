/** The one page there is when the record can't be opened. It offers the copies. */
import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import { rmSync } from "node:fs";
import { type Copies, type Trouble } from "./backup.ts";
import { PIPE } from "./pipe.ts";

const SAY: Record<Exclude<Trouble, "">, [string, string]> = {
  damaged: ["Your notes could not be opened", "The file they are in is damaged. Nothing was deleted, and the damaged file is kept."],
  gone: ["Your notes are not in their place", "The file they were in is empty or gone. Nothing here was deleted by Mindspeck."],
  busy: ["Your notes are in use", "Another program has the file with your notes open right now. Close it, or wait a moment, and try again."],
};
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Mindspeck</title><style>
*{box-sizing:border-box}body{margin:0;background:#000;color:#fff;font:15px/1.55 "Inter","Segoe UI",system-ui,sans-serif;display:grid;place-items:center;min-height:100vh}
main{width:min(560px,calc(100vw - 48px));padding:48px 0}h1{font-size:28px;line-height:1.2;font-weight:600;margin:0 0 12px}p{margin:0 0 12px;color:#c8c8c8}
ul{list-style:none;margin:28px 0;padding:0;border-top:1px solid #fff}li{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px 0;border-bottom:1px solid #444}li b{display:block;font-weight:600}li span{color:#c8c8c8}
button{font:inherit;color:#fff;background:#000;border:1px solid #fff;padding:7px 14px;cursor:pointer;white-space:nowrap}button.solid{background:#fff;color:#000}button:disabled{opacity:.5;cursor:default}button:focus-visible{outline:2px solid #ff2a2a;outline-offset:2px}
#err{color:#ff6b6b}.drag{position:fixed;inset:0 0 auto 0;height:31px;-webkit-app-region:drag}
</style></head><body><div class="drag"></div><main></main><script src="/rescue.js"></script></body></html>`;
const SCRIPT = `
const main = document.querySelector("main"), el = (t, text, up) => { const e = document.createElement(t); if (text) e.textContent = text; (up || main).append(e); return e; };
const post = (b) => fetch("/api/rescue", { method: "POST", headers: { "content-type": "application/json", "x-dotmind": "1" }, body: JSON.stringify(b) }).then(async (r) => { if (!r.ok) throw new Error((await r.json()).error); });
const n = (x, one, many) => x.toLocaleString("en") + " " + (x === 1 ? one : many);
const when = (at) => { const d = new Date(at), t = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5); return (days === 0 ? "Today" : days === 1 ? "Yesterday" : d.toLocaleDateString("en", { weekday: "long", day: "numeric", month: "long" })) + ", " + t; };
async function go(b, text) {
  for (const x of document.querySelectorAll("button")) x.disabled = true;
  err.textContent = ""; b.textContent = text;
  return async (what) => {
    try { await post(what); } catch (e) { err.textContent = e.message; for (const x of document.querySelectorAll("button")) x.disabled = false; b.textContent = b.was; return; }
    for (;;) { await new Promise((ok) => setTimeout(ok, 400)); try { const r = await fetch("/api/state"); if (r.ok && (!(await r.json()).rescue || what.again)) return location.reload(); } catch {} }
  };
}
const button = (text, busy, what, up) => { const b = el("button", text, up); b.was = text; b.onclick = async () => (await go(b, busy))(what); return b; };
let err;
fetch("/api/rescue").then((r) => r.json()).then((s) => {
  el("h1", s.title); el("p", s.text);
  if (s.trouble === "busy") { button("Try again", "One moment", { again: true }).className = "solid"; err = el("p"); err.id = "err"; return; }
  el("p", s.copies.length ? "Mindspeck kept copies. Choose the one to go on with." : "There is no copy on this computer.");
  if (s.copies.length) { const ul = el("ul"); s.copies.forEach((c, i) => { const li = el("li", "", ul), d = el("div", "", li); el("b", when(c.at), d); el("span", n(c.entries, "entry", "entries") + ", " + n(c.notes, "note", "notes"), d); button("Use this copy", "One moment", { file: c.file }, li).className = i ? "" : "solid"; }); }
  if (s.devices) el("p", "What is on your other devices comes back when they sync.");
  const b = el("button", "Start with nothing"); b.was = "Start with nothing";
  b.onclick = () => { b.remove(); el("p", "Start with an empty record? The old file stays in your Mindspeck folder."); button("Yes, start with nothing", "One moment", { empty: true }); main.append(err); };
  err = el("p"); err.id = "err"; err.setAttribute("role", "alert");
});`;

/** Waits until the record can be opened. The window finds this page where it looks for the app. */
export async function rescue(copies: Copies, port: number, devices: () => boolean): Promise<void> {
  let trouble = copies.check();
  if (!trouble) return;
  await new Promise<void>((ok) => {
    const answer = async (req: IncomingMessage, res: ServerResponse) => {
      const json = (code: number, d: unknown) => res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(d));
      try {
        const own = /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/, from = req.headers.origin, at = (req.url ?? "").split("?")[0];
        if (!own.test(req.headers.host ?? "") || (from && !own.test(from.replace(/^https?:\/\//, "")))) return void res.writeHead(403).end();
        if (at === "/" && req.method === "GET") return void res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(PAGE);
        if (at === "/rescue.js") return void res.writeHead(200, { "content-type": "text/javascript", "cache-control": "no-store" }).end(SCRIPT);
        if (at === "/api/state") return void json(200, { rescue: true });
        const say = SAY[trouble as keyof typeof SAY];
        if (at === "/api/rescue" && req.method === "GET") return void json(200, { trouble, title: say[0], text: say[1], copies: copies.list(), devices: devices() });
        if (at !== "/api/rescue" || req.method !== "POST") return void json(503, { error: `${say[0]}. Open Mindspeck to see what to do.` });
        if (!req.headers["x-dotmind"]) return void json(403, { error: "Missing header." });
        let text = "";
        for await (const d of req) if ((text += d).length > 1000) return void json(400, { error: "Too long." });
        const a = JSON.parse(text);
        if (a.again) { trouble = copies.check(); if (trouble) return void json(400, { error: "They are still in use." }); }
        else if (trouble === "busy") return void json(400, { error: "They are still in use." });
        else if (a.empty === true) copies.use("");
        else if (copies.list().some((c) => c.file === a.file)) copies.use(a.file);
        else return void json(400, { error: "That copy is not there any more." });
        res.once("close", () => { for (const s of open) { s.close(); s.closeAllConnections(); } setTimeout(ok, 100); });
        json(200, {});
      } catch (e) { json(400, { error: /malformed|not a database/i.test((e as Error).message) ? "That copy is damaged too. Try an earlier one." : (e as Error).message }); }
    };
    const open = [createServer(answer), ...(port ? [createServer(answer)] : [])];
    for (const s of open) s.on("error", (e: NodeJS.ErrnoException) => { console.error(e.message); process.exit(1); });
    if (process.platform !== "win32") rmSync(PIPE, { force: true });
    open[0].listen(PIPE);
    open[1]?.listen(port, "127.0.0.1");
  });
}
