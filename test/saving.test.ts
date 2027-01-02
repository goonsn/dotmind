import assert from "node:assert/strict";
import { test } from "node:test";
import { strToU8, zipSync } from "fflate";
import type { View } from "../shared/types.ts";
import { ACTION, SAVING, mcpTools } from "../server/actions.ts";
import { takeFile } from "../server/importers.ts";
import { Store } from "../server/store.ts";

const view: View = { screen: "brain", filter: {} };
const save = (store: Store, args: object, actor = "Claude") => ACTION.get(SAVING)!.run({ store, actor, view }, args).text;
const chatOf = (text: string) => /\bc\d+\b/.exec(text)![0];
const bring = (s: Store, chat: object) => takeFile(s, "export.zip", Buffer.from(zipSync({ "conversations.json": strToU8(JSON.stringify([chat])) })));

test("only apps that need it are offered the saving tool", () => {
  assert.ok(!mcpTools(false).some((t) => t.name === SAVING));
  assert.ok(mcpTools(true).some((t) => t.name === SAVING));
});

test("a conversation is saved as one chat", () => {
  const s = new Store(":memory:");
  const chat = chatOf(save(s, { asked: "Which knot holds a boat?", answer: "A bowline.", title: "Boats" }));
  assert.equal(chatOf(save(s, { asked: "And in the rain?", answer: "Still a bowline.", chat })), chat);
  save(s, { asked: "And in the rain?", answer: "Still a bowline.", chat });
  assert.equal(s.count({}), 4);
  assert.equal(s.count({ speaker: "me" }), 2);
  // The same short message again, with another answer, is a message of its own.
  save(s, { asked: "And in the rain?", answer: "Then a double one.", chat });
  assert.equal(s.count({}), 6);
  assert.notEqual(chatOf(save(s, { asked: "Something else", answer: "Yes.", chat: "c999" })), chat);
  assert.ok(s.verify().ok);
});

test("nobody can write into a chat from elsewhere", () => {
  const s = new Store(":memory:");
  const other = s.thread("claude-code", "x", "Private work");
  assert.notEqual(chatOf(save(s, { asked: "Hi", answer: "Hello.", chat: `c${other}` })), `c${other}`);
});

test("switched off means nothing is kept", () => {
  const s = new Store(":memory:");
  s.setSetting("live:claude-app", "off");
  save(s, { asked: "Hi", answer: "Hello." });
  assert.equal(s.count({}), 0);
});

test("an export completes the chats that were saved live", () => {
  const s = new Store(":memory:");
  const chat = chatOf(save(s, { asked: "Which knot holds a boat?", answer: "A bowline.", title: "Knots" }));
  save(s, { asked: "Rain, reworded by Claude", answer: "Still a bowline.", chat });
  const other = chatOf(save(s, { asked: "Unrelated", answer: "Fine.", title: "Other" }));
  const base = Date.now(), at = (n: number) => new Date(base - 5000 + n * 1000).toISOString();
  // Both were saved a moment ago, so the second question sits just before its answer.
  s.run("UPDATE entries SET ts = ts - 3000 WHERE text IN ('Which knot holds a boat?', 'A bowline.')");
  const full = {
    uuid: "k1", name: "Boats", chat_messages: [
      { uuid: "m1", sender: "human", text: "Which knot holds a boat?", created_at: at(0) },
      { uuid: "m2", sender: "assistant", text: "A bowline. Here is how to tie it.", created_at: at(1) },
      { uuid: "m3", sender: "human", text: "And in the rain?", created_at: at(3) },
      { uuid: "m4", sender: "assistant", text: "Still a bowline, but pull it tight.", created_at: at(4) },
    ],
  };
  bring(s, full);
  assert.equal(s.count({}), 6);
  const texts = s.threadEntries(Number(chat.slice(1))).map((e) => e.text);
  assert.deepEqual(texts, ["Which knot holds a boat?", "A bowline. Here is how to tie it.", "And in the rain?", "Still a bowline, but pull it tight."]);
  bring(s, full);
  assert.equal(s.count({}), 6);
  assert.equal(s.threadEntries(Number(other.slice(1))).length, 2);
  // The chat goes on, and the next export finds it again.
  save(s, { asked: "Thanks!", answer: "Any time.", chat });
  full.chat_messages.push({ uuid: "m5", sender: "human", text: "Thanks!", created_at: new Date().toISOString() }, { uuid: "m6", sender: "assistant", text: "Any time. Fair winds.", created_at: new Date(Date.now() + 900).toISOString() });
  bring(s, full);
  assert.equal(s.count({}), 8);
  assert.equal(s.threadEntries(Number(chat.slice(1))).length, 6);
  assert.ok(s.verify().ok);
});
