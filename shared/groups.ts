import type { BrainData, Folder } from "./types.ts";
import { key, tr } from "./lang.ts";

/** The big groups that projects are gathered into, until you sort them yourself. `name` is what a project's own name gives away, `words` is what its notes talk about. */
export const GROUPS: { name: string; hint: RegExp; words: string }[] = [
  { name: "Games", hint: /\b(?:gam(?:e|es|ing)|mods?|modding|roblox|steam|minecraft|play ?station|xbox|nintendo|switch|wii|emulat\w*|vr|quest|console|rog|ally|esports?|chess|heist|dungeon|arcade|sm2)\b|ps[1-5]\b/i, words: "game games gameplay mod mods modding roblox minecraft playstation ps5 xbox nintendo wii emulator unity unreal multiplayer boss weapon" },
  { name: "Apps and code", hint: /\b(?:apps?|code|coding|dev|software|website|web|cli|api|repo|rust|python|script|bot|plugin|themes?|manager|tech|programming|server|jellyfin|account|claude|chatgpt|ai)\b|\w-rs\b/i, words: "app code rust python typescript javascript flutter electron tauri github repo compile commit api cli database react sqlite" },
  { name: "Making things", hint: /\b(?:3d print\w*|print\w*|cad|diy|e-?bikes?|build|solder\w*|electronics|robot\w*|synth|wood\w*|repair|conversion|workshop|car|bike|boat)\b/i, words: "printer filament motor battery wiring solder voltage screws bearing torque welding wheel" },
  { name: "Health and food", hint: /\b(?:health|medic\w*|doctor|gym|fitness|sleep|diet|food|cook\w*|recipes?|kitchen|nutrition|run(?:ning)?|therapy|skin|garden)\b/i, words: "doctor symptoms pain medicine vitamin sleep recipe cook oven chicken rice sauce fridge calories protein" },
  { name: "School and learning", hint: /\b(?:school|stud(?:y|ies)|homework|exams?|class|course|college|university|learn\w*|languages?|math\w*|physics|chemistry|biology|history|essay|thesis|research|spanish|arabic|english)\b/i, words: "homework exam essay teacher equation school assignment chapter theorem grade quiz" },
  { name: "Shows and books", hint: /\b(?:anime|manga|tv|shows?|movies?|films?|series|novels?|books?|music|songs?|comics?|reading|youtube|slave|mysteries|after effects|video|photo\w*|art|design)\b/i, words: "anime manga episode season movie novel character characters plot author series actor song" },
  { name: "Home and trips", hint: /\b(?:trips?|travel\w*|holiday|flights?|hotel|bali|home|house|family|pets?|dog|cat|furniture|moving)\b/i, words: "flight hotel airport visa trip itinerary house family garden furniture" },
  { name: "Money and shopping", hint: /\b(?:shop\w*|buy\w*|money|budget|bank\w*|tax\w*|invest\w*|stocks?|crypto|finance|deals?|orders?)\b/i, words: "price buy shipping order refund budget warranty cheaper store" },
  { name: "Work", hint: /\b(?:work|job|career|business|clients?|sales|startup|company|marketing|meetings?|cv|resume|office)\b/i, words: "client meeting invoice deadline manager colleague salary interview marketing" },
  { name: "Notes to self", hint: /\b(?:ideas?|problems?|lessons?|decisions?|notes?|journal|diary|vault|todo|inbox|thoughts?|plans?|log)\b/i, words: "" },
];
export const REST = "Everything else";
/** The five big folders, and what each is made of. */
export const BIG: [string, string[]][] = [
  [key("Games and shows"), ["Games", "Shows and books"]], [key("Apps and making"), ["Apps and code", "Making things"]], [key("Life and home"), ["Health and food", "Home and trips", "Money and shopping"]],
  [key("School and work"), ["School and learning", "Work"]], [key("Notes and the rest"), ["Notes to self", REST]],
];
const LAST = BIG[BIG.length - 1][0], known = BIG.map(([n]) => n);
export const bigOf = (name: string) => BIG.find(([, of]) => of.includes(name))?.[0] ?? name;
/** The big folder a project is in. */
export const homeOf = (map: GroupMap, id: number) => bigOf(map[id] ?? REST);
/** What a big folder is called: your name for it, or its own. */
export const calledIn = (map: GroupMap, group: string) => map[`as:${group}`] ?? tr(group);
/** Which group each project is in, by its number. Only your own choices are kept; the rest is worked out. "as:" and a group is the name you gave that group. */
export type GroupMap = Record<string, string>;
export const byName = (name: string) => GROUPS.find((g) => g.hint.test(name.replace(/[_-]+(?=[A-Z])/g, " ")))?.name;
/** From how often each group's words turn up in a project. The share is weighed against the whole record, so common words count for little. */
export function guessGroups(folders: { id: number; name: string; count: number }[], hits: Map<string, Map<number, number>>): GroupMap {
  const all = folders.reduce((n, f) => n + f.count, 0) || 1, out: GroupMap = {};
  for (const f of folders) {
    let best = byName(f.name), top = 0;
    // A handful of entries says too little to go by.
    if (!best && f.count >= 6) for (const [name, by] of hits) {
      const n = by.get(f.id) ?? 0, usual = ([...by.values()].reduce((a, b) => a + b, 0) + 1) / all, here = n / (f.count || 1), score = here * Math.sqrt(here / usual);
      if (n && here > 0.12 && score > top) { top = score; best = name; }
    }
    out[f.id] = best ?? REST;
  }
  return out;
}
/** Every big folder there is right now: the five, then the ones you made. */
export const groupNames = (map: GroupMap) => [...known, ...new Set(Object.entries(map).filter(([k]) => /^\d+$/.test(k)).map(([, n]) => bigOf(n)).filter((n) => !known.includes(n)).sort((a, b) => a.localeCompare(b)))];
export interface Gathered { brain: BrainData; folders: Folder[]; /** The projects in each big folder. */ of: Map<number, number[]>; /** The big folder each project is in. */ at: Map<number, number>; /** What each is called underneath, whatever you named it. */ key: Map<number, string> }
/** The same record with each project's entries handed to its big folder, so everything that draws projects can draw those. */
export function gather(brain: BrainData, folders: Folder[], map: GroupMap): Gathered {
  const names = groupNames(map), last = names.indexOf(LAST) + 1, of = new Map<number, number[]>(), at = new Map<number, number>(), count = new Map<number, number>();
  for (const f of folders) {
    const g = names.indexOf(homeOf(map, f.id)) + 1 || last, l = of.get(g);
    at.set(f.id, g); count.set(g, (count.get(g) ?? 0) + f.count);
    if (l) l.push(f.id); else of.set(g, [f.id]);
  }
  return {
    brain: { ...brain, folder: brain.folder.map((f) => (f ? at.get(f) ?? last : 0)) }, of, at, key: new Map(names.map((n, i) => [i + 1, n])),
    folders: names.map((name, i) => ({ id: i + 1, name: calledIn(map, name), color: i, aliases: [], count: count.get(i + 1) ?? 0 })).filter((f) => of.has(f.id)).sort((a, b) => b.count - a.count),
  };
}
