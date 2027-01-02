/** The phone's own keys. Android locks them away and puts them into requests: this side only says which one to use, and never gets one back. */
import { type Service, isService } from "../shared/keyed.ts";
import { type Carrier, type Reply, Unsent } from "../server/keyed.ts";

/** What comes in while an answer is on its way: first how the service took it, then its words. */
export type Flow = { status: number; wait: number } | { text: string };
type Phone = (what: string, ...args: unknown[]) => Promise<string>;

export function locker(phone: Phone): { carrier: Carrier; flows(id: number, m: Flow): void } {
  const open = new Map<number, (m: Flow) => void>(), kept = new Set<Service>();
  let n = 0;
  const carrier: Carrier = {
    async has() { const list = (await phone("keys")).split(" ").filter(isService); for (const s of list) kept.add(s); return list; },
    async put(s, key) { const is = (await phone("keep", s, key)) === "kept"; if (is) kept.add(s); else kept.delete(s); return is; },
    kept: (s) => kept.has(s),
    async drop(s) { kept.delete(s); await phone("drop", s); },
    send: (s, path, body, signal, key) => new Promise<Reply>((ok, no) => {
      const id = ++n, parts: string[] = [];
      let wake = () => {}, over: Error | true | null = null, begun = false;
      const end = (how: Error | true) => {
        if (over) return;
        over = how; open.delete(id); signal.removeEventListener("abort", halt);
        if (!begun) no(how === true ? new Error("The connection broke.") : how);
        wake();
      };
      const halt = () => { void phone("halt", id).catch(() => {}); end(new Error("Stopped.")); };
      open.set(id, (m) => {
        if ("text" in m) { parts.push(m.text); return wake(); }
        begun = true;
        ok({ status: m.status, wait: m.wait, text: (async function* () {
          for (;;) {
            if (parts.length) yield parts.splice(0).join("");
            else if (over === true) return;
            else if (over) throw over;
            else await new Promise<void>((r) => { wake = r; });
          }
        })() });
      });
      if (signal.aborted) return end(new Unsent("Stopped."));
      signal.addEventListener("abort", halt);
      phone("ask", id, s, path, body ?? "", key ?? "").then(() => end(true), (e: Error) => end(e.message === "unsent" ? new Unsent("The service can't be reached.") : new Error("The connection broke.")));
    }),
  };
  return { carrier, flows: (id, m) => open.get(id)?.(m) };
}
