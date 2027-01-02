import assert from "node:assert/strict";
import { createSocket } from "node:dgram";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zipSync } from "fflate";
import { after, test } from "node:test";
import { air } from "../server/air.ts";
import { type Wire, greet, nearby } from "../server/link.ts";
import { record } from "../phone/record.ts";
import { Copies } from "../server/backup.ts";
import { core } from "../server/core.ts";
import { endKey, looseEnds, setEnd } from "../server/ends.ts";
import { halfImports, imports, lastImports, takeFile, takeOut, takeSlowly } from "../server/importers.ts";
import { type Answer, type Knock, Host } from "../server/host.ts";
import { type Ask, type Mind, apply, nexts, think } from "../server/next.ts";
import { takeRows } from "../server/rows.ts";
import type { Shelf } from "../server/replica.ts";
import { Store } from "../server/store.ts";
import { marksOf, swings } from "../server/swings.ts";
import { keysOf, lock, pairUp, unlock } from "../shared/channel.ts";
import { LOCAL, isLocal, rename } from "../shared/ids.ts";

const homes: string[] = [], open: Host[] = [], stores: Store[] = [];
after(() => { for (const p of open) p.close(); for (const s of stores) s.close(); for (const h of homes) rmSync(h, { recursive: true, force: true }); });
// Below 49152: Windows hands out the ports above that to any program that asks.
let port = 30000 + Math.floor(Math.random() * 1600) * 10;

/** Keys that stay in the test. */
const keys = () => { let kept = ""; return { load: () => kept, save: (t: string) => { kept = t; } }; };
const silent = { open: async () => 1, close() {}, addresses: () => [] };

/** A PC with a small record, and a phone beside it. Nothing leaves this computer. */
function pair(mind?: Mind, lends: object = {}) {
  const home = mkdtempSync(join(tmpdir(), "dotmind-phone-")), pc = new Store(join(home, "record.db")), at = (port += 10);
  homes.push(home); stores.push(pc);
  const said: string[] = [], held = keys();
  const phones = new Host({
    mine: pc, air: air(at), name: "PC", keys: held, changed: () => {}, state: () => {}, stop: () => {}, forget: () => {},
    about: async () => ({ name: "PC", engine: "claude", claudeModel: "haiku", claude: { in: true, plan: "", known: true }, found: { claude: true, ollama: [] }, ...lends }),
    chat: async (text, engine, seat, tell) => {
      said.push(`${engine}: ${text}`);
      seat.perform("write_note", { title: "From the PC", lines: [{ text: "Made by the assistant" }] }, "Claude");
      tell("chat", { id: 1, text: "Done." }); tell("chat", { id: 1, done: true });
    },
    ...(mind && { think: (a: Ask, found: (key: string) => void, steps: any) => ({ done: think(pc, a, mind, (c) => apply(pc, c), found, steps), stop: () => {} }) }),
  });
  open.push(phones);
  const wire: Wire & { off: boolean; calls: { url: string; bytes: Uint8Array }[]; lose: number } = {
    off: false, calls: [], lose: 0,
    async post(url, bytes) {
      if (wire.off) throw new Error("off");
      wire.calls.push({ url, bytes });
      const r = await fetch(url, { method: "POST", headers: { "x-dotmind": "1" }, body: bytes }), out = new Uint8Array(await r.arrayBuffer());
      // The PC heard it, but the answer got lost on the way back.
      if (wire.lose > 0) { wire.lose--; throw new Error("lost"); }
      return { status: r.status, bytes: out };
    },
    find: async (text) => wire.off ? [] : new Promise((ok) => {
      const s = createSocket("udp4"), got: { from: string; text: string }[] = [], end = () => { clearTimeout(late); clearInterval(again); s.close(); ok(got); };
      // A busy computer may need longer than usual to answer.
      const late = setTimeout(end, 2000);
      s.on("message", (m, f) => { got.push({ from: f.address, text: m.toString() }); if (got.length === 1) setTimeout(end, 50); });
      const call = () => s.send(text, at, "127.0.0.1"), again = setInterval(call, 200);
      call();
    }),
  };
  const mine = new Store(":memory:"), events: { type: string; data: any }[] = [];
  /** The computer starts again with another file and the same keys. */
  const swap = (to: Store) => {
    stores.push(to); phones.close();
    const next = new Host({ mine: to, air: air(at), name: "PC", keys: held, changed: () => {}, state: () => {}, stop: () => {}, forget: () => {}, about: async () => ({}), chat: async () => {} });
    open.push(next);
    return next.start();
  };
  const phone = record({ store: mine, wire, air: silent, name: "Test phone", id: "ab".repeat(16), send: (type, data) => { events.push({ type, data }); } });
  return { pc, phones, wire, mine, phone, events, said, at, home, swap };
}
async function join2(t: ReturnType<typeof pair>, yes = true) {
  await t.phones.pair(true);
  const [spot] = await t.phone.call("POST /api/main/find", {}) as any[];
  const { number } = await t.phone.call("POST /api/main/meet", { host: spot.host, port: spot.port }) as any;
  assert.equal(number, t.phones.state().number);
  assert.match(number, /^\d{6}$/);
  const done = t.phone.call("POST /api/main/match", { yes: true });
  done.catch(() => {});
  await t.phones.match(yes);
  return done;
}
const entry = (s: Store, text: string, sourceId: string) => s.add({ source: "test", sourceId, speaker: "me", ts: 1000, text });
const rows = (s: Store, table: string) => s.all(`SELECT * FROM ${table} ORDER BY 1`).map((r) => ({ ...r }));
const same = (a: Store, b: Store) => { for (const t of ["folders", "threads", "entries", "versions", "notes", "note_versions", "changes", "rules"]) assert.deepEqual(rows(b, t), rows(a, t), t); };

test("the lock opens only with the right key, for the right phone and in the right direction", async () => {
  const a = await keysOf("11".repeat(32)), b = await keysOf("22".repeat(32)), box = await lock(a.up, "me", { hi: "é" });
  assert.deepEqual(await unlock(a.up, "me", box), { hi: "é" });
  await assert.rejects(unlock(a.down, "me", box));
  await assert.rejects(unlock(b.up, "me", box));
  await assert.rejects(unlock(a.up, "you", box));
  box[20] ^= 1;
  await assert.rejects(unlock(a.up, "me", box));
});

test("numbers are swapped only where they are the phone's own", () => {
  const n = LOCAL + 5, to = (id: number) => (id === n ? 12 : undefined);
  assert.deepEqual(rename({ id: n, on: `e${n}, 9${n}`, k: [1, LOCAL + 6], bytes: `${n}` }, to), { id: 12, on: `e12, 9${n}`, k: [1, LOCAL + 6], bytes: `${n}` });
  assert.deepEqual(pairUp([["notes", n], ["entries", n + 1]], [["notes", 3]]), [[n, 3]]);
  assert.equal(nearby("192.168.1.20"), true);
  for (const h of ["8.8.8.8", "192.168.1.999", "example.com", "172.32.0.1", "192.168.1.2/x"]) assert.equal(nearby(h), false, h);
});

test("a phone meets the PC and gets the whole record", async () => {
  const t = pair();
  for (let i = 0; i < 300; i++) entry(t.pc, `Message ${i} about sailing`, `m${i}`);
  await join2(t);
  assert.equal(rows(t.mine, "entries").length, 300);
  same(t.pc, t.mine);
  assert.equal(t.mine.all("SELECT rowid FROM entries_fts WHERE entries_fts MATCH 'sailing'").length, 300);
  // Nothing readable crossed the air after the two had met.
  for (const c of t.wire.calls.filter((c) => c.url.includes("/box/"))) assert.ok(!Buffer.from(c.bytes).includes("Message"));
  // The secret is not in the record, which can be backed up and shared.
  assert.ok(!JSON.stringify(rows(t.pc, "settings")).includes("secret"));
});

