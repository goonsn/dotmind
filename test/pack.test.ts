import assert from "node:assert/strict";
import { after, test } from "node:test";
import { isPack, pack, packName, unpack } from "../server/pack.ts";
import { looseEnds, setEnd } from "../server/ends.ts";
import { apply } from "../server/next.ts";
import { Store } from "../server/store.ts";
import { record } from "../phone/record.ts";
import { isLocal } from "../shared/ids.ts";

const stores: Store[] = [];
after(() => { for (const s of stores) s.close(); });
const fresh = () => { const s = new Store(":memory:"); stores.push(s); return s; };
const texts = (s: Store) => s.all("SELECT text FROM entries ORDER BY ts, id").map((r) => r.text);
const titles = (s: Store) => s.notes().map((n) => n.title).sort();
const line = (text: string, ...cites: number[]) => ({ text, cites, by: "You" });
const at = (s: Store, title: string) => s.note(s.findNote(title)!)!;
const carry = async (from: Store, to: Store, password = "") => { const r = await unpack(to, await pack(from, password), password); assert.ok(!r.locked); return r; };

function desk() {
  const s = fresh(), boat = s.makeFolder("Boat"), old = s.makeFolder("Dinghy"), t = s.thread("claude", "t1", "Sails");
  s.recolorFolder(boat, 3);
  s.add({ source: "claude", sourceId: "x1", threadId: t, speaker: "me", ts: 1, text: "Which sail for light wind?", folderId: boat });
  const a = s.add({ source: "claude", sourceId: "x2", threadId: t, speaker: "ai", ts: 2, text: "The big one", folderId: boat, tags: ["idea"] })!.id;
  s.editEntry(a, "The big light one, reworded", "You");
  const secret = s.add({ source: "written", speaker: "me", ts: 3, text: "A private thing with 1610612740 in it" })!.id;
  s.setPrivate(secret, true);
  s.mergeFolders(old, boat);
  s.saveNote({ title: "Plan", lines: [line("Buy a sail", a), line("Ünïcode ✓\nand a second row")], folderId: boat, by: "You" });
  s.addRule("folder", String(s.makeFolder("Kitchen")));
  return { s, boat, a, secret };
}

test("everything arrives on a device that was empty, with a password and without", async () => {
  for (const password of ["", "correct horse 🐎"]) {
    const { s } = desk(), to = fresh(), r = await carry(s, to, password);
    assert.deepEqual([r.kept, r.notes], [3, 1]);
    assert.deepEqual(texts(to), texts(s));
    const n = at(to, "Plan"), e = to.entry(n.lines[0].cites[0])!;
    assert.equal(n.lines[1].text, "Ünïcode ✓\nand a second row");
    assert.equal(e.text, "The big light one, reworded");
    assert.equal(to.history(e.id).length, 2);
    assert.equal(to.get("SELECT private FROM entries WHERE ts = 3")!.private, 1);
    assert.equal(to.get("SELECT tags FROM entries WHERE ts = 2")!.tags, s.get("SELECT tags FROM entries WHERE ts = 2")!.tags);
    assert.equal(to.get("SELECT color FROM folders WHERE name = 'Boat'")!.color, 3);
    assert.equal(to.rules()[0].value, String(to.findFolder("Kitchen")!.id));
    assert.ok(to.verify().ok);
    for (const t of ["folders", "threads", "entries", "notes"]) assert.ok(!to.all(`SELECT id FROM ${t}`).some((x) => isLocal(x.id)), t);
  }
});

test("opening the same file again adds nothing", async () => {
  const { s } = desk(), to = fresh(), file = await pack(s);
  await unpack(to, file);
  const before = ["folders", "threads", "entries", "versions", "notes", "note_versions", "rules"].map((t) => to.all(`SELECT * FROM ${t}`).map((r) => ({ ...r })));
  assert.deepEqual(await unpack(to, file), { locked: false, kept: 0, notes: 0, updated: 0, erased: 0, both: 0 });
  assert.deepEqual(["folders", "threads", "entries", "versions", "notes", "note_versions", "rules"].map((t) => to.all(`SELECT * FROM ${t}`).map((r) => ({ ...r }))), before);
  assert.equal((await carry(to, s)).kept, 0);
  assert.deepEqual(titles(s), ["Plan"]);
});

test("a note that goes back and forth stays one note, and the newer one wins", async () => {
  const { s: pc } = desk(), phone = fresh(), first = await pack(pc);
  await unpack(phone, first);
  const say = (s: Store, title: string, text: string, now = title) => s.saveNote({ id: s.findNote(title)!, title: now, lines: [line(text)], by: "You", at: Date.now() + 1000 * ++say.n });
  say.n = 0;
  say(phone, "Plan", "Two sails");
  await carry(phone, pc);
  assert.equal(at(pc, "Plan").lines[0].text, "Two sails");
  say(pc, "Plan", "Three sails"); say(pc, "Plan", "Four sails", "Sail plan");
  assert.ok((await carry(pc, phone)).updated > 0);
  assert.deepEqual(titles(phone), ["Sail plan"]);
  assert.equal(at(phone, "Sail plan").lines[0].text, "Four sails");
  assert.deepEqual(phone.all("SELECT json_extract(lines, '$[0].text') t FROM note_versions ORDER BY id").map((r) => r.t), ["Buy a sail", "Two sails", "Three sails", "Four sails"]);
  // The very first file is old by now.
  await unpack(phone, first);
  assert.deepEqual(titles(phone), ["Sail plan"]);
  assert.equal(at(phone, "Sail plan").lines[0].text, "Four sails");
});

