import { type Homes, dealt, grown, settled } from "../shared/homes.ts";
import type { Store } from "./store.ts";

/** Projects that went into another one. Only those can come back. */
const merged = (store: Store) => (id: number) => !!store.get("SELECT 1 FROM folders WHERE id = ? AND merged_into IS NOT NULL", id);
/** Which organ each project has. Dealt once by size and kept from then on. While a record has next to nothing in it, nothing is settled yet. */
export function homes(store: Store, folders: { id: number; count: number }[] = store.folders()): Homes {
  const text = store.setting("homes", "");
  let was: Homes | null = null;
  try { was = JSON.parse(text); } catch { /* not dealt yet */ }
  const now = was ? settled(was, folders, merged(store)) : dealt(folders), next = JSON.stringify(now);
  if (next !== text && (was || grown(folders))) store.setSetting("homes", next);
  return now;
}
/** Shares them out again by today's sizes, or puts back how they were. */
export function moveHomes(store: Store, back?: Homes) {
  const folders = store.folders();
  store.setSetting("homes", back && typeof back === "object" ? JSON.stringify(settled(back, folders, merged(store))) : grown(folders) ? JSON.stringify(dealt(folders)) : "");
}