test("nothing is connected when the numbers differ, or when the PC isn't connecting a phone", async () => {
  const t = pair();
  await assert.rejects(join2(t, false) as Promise<unknown>, /different/);
  assert.equal(t.phones.state().devices.length, 0);
  await t.phones.pair(false);
  await assert.rejects(greet(t.wire, "127.0.0.1", t.at, "ab".repeat(16), "x"));
});

test("what is written away from home reaches the PC with the right numbers", async () => {
  const t = pair();
  entry(t.pc, "Already here", "a");
  await join2(t);
  t.wire.off = true;
  await t.phone.call("POST /api/act", { name: "make_folder", args: { name: "Garden" }, view: { screen: "brain" } });
  await t.phone.call("POST /api/note", { title: "Seeds", lines: [{ text: "Tomatoes" }] });
  const local = rows(t.mine, "notes")[0].id;
  assert.ok(isLocal(local));
  await t.phone.call("POST /api/note", { id: local, title: "Seeds", lines: [{ text: "Tomatoes" }, { text: "Beans" }] });
  await assert.rejects(t.phone.call("POST /api/main/sync", {}) as Promise<unknown>);
  assert.equal((t.phone.call("GET /api/devices", {}), t.phone.copy.waiting()), 3);
  // In the meantime the PC gets a note too.
  entry(t.pc, "While you were out", "b");
  t.wire.off = false;
  await t.phone.call("POST /api/main/sync", {});
  assert.equal(t.phone.copy.waiting(), 0);
  const notes = rows(t.pc, "notes");
  assert.equal(notes.length, 1);
  assert.ok(!isLocal(notes[0].id));
  assert.match(notes[0].lines, /Beans/);
  assert.equal(t.phone.copy.now(local), notes[0].id);
  same(t.pc, t.mine);
});

test("a change whose answer got lost is not made twice", async () => {
  const t = pair();
  await join2(t);
  await t.phone.call("POST /api/note", { title: "Once", lines: [{ text: "Only once" }] });
  t.wire.lose = 2;
  await assert.rejects(t.phone.sync(true));
  t.wire.lose = 0;
  await t.phone.sync(true);
  assert.equal(rows(t.pc, "notes").length, 1);
  same(t.pc, t.mine);
});

test("undo on the phone takes back that change, not a newer one from the PC", async () => {
  const t = pair();
  await join2(t);
  await t.phone.call("POST /api/note", { title: "Mine", lines: [{ text: "x" }] });
  await t.phone.sync(true);
  const id = rows(t.mine, "changes").at(-1)!.id;
  t.pc.tx(() => {});
  t.phones.state();
  const before = rows(t.pc, "changes").length;
  t.wire.off = true;
  await t.phone.call("POST /api/undo", {});
  assert.equal(rows(t.mine, "changes").find((c) => c.id === id)!.undone, 1);
  t.wire.off = false;
  await t.phone.sync(true);
  assert.ok(rows(t.pc, "changes").length >= before);
  assert.equal(rows(t.pc, "changes").find((c) => c.id === id)!.undone, 1);
  same(t.pc, t.mine);
});

test("loose ends finished, put off and refused away from home reach the PC", async () => {
  const t = pair(), said = (text: string, sourceId: string) => t.pc.add({ source: "written", sourceId, speaker: "me", ts: Date.now() - 86_400_000, text })!.id;
  const a = said("- [ ] Mend the net", "a"), b = said("- [ ] Dry the sails", "b"), c = said("Remember to order rope before the spring", "c");
  await join2(t);
  const ends = () => t.phone.call("GET /api/ends", {}) as any, act = (args: object) => t.phone.call("POST /api/act", { name: "loose_end", args });
  assert.deepEqual([(await ends()).open.length, (await ends()).found.length], [2, 1]);
  t.wire.off = true;
  await act({ id: `e${a}`, state: "done", line: "Mend the net" });
  await act({ id: `e${b}`, state: "later", line: "Dry the sails" });
  await act({ id: `e${c}`, state: "no" });
  await t.phone.call("POST /api/note", { title: "Boat", lines: [{ text: "- [ ] Paint the hull" }] });
  const local = rows(t.mine, "notes")[0].id;
  await act({ id: `n${local}`, state: "later", line: "Paint the hull" });
  assert.deepEqual([(await ends()).open, (await ends()).found], [[], []]);
  t.wire.off = false;
  await t.phone.sync(true);
  assert.equal(t.pc.entry(a)!.text, "- [x] Mend the net");
  for (const s of [t.pc, t.mine]) assert.deepEqual([looseEnds(s).open, looseEnds(s).found], [[], []]);
  assert.deepEqual(Object.keys(JSON.parse(t.pc.setting("ends")!).later).sort(), [endKey({ id: b, line: "Dry the sails" }), endKey({ note: rows(t.pc, "notes")[0].id, line: "Paint the hull" })].sort());
  same(t.pc, t.mine);
});

test("what is taken off the PC's record goes from the phone too, and leaves nothing to find", async () => {
  const t = pair();
  for (let i = 0; i < 5; i++) entry(t.pc, `Secretword ${i}`, `s${i}`);
  await join2(t);
  t.pc.erase(3);
  assert.equal(t.phones.state().devices.length, 1);
  await t.phone.sync(true);
  assert.ok(!JSON.stringify(["entries", "versions", "changes"].map((x) => rows(t.mine, x))).includes("Secretword 2"));
  assert.equal(t.mine.all("SELECT rowid FROM entries_fts WHERE entries_fts MATCH 'secretword'").length, 4);
});

test("a message that was recorded and sent again is turned away", async () => {
  const t = pair();
  await join2(t);
  await t.phone.call("POST /api/note", { title: "One", lines: [{ text: "x" }] });
  await t.phone.sync(true);
  const n = rows(t.pc, "changes").length;
  for (const c of t.wire.calls.filter((c) => c.url.includes("/box/"))) await fetch(c.url, { method: "POST", headers: { "x-dotmind": "1" }, body: c.bytes as any });
  assert.equal(rows(t.pc, "changes").length, n);
  // A web page can't knock either.
  const url = t.wire.calls.at(-1)!.url;
  assert.equal((await fetch(url, { method: "POST", headers: { origin: "https://example.com", "x-dotmind": "1" }, body: "x" })).status, 404);
  assert.equal((await fetch(url, { method: "POST", body: "x" })).status, 404);
  assert.equal((await fetch(url, { method: "POST", headers: { "x-dotmind": "1" }, body: "x" })).status, 403);
});

test("the assistant answers through the PC, and its note is on the phone when it is done", async () => {
  const t = pair();
  await join2(t);
  t.events.length = 0;
  await t.phone.call("POST /api/chat", { text: "write it down", engine: "claude" });
  for (let i = 0; i < 100 && !t.events.some((e) => e.type === "chat" && e.data.done); i++) await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(t.said, ["claude: write it down"]);
  assert.ok(t.events.some((e) => e.type === "chat" && e.data.text === "Done."));
  assert.equal(rows(t.mine, "notes")[0].title, "From the PC");
  same(t.pc, t.mine);
});

