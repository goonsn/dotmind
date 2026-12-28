/** The app was called Brainbow at first. This brings a record over from then, once. It can go when nobody has one left. */
import { existsSync, mkdirSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { HOME } from "./pipe.ts";
import { signAnew } from "./names.ts";
import type { Store } from "./store.ts";

const FIRST = "brainbow";

/** The folder moves whole or not at all. Windows refuses while the old app still has the record open. */
export function moveHome(): boolean {
  const old = join(homedir(), `.${FIRST}`);
  if (HOME !== join(homedir(), ".dotmind") || existsSync(join(HOME, "record.db")) || !existsSync(join(old, "record.db"))) return true;
  try {
    // An empty folder may be there already if something looked for the app before it first started.
    if (existsSync(HOME)) renameSync(HOME, `${HOME}-empty-${Date.now()}`);
    renameSync(old, HOME);
  } catch { return false; }
  try { renameSync(join(HOME, `${FIRST}-agent`), join(HOME, "dotmind-agent")); } catch { /* it is made again when needed */ }
  return true;
}

/** Keeps a full copy first. What was said in the chats is left as it was, and so are the names of your projects. */
export function moveNames(store: Store) {
  if (store.setting("name") !== "dotmind" && store.get("SELECT 1 FROM folders WHERE by = 'Brainbow'")) {
    const dir = join(HOME, "backup");
    mkdirSync(dir, { recursive: true });
    const copy = join(dir, "record-before-dotmind.db");
    if (!existsSync(copy)) store.copyTo(copy);
    const look = store.setting("look");
    if (look) store.setSetting("look", look.replace(`"palette":"${FIRST}"`, '"palette":"dotmind"'));
    // The Claude app would need the extension under its new name.
    store.setSetting("met:claude-app", "0");
  }
  signAnew(store);
}
