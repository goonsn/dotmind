/** Dotmind used to be called Brainbow. This brings a record over from then, once. It can go when nobody has one left. */
import { existsSync, mkdirSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { HOME } from "./pipe.ts";
import type { Store } from "./store.ts";

export const OLD = "brainbow";

/** The folder moves whole or not at all. Windows refuses while the old app still has the record open. */
export function moveHome(): boolean {
  const old = join(homedir(), `.${OLD}`);
  if (HOME !== join(homedir(), ".dotmind") || existsSync(join(HOME, "record.db")) || !existsSync(join(old, "record.db"))) return true;
  try {
    // An empty folder may be there already if something looked for Dotmind before it first started.
    if (existsSync(HOME)) renameSync(HOME, `${HOME}-empty-${Date.now()}`);
    renameSync(old, HOME);
  } catch { return false; }
  try { renameSync(join(HOME, `${OLD}-agent`), join(HOME, "dotmind-agent")); } catch { /* it is made again when needed */ }
  return true;
}

/** Keeps a full copy first. What was said in the chats is left as it was. */
export function moveNames(store: Store) {
  if (store.setting("name") === "dotmind") return;
  if (store.count({}) && store.get("SELECT 1 FROM versions WHERE seq = (SELECT MIN(seq) FROM versions)")) {
    const dir = join(HOME, "backup");
    mkdirSync(dir, { recursive: true });
    const copy = join(dir, "record-before-dotmind.db");
    if (!existsSync(copy)) store.copyTo(copy);
  }
  store.tx(() => {
    store.run("UPDATE folders SET by = 'Dotmind' WHERE by = 'Brainbow'");
    store.run("UPDATE changes SET actor = 'Dotmind' WHERE actor = 'Brainbow'");
    const [from] = store.folders().filter((f) => f.name === "Brainbow");
    if (from && !store.folders().some((f) => f.name === "Dotmind")) store.run("UPDATE folders SET name = 'Dotmind' WHERE id = ?", from.id);
    const look = store.setting("look");
    if (look) store.setSetting("look", look.replace(`"palette":"${OLD}"`, '"palette":"dotmind"'));
    // The Claude app would need the extension under its new name.
    store.setSetting("met:claude-app", "0");
    store.setSetting("name", "dotmind");
  });
}
