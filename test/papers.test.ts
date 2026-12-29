import assert from "node:assert/strict";
import { test } from "node:test";
import { strToU8, zipSync } from "fflate";
import { readPaper } from "../server/papers.ts";

test("a table in a Word file comes in row by row", () => {
  const p = (t: string) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`, row = (...c: string[]) => `<w:tr>${c.map((x) => `<w:tc><w:tcPr/>${x}</w:tc>`).join("")}</w:tr>`;
  const xml = `<w:document><w:body>${p("Before")}<w:tbl>${row(p("Part"), p("Price"))}${row(p("Saddle") + p("brown"), p("30"))}</w:tbl>${p("After")}</w:body></w:document>`;
  const [note] = readPaper("letter.docx", zipSync({ "word/document.xml": strToU8(xml) }), 1)!;
  assert.equal(note.body, "Before\n\nPart | Price\n\nSaddle brown | 30\n\nAfter");
});
