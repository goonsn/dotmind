import assert from "node:assert/strict";
import { test } from "node:test";
import { readHanded, wordsOf } from "../shared/handed.ts";

test("a page that is shared keeps its name and its address, and nothing stands there twice", () => {
  assert.equal(wordsOf("How moss grows", "https://example.org/moss"), "How moss grows\nhttps://example.org/moss");
  assert.equal(wordsOf("How moss grows", "How moss grows https://example.org/moss"), "How moss grows https://example.org/moss");
  assert.equal(wordsOf("", " just words\r\nand more "), "just words\nand more");
  assert.equal(wordsOf("Only a name", undefined), "Only a name");
  assert.equal(wordsOf(null, 7), "");
});

test("what other apps hand over is read with care", () => {
  assert.deepEqual(readHanded("not json"), []);
  assert.deepEqual(readHanded("{}"), []);
  assert.deepEqual(readHanded(JSON.stringify([null, {}, { title: "", text: " ", files: [] }])), []);
  const [h] = readHanded(JSON.stringify([{ text: "hello", files: [{ at: "/shared/0", name: "../../notes.md", size: 12 }, { at: "/kept/record.gz", name: "x" }, { at: "https://example.org", name: "y" }, { at: "/shared/1", name: "", size: -1 }] }]));
  assert.deepEqual(h, { words: "hello", files: [{ at: "/shared/0", name: "notes.md", size: 12 }, { at: "/shared/1", name: "A file", size: 0 }] });
});