test("a note that was changed on both sides is kept twice, once", async () => {
  const { s: pc } = desk(), phone = fresh();
  await carry(pc, phone);
  pc.saveNote({ id: pc.findNote("Plan")!, title: "Plan", lines: [line("From the desk")], by: "You" });
  phone.saveNote({ id: phone.findNote("Plan")!, title: "Plan", lines: [line("From the phone")], by: "You" });
  for (let i = 0; i < 2; i++) await carry(pc, phone);
  assert.deepEqual(titles(phone), ["Plan", "Plan (from the file)"]);
  assert.equal(at(phone, "Plan").lines[0].text, "From the phone");
  assert.equal(at(phone, "Plan (from the file)").lines[0].text, "From the desk");
});

test("what was corrected or forgotten on one side doesn't come back", async () => {
  const { s: pc, secret } = desk(), phone = fresh(), old = await pack(pc);
  await unpack(phone, old);
  pc.editEntry(secret, "Reworded by hand", "You");
  await carry(pc, phone);
  assert.deepEqual(texts(phone), texts(pc));
  phone.erase(phone.get("SELECT id FROM entries WHERE ts = 3")!.id);
  await unpack(phone, old); await carry(pc, phone);
  assert.equal(phone.all("SELECT 1 FROM entries").length, 3);
  assert.ok(!texts(phone).includes("Reworded by hand"));
  assert.ok(phone.verify().ok);
});

test("a wrong password, a damaged file and a strange one change nothing", async () => {
  const { s } = desk(), to = fresh(), locked = await pack(s, "secret"), plain = await pack(s);
  assert.ok(isPack(locked) && isPack(plain) && !isPack(new TextEncoder().encode("PK something else")));
  assert.match(packName(new Date(2026, 0, 5)), /^Mindspeck 2026-01-05\.mindspeck$/);
  assert.ok(!Buffer.from(locked).includes("Boat"));
  assert.deepEqual(await unpack(to, locked), { locked: true });
  await assert.rejects(unpack(to, locked, "Secret"), /password/);
  const bent = locked.slice(); bent[bent.length - 1] ^= 1;
  await assert.rejects(unpack(to, bent, "secret"), /password/);
  await assert.rejects(unpack(to, plain.slice(0, plain.length - 40)), /damaged/);
  const newer = plain.slice(); newer[8] = 9;
  await assert.rejects(unpack(to, newer), /newer/);
  assert.equal(to.all("SELECT 1 FROM entries").length + to.all("SELECT 1 FROM folders").length, 0);
  await assert.rejects(pack(to), /nothing/);
});

test("the phone hands the file over and opens one, also while it follows a computer", async () => {
  const wire = { post: async () => { throw new Error("off"); }, find: async () => [] }, air = { open: async () => 1, close() {}, addresses: () => [] }, store = fresh(), files: { name: string; bytes: Uint8Array }[] = [];
  const phone = record({ store, wire, air, name: "Phone", id: "ab".repeat(16), send: () => {}, hand: async (name, bytes) => { files.push({ name, bytes }); return true; } });
  const { s } = desk();
  phone.copy.follow("cd".repeat(16));
  phone.copy.set("pc", "");
  const got = await phone.call("POST /api/file", { name: "a.dotmind", ts: 1, bytes: await pack(s, "pw"), pass: "" }) as any;
  assert.deepEqual(got, { locked: true });
  assert.equal((await phone.call("POST /api/file", { name: "a.dotmind", ts: 1, bytes: await pack(s, "pw"), pass: "pw" }) as any).kept, 3);
  assert.deepEqual(texts(store), texts(s));
  assert.equal(store.entry(at(store, "Plan").lines[0].cites[0])!.text, "The big light one, reworded");
  assert.ok(phone.copy.waiting() > 0);
  assert.deepEqual(await phone.call("POST /api/pack", { password: "" }), { saved: true });
  const third = fresh();
  await unpack(third, files[0].bytes);
  assert.deepEqual(texts(third), texts(s));
  assert.equal(third.entry(at(third, "Plan").lines[0].cites[0])!.text, "The big light one, reworded");
});

test("a file carries connections and put-off loose ends, but hides nothing that was here already", async () => {
  const s = fresh(), to = fresh(), now = Date.now(), one = s.makeFolder("Boat"), two = s.makeFolder("Garden");
  const say = (x: Store, text: string, sourceId: string) => x.add({ source: "test", sourceId, speaker: "me", ts: now - 1000, text })!.id;
  const both = "I still need to call the plumber about the sink.", sail = "I still need to mend the big sail.";
  to.makeFolder("Kitchen"); say(to, both, "a");
  const a = say(s, both, "a"), b = say(s, sail, "b"), side = (folderId: number, name: string) => ({ name, folderId });
  for (const id of [a, b]) setEnd(s, "You", { id }, "no");
  apply(s, { do: "put", link: { key: `f${one}|f${two}`, a: side(one, "Boat"), b: side(two, "Garden"), mine: true, at: 5, told: { say: "Both need water.", real: true, a: [b], b: [], by: "Claude", at: 5 }, next: [] } });
  apply(s, { do: "hide", key: "wsail|wsoil" });
  await carry(s, to);
  const k = JSON.parse(to.setting("next")!), name = (id: number) => to.folders().find((f) => f.id === id)!.name;
  assert.deepEqual([k.kept.length, k.hidden, name(k.kept[0].a.folderId), name(k.kept[0].b.folderId), to.entry(k.kept[0].told.a[0])!.text], [1, [], "Boat", "Garden", sail]);
  assert.deepEqual(looseEnds(to).found.map((e) => e.text), [both]);
  const empty = fresh();
  await carry(s, empty);
  assert.deepEqual([looseEnds(empty).found, JSON.parse(empty.setting("next")!).hidden], [[], ["wsail|wsoil"]]);
});
