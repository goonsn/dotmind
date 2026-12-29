import "./folds.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { type Homes, ENOUGH, ORGANS, dealt, settled, shared, tenants } from "../shared/homes.ts";
import { homes, moveHomes } from "../server/homes.ts";
import { fillSample } from "../server/sample.ts";
import { Store } from "../server/store.ts";
import { BRAIN, PARTS, SKULL, SPINE } from "../web/src/brain/anatomy.ts";
import { type Body, grownBody } from "../web/src/brain/bodies.ts";
import { SCANNED, keep, read } from "../web/src/brain/scans.ts";
import { type Seats, leads, settle, stay } from "../web/src/brain/grown.ts";

for (const name of SCANNED) { const file = readFileSync(join(import.meta.dirname, `../web/public/scans/${name}.bin`)); keep(name, read(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer)); }

const dice = (s: number) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
const some = (counts: number[]) => counts.map((count, i) => ({ id: i + 1, count }));

test("the largest projects get the organs, and keep them however the numbers change", () => {
  const folders = some([300, 250, 200, 150, 100, 90, 80, 70, 60, 50]), first = dealt(folders), roll = dice(3);
  assert.deepEqual(ORGANS.map((o) => +Object.keys(first).find((id) => first[id] === o)!), [1, 2, 3, 4, 5, 6, 7, 8]);
  let now = first;
  for (let i = 0; i < 500; i++) { folders[Math.floor(roll() * 10)].count = Math.floor(roll() * 5000); now = settled(now, folders); assert.deepEqual(now, first); }
  // Gone or merged: only its organ goes to the largest without one.
  const left = some([10, 20, 30, 40, 50, 60, 70, 80, 90, 500]).filter((f) => f.id !== 1), after = settled(first, left);
  assert.equal(after[10], "heart"); assert.equal(after[1], "was heart"); assert.equal(settled(first, left, () => false)[1], undefined);
  // Back again, it has its organ, and the one who stood in has none.
  assert.deepEqual(settled(after, folders), first);
  for (let id = 2; id <= 8; id++) assert.equal(after[id], first[id]);
  // A new large one takes nobody's organ, and a small one does not get a free one.
  assert.deepEqual(settled(first, [...folders, { id: 99, count: 1e6 }]), first);
  assert.equal(Object.keys(settled({ 1: "heart" }, [{ id: 1, count: 5 }, { id: 2, count: ENOUGH - 1 }])).length, 1);
  assert.equal(settled({ 1: "heart" }, [{ id: 1, count: 5 }, { id: 2, count: ENOUGH }])[2], "lungs");
  assert.deepEqual(settled({ 1: "heart", 2: "heart", 3: "nonsense" }, some([9, 9, 9])), { 1: "heart" });
});

test("with few projects the organs go round again, and a big folder has the organ of its largest project", () => {
  const three = tenants(dealt(some([9, 8, 7])), [1, 2, 3]);
  assert.deepEqual(ORGANS.map((o) => three[o]), [1, 2, 3, 1, 2, 3, 1, 2]);
  assert.deepEqual(ORGANS.map((o) => tenants(dealt(some([9])), [1])[o]), ORGANS.map(() => 1));
  assert.deepEqual(tenants({}, []), {});
  const folders = some([300, 200, 100, 50]), own: Homes = dealt(folders);
  assert.deepEqual(shared(own, new Map([[1, [1, 4]], [2, [2, 3]]]), folders), { 1: "heart", 2: "lungs" });
  // Two that wish for the same one cannot happen, but one without a wish gets the next free one.
  assert.deepEqual(shared({ 1: "heart" }, new Map([[1, [1]], [2, [2]]]), folders), { 1: "heart", 2: "lungs" });
});

test("a record keeps its own organs, and they can be shared out again", () => {
  const s = new Store(":memory:"); assert.deepEqual(homes(s), {});
  fillSample(s);
  const was = homes(s), all = s.folders(), [a, b] = [...all].sort((x, y) => y.count - x.count);
  assert.equal(was[a.id], "heart"); assert.deepEqual(JSON.parse(s.setting("homes", "")), was);
  s.mergeFolders(a.id, b.id); const after = homes(s);
  assert.equal(after[a.id], "was heart"); assert.equal(after[b.id], "lungs"); assert.ok(Object.values(after).includes("heart"));
  moveHomes(s); assert.equal(homes(s)[b.id], "heart");
  moveHomes(s, after); assert.deepEqual(homes(s), after);
});

test("a project whose merge is undone has its organ again", () => {
  const s = new Store(":memory:"); fillSample(s);
  const was = homes(s), [a, b, c] = s.folders();
  const one = s.change("You", "merged", () => s.mergeFolders(a.id, b.id)).changeId; homes(s);
  const two = s.change("You", "merged", () => s.mergeFolders(b.id, c.id)).changeId; assert.equal(homes(s)[c.id], was[c.id]);
  s.undoLast(two); assert.equal(homes(s)[b.id], "lungs"); s.undoLast(one); assert.deepEqual(homes(s), was);
  // A project that was taken back altogether leaves nothing behind for the next one that gets its number.
  moveHomes(s, { 999: "heart" }); assert.equal(homes(s)[999], undefined);
});

