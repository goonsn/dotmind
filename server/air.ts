/** A computer on the home network: how it listens for your other devices, and how it calls them. */
import { createSocket, type Socket } from "node:dgram";
import { type IncomingMessage, type Server, createServer, request } from "node:http";
import { networkInterfaces } from "node:os";
import { PORT } from "../shared/channel.ts";
import type { Air } from "./host.ts";
import type { Wire } from "./link.ts";

export function air(first = PORT): Air {
  let web: Server | null = null, ear: Socket | null = null;
  return {
    async open(knock, hear) {
      for (let port = first; ; port++) {
        const w = createServer({ requestTimeout: 60_000, headersTimeout: 10_000 }, (q, r) => {
          // A web page can't send this header to another place without asking first, and it gets no answer to that.
          const known = q.method === "POST" && q.headers["x-dotmind"] === "1" && !q.headers.origin;
          knock({ path: q.url ?? "", known, read: (max) => body(q, max), gone: (run) => r.once("close", run) }).then((a) => {
            if (a.json) r.writeHead(a.status, { "content-type": "application/json" }).end(JSON.stringify(a.json));
            else r.writeHead(a.status, { "content-type": "application/octet-stream" }).end(a.bytes);
          }).catch(() => { r.destroy(); });
        });
        w.maxConnections = 40;
        const ok = await new Promise<true | NodeJS.ErrnoException>((done) => { w.once("error", done); w.listen(port, "0.0.0.0", () => done(true)); });
        if (ok === true) {
          w.on("error", () => {});
          web = w;
          // Without this the device can still be reached by typing its address.
          const e = createSocket({ type: "udp4", reuseAddr: true });
          e.on("error", () => { try { e.close(); } catch { /* it was closed already */ } if (ear === e) ear = null; });
          e.on("message", (m, from) => { const said = hear(m.toString("utf8", 0, 300)); if (said) e.send(said, from.port, from.address); });
          e.bind(first, "0.0.0.0");
          ear = e;
          return port;
        }
        if (ok.code !== "EADDRINUSE" || port > first + 4) throw ok;
      }
    },
    close() { web?.closeAllConnections(); web?.close(); try { ear?.close(); } catch { /* it was closed already */ } web = ear = null; },
    addresses: () => networks().map((n) => n.at).slice(0, 3),
  };
}

const home = /^(?:192\.168|10|172\.(?:1[6-9]|2\d|3[01]))\./;
function networks() {
  const all = Object.entries(networkInterfaces()).flatMap(([name, list]) => (list ?? []).filter((n) => n.family === "IPv4" && !n.internal && home.test(n.address)).map((n) => ({ name, at: n.address, mask: n.netmask })));
  const real = all.filter((n) => !/virtual|vethernet|wsl|docker|vmware|vpn|tailscale|hamachi|loopback/i.test(n.name));
  return real.length ? real : all;
}
function body(req: IncomingMessage, max: number): Promise<Buffer> {
  return new Promise((ok, no) => {
    const parts: Buffer[] = []; let n = 0;
    req.on("data", (d: Buffer) => { if ((n += d.length) > max) { no(new Error("Too big.")); req.destroy(); } else parts.push(d); });
    req.on("end", () => ok(Buffer.concat(parts))); req.on("error", no); req.on("close", () => no(new Error("Gone.")));
  });
}

/** Everyone on the same network, one address for each network this computer is on. */
const everyone = () => ["255.255.255.255", ...networks().map(({ at, mask }) => { const m = mask.split(".").map(Number); return at.split(".").map((n, i) => (+n & m[i]) | (~m[i] & 255)).join("."); })];

export const wire = (port = PORT, to = everyone): Wire => ({
  post: (url, bytes, wait) => new Promise((ok, no) => {
    const late = setTimeout(() => q.destroy(new Error("No answer.")), 2500);
    const q = request(url, { method: "POST", headers: { "x-dotmind": "1", "content-length": bytes.length }, timeout: wait }, (r) => body(r, 64_000_000).then((b) => ok({ status: r.statusCode ?? 0, bytes: new Uint8Array(b) }), no));
    q.on("socket", (s) => (s.connecting ? s.once("connect", () => clearTimeout(late)) : clearTimeout(late)));
    q.on("timeout", () => q.destroy(new Error("No answer.")));
    q.on("error", (e) => { clearTimeout(late); no(e); });
    q.end(bytes);
  }),
  find: (text) => new Promise((ok) => {
    const s = createSocket("udp4"), got: { from: string; text: string }[] = [];
    const call = () => { for (const a of to()) s.send(text, port, a, () => {}); };
    const done = () => { clearTimeout(end); clearTimeout(again); try { s.close(); } catch { /* it was closed already */ } ok(got); };
    const end = setTimeout(done, 900), again = setTimeout(call, 300);
    s.on("message", (m, f) => { got.push({ from: f.address, text: m.toString("utf8", 0, 300) }); if (text.includes('"find"')) done(); });
    s.on("error", done);
    s.bind(0, () => { try { s.setBroadcast(true); call(); } catch { done(); } });
  }),
});
