/** Hands what the window asks for to the record over the private pipe, and waits while the record is still starting. */
import { type IncomingMessage, request } from "node:http";
import { Readable } from "node:stream";
import { LOGO_DOTS } from "../web/src/logo.ts";
import { lang, tr } from "../shared/lang.ts";

const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

export interface Colors { color: string; symbols: string }
/** What the window shows until the record answers. It asks for the real page by itself, and stays in sight until that is there. The words come in softly after a moment, so a quick start shows no flash of them. */
const starting = ({ color, symbols }: Colors, again: boolean) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0"><title>Mindspeck</title>
<style>body{margin:0;height:100vh;display:grid;place-content:center;justify-items:center;gap:10px;background:${color};color:${symbols};font:13.5px "Segoe UI",system-ui,sans-serif}
i{position:fixed;inset:0 0 auto;height:32px;-webkit-app-region:drag}p{margin:0}${again ? "" : "@keyframes in{from{opacity:0}}svg,p{animation:in .5s .4s both}"}</style></head>
<body><i></i><svg width="128" height="128" viewBox="0 0 64 64"><path d="${LOGO_DOTS}" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><p>${tr("Mindspeck is starting")}</p></body></html>`;

/** `soon` is how long an empty window is fine, `most` how long one question waits before it is told no. `spoke` hears which language the window is given. */
export function relayTo(pipe: string, colors: () => Colors, { soon = 900, most = 15_000, again = 150, spoke = (_lang: string) => {} } = {}) {
  let shown = false, files = 0;
  const relay = (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    if (url.host !== "app") return Promise.resolve(new Response(null, { status: 404 }));
    const headers: Record<string, string> = { host: "localhost" };
    for (const name of ["content-type", "x-dotmind", "x-from", "x-pass", "accept"]) { const v = req.headers.get(name); if (v) headers[name] = v; }
    const live = url.pathname === "/api/events", page = url.pathname === "/", until = Date.now() + (page && !shown ? soon : most);
    return new Promise((ok) => {
      let out: ReturnType<typeof request>, timer: ReturnType<typeof setTimeout>;
      const answer = (res: IncomingMessage) => {
        const h = new Headers();
        for (const [k, v] of Object.entries(res.headers)) if (typeof v === "string" && !/^(?:connection|keep-alive|transfer-encoding)$/.test(k)) h.set(k, v);
        if (h.get("content-type")?.startsWith("text/html")) h.set("content-security-policy", CSP);
        if (page) shown = false;
        if (url.pathname === "/words.js") spoke(h.get("x-lang") ?? "");
        ok(new Response(Readable.toWeb(res) as any, { status: res.statusCode ?? 500, headers: h }));
      };
      const failed = (e: NodeJS.ErrnoException) => {
        // What came with a body can't be sent twice.
        const waits = !req.body && !req.signal.aborted && ["ENOENT", "ECONNREFUSED"].includes(e.code ?? "");
        if (waits && (live || Date.now() < until)) timer = setTimeout(go, again);
        else if (waits && page) { ok(new Response(starting(colors(), shown), { headers: { "content-type": "text/html", "cache-control": "no-store", "content-security-policy": CSP } })); shown = true; }
        else ok(Response.json({ error: tr("Mindspeck is still starting.") }, { status: 503 }));
      };
      const go = () => {
        out = request({ socketPath: pipe, path: url.pathname + url.search, method: req.method, headers }, answer).on("error", failed);
        if (req.body) Readable.fromWeb(req.body as any).on("error", () => out.destroy()).pipe(out); else out.end();
      };
      req.signal.addEventListener("abort", () => { clearTimeout(timer); out.destroy(); ok(Response.json({ error: tr("Stopped.") }, { status: 503 })); });
      go();
    });
  };
  return {
    /** Files on their way into the record right now. */
    bringing: () => files > 0,
    async handle(req: Request) {
      const file = +(req.method === "POST" && ["/api/file", "/api/export"].includes(new URL(req.url).pathname));
      files += file;
      try { return await relay(req); } finally { files -= file; }
    },
  };
}