test("Stop counts while the phone still catches up, and nothing is asked any more", async () => {
  const t = pair(), post = t.wire.post;
  await join2(t);
  t.events.length = 0;
  let stopped: unknown;
  t.wire.post = (...a) => { stopped ??= t.phone.call("POST /api/chat/stop", {}); return post.apply(t.wire, a); };
  await t.phone.call("POST /api/chat", { text: "write it down", engine: "claude" });
  for (let i = 0; i < 100 && !t.events.some((e) => e.type === "chat" && e.data.done); i++) await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(t.said, []);
  assert.deepEqual(t.events.filter((e) => e.type === "chat").map((e) => e.data.error).filter(Boolean), ["Stopped."]);
  // The next question is heard as always.
  t.wire.post = post; t.events.length = 0;
  await t.phone.call("POST /api/chat", { text: "write it down", engine: "claude" });
  for (let i = 0; i < 100 && !t.events.some((e) => e.type === "chat" && e.data.done); i++) await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(t.said, ["claude: write it down"]);
});

test("away from home, plain commands still answer and Claude says why it can't", async () => {
  const t = pair();
  entry(t.pc, "The boat needs paint", "b");
  await join2(t);
  t.wire.off = true;
  t.events.length = 0;
  await t.phone.call("POST /api/chat", { text: "tell me a long story about whatever you like", engine: "claude" });
  for (let i = 0; i < 100 && !t.events.some((e) => e.type === "chat"); i++) await new Promise((r) => setTimeout(r, 50));
  assert.match(JSON.stringify(t.events.filter((e) => e.type === "chat")), /can't be reached/);
});

test("a phone that is disconnected on the PC is told so and keeps its notes", async () => {
  const t = pair();
  entry(t.pc, "Keep me", "k");
  await join2(t);
  await t.phones.pair(true);
  t.phones.drop("ab".repeat(16));
  await assert.rejects(t.phone.sync(true), /no longer knows/);
  assert.equal(rows(t.mine, "entries").length, 1);
});

// ---- laptop, and phone to phone ----

type End = ReturnType<typeof device>;
/** Any device: it can hold the main copy or follow another. The air between them is a function call. */
const town = new Map<string, { knock(k: Knock): Promise<Answer>; hear(t: string): string }>();
let houses = 0;
function device(name: string, shelf?: Shelf) {
  const at = `10.0.0.${++houses}`, store = new Store(":memory:"), events: { type: string; data: any }[] = [], w = { off: false };
  const wire: Wire = {
    async post(url, bytes) {
      const u = new URL(url), there = town.get(u.hostname);
      if (w.off || !there) throw new Error("off");
      const a = await there.knock({ path: u.pathname, known: true, read: async () => bytes, gone: () => {} });
      return { status: a.status, bytes: new Uint8Array(a.json ? Buffer.from(JSON.stringify(a.json)) : a.bytes ?? []) };
    },
    find: async (text) => (w.off ? [] : [...town].map(([from, d]) => ({ from, text: d.hear(text) })).filter((x) => x.text)),
  };
  const air = { open: async (knock: any, hear: any) => { town.set(at, { knock, hear }); return 47475; }, close: () => { town.delete(at); }, addresses: () => [at] };
  const r = record({ store, wire, air, name, shelf, id: String(houses).padStart(32, "0"), send: (type, data) => { events.push({ type, data }); } });
  return { ...r, store, events, at, w, name };
}
async function connect(main: End, other: End) {
  await main.call("POST /api/devices/pair", { on: true });
  const spot = (await other.call("POST /api/main/find", {}) as any[]).find((x) => x.host === main.at);
  const { number } = await other.call("POST /api/main/meet", { host: spot.host, port: spot.port }) as any;
  assert.equal(number, main.host.state().number);
  const done = other.call("POST /api/main/match", { yes: true });
  await main.call("POST /api/devices/match", { yes: true });
  // The window closes as soon as somebody pressed yes, before the other device has heard it.
  await main.call("POST /api/devices/pair", { on: false });
  await done;
}
const visible = (s: Store) => s.all("SELECT text FROM entries WHERE private = 0 AND text <> '' ORDER BY text").map((r) => r.text);

test("a laptop with notes of its own joins, and both end up with everything once", async () => {
  const pc = device("Desk"), lap = device("Laptop"), a = pc.store, b = lap.store;
  const boatA = a.makeFolder("Boat"), boatB = (b.makeFolder("Kitchen"), b.makeFolder("boat")), tA = a.thread("claude", "t1", "Shared"), tB = b.thread("claude", "t1", "Shared");
  a.add({ source: "claude", sourceId: "x1", threadId: tA, speaker: "me", ts: 1, text: "Shared message", folderId: boatA });
  b.add({ source: "codex", sourceId: "z", speaker: "me", ts: 0, text: "Shifts every number by one" });
  b.add({ source: "claude", sourceId: "x1", threadId: tB, speaker: "me", ts: 1, text: "Shared message", folderId: boatB });
  const own = b.add({ source: "claude", sourceId: "x2", threadId: tB, speaker: "ai", ts: 2, text: "Only on the laptop", folderId: boatB })!.id;
  b.editEntry(own, "Only on the laptop, reworded", "You");
  const secret = b.add({ source: "written", speaker: "me", ts: 3, text: "A private thing" })!.id;
  b.setPrivate(secret, true);
  a.saveNote({ title: "Plan", lines: [{ text: "Desk version", cites: [1], by: "You" }], by: "You" });
  b.saveNote({ title: "Plan", lines: [{ text: "Laptop version", cites: [own], by: "You" }], folderId: boatB, by: "You" });
  b.addRule("folder", String(b.makeFolder("Kitchen")));
  await connect(pc, lap);
  same(a, b);
  assert.deepEqual(visible(a), ["Only on the laptop, reworded", "Shared message", "Shifts every number by one"]);
  assert.equal(a.all("SELECT 1 FROM entries WHERE text = 'A private thing' AND private = 1").length, 1);
  assert.deepEqual(a.folders().map((f) => f.name).sort(), ["Boat", "Kitchen"]);
  const notes = a.notes().map((n) => n.title).sort();
  assert.deepEqual(notes, ["Plan", "Plan (Laptop)"]);
  const cite = a.note(a.findNote("Plan (Laptop)")!)!.lines[0].cites[0];
  assert.equal(a.entry(cite)!.text, "Only on the laptop, reworded");
  assert.equal(a.history(cite).length, 2);
  assert.equal(a.rules()[0].value, String(a.findFolder("Kitchen")!.id));
  assert.ok(a.verify().ok && b.verify().ok);
  assert.ok(!rows(a, "entries").some((r) => isLocal(r.id)));
});

test("chats that come in on the laptop by themselves reach the main copy, and so does what is done to them", async () => {
  const pc = device("Desk"), lap = device("Laptop"), b = lap.store;
  await connect(pc, lap);
  const t = b.thread("claude-code", "s1", "Fixing it"), f = b.makeFolder("Mindspeck", "Mindspeck");
  b.fileThread(t, f, true);
  b.add({ source: "claude-code", sourceId: "p1", threadId: t, speaker: "me", ts: 5, text: "Please fix it", folderId: f });
  await lap.sync(true);
  same(pc.store, b);
  assert.deepEqual(visible(pc.store), ["Please fix it"]);
  // More comes in, and it is sorted in one change that can be taken back on the main copy.
  const now = b.get("SELECT id FROM threads")!.id;
  b.add({ source: "claude-code", sourceId: "p2", threadId: now, speaker: "ai", ts: 6, text: "Fixed", folderId: b.threadRow(now)!.folder_id });
  b.change("Claude", "Sorted one chat", () => b.fileThread(now, b.makeFolder("Repairs", "Claude")));
  await lap.sync(true);
  same(pc.store, b);
  assert.equal(pc.store.entries([1, 2]).every((e) => pc.store.folders().find((x) => x.id === e.folderId)!.name === "Repairs"), true);
  pc.store.undoLast();
  assert.equal(pc.store.entries([1, 2]).every((e) => pc.store.folders().find((x) => x.id === e.folderId)!.name === "Mindspeck"), true);
  assert.equal(visible(pc.store).length, 2);
});

test("a file brought in on the laptop is on the main copy's list, and can be taken out from both", async () => {
  const pc = device("Desk"), lap = device("Laptop"), say = (t: string) => new TextEncoder().encode(t), list = (d: End) => lastImports(d.store).map((i) => [i.name, i.n, i.out]);
  takeFile(lap.store, "early.md", say("From before they met"));
  await connect(pc, lap);
  takeFile(pc.store, "own.md", say("Only here"));
  // An import is known by its time, so the two must not fall into the same millisecond.
  await new Promise((ok) => setTimeout(ok, 5));
  const came = await takeSlowly(lap.store, "laptop.zip", zipSync({ "Boat/Hull.md": say("Two coats"), "Garden/Leeks.md": say("Sow in March") }), 1.7e12);
  assert.equal(came.kept, 2);
  lap.copy.brought(imports(lap.store).slice(-1));
  await lap.sync(true);
  same(pc.store, lap.store);
  assert.deepEqual(list(pc).map((x) => x[0]).sort(), ["early.md", "laptop.zip", "own.md"]);
  assert.deepEqual(list(lap), list(pc));
  await lap.call("POST /api/import/out", lastImports(lap.store).find((i) => i.name === "laptop.zip"));
  await lap.sync(true);
  assert.deepEqual(visible(pc.store), ["early\n\nFrom before they met", "own\n\nOnly here"]);
  same(pc.store, lap.store);
  assert.deepEqual(list(pc).find((x) => x[0] === "laptop.zip"), ["laptop.zip", 2, true]);
  takeOut(pc.store, { ...lastImports(pc.store).find((i) => i.name === "laptop.zip")!, back: true });
  assert.equal(visible(pc.store).length, 4);
  // One the laptop could not finish gets there as soon as Mindspeck starts again.
  const papers = zipSync(Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`Logs/Day ${i}.md`, say(`Mile ${i}`)])));
  await new Promise<void>((stopped) => { void takeSlowly(lap.store, "logs.zip", papers, 1.7e12, () => { stopped(); throw new Error("closed"); }).catch(() => {}); });
  lap.copy.brought(halfImports(lap.store));
  await lap.sync(true);
  assert.deepEqual(list(pc).at(0), ["logs.zip", 50, false]);
  assert.deepEqual(list(lap), list(pc));
});

