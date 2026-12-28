import assert from "node:assert/strict";
import { createSocket } from "node:dgram";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { air } from "../server/air.ts";
import { type Wire, greet, nearby } from "../server/link.ts";
import { record } from "../phone/record.ts";
import { type Answer, type Knock, Host } from "../server/host.ts";
import { type Ask, type Mind, apply, nexts, think } from "../server/next.ts";
import { Store } from "../server/store.ts";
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
function pair(mind?: Mind) {
  const home = mkdtempSync(join(tmpdir(), "dotmind-phone-")), pc = new Store(join(home, "record.db")), at = (port += 10);
  homes.push(home); stores.push(pc);
  const said: string[] = [];
  const phones = new Host({
    mine: pc, air: air(at), name: "PC", keys: keys(), changed: () => {}, state: () => {}, stop: () => {}, forget: () => {},
    about: async () => ({ name: "PC", engine: "claude", claudeModel: "haiku", claude: { in: true, plan: "", known: true }, found: { claude: true, ollama: [] } }),
    chat: async (text, engine, seat, tell) => {
      said.push(`${engine}: ${text}`);
      seat.perform("write_note", { title: "From the PC", lines: [{ text: "Made by the assistant" }] }, "Claude");
      tell("chat", { id: 1, text: "Done." }); tell("chat", { id: 1, done: true });
    },
    ...(mind && { think: (a: Ask, found: (key: string) => void) => ({ done: think(pc, a, mind, (c) => apply(pc, c), found), stop: () => {} }) }),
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
  const phone = record({ store: mine, wire, air: silent, name: "Test phone", id: "ab".repeat(16), send: (type, data) => { events.push({ type, data }); } });
  return { pc, phones, wire, mine, phone, events, said, at, home };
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
function device(name: string) {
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
  const r = record({ store, wire, air, name, id: String(houses).padStart(32, "0"), send: (type, data) => { events.push({ type, data }); } });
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

test("a phone asks for a connection, and the AI on the computer explains it and looks it up", async () => {
  const seen: string[] = [], mind: Mind = { name: "Claude", web: true, think: async (q) => {
    seen.push(q.prompt);
    if (q.web) return { answer: "Yes.", sources: [{ title: "A page", url: "https://example.org/a" }] };
    const [a, b] = q.prompt.split('Entries about "').slice(1).map((p) => [...p.matchAll(/^(\d+) \(/gm)].map((x) => +x[1]));
    return { say: "Both follow the wind.", real: true, a, b, questions: ["Which wind helps both?"] };
  } };
  const t = pair(mind);
  t.pc.change("You", "x", () => {
    const sail = t.pc.makeFolder("Sailing", "You"), kite = t.pc.makeFolder("Kites", "You");
    for (const [k, text] of ["Gusts from the harbour wall upset the rudder", "Check the forecast for gusts before leaving the harbour"].entries()) t.pc.add({ source: "test", sourceId: `s${k}`, speaker: "me", ts: 1000 + k, text, folderId: sail });
    for (const [k, text] of ["Gusts snapped the line near the harbour", "The forecast said gusts, so the big kite stayed home"].entries()) t.pc.add({ source: "test", sourceId: `k${k}`, speaker: "me", ts: 2000 + k, text, folderId: kite });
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