test("in a record that grows, small projects never keep an organ from the large ones", () => {
  const s = new Store(":memory:"), saved = () => JSON.parse(s.setting("homes", "") || "{}");
  const add = (name: string, many: number) => { const id = s.makeFolder(name); for (let i = 0; i < many; i++) s.add({ source: "written", sourceId: `${name}${s.folders().length}${i}`, speaker: "me", text: `${name} ${i}`, ts: 1e12 + i, folderId: id }); return id; };
  for (const name of ["Milk", "Tyres", "Gifts", "Films", "Shoes", "Bread", "Stamps"]) add(name, 1);
  assert.equal(Object.keys(homes(s)).length, 7); moveHomes(s); assert.deepEqual(saved(), {});
  const all = [add("Garden", ENOUGH + 1)]; assert.deepEqual(homes(s), { [all[0]]: "heart" });
  ["Job", "Novel", "House", "Songs", "Maths", "Trips", "Chess"].forEach((name, i) => { all.push(add(name, 160 - i * 10)); assert.deepEqual(homes(s), Object.fromEntries(all.map((id, k) => [id, ORGANS[k]]))); });
  add("Late", 900); assert.deepEqual(saved(), Object.fromEntries(all.map((id, k) => [id, ORGANS[k]])));
});

/** A made-up record: how many entries, how many projects, and how many of them are chats. */
function crowd(count: number, projects: number, unsorted = 0.05, chats = 0.8) {
  const roll = dice(count + projects), folder = Array.from({ length: count }, () => (roll() < unsorted ? 0 : 1 + Math.floor(roll() ** 1.8 * projects))), ts = folder.map(() => Math.floor(roll() * 1e9)), said = folder.map(() => roll() < chats);
  const sizes = some(Array.from({ length: projects }, (_, i) => folder.filter((f) => f === i + 1).length)), lives = tenants(dealt(sizes), sizes.filter((f) => f.count).sort((a, b) => b.count - a.count).map((f) => f.id));
  const talks = said.filter(Boolean).length, body = grownBody(talks, count - talks, true), room = PARTS.map(() => 0); body.zone!.forEach((z) => room[z]++);
  return { folder, ts, said, lives, body, room, order: folder.map((_, i) => i).sort((a, b) => ts[a] - ts[b]) };
}
const lay = (c: ReturnType<typeof crowd>, mixed = true) => { const stalk = c.body.stalk ? c.body.stalk[1] - c.body.stalk[0] : 0; return settle({ folder: c.folder, ts: c.ts, talk: (e) => c.said[e], order: c.order }, c.room, c.lives, mixed, { want: Math.min(c.room[BRAIN], Math.floor(c.order.length * 0.34)), line: c.body.rim! + stalk, seats: (bare, others, extra) => c.room[BRAIN] - stalk + Math.min(stalk, bare + Math.max(extra, Math.min(others, 3))) }).who; };

test("every entry lies in exactly one place, however many there are", () => {
  for (const count of [0, 1, 7, 200, 1864, 4000, 20000]) for (const projects of [1, 3, 40]) for (const [unsorted, chats] of count === 4000 ? [[0.05, 0.8], [1, 1], [0.95, 0.5], [0, 0], [0.5, 1]] : [[0.05, 0.8]]) {
    const c = crowd(count, projects, unsorted, chats), who = lay(c), what = `${count} in ${projects}, ${unsorted}, ${chats}`;
    assert.deepEqual(who.flat().sort((a, b) => a - b), c.folder.map((_, i) => i), what);
    who.forEach((list, z) => assert.ok(list.length <= c.room[z], `${what}: ${PARTS[z].name} has ${list.length} for ${c.room[z]}`));
  }
});

test("each organ is mostly its own project, with some of the others in between", () => {
  for (const [count, projects] of [[1864, 9], [4000, 40], [20000, 40]]) {
    const c = crowd(count, projects), who = lay(c), only = lay(c, false);
    PARTS.forEach((p, z) => {
      if (z <= SKULL) return;
      const own = (l: number[]) => l.filter((e) => c.folder[e] === c.lives[p.key]).length / l.length;
      assert.ok(own(who[z]) > 0.7 && own(who[z]) < 0.95, `${count}: ${p.name} is ${own(who[z])}`); assert.ok(own(only[z]) > (projects < 40 ? 0.9 : 0.6), `${p.name} is ${own(only[z])}`);
    });
  }
});

