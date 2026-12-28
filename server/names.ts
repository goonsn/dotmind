import type { Store } from "./store.ts";

/** The app's name, and what it was called before: Brainbow, then Dotmind. The folder with the record is still .dotmind, because assistants look there. */
export const NAME = "mindspeck", OLD = ["brainbow", "dotmind"];

/** What the app did by itself is signed with its name. */
export function signAnew(store: Store) {
  if (store.setting("name") === NAME) return;
  store.tx(() => {
    store.run("UPDATE folders SET by = 'Mindspeck' WHERE by IN ('Brainbow', 'Dotmind')");
    store.run("UPDATE changes SET actor = 'Mindspeck' WHERE actor IN ('Brainbow', 'Dotmind')");
    store.setSetting("name", NAME);
  });
}