test("a program that may not take a change back on the laptop doesn't take it back on the main copy either", async () => {
  const pc = device("Desk"), lap = device("Laptop");
  await connect(pc, lap);
  const here = core({ store: () => lap.store, mine: lap.store, send: () => {}, keep: lap.copy.keep });
  here.perform("remember", { text: "The boat leaks" }, "You", true);
  await lap.sync(true);
  assert.match(here.perform("undo", {}, "Codex").text, /Nothing was taken back/);
  await lap.sync(true);
  assert.deepEqual(visible(pc.store), ["The boat leaks"]);
  same(pc.store, lap.store);
  here.perform("undo", {}, "You", true);
  await lap.sync(true);
  assert.deepEqual(visible(pc.store), []);
  same(pc.store, lap.store);
});

test("two phones without a computer, and what one writes reaches the other", async () => {
  const a = device("Phone A"), b = device("Phone B");
  await a.call("POST /api/note", { title: "From A", lines: [{ text: "a" }] });
  assert.equal(a.copy.waiting(), 0);
  await b.call("POST /api/note", { title: "From B", lines: [{ text: "b" }] });
  await connect(a, b);
  same(a.store, b.store);
  assert.deepEqual(a.store.notes().map((n) => n.title).sort(), ["From A", "From B"]);
  assert.ok(!isLocal(a.store.notes()[0].id));
  // The one with the main copy is closed for a while.
  b.w.off = true;
  await b.call("POST /api/note", { title: "On the bus", lines: [{ text: "c" }] });
  await assert.rejects(b.sync(true), /Phone A can't be reached/);
  await a.call("POST /api/note", { title: "At home", lines: [{ text: "d" }] });
  b.w.off = false;
  await b.sync(true);
  same(a.store, b.store);
  assert.equal(a.store.notes().length, 4);
  // One that follows can't be followed, and one that is followed can't follow.
  await assert.rejects(async () => b.call("POST /api/devices/pair", { on: true }), /follows Phone A/);
  await assert.rejects(async () => a.call("POST /api/main/meet", { host: b.at }), /follow this one/);
});

test("a device that left and comes back has nothing twice", async () => {
  const pc = device("Desk"), lap = device("Laptop");
  await lap.call("POST /api/act", { name: "remember", args: { text: "I like blue boats" } });
  await connect(pc, lap);
  await lap.call("POST /api/main/leave", {});
  await new Promise((r) => setTimeout(r, 350));
  assert.equal(pc.host.state().devices.length, 0);
  await lap.call("POST /api/act", { name: "remember", args: { text: "I like red sails" } });
  pc.store.add({ source: "written", speaker: "me", ts: 9, text: "Written at the desk" });
  await connect(pc, lap);
  same(pc.store, lap.store);
  assert.deepEqual(visible(pc.store), ["I like blue boats", "I like red sails", "Written at the desk"]);
  // Then it stands alone and holds the main copy for a phone.
  await lap.call("POST /api/main/leave", {});
  await lap.call("POST /api/act", { name: "remember", args: { text: "Alone again" } });
  const phone = device("Phone");
  await connect(lap, phone);
  same(lap.store, phone.store);
  assert.ok(!["entries", "changes"].some((t) => rows(lap.store, t).some((r) => isLocal(r.id))));
  assert.ok(lap.store.verify().ok);
  // And its own notes go to another main copy only once.
  await phone.call("POST /api/main/leave", {});
  await new Promise((r) => setTimeout(r, 350));
  await connect(pc, phone);
  assert.deepEqual(visible(pc.store), ["Alone again", "I like blue boats", "I like red sails", "Written at the desk"]);
});

test("a join that is cut off halfway loses nothing and is finished later", async () => {
  const pc = device("Desk"), lap = device("Laptop");
  for (let i = 0; i < 40; i++) lap.store.add({ source: "file", sourceId: `f${i}`, speaker: "me", ts: i, text: `Page ${i} ${"word ".repeat(12000)}` });
  pc.store.add({ source: "written", speaker: "me", ts: 1, text: "Desk" });
  const link = lap.call.bind(lap);
  await pc.call("POST /api/devices/pair", { on: true });
  await link("POST /api/main/meet", { host: pc.at });
  const done = link("POST /api/main/match", { yes: true });
  // The Wi-Fi goes after the first few messages.
  const real = town.get(pc.at)!; let n = 0;
  town.set(pc.at, { ...real, knock: (k) => (k.path.startsWith("/box/") && ++n > 2 ? Promise.reject(new Error("cut")) : real.knock(k)) });
  await pc.call("POST /api/devices/match", { yes: true });
  await assert.rejects(done as Promise<unknown>);
  assert.equal(rows(lap.store, "entries").length, 40);
  await lap.call("POST /api/act", { name: "remember", args: { text: "Meanwhile" } });
  town.set(pc.at, real);
  await lap.sync(true);
  same(pc.store, lap.store);
  assert.equal(rows(pc.store, "entries").length, 42);
});

test("a first sync that is cut off goes on where it stopped, and a sync with nothing new is no change", async () => {
  const kept = new Map<string, any>(), shelf: Shelf = { put: (l) => { for (const b of l) kept.set(`${b.table}:${b.at}`, b); }, take: () => [...kept.values()], clear: () => kept.clear() };
  const pc = device("Desk"), phone = device("Phone", shelf);
  pc.store.tx(() => { for (let i = 0; i < 9000; i++) pc.store.add({ source: "written", speaker: "me", ts: i + 1, text: `Entry ${i} ${"word ".repeat(60)}` }); });
  await pc.call("POST /api/devices/pair", { on: true });
  await phone.call("POST /api/main/meet", { host: pc.at });
  const done = phone.call("POST /api/main/match", { yes: true }), real = town.get(pc.at)!; let n = 0;
  town.set(pc.at, { ...real, knock: (k) => (k.path.startsWith("/box/") && ++n > 4 ? Promise.reject(new Error("cut")) : real.knock(k)) });
  await pc.call("POST /api/devices/match", { yes: true });
  await assert.rejects(done as Promise<unknown>);
  assert.equal(rows(phone.store, "entries").length, 0);
  assert.ok(kept.size > 20, `${kept.size} blocks wait`);
  // One of them changed at home meanwhile, so it has to come again.
  pc.store.editEntry(3, "Reworded at the desk", "You");
  let asked = 0; const had = kept.size, take = shelf.take; shelf.take = () => { asked = had; return take(); };
  town.set(pc.at, real);
  await phone.sync(true);
  same(pc.store, phone.store);
  assert.ok(asked); assert.equal(kept.size, 0);
  const { rev } = phone.store;
  await phone.sync(true);
  assert.equal(phone.store.rev, rev);
});

test("a phone asks for a connection, and the AI on the computer explains it and looks it up", async () => {
  const seen: string[] = [], mind: Mind = { name: "Claude", web: true, think: async (q) => {
    seen.push(q.prompt);
    if (q.web) return { answer: "Yes.", sources: [{ title: "A page", url: "https://example.org/a" }] };
    if (q.prompt.includes('"pairs"')) return { pairs: [{ a: "Sailing", b: "Kites", idea: "The wind.", look_a: ["gusts"], look_b: ["gusts"] }] };
    const [a, b] = q.prompt.split('Entries about "').slice(1).map((p) => [...p.matchAll(/^(\d+) \(/gm)].map((x) => +x[1]));
    return { say: "Both follow the wind.", real: true, a, b, questions: ["Which wind helps both?"] };
  } };
  const t = pair(mind);
  t.pc.change("You", "x", () => {
    const sail = t.pc.makeFolder("Sailing", "You"), kite = t.pc.makeFolder("Kites", "You");
    for (const [k, text] of ["Gusts from the harbour wall upset the rudder", "Check the forecast for gusts before leaving the harbour", "Reef the sail early"].entries()) t.pc.add({ source: "test", sourceId: `s${k}`, speaker: "me", ts: 1000 + k, text, folderId: sail });
    for (const [k, text] of ["Gusts snapped the line near the harbour", "The forecast said gusts, so the big kite stayed home", "Shorter lines pull harder"].entries()) t.pc.add({ source: "test", sourceId: `k${k}`, speaker: "me", ts: 2000 + k, text, folderId: kite });
  });
  await join2(t);
  await t.phone.call("POST /api/setting", { key: "engine", value: "claude" });
  // Written on the way, so the computer hears of it only now.
  t.wire.off = true;
  await t.phone.call("POST /api/chat", { text: "note Gusts at the harbour again, forecast was wrong", engine: "none" });
  t.wire.off = false;
  const done = async (body: object) => {
    const from = t.events.length;
    await t.phone.call("POST /api/next/think", body);
    for (let i = 0; i < 200; i++) { const e = t.events.slice(from).find((e) => e.type === "next" && !e.data.job); if (e) return e.data; await new Promise((ok) => setTimeout(ok, 50)); }
    throw new Error("It never ended");
  };
  const looked = await done({ doing: "search" });
  assert.equal(looked.error, undefined);
  const came = (await t.phone.call("GET /api/next", {}) as any).found;
  assert.deepEqual([came.length, came[0].key, came[0].told.say], [1, looked.key, "Both follow the wind."]);
  assert.ok(t.events.some((e) => e.type === "next" && e.data.job?.steps?.[0]?.real));
  assert.equal((await done({ doing: "search" })).key, "");
  const { key } = await t.phone.call("POST /api/next/find", { a: "Sailing", b: "Kites" }) as any;
  assert.equal((await done({ doing: "tell", key })).error, undefined);
  const mine = async () => (await t.phone.call("GET /api/next", {}) as any).asked.find((l: any) => l.key === key);
  assert.equal((await mine()).told.say, "Both follow the wind.");
  await done({ doing: "research", key, q: "Which wind helps both?" });
  assert.equal((await mine()).next[0].found.text, "Yes.");
  assert.ok(!seen.at(-1)!.includes("rudder"));
  assert.equal((await nexts(t.pc)).asked[0].told?.say, "Both follow the wind.");
  t.wire.off = true;
  assert.match((await done({ doing: "tell", key })).error, /can't be reached/);
});

test("the computer finds a change of mind for the phone, and the choice reaches both, also one made on the way", async () => {
  const mind: Mind = { name: "Claude", web: false, think: async (q) => q.prompt.includes("Check each one")
    ? { pairs: [{ number: 1, kind: "changed", first: "I never want a boat of my own.", later: "I want a boat of my own after all.", about: "a boat", change: "Now you want one." }] }
    : { pairs: [{ first: +q.prompt.match(/^(\d+) .*never want/m)![1], later: +q.prompt.match(/^(\d+) .*after all/m)![1], about: "a boat" }] } };
  const t = pair(mind), day = 86_400_000;
  for (const [k, text] of ["I never want a boat of my own.", "Reef the sail early.", "I want a boat of my own after all."].entries()) t.pc.add({ source: "written", sourceId: `b${k}`, kind: "note", speaker: "me", ts: Date.UTC(2026, 0, 1) + k * 40 * day, text });
  await join2(t);
  await t.phone.call("POST /api/setting", { key: "engine", value: "claude" });
  await t.phone.call("POST /api/next/think", { doing: "swings" });
  for (let i = 0; i < 200 && !t.events.some((e) => e.type === "next" && !e.data.job); i++) await new Promise((ok) => setTimeout(ok, 50));
  const list = async () => (await t.phone.call("GET /api/next", {}) as any).swings, [one] = await list();
  assert.deepEqual([one.then.quote, one.now.quote, one.about], ["I never want a boat of my own.", "I want a boat of my own after all.", "a boat"]);
  await t.phone.call("POST /api/next/swing", { key: one.key, pick: "newer" });
  await t.phone.sync(true);
  assert.equal(swings(t.pc)[0].pick, "newer");
  assert.equal(marksOf(t.pc, one.then.id)[0].id, one.now.id);
  t.wire.off = true;
  await t.phone.call("POST /api/next/swing", { key: one.key, pick: "both" });
  assert.equal((await list())[0].pick, "both");
  t.wire.off = false;
  await t.phone.sync(true);
  assert.equal(swings(t.pc)[0].pick, "both");
  assert.deepEqual(marksOf(t.pc, one.then.id), []);
});

// ---- nothing gets lost between the two ----

const all = (s: Store) => s.all("SELECT text FROM entries WHERE private = 0 AND text <> '' ORDER BY text").map((r) => r.text as string);
const names = (s: Store) => s.notes().map((n) => n.title).sort();
const remember = (t: ReturnType<typeof pair>, text: string) => t.phone.call("POST /api/act", { name: "remember", args: { text } });

test("a phone fills an empty record on the computer again, and never empties itself", async () => {
  const t = pair();
  for (let i = 0; i < 300; i++) entry(t.pc, `Entry number ${i}`, `n${i}`);
  t.pc.saveNote({ title: "Plan", lines: [{ text: "Buy a sail", cites: [3], by: "You" }], by: "You" });
  await join2(t);
  await t.phone.call("POST /api/note", { title: "From the phone", lines: [{ text: "Mine", cites: [], by: "You" }], folderId: null });
  await t.phone.sync(true);
  await remember(t, "Written while the computer was broken");
  const empty = new Store(join(t.home, "again.db"));
  await t.swap(empty);
  await t.phone.sync(true);
  for (const s of [t.mine, empty]) { assert.equal(all(s).length, 301); assert.deepEqual(names(s), ["From the phone", "Plan"]); }
  const plan = empty.note(empty.findNote("Plan")!)!;
  assert.equal(empty.entry(plan.lines[0].cites[0])!.text, "Entry number 2");
  await t.phone.sync(true);
  assert.equal(all(empty).length, 301);
});

test("an older copy on the computer gets back what the phone still has, and erased words stay erased", async () => {
  const t = pair(), secret = entry(t.pc, "Words to forget", "s")!.id;
  entry(t.pc, "Old", "o");
  await join2(t);
  t.pc.copyTo(join(t.home, "old.db"));
  await remember(t, "Written today");
  await t.phone.call("POST /api/note", { title: "Today", lines: [{ text: "A note of today", cites: [], by: "You" }], folderId: null });
  await t.phone.sync(true);
  t.pc.erase(secret);
  await t.phone.sync(true);
  const old = new Store(join(t.home, "old.db"));
  old.setSetting("record", "another");
  await t.swap(old);
  await remember(t, "Written after");
  await t.phone.sync(true);
  for (const s of [t.mine, old]) { assert.deepEqual(all(s), ["Old", "Written after", "Written today"]); assert.deepEqual(names(s), ["Today"]); }
});

test("an older copy put back by hand is noticed too, also when only a note or its words are newer", async () => {
  const t = pair(), line = (text: string) => ({ text, cites: [], by: "You" });
  const id = t.pc.saveNote({ title: "Plan", lines: [line("One")], by: "You" });
  await join2(t);
  t.pc.copyTo(join(t.home, "one.db"));
  await t.phone.call("POST /api/note", { title: "Today", lines: [line("Two hours of thoughts")], folderId: null });
  await t.phone.call("POST /api/note", { id: t.mine.findNote("Plan"), title: "Plan", lines: [line("One"), line("Two")], folderId: null });
  await t.phone.sync(true);
  assert.equal(t.pc.note(id)!.lines.length, 2);
  const old = new Store(join(t.home, "one.db"));
  // It is used for a while before the phone is back, so the numbers of the changes are taken again.
  for (const n of ["A", "B", "C"]) old.change("You", n, () => old.makeFolder(n));
  await t.swap(old);
  await t.phone.sync(true);
  for (const s of [old, t.mine]) { assert.deepEqual(names(s).sort(), ["Plan", "Today"]); assert.deepEqual(s.note(s.findNote("Plan")!)!.lines.map((l) => l.text), ["One", "Two"]); }
});

test("what was erased on one device does not come back from another through an older copy", async () => {
  const t = pair();
  entry(t.pc, "Old", "o");
  await join2(t);
  t.pc.copyTo(join(t.home, "then.db"));
  entry(t.pc, "Never again", "n");
  await t.phone.sync(true);
  await t.phone.call("POST /api/entry", { do: "erase", id: t.mine.get("SELECT id FROM entries WHERE text = 'Never again'")!.id });
  const old = new Store(join(t.home, "then.db"));
  await t.swap(old);
  await t.phone.sync(true);
  // Another device still has it.
  const b: any = { entries: [{ ...t.pc.get("SELECT * FROM entries WHERE text = 'Never again'"), id: 2 ** 30 + 5, folder_id: null, thread_id: null }] };
  takeRows(old, b, "Laptop");
  assert.deepEqual(all(old), ["Old"]);
  assert.ok(old.verify().ok);
});

test("a note written on both while apart keeps both", async () => {
  const t = pair(), line = (text: string) => ({ text, cites: [], by: "You" });
  t.pc.saveNote({ title: "Plan", lines: [line("One")], by: "You" });
  await join2(t);
  const id = t.mine.findNote("Plan")!;
  t.wire.off = true;
  await t.phone.call("POST /api/note", { id, title: "Plan", lines: [line("One"), line("On the phone")], folderId: null });
  await t.phone.call("POST /api/note", { id, title: "Plan", lines: [line("One"), line("On the phone"), line("And more")], folderId: null });
  t.pc.saveNote({ id, title: "Plan", lines: [line("At the desk"), line("One")], by: "You" });
  t.wire.off = false;
  await t.phone.sync(true);
  for (const s of [t.pc, t.mine]) assert.deepEqual(s.note(id)!.lines.map((l) => l.text), ["At the desk", "One", "On the phone", "And more"]);
});

test("a phone put back from an older copy still hands over what is new", async () => {
  const t = pair();
  entry(t.pc, "Old", "o");
  await join2(t);
  const seq = () => t.mine.get("SELECT value FROM phone_kv WHERE key = 'seq'")!.value, then = seq();
  await remember(t, "First"); await remember(t, "Second");
  await t.phone.sync(true);
  t.mine.run("UPDATE phone_kv SET value = ? WHERE key = 'seq'", then);
  await remember(t, "Third");
  await t.phone.sync(true);
  assert.deepEqual(all(t.pc), ["First", "Old", "Second", "Third"]);
});

test("joining again after a lost answer doubles nothing", async () => {
  const t = pair();
  entry(t.pc, "Old", "o");
  await join2(t);
  await remember(t, "Once");
  t.wire.lose = 9;
  await t.phone.sync(true).catch(() => {});
  t.wire.lose = 0;
  await t.phone.call("POST /api/main/leave", {});
  t.phones.drop("ab".repeat(16));
  await join2(t);
  assert.deepEqual(all(t.pc), ["Old", "Once"]);
  assert.deepEqual(all(t.mine), ["Old", "Once"]);
});

test("spaces made on both sides are both kept", async () => {
  const t = pair();
  const a = t.pc.makeFolder("A"), b = t.pc.makeFolder("B");
  t.pc.setSetting("spaces", JSON.stringify({ home: [a] }));
  await join2(t);
  t.wire.off = true;
  await t.phone.call("POST /api/setting", { key: "spaces", value: JSON.stringify({ home: [a], phone: [b] }) });
  t.pc.setSetting("spaces", JSON.stringify({ home: [a], desk: [b] }));
  t.wire.off = false;
  await t.phone.sync(true);
  assert.deepEqual(JSON.parse(t.pc.setting("spaces", "")), { home: [a], desk: [b], phone: [b] });
});

test("new things that had to wait are not called up to date", async () => {
  const t = pair();
  entry(t.pc, "Old", "o");
  await join2(t);
  await t.phone.call("POST /api/view", { view: { screen: "write" } });
  entry(t.pc, "New", "n");
  await t.phone.sync();
  const { main } = await t.phone.call("GET /api/devices", {}) as any;
  assert.match(main.why, /when you close this note/);
  await t.phone.call("POST /api/view", { view: { screen: "home" } });
  for (let i = 0; i < 100 && all(t.mine).length < 2; i++) await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(all(t.mine), ["New", "Old"]);
});

test("an older phone that joins again is heard from its first change", () => {
  const { pc, phones } = pair(), live = { seat: core({ store: () => pc, mine: pc, send: () => {} }) }, p = { id: "cd".repeat(16), name: "Old phone" };
  const take = (seq: number, text: string, acked: number) => (phones as any).take(p, live, { acked, ops: [{ seq, path: "act", body: { name: "remember", args: { text }, actor: "You" }, at: Date.now(), made: [] }] });
  take(40, "Before", 39); take(41, "Before too", 40);
  take(1, "After joining again", 0);
  assert.deepEqual(all(pc), ["After joining again", "Before", "Before too"]);
});

test("files brought in away from the main copy come out the same there, and so does taking one out", async () => {
  const pc = device("Desk"), lap = device("Laptop");
  pc.store.add({ source: "file", sourceId: "todo.md", speaker: "me", ts: 1, text: "todo\n\nVarnish the hull\nBuy new rope" });
  await connect(pc, lap);
  lap.w.off = true;
  const say = (x: unknown) => new TextEncoder().encode(typeof x === "string" ? x : JSON.stringify(x));
  const file = (name: string, bytes: Uint8Array) => lap.call("POST /api/file", { name, ts: 1.7e12, bytes }) as any;
  // The same name with other words, a zip with directories, and an export.
  assert.equal((await file("todo.md", say("Milk\nEggs\nBread\nLeeks"))).kept, 1);
  assert.equal((await file("n.zip", zipSync({ "N/Boat/Hull.md": say("Two coats."), "N/Garden/Leeks.md": say("Sow in March.") }))).kept, 2);
  await file("conversations.json", say([{ uuid: "c", name: "Rope", chat_messages: [{ uuid: "m", sender: "human", created_at: "2025-03-03T10:00:00Z", text: "Which rope floats?", content: [] }] }]));
  await lap.call("POST /api/import/out", (await lap.call("GET /api/imports", {}) as any[])[1]);
  assert.equal(visible(lap.store).length, 3);
  lap.w.off = false;
  await lap.call("POST /api/main/sync", {});
  for (let i = 0; i < 100 && visible(pc.store).length < 3; i++) await new Promise((r) => setTimeout(r, 50));
  await lap.call("POST /api/main/sync", {});
  assert.deepEqual(visible(pc.store), visible(lap.store));
  assert.ok(visible(pc.store).some((t) => t.includes("Varnish")) && visible(pc.store).some((t) => t.includes("Milk")));
  same(pc.store, lap.store);
});

test("a note waits on the phone while the computer's disk is full", async () => {
  const t = pair(); entry(t.pc, "Old entry", "o"); await join2(t);
  t.wire.off = true;
  await t.phone.call("POST /api/note", { title: "Train", lines: [{ text: "My long note, written on the train. ".repeat(3000), cites: [], by: "You" }], folderId: null });
  t.pc.get(`PRAGMA max_page_count = ${t.pc.get("PRAGMA page_count")!.page_count}`);
  t.wire.off = false;
  await assert.rejects(t.phone.sync(true), /disk is full/);
  assert.equal(t.mine.notes().length, 1); assert.equal(t.pc.notes().length, 0);
  t.pc.get("PRAGMA max_page_count = 1000000");
  await t.phone.sync(true);
  assert.equal(t.mine.notes().length, 1); assert.equal(t.pc.notes().length, 1);
});

test("going back to a copy on a device that follows never erases something else on the main one", async () => {
  const t = pair(); entry(t.pc, "Old entry", "o");
  const h = mkdtempSync(join(tmpdir(), "mindspeck-lap-")); homes.push(h);
  const copies = new Copies(h), path = join(h, "record.db");
  const start = () => { const s = new Store(path); Object.assign(t, { mine: s, phone: record({ store: s, wire: t.wire, air: silent, name: "Laptop", id: "ab".repeat(16), send() {} }) }); };
  start(); await join2(t);
  const copy = copies.make(t.mine)!.file;
  const keep = entry(t.pc, "An important thought nobody erased", "k")!.id, gone = entry(t.pc, "A secret", "s")!.id;
  await t.phone.sync(true);
  t.pc.erase(gone); await t.phone.sync(true);
  t.mine.close(); copies.use(copy); start(); stores.push(t.mine);
  await t.phone.sync(true);
  assert.equal(t.pc.get("SELECT text FROM entries WHERE id = ?", keep)!.text, "An important thought nobody erased");
  assert.equal(t.mine.get("SELECT text FROM entries WHERE id = ?", keep)!.text, "An important thought nobody erased");
  assert.equal(t.pc.get("SELECT text FROM entries WHERE id = ?", gone)!.text, "");
});

test("a disk that turns out to be full at the very end loses nothing either", async () => {
  const t = pair(); entry(t.pc, "Old entry", "o"); await join2(t);
  t.wire.off = true;
  await t.phone.call("POST /api/note", { title: "Train", lines: [{ text: "Written on the train", cites: [], by: "You" }], folderId: null });
  const db = (t.pc as any).db, exec = db.exec.bind(db);
  db.exec = (sql: string) => { if (sql === "COMMIT" && t.pc.notes().length) { exec("ROLLBACK"); throw new Error("database or disk is full"); } return exec(sql); };
  t.wire.off = false;
  await assert.rejects(t.phone.sync(true), /disk is full/);
  assert.equal(t.pc.notes().length, 0);
  db.exec = exec;
  await t.phone.sync(true);
  assert.equal(t.mine.notes().length, 1); assert.equal(t.pc.notes().length, 1);
});

test("a note's title about a full disk doesn't hold up everything after it", async () => {
  const t = pair(), say = (title: string, text: string) => t.pc.saveNote({ title, lines: [{ text, cites: [], by: "You" }], folderId: null, by: "You" });
  say("Fix for database is locked", "Try again later"); const shop = say("Shopping", "Milk"); await join2(t);
  t.wire.off = true;
  await t.phone.call("POST /api/act", { name: "edit_note", args: { title: "Shopping", add: [{ text: "Bread" }] }, view: { screen: "brain", filter: {} } });
  await t.phone.call("POST /api/note", { title: "Later", lines: [{ text: "Written after it", cites: [], by: "You" }], folderId: null });
  t.pc.dropNote(shop);
  t.wire.off = false;
  await t.phone.sync(true).catch(() => {}); await t.phone.sync(true);
  assert.equal(t.mine.get("SELECT COUNT(*) n FROM phone_ops")!.n, 0);
  assert.ok(t.pc.notes().some((n) => n.title === "Later"));
});

test("going back to a copy on a device that follows leaves newer work on the main one alone", async () => {
  const t = pair(); entry(t.pc, "Old entry", "o");
  const h = mkdtempSync(join(tmpdir(), "mindspeck-lap-")); homes.push(h);
  const copies = new Copies(h), path = join(h, "record.db");
  const start = () => { const s = new Store(path); Object.assign(t, { mine: s, phone: record({ store: s, wire: t.wire, air: silent, name: "Laptop", id: "ab".repeat(16), send() {} }) }); };
  const secret = entry(t.pc, "The surprise is a red bicycle", "s")!.id, code = entry(t.pc, "The code is 1234", "c")!.id, late = entry(t.pc, "A thought that turns private later", "l")!.id;
  const chat = t.pc.thread("claude", "chat-1", "Someone else's talk"); const said = t.pc.add({ source: "claude", sourceId: "m1", threadId: chat, speaker: "me", ts: 9, text: "Not my words" })!.id;
  t.pc.setPrivate(code, true);
  const own = { text: "Call the baker", cites: [], by: "You" }, note = t.pc.saveNote({ title: "Birthday", lines: [own, { text: "A red bicycle was picked", cites: [secret], by: "Claude" }], folderId: null, by: "You" });
  start(); await join2(t);
  const copy = copies.make(t.mine)!.file;
  t.pc.erase(secret); t.pc.editEntry(code, "The code is 9876", "You"); t.pc.tag([code], "idea"); t.pc.tag([late], "todo"); t.pc.editEntry(late, "A thought, put better", "You");
  t.pc.saveNote({ id: note, title: "Birthday", lines: [own, { text: "Twelve guests said yes", cites: [], by: "You" }], folderId: null, by: "You" });
  await t.phone.sync(true);
  t.wire.off = true; // these two were only said here, and the main copy hears of them after going back
  await t.phone.call("POST /api/entry", { id: late, do: "private", on: true });
  await t.phone.call("POST /api/act", { name: "not_mine", args: { id: `e${said}` }, view: { screen: "brain", filter: {} } });
  t.wire.off = false;
  t.mine.close(); copies.use(copy); start(); stores.push(t.mine);
  await t.phone.sync(true); await t.phone.sync(true);
  for (const s of [t.pc, t.mine]) {
    assert.deepEqual(s.note(note)!.lines.map((l) => l.text), ["Call the baker", "Twelve guests said yes"]);
    const row = (id: number) => { const e = s.get("SELECT text, tags, private FROM entries WHERE id = ?", id)!; return [e.text, e.tags, e.private]; };
    assert.deepEqual(row(code), ["The code is 9876", "idea", 1]);
    assert.deepEqual(row(late), ["A thought, put better", "todo", 1]);
    assert.equal(row(secret)[0], "");
    assert.equal(s.threadRow(chat)!.mine, 0);
  }
});

test("a key on the computer answers on the phone too, and the phone only hears that it is there", async () => {
  const lends = { engine: "key:gemini", claude: { in: false, plan: "", known: true }, keys: [{ service: "gemini", model: "gemini-3.5-flash" }, { service: "made-up", model: "x" }] }, t = pair(undefined, lends);
  await t.phones.start();
  await join2(t);
  const state = async () => (await t.phone.call("GET /api/state", {})) as any;
  assert.equal((await state()).engine, "lent:gemini"); assert.deepEqual((await state()).lent, [{ service: "gemini", model: "gemini-3.5-flash" }]); assert.deepEqual((await state()).keys, {});
  await t.phone.call("POST /api/chat", { text: "Write it down", engine: "lent:gemini" });
  for (let i = 0; i < 200 && !t.events.some((e) => e.type === "chat" && e.data.done); i++) await new Promise((r) => setTimeout(r, 25));
  assert.deepEqual(t.said, ["key:gemini: Write it down"]);
  // A phone without a key of its own doesn't take the word of anybody that it has one.
  await t.phone.call("POST /api/setting", { key: "engine", value: "key:claude" });
  assert.equal((await state()).engine, "lent:gemini");
  await t.phone.call("POST /api/setting", { key: "engine", value: "none" });
  assert.equal((await state()).engine, "none");
});

test("a device that joins keeps its own projects in its own spaces, and so does the one it joined", async () => {
  const pc = device("Desk"), phone = device("Phone"), a = pc.store, b = phone.store;
  const put = (s: Store, spaces: Record<string, string[]>) => s.setSetting("spaces", JSON.stringify(Object.fromEntries(Object.entries(spaces).map(([k, l]) => [k, l.map((n) => s.makeFolder(n))]))));
  const named = (s: Store) => Object.fromEntries(Object.entries(JSON.parse(s.setting("spaces")!) as Record<string, number[]>).map(([k, l]) => [k, l.map((id) => s.folders().find((f) => f.id === id)?.name)]));
  put(a, { work: ["Taxes", "Roof"], home: ["Garden"] });
  put(b, { life: ["Diary", "Recipes"] });
  await connect(pc, phone);
  await phone.sync(true);
  const want = { work: ["Taxes", "Roof"], home: ["Garden"], life: ["Diary", "Recipes"] };
  assert.deepEqual(named(a), want);
  assert.deepEqual(named(b), want);
  phone.w.off = true;
  b.setSetting("spaces", JSON.stringify({ ...JSON.parse(b.setting("spaces")!), life: [...JSON.parse(b.setting("spaces")!).life, b.makeFolder("Boat")] }));
  await phone.call("POST /api/main/leave", {});
  assert.deepEqual(named(b), { ...want, life: ["Diary", "Recipes", "Boat"] });
});

test("a device that joins brings its connections and the loose ends it put off", async () => {
  const pc = device("Desk"), phone = device("Phone"), a = pc.store, b = phone.store;
  const talk = (s: Store, folder: string, text: string, ts: number) => s.add({ source: "written", speaker: "me", ts, text, folderId: s.makeFolder(folder) })!.id;
  const link = (s: Store, one: string, two: string, cites: number[], say: string, at: number) => {
    const side = (name: string) => ({ name, folderId: s.makeFolder(name) }), x = side(one), y = side(two);
    apply(s, { do: "put", link: { key: [`f${x.folderId}`, `f${y.folderId}`].sort().join("|"), a: x, b: y, mine: true, at, told: { say, real: true, a: [cites[0]], b: [cites[1]], by: "Claude", at }, next: [{ q: "What next?" }] } });
  };
  const old = [talk(a, "Roof", "The roof needs patience", 1), talk(a, "Garden", "So do the leeks", 2)];
  link(a, "Roof", "Garden", old, "Both ask for patience.", 5);
  const now = Date.now(), c = [talk(b, "Work", "Slow is smooth", 3), talk(b, "Garden", "Smooth soil", 4)];
  link(b, "Work", "Garden", c, "Both are about going slowly.", 6);
  const calls = talk(b, "Work", "I still need to call the plumber about the sink.", now - 1000), paint = talk(b, "Work", "I still need to buy paint for the fence.", now - 2000);
  setEnd(b, "You", { id: calls }, "no"); setEnd(b, "You", { id: paint }, "later");
  assert.deepEqual(looseEnds(b).found, []);
  await connect(pc, phone);
  await phone.sync(true);
  same(a, b);
  for (const s of [a, b]) {
    const kept = JSON.parse(s.setting("next")!).kept, text = (id: number) => s.entry(id)!.text, name = (id: number) => s.folders().find((f) => f.id === id)!.name;
    assert.deepEqual(kept.map((k: any) => [k.told.say, name(k.a.folderId), name(k.b.folderId), text(k.told.a[0]), text(k.told.b[0]), k.next.length]), [
      ["Both ask for patience.", "Roof", "Garden", "The roof needs patience", "So do the leeks", 1], ["Both are about going slowly.", "Work", "Garden", "Slow is smooth", "Smooth soil", 1]]);
    for (const k of kept) assert.equal(k.key, [`f${k.a.folderId}`, `f${k.b.folderId}`].sort().join("|"));
    assert.deepEqual([looseEnds(s).open, looseEnds(s).found], [[], []]);
    const ends = JSON.parse(s.setting("ends")!);
    assert.deepEqual([ends.no.length, Object.keys(ends.later).length], [1, 1]);
  }
});