test("a small project is still found in its organ", () => {
  // One of 41, one of 160, one of 120, and seven with a single entry. The organs are shared by the small ones too.
  const folder = [41, 160, 120, 1, 1, 1, 1, 1].flatMap((n, i) => Array(n).fill(i + 1)), ts = folder.map((_, i) => i), said = folder.map(() => true), lives = Object.fromEntries(ORGANS.map((o, i) => [o, i + 1]));
  const body = grownBody(folder.length, 0, true), room = PARTS.map(() => 0); body.zone!.forEach((z) => room[z]++);
  const who = lay({ folder, ts, said, lives, body, room, order: ts });
  assert.deepEqual(who.flat().sort((a, b) => a - b), ts);
  PARTS.forEach((p, z) => { if (z > SKULL) assert.ok(who[z].some((e) => folder[e] === lives[p.key]), `${p.name} has none of its own`); });
  assert.ok(leads([0, 1, 41], folder, 1)); assert.ok(!leads([0, 41, 42], folder, 1)); assert.ok(!leads([41], folder, 4));
});

test("one more entry finds itself a place and moves nobody", () => {
  const c = crowd(1864, 9), who = lay(c), ids = c.folder.map((_, i) => i + 1), place = new Int32Array(ids.length), own = new Int16Array(c.body.n), labels = Array.from({ length: 10 }, (_, i) => `p${i}`);
  const at: number[][] = PARTS.map(() => []); c.body.zone!.forEach((z, w) => at[z].push(w)); who.forEach((l, z) => l.forEach((e, i) => { place[e] = at[z][i]; own[at[z][i]] = c.folder[e]; }));
  const was: Seats = { body: c.body as Body, key: "", ids, folder: c.folder, of: c.folder, labels, place, own, edge: 0 };
  for (const f of [0, 1, 5, 9]) {
    const next = stay(was, { ...was, ids: [...ids, 9999], folder: [...c.folder, f], of: [...c.folder, f] }, c.lives)!;
    assert.deepEqual([...next.place.slice(0, -1)], [...place]); assert.ok(!place.includes(next.place.at(-1)!)); assert.equal(new Set(next.place).size, ids.length + 1);
  }
  // The names of the projects may come in another order.
  const turned = stay(was, { ...was, labels: [...labels].reverse(), of: c.folder.map((f) => 9 - f) }, c.lives)!; assert.deepEqual([...turned.own], [...own].map((g) => 9 - g));
  assert.equal(stay(was, { ...was, key: "other" }, c.lives), null); assert.equal(stay(null, was, c.lives), null);
  assert.equal(stay(was, { ...was, folder: c.folder.map((f) => (f % 9) + 1) }, c.lives), null, "too much is different");
});

test("in the other shapes one more entry moves nobody either", () => {
  const n = 300, patch = (w: number) => Math.floor(w / 100), ids = Array.from({ length: 240 }, (_, i) => i + 1), place = Int32Array.from(ids, (_, i) => Math.floor(i / 80) * 100 + (i % 80)), folder = ids.map((_, i) => Math.floor(i / 80));
  const pos = Float32Array.from({ length: n * 3 }, (_, i) => (i % 3 ? 0 : Math.floor(i / 3) / 100)), labels = ["none", "a", "b"], own = Int16Array.from({ length: n }, (_, w) => patch(w));
  const was: Seats = { body: { n, pos } as Body, key: "", ids, folder, of: folder, labels, place, own, edge: 0 }, plus = (f: number, stem?: Set<number>, base = was) => stay(base, { ...base, ids: [...base.ids, 9999], folder: [...base.folder, f], of: [...(base.of as number[]), f] }, {}, stem)!;
  for (const f of [0, 1, 2]) { const next = plus(f); assert.deepEqual([...next.place.slice(0, -1)], [...place]); assert.equal(patch(next.place.at(-1)!), f); assert.ok(!place.includes(next.place.at(-1)!)); }
  // What has no project goes into the stem, and nothing else does.
  const stem = new Set([190, 191, 192]); assert.ok(stem.has(plus(0, stem).place.at(-1)!)); assert.ok(!stem.has(plus(1, stem).place.at(-1)!));
  // A body that still grows takes chats in the brain and notes in the spine.
  const zone = Uint8Array.from({ length: n }, (_, w) => (w < 150 ? BRAIN : SPINE)), growing = { ...was, body: { n, pos, zone } as unknown as Body };
  for (const z of [BRAIN, SPINE]) { const next = stay(growing, { ...growing, ids: [...ids, 9999], folder: [...folder, 1], of: [...folder, 1] }, {}, undefined, () => z)!; assert.equal(zone[next.place.at(-1)!], z); }
  // A full shape has no seat left and is laid out anew.
  const full = { ...was, body: { n: 240, pos } as Body, place: Int32Array.from(ids, (_, i) => i), own: own.slice(0, 240) }; assert.equal(plus(1, undefined, full), null);
});
