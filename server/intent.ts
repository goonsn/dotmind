import { BODIES, type BodyName, THEMES, colour } from "../shared/look.ts";
import { KINDS, type KindName } from "../shared/sight.ts";
import { type Dim, type Form, SOURCE_NAMES } from "../shared/types.ts";
import { ACTION, type Ctx, type Result, entries, low as lower, placeOf, sentenceWith } from "./actions.ts";
import { count, findPeriod } from "./say.ts";
import { TAGS } from "./words.ts";
import { inEnglish, key, lang, place, small, tr } from "../shared/lang.ts";

/** What the app itself offers to say. In another language these are turned back into English, so the one with more words comes before the one it holds. */
export const COMMANDS = [
  key("Show me everything about {0}"), key("Show me everything from {0}"), key("Show everything"), key("Show the timeline"), key("Show clock"),
  key("Make a table of projects by month"), key("Make a table of sources by month"), key("How has my focus changed over time?"), key("Bring my notes up to date"),
  key("Go through my out-of-date notes one by one. Read the newer entries for each, then update the lines that changed or mark the note as still right."),
  key("Sum up where I was in the conversation “{0}”."), key("Sum up where I was with {0}."), key("When did I first mention {0}?"), key("Where was I with {0}?"), key("What's still open?"), key("Where did I change my mind?"),
  key("Sort my chats into projects"), key("Sort everything into folders"), key("Remember that {0}"),
  key("Merge {0} into {1}"), key("Rename {0} to {1}"), key("Make a project called {0}"), key("File this in {0}"), key("File this conversation in {0}"), key("Tag this as an idea"),
  key("Add a note {0}: {1}"), key("Add a note {0}:"), key("Add a note"), key("It should say {0}, not {1}"), key("This isn't mine"), key("Undo the last {0} changes"),
  key("Dark mode"), key("Light mode"), key("Whole body"), key("Open bring in"), key("Open connections"), key("Find {0}"), key("Show me {0}"),
  key("Yes"), key("No"), key("Not now"), key("Undo"), key("Help"), key("Hello"), key("Thanks"),
] as const;
type Command = (typeof COMMANDS)[number];
/** One of those, the way it is written in the middle of a sentence. */
const cmd = (c: Command, ...values: unknown[]) => small(tr(c, ...values));
const DOTS = "…";
/** Turns what the app offered in another language back into the English this understands. */
export function heardAs(input: string): string {
  if (lang === "en") return input;
  // The window puts these words before a thought of any length.
  const start = tr("Remember that"), text = input.trimStart();
  const said = start !== "Remember that" && text.toLocaleLowerCase(lang).startsWith(`${start.toLocaleLowerCase(lang)} `) ? `Remember that ${text.slice(start.length + 1)}` : inEnglish(input, COMMANDS);
  if (said === input) return said;
  // A month inside it goes by its own name there.
  const month = (at: string, i: number) => new Date(2024, i, 15).toLocaleDateString(at, { month: "long" });
  for (let i = 0; i < 12; i++) { const got = said.match(new RegExp(`^(Show me everything from )${month(place("en"), i)}(?: del?)? (\\d{4})$`, "iu")); if (got) return `${got[1]}${month("en", i)} ${got[2]}`; }
  return said;
}

/** What the window says and does when no AI is chosen: plain patterns over the same actions. */
export interface Step { call: string; args: any; say: (r: Result, c: Ctx) => string }
/** `guess` marks a sentence that wasn't clearly a command, so a real assistant should answer it if there is one. `then` is what a "yes" to the question does. */
export interface Reply { steps: Step[]; ask?: string; then?: { call: string; args: any }; guess?: boolean }

const DIM_NAMES: [RegExp, Dim][] = [
  [/^(?:projects?|folders?|topics?)$/, "folder"], [/^months?$/, "month"], [/^weeks?$/, "week"],
  [/^(?:weekdays?|days?(?: of the week)?)$/, "weekday"], [/^(?:hours?|times?(?: of day)?)$/, "hour"],
  [/^(?:sources?|apps?|where)$/, "source"], [/^(?:speakers?|who|whose words|people)$/, "speaker"], [/^(?:tags?|kinds?)$/, "tag"],
];
const DIM_SAID: Partial<Record<Dim, string>> = { folder: key("Projects"), month: key("Months"), week: key("Weeks"), weekday: key("Weekdays"), hour: key("Hours"), source: key("Sources"), speaker: key("People"), tag: key("Tags") };
const dim = (s: string) => DIM_NAMES.find(([re]) => re.test(s.trim().replace(/^the /, "")))?.[1];
const clean = (s: string) => s.trim().replace(/^["“'‘]|["”'’]$/g, "").replace(/[.?!]+$/, "").trim();
const same = (r: Result) => r.text;
const upper = (s: string) => s.replace(/^./u, (x) => x.toUpperCase());
const date = (t: number) => new Date(t).toLocaleDateString(place("en-GB"), { day: "numeric", month: "long", year: "numeric" });
const cells = (form: Form) => (form === "dots" ? tr("Each dot is one entry.") : tr("Hover a cell for its count."));
/** The words without the stretch of time in them. */
const without = (s: string, part?: string) => (part ? s.replace(new RegExp(part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ") : s);
const kept: Step["say"] = (r, c) => {
  const e = r.view?.entry ? c.store.entry(r.view.entry) : null, f = e?.folderId ? c.store.folders().find((x) => x.id === e.folderId) : null;
  return !e ? r.text : f ? tr("Kept. It is in {0}.", f.name) : tr("Kept. It has no project yet.");
};
const SAY: Record<string, Step["say"]> = {
  remember: kept, correct_entry: () => tr("Corrected. Your first wording stays in its history."),
  merge_folders: (_r, _c) => tr("They are one project now. The old name still finds it, and “{0}” takes this back.", cmd("Undo")),
};

const ASKING = /^(?:what|when|who|whose|where|which|why|how|is|are|was|were|am|do|does|did|can|could|should|would|will|has|have)\b/;
/** What needs somebody who understands it. */
const NEEDS = /^(?:why|summari[sz]e|sum up|explain|compare|translate|rewrite|draft|give me (?:a |the )?(?:summary|overview)|(?:make|write) (?:me )?(?:a |the )?(?:summary|overview)|how (?:do|does|did|can|could|should|would|is|are|was|were|has|have|will|much|long)|(?:is|are|was|were|does|do|did|should|would|will|can|could) (?:the|my|i|we|it|there|this|that)|what (?:connects|links|is this|does this|day|time|model)|what (?:should|could|would|shall) (?:i|we)|who (?:do|did|does))\b/;
const AI_ONLY = key("That needs an AI. Without one I can show entries, tables and notes.");

/** Other words for the parts of the body. */
const ORGANS: [BodyName, RegExp][] = [["grown", /^(?:whole |full |entire |growing |human |nervous )?body$/], ["nerves", /^(?:whole |full )?nervous system$/], ["thyroid", /^thyroid gland$/], ["kidneys", /^kidney$/], ["stomach", /^(?:belly|tummy)$/], ["gut", /^(?:guts|bowels?|intestine|colon)$/], ["gallbladder", /^(?:gall(?: bladder)?|bile ducts?)$/], ["ear", /^(?:ears?|cochlea)$/], ["hand", /^hands$/], ["foot", /^(?:feet|ankle)$/], ["skeleton", /^(?:skeletons|bones)$/], ["airways", /^(?:airway|windpipe|bronchi|trachea)$/], ["lungs", /^lung$/]];

export function understand(input: string, c: Ctx, pending?: Reply["then"]): Reply {
  input = heardAs(input);
  if (input.length > 1500) return pasted(input.trim(), c);
  const plain = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[.!\s]+$/, "").replace(/,? (?:please|for me)$/, "");
  const heard = plain(input.trim());
  const text = input.trim().replace(/^(?:(?:please|hey|hi|ok(?:ay)?|now|so|and|can you|could you|would you|will you|i want you to|i'd like you to|i would like you to|then|also|no,? i mean[t]?|i mean[t]?)\b[, ]*)+(?=\S)/i, "").replace(/^(show (?:me )?)my (week|month)(?=[.!]*$)/i, "$1this $2");
  const low = plain(text), asks = /\?\s*$/.test(text), polite = /^(?:can|could|would|will) you\b/.test(heard);
  const one = (call: string, args: any, say: Step["say"] = same): Reply => ({ steps: [{ call, args, say }] });
  const ask = (said: string, then?: Reply["then"]): Reply => ({ steps: [], ask: said, ...(then && { then }) });
  const folders = () => c.store.folders(), bareName = (s: string) => clean(s).toLowerCase().replace(/^(?:the|my) /, "").replace(/ (?:folder|project)$/, "");
  /** A folder called exactly this. Only a part of a name may just as well be a word to look for. */
  const exact = (s: string) => { const all = folders(), whole = clean(s).toLowerCase(), want = bareName(s); return all.find((f) => f.name.toLowerCase() === whole) ?? (want ? all.find((f) => [f.name, ...f.aliases].some((n) => n.toLowerCase() === want || n.toLowerCase().replace(/^(?:the|my) /, "") === want)) : undefined); };
  /** The one project whose name has all of these words: "the synth" for Synth build. */
  const partly = (s: string) => { const want = bareName(s).split(/\s+/).filter(Boolean), hit = want.join("").length > 3 ? folders().filter((f) => { const has = f.name.toLowerCase().split(/[^\p{L}\p{N}]+/u); return want.every((w) => has.includes(w)); }) : []; return hit.length === 1 ? hit[0] : undefined; };
  const near = (s: string) => exact(s) ?? c.store.findFolder(clean(s));
  const missing = (s: string) => ask(noProject(c, clean(s)));
  let m: RegExpMatchArray | null;

  if (pending && /^(?:yes|yep|yeah|yup|sure|ok|okay|do it|do that|go ahead|please|please do|correct|right|that's right)(?:,? (?:please|do it|do that|go ahead|thanks|thank you|sure))*$/.test(heard)) return one(pending.call, pending.args, SAY[pending.call]);
  if (/^(?:no|nope|nah|not now|later|cancel|never ?mind|don't|leave it)(?:,? (?:thanks|thank you|not now|leave it|don't))*$/.test(heard)) return ask(tr("Nothing was changed."));
  if (/^(?:yes|yep|yeah|ok|okay|sure)$/.test(heard)) return { ...ask(help()), guess: true };
  if (/^(?:hi|hiya|hello|hey|good (?:morning|afternoon|evening|day))(?: there| again)?$/.test(heard)) return { ...ask(`${tr("Hello.")} ${help()}`), guess: true };
  if (/^(?:thanks|thank you|thx|cheers|great|perfect|nice|cool|good)(?: (?:a lot|very much|so much|you|thanks))*$/.test(heard)) return { ...ask(tr("You're welcome.")), guess: true };
  if (/^(?:help(?: me)?|[^\p{L}\p{N}]*|what (?:can|do) (?:you|i) (?:do|say|ask|type)(?: here)?|what can i ask you|how (?:does|do) (?:this|it|you|i use this) ?(?:work)?|show me what you can do|commands?|examples?)[^\p{L}\p{N}]*$/u.test(heard)) return { ...ask(help()), guess: true };

  if (/^(?:undo|take (?:that|it) back|put (?:that|it) back|go back to (?:how|what) it was)(?: (?:that|it|this|the last (?:one|change|thing)|my last change|again))*$/.test(low)) return one("undo", {});
  if ((m = low.match(/^(?:undo|take back) (?:the |my )?last (\d+|two|three|four|five|few)(?: (?:changes|things|ones))?$/))) {
    const n = Math.min(10, { two: 2, three: 3, four: 4, five: 5, few: 3 }[m[1]] ?? +m[1]);
    return n < 1 ? ask(tr("Nothing was changed.")) : { steps: Array.from({ length: n }, () => ({ call: "undo", args: {}, say: same })) };
  }
  if (/^undo\b/.test(low) && !asks) return ask(tr("I can take back the last change, or the last few: “{0}”. Connections lists every change with its own Undo.", cmd("Undo the last {0} changes", 3)));
  if (/^redo\b/.test(low)) return ask(tr("There is no redo. Tell me what you want changed and I'll do it again."));

  if (/^(?:(?:make|build|create|show|give|draw|open|do|put|get|i (?:want|need)|an?|the|my|another|table|grid|chart|heat ?map|bars?)\b)/.test(low) && (m = low.match(/\b(?:table|grid|chart|heat ?map|bars?)\b.*?\b(?:of )?([\w ]+?) (?:by|per|against|across) ([\w ]+?)(?: (?:for|in|of|from|during|since|last|this|with|as|using)\b.*)?$/))) {
    const rows = dim(m[1].split(/\bof\b/).pop()!);
    const cols = dim(m[2]);
    if (rows && !cols) return ask(tr("I can't count by “{0}”. Projects, months, weeks, weekdays, hours, sources, people and tags work.", m[2].trim()));
    if (rows && cols) {
      const form: Form = /heat/.test(low) ? "heat" : /\bbars?\b/.test(low) ? "bars" : /number|count/.test(low) ? "numbers" : "dots";
      const rest = low.slice(low.indexOf(m[2], low.indexOf(m[1])) + m[2].length);
      const args: any = { rows, cols, form };
      const p = findPeriod(rest);
      if (p) args.period = p.match;
      const left = rest.replace(p?.match ?? "", "").match(/ for (.+)$/)?.[1].replace(/(?:[, ]+(?:please|thanks))+$/, "") ?? "", f = left && near(left);
      if (f) args.folder = f.name;
      // Better no table than one that quietly has everything in it.
      else if (left && !/^(?:me|us|it|this|that|all|everything|everyone|a|an|(?:my|the)(?: whole| entire)? (?:record|brain|notes|projects|chats))\b/.test(left)) return missing(left.replace(/^(?:the|my) /, ""));
      return one("table", args, () => `${tr("{0} run down the side and {1} across.", tr(DIM_SAID[rows]!), lower(tr(DIM_SAID[cols]!)))} ${cells(form)}`);
    }
  }

  // Without two properties to count by it is a table of everything, or of one subject.
  if ((m = text.match(/^(?:(?:please|now|ok(?:ay)?|hey|can you|could you|i want(?: you to)?|i need)[, ]+)*(?:(?:build|make|create|show|give|draw|open|do|put)\b(?: me| up| together)?\s+)?(?:an?|the|my|another|one)?\s*(?:new |big |full |whole |dot(?:ted)? |heat ?|bar )*(?:table|heat ?map|(?:chart|grid)(?= (?:of|on|about|for)\b))(?: with (?:dots|numbers|bars))?(?:\s+(?:of|on|about|for|with|from|that shows|showing|comparing)\s+(.+))?$/i)) && !asks && (m[1] || /^(?:[\w ,]*\b(?:build|make|create|draw|give|want|need|another|new)\b)/i.test(text))) {
    const by = m[1]?.match(/^(.+?) (?:by|per) ([\w ]+?)(?: (?:for|in|from|during|since|last|this|with|as|using)\b.*)?$/i), cols = by && dim(by[2].toLowerCase());
    if (cols) m[1] = m[1].replace(new RegExp(` (?:by|per) ${by![2]}`, "i"), "");
    const p = m[1] ? findPeriod(m[1]) : null, form: Form = /heat/.test(low) ? "heat" : /\bbars?\b/.test(low) ? "bars" : /\bnumbers?\b|\bcounts?\b/.test(low) ? "numbers" : "dots";
    const about = clean((p ? m[1].replace(p.match, " ") : m[1] ?? "").replace(/[.!?]+$/, "").replace(/\s+(?:with|as|in|using) (?:dots|numbers|bars|counts)$/i, "").replace(/\s+(?:from|in|during|on|since)\s*$/i, "")
      .replace(/^(?:absolutely |just )?(?:(?:what|everything|anything|all|every ?thing|entries|stuff|things)\b\s*)?(?:(?:that |which )?(?:i|we)(?:'ve| have)? (?:said|wrote|written|know|did|done|have|got)\b\s*)?(?:(?:about|on|for|in|from|with|regarding|related to|to do with)\b\s*)?(?:the |my |all )?/i, "").replace(/^(?:entries|notes|chats|record|messages|stuff|things|there is|i have|of it|it|day|week|month|year|days|time|life)$/i, ""));
    // "A chart of sources" counts by them.
    const by1 = !cols && dim(about.toLowerCase());
    if (by1) return one("table", { rows: by1, ...(p && { period: p.match }), form }, (r) => (r.view ? `${tr("The table is open, with {0} down the side.", lower(tr(DIM_SAID[by1]!)))} ${cells(form)}` : tr("There is nothing to put in it.")));
    return one("table", { ...(about && { about }), ...(cols && { cols }), ...(p && { period: p.match }), form }, (r) => (r.view ? `${r.some ? tr("Nothing has all of those words, so this is a table of the entries with some of them.") : about ? tr("The table is open, with everything on {0}.", about) : tr("The table is open.")} ${cells(form)}` : tr("Nothing in your record matches “{0}”, so there is no table to show.", about)));
  }

  const titled = (s: string) => clean(s.replace(/^(?:called|named|titled|about|on)\s+/i, "")), linesOf = (s: string) => s.trim().split(/\r?\n/).map((t) => ({ text: t.trimEnd() }));
    const noteCalled = (s: string) => c.store.notes().find((n) => n.title.toLowerCase() === titled(s).toLowerCase());
  if ((m = text.match(/^(?:please )?(?:add|write|make|create|start) (?:a |an |this )?(?:new )?note\s+([^:\n]{1,120}?)\s*[:\n]\s*(\S[\s\S]*)$/i)) || (m = text.match(/^(?:please )?add to (?:the |my )?note\s+([^:\n]{1,120}?)\s*[:\n]\s*(\S[\s\S]*)$/i))) {
    const old = noteCalled(m[1]), title = old?.title ?? titled(m[1]);
    if (!old && /^(?:please )?add to/i.test(text)) return { steps: [], ask: tr("There is no note called “{0}”. “{1}” and its text makes one.", title, tr("Add a note {0}:", title)) };
    return old ? one("edit_note", { title, add: linesOf(m[2]) }, () => tr("Added that to {0}.", title)) : one("write_note", { title: title.replace(/^./, (x) => x.toUpperCase()), lines: linesOf(m[2]) }, () => tr("{0} is in your notes.", title.replace(/^./, (x) => x.toUpperCase())));
  }
  if ((m = text.match(/^(?:please )?(?:remove|delete|drop) (?:the |my )?note\s+(.+)$/i))) {
    const old = noteCalled(m[1]);
    return old ? one("remove_note", { title: old.title }, () => tr("Removed {0}.", old.title)) : { steps: [], ask: tr("There is no note called “{0}”.", titled(m[1])) };
  }

  if (/^(?:please )?(?:add|write|make|create|start|open|new) (?:me )?(?:a |an |another )?(?:new )?note\b/.test(low) && !/^open/.test(low)) return ask(tr("Say “{0}”, its title, a colon and its text. Without an AI I can't write it for you.", cmd("Add a note")));

  const alike = !asks && low.match(/^(.+?) and (.+?) (?:are|is) (?:really |actually |all )?(?:the )?same(?: (?:project|folder|thing))?$/);
  if ((m = low.match(/^(?:merge|join|combine) (.+?) (into|with|and) (.+)$/)) || (alike && (exact(alike[1]) || exact(alike[2]) || (near(alike[1]) && near(alike[2]))) && (m = [alike[0], alike[1], "and", alike[2]] as RegExpMatchArray))) {
    const [a, b] = [near(m[1]), near(m[3])];
    if (!a || !b) return missing(a ? m[3] : m[1]);
    if (a.id === b.id) return ask(tr("Those are the same project already."));
    // "Into" says which one stays. Otherwise it is the bigger one.
    const [from, into] = m[2] !== "into" && a.count > b.count ? [b, a] : [a, b], args = { from: from.name, into: into.name };
    // "Chess and Garden are the same" can be a remark just as well.
    if (!/^(?:merge|join|combine)\b|\bsame (?:project|folder)$/.test(low) || !exact(m[1]) || !exact(m[3])) return ask(tr("That would make {0} a part of {1}. Shall I?", from.name, into.name), { call: "merge_folders", args });
    return one("merge_folders", args, () => tr("{0} is now part of {1}. Its old name still finds it, and “{2}” takes this back.", from.name, into.name, cmd("Undo")));
  }
  if ((m = low.match(/^(rename|merge)\b(?!.* (?:to|as|into|and|with) \S)/))) return ask(m[1] === "rename" ? tr("What should it be called? Say “{0}”.", cmd("Rename {0} to {1}", tr("Chess"), tr("Games"))) : tr("Which two? Say “{0}”.", cmd("Merge {0} into {1}", tr("Chess"), tr("Games"))));
  if (/^(?:tag|mark) (?!this|it\b|these|them|that).+ (?:as|with) \S/.test(low)) return ask(tr("I can tag one entry at a time. Open it, then say “{0}”.", cmd("Tag this as an idea")));
  if ((m = low.match(/^(?:so |and |ok |okay )?(?:where (?:was|were|am) (?:i|we)|where did (?:i|we) (?:leave off|stop|get to)|pick up where i left off)(?: (with|on|in) (.+?))?\??$/)) && (!m[2] || m[1] === "with" || exact(m[2]) || (partly(m[2]) && !findPeriod(m[2])))) {
    const f = m[2] ? exact(m[2]) ?? partly(m[2]) : undefined;
    if (m[2] && !f) return missing(m[2]);
    return one("where_was_i", f ? { folder: f.name } : {}, (r) => r.told ?? tr("It is open, in your own words."));
  }
  if ((m = low.match(/^(?:(?:what(?:'s| is) (?:still |left )?open|what(?:'s| is| are) (?:my|the) (?:loose ends|open ends)|(?:show (?:me )?)?(?:my |the |all )*loose ends|what (?:do i |have i got |is )?(?:still |left )+(?:have )?to do|what did i mean to do)(?: (?:in|with|for|on) (.+?))?)[?.]?$/)) && (!m[1] || exact(m[1]) || partly(m[1]))) return one("loose_ends", m[1] ? { folder: (exact(m[1]) ?? partly(m[1]))!.name } : {});
  if ((m = low.match(/^(?:(?:and |so |ok |okay )?(?:where|when|what|how often|have|did|show me where|find where)(?: have| did| all)? i(?: ever)? (?:change[d]? my mind|contradict(?:ed)? myself)(?: about)?|(?:show (?:me )?)?(?:my |the |all )*changes? of mind|(?:what|where) did i (?:change my mind about|say the opposite))(?: (?:in|with|for|on) (.+?))?[?.]?$/)) && (!m[1] || exact(m[1]) || partly(m[1]))) return one("changed_mind", m[1] ? { folder: (exact(m[1]) ?? partly(m[1]))!.name } : {});
  if (/^(?:so )?what(?:'s| is)?(?: should i (?:do|work on))? next\??$|^what should (?:i|we) (?:do|work on)(?: today| now| next| this week)?\??$/.test(low)) return one("open_view", { view: "next" }, () => tr("{0} is open.", tr("What's next")));
  if ((m = text.match(/^rename (?:the |my )?(folder |project |note )?(.+?) (?:to|as|into) (.+)$/i))) {
    const kind = (m[1] ?? "").trim().toLowerCase(), old = clean(m[2]), name = clean(m[3]), note = kind === "folder" || kind === "project" ? undefined : noteCalled(old), f = kind === "note" ? undefined : exact(old) ?? (note ? undefined : near(old));
    if (note && !f) return one("edit_note", { title: note.title, rename: name }, () => tr("The note {0} is now called {1}.", note.title, name));
    if (!f) return kind === "note" ? ask(tr("There is no note called “{0}”.", old)) : missing(old);
    if (!exact(old)) return ask(tr("That would rename {0} to {1}. Shall I?", f.name, name), { call: "rename_folder", args: { folder: f.name, name } });
    return one("rename_folder", { folder: f.name, name });
  }
  if (/^(?:make|create|add|start|open|new)\b/.test(low) && (m = text.match(/^(?:(?:make|create|add|start|open) (?:me )?)?(?:a |the |another )?(?:new )?(?:folder|project(?= (?:called|named)|$)|(?<=new )project(?= for))(?:\s+(?:called|named|for|about|on))?(?:\s+(.+))?$/i)) && !/^open/.test(low)) {
    const [said, rest] = (m[1] ?? "").split(/(?:,? and|, then| then) (?=(?:put|move|file|add|sort)\b)/i), name = upper(clean(said ?? "").replace(/^(?:my|the) (?=\S+ \S|[a-z])/i, ""));
    if (!name) return ask(tr("What should it be called? Say “{0}”.", cmd("Make a project called {0}", tr("Taxes"))));
    const old = folders().find((f) => f.name.toLowerCase() === name.toLowerCase());
    if (old) return ask(tr("There is a project called {0} already.", old.name));
    if (name.length > 60) return ask(tr("That is a long name for a project. A few words are enough."));
    // "New folder names are confusing" is a remark.
    if (/^new\b/.test(low) && !/\b(?:called|named)\b/.test(low) && (/\b(?:is|are|was|were|has|have|needs?|starts?|should|will|can|to)\b/i.test(name) || name.split(" ").length > 4)) return ask(tr("Shall I make a project called {0}?", name), { call: "make_folder", args: { name } });
    return one("make_folder", { name }, () => rest ? tr("The project {0} is ready. It is still empty. Open an entry and say “{1}”.", name, cmd("File this in {0}", name)) : tr("The project {0} is ready.", name));
  }
  if ((m = text.match(/^(?:file|move|put) (?:this|it)(?: (entry|conversation|chat))? (?:in|into|to|under) (.+)$/i))) {
    if (!c.selected) return ask(tr("Open the entry you mean first, then tell me where it goes."));
    const f = near(m[2]), args = { ids: [`e${c.selected}`], folder: f?.name, conversations: /conversation|chat/i.test(m[1] ?? "") };
    if (!f) return ask(tr("There is no project called “{0}”. “{1}” makes one.", clean(m[2]), tr("Make a project called {0}", upper(bareName(m[2])))));
    if (!exact(m[2])) return ask(tr("Did you mean the project {0}?", f.name), { call: "file_entries", args });
    return one("file_entries", args);
  }
  if ((m = low.match(/^(?:file|move|put) (.+) (?:in|into|to|under) (.+)$/)) && exact(m[2])) return ask(tr("I can file one entry at a time. Open it and say “{0}”.", cmd("File this in {0}", exact(m[2])!.name)));
  if ((m = low.match(/^(?:tag|mark|make) (?:this|it)(?: entry)? (?:as |with )?(?:an? )?(.+)$/))) {
    const tag = TAGS.find((t) => t === bareName(m![1]) || `${t}s` === bareName(m![1]));
    if (tag && !c.selected) return ask(tr("Open the entry you mean first, then tell me the tag."));
    if (tag) return one("tag_entries", { ids: [`e${c.selected}`], tag }, () => tr("It has the tag {0} now.", tag));
    if (/^(?:tag|mark) \w+ (?:as|with)/.test(low)) return ask(tr("The tags are {0} and {1}.", TAGS.slice(0, -1).join(", "), TAGS.at(-1)));
  }
  if (/^tidy up$|^(?:sort|tidy|organi[sz]e|file)(?: (?:up|out|all|my|the|this|these))* stuff$/.test(low)) return ask(tr("I can file everything unsorted into projects by its words. Shall I?"), { call: "tidy_folders", args: {} });
  if (/^make (?:my |the |some |me )*(?:folders|projects)$/.test(low) || /^(?:sort|tidy|organi[sz]e|file)(?: (?:up|all|out|my|the|these|everything|folders|record|chats|conversations|messages|entries|unsorted|loose|stuff|ones|things|into|in|by|to|projects?|topics?|subjects?))*$/.test(low) && /\b(?:folders|record|chats|conversations|messages|entries|everything|unsorted|loose|stuff)\b/.test(low)) return one("tidy_folders", {});

  // Only what is said about the conversation itself. "The car is not mine" is something else.
  if (!asks && (/^(?:(?:this|that|it|these|those|they)(?:'s| (?:entry|entries|chat|conversation|message|messages|one|thread|words?))?(?: (?:really|definitely))? (?:isn't|is not|wasn't|was not|aren't|are not|weren't) (?:really )?|(?:(?:that|it)'s )?not )mine$/.test(low) || /^(?:(?:this|that|it)(?: \w+)? (?:is|was) )?(?:from |by )?someone else(?:'s)?(?: (?:used|wrote|typed) .+)?$/.test(low))) {
    if (!c.selected) return ask(tr("Open an entry from that conversation first, then tell me again."));
    return one("not_mine", { id: `e${c.selected}` });
  }

  // ---- the look ----

  // 250000 is a number and facade a word, until somebody puts a # before them.
  const shadeOf = (said: string) => (/^(?:\d{6}|[a-f]{6})$/i.test(said.trim()) ? null : colour(said));
  const COLOURED = "(background|menu|chat|text|borders?|nerves?|pulses?)";
  const paint = low.match(new RegExp(`^(?:(?:make|change|turn|set|paint) )(?:the |my )?${COLOURED}(?: colou?r)?(?: to| into)?(?: be)? (.+)$`)) ?? low.match(new RegExp(`^(?:the |my )?${COLOURED}(?: colou?r)? (?:to )?(.+)$`)), painted = low.match(new RegExp(`^(?:(?:use|set|give me|i want) )?(?:an? |the )?(.+?) ${COLOURED}$`));
  const [part, shade] = paint && shadeOf(paint[2]) ? [paint[1], paint[2]] : painted && shadeOf(painted[1]) ? [painted[2], painted[1]] : [];
  if (part && shade) {
    const k = part.startsWith("border") ? "borders" : part.startsWith("nerve") ? "nerves" : part.startsWith("pulse") ? "pulse" : part;
    return one("change_look", { [k]: shade }, () => tr("The {0} is now {1}. The button with three sliders has every other colour.", tr(part), shade));
  }
  if ((m = low.match(/^(?:(?:make|turn|give me|i want|show(?: me)?|set) )?(?:(?:the|my|all(?: the)?) )?(?:dots?|specks?|points?) (?:a bit |a little |much |even )?(bigger|larger|smaller|finer|normal)(?: again)?$|^(?:(?:make|give me|i want|show(?: me)?) )?(?:a bit |a little |much |even )?(bigger|larger|smaller|finer|normal) (?:dots?|specks?|points?)$/))) {
    const size = /big|larg/.test(m[1] ?? m[2]) ? "larger" : /norm/.test(m[1] ?? m[2]) ? "normal" : "smaller";
    return one("change_look", { dot_size: size }, () => (size === "normal" ? tr("The dots have their normal size again.") : size === "larger" ? tr("The dots are larger now. Say it again for more.") : tr("The dots are smaller now. Say it again for more.")));
  }
  if (paint && /^(?:thick|thin|big|small|wid|narrow|larg|bold|soft|sharp|round)(?:n?er)?$/.test(paint[2].replace(/^(?:a bit|much|more) /, ""))) return ask(tr("I can't do that from here. The button with three sliders has every shape, theme, colour and size."));
  if (paint && /^(?:make|change|turn|set|paint)\b/.test(low) && paint[2].split(" ").length < 4 && !asks) return ask(tr("I don't know the colour “{0}”. Try dark blue, or a code like #1a2b3c.", paint[2]));
  if ((m = low.match(/^(?:make|turn|paint|show(?: me)?|change)(?: me)? (?:everything|it all|all(?: the)? dots|the dots|the brain|my brain|it|them|all of it)(?: (?:in|into|to))? (.+)$/))) {
    if (/^dark(?:er)?$|^light(?:er)?$/.test(m[1])) { const theme = /^dark/.test(m[1]) ? "Black" : "White"; return one("change_look", { theme }, () => tr("The {0} theme is on.", tr(theme))); }
    if (shadeOf(m[1])) return one("change_look", { one_colour: m[1] }, () => tr("Everything is in shades of {0} now. “{1}” puts the colours back.", m![1], tr("Undo")));
  }
  if ((m = low.match(/^(?:make|paint|colou?r|change|turn) (?:the |my )?(.+?)(?: colou?r)?(?: to| into)? (\S+(?: \S+)?)$/)) && shadeOf(m[2]) && near(m[1])) return ask(tr("I can't colour one project from here. The button with three sliders can."));
  if (low === "light" && c.store.seek(low, {}, 1).every) return one("show", { query: low });
  if ((m = low.match(/^(?:make (?:it|my record|my brain|everything) (?:look )?|turn on |go |switch to |use )?(dark|light|black|white)(?:er)?(?: mode| theme| look| background)?$/)) && (!/^(?:black|white|(?:dark|light)(?:er)?)$/.test(low) || (/^(?:dark|light)(?:er)?$/.test(low) && !c.store.seek(low, {}, 1).every))) { const theme = /dark|black/.test(m[1]) ? "Black" : "White"; return one("change_look", { theme }, () => tr("The {0} theme is on.", tr(theme))); }
  if (/^(?:un)?mute$/.test(low)) return one("change_look", { sounds: low === "mute" ? "off" : "on" }, () => low === "mute" ? tr("Sounds off.") : tr("Sounds on."));
  if ((m = low.match(/^(?:turn |switch )?(?:(on|off) )?(?:show |hide |enable |disable |add |remove |stop |start )?(?:the |all )?(brain ?stem|(?:notes (?:all )?(?:on|over) the )?back(?: notes)?|connections|strings|names|pulses|turning|spinning|sounds?|sound effects)(?: (on|off))?$/)) && !/^(?:go back|back off)$/.test(low) && (m[1] || m[3] || /^(?:turn|switch|show|hide|enable|disable|add|remove|stop|start)\b/.test(low) || /^(?:brain|notes)/.test(m[2]))) {
    const off = m[1] === "off" || m[3] === "off" || /^(?:hide|disable|remove|stop)/.test(low), k = /stem/.test(m[2]) ? "stem" : /back/.test(m[2]) ? "back" : /conn|string/.test(m[2]) ? "connections" : /puls/.test(m[2]) ? "pulses" : /sound/.test(m[2]) ? "sounds" : m[2] === "names" ? "names" : "turning";
    return one("change_look", { [k]: off ? "off" : "on" }, () => off ? tr("{0} off.", upper(tr(m![2]))) : tr("{0} on.", upper(tr(m![2]))));
  }
  const isIn = (word: string, list: Record<string, string>) => Object.entries(list).find(([k, v]) => k.toLowerCase() === word || v.toLowerCase() === word || v.toLowerCase() === word.replace(/s$/, ""))?.[0];
  const bodyOf = (word: string) => isIn(word, BODIES) ?? ORGANS.find(([, said]) => said.test(word))?.[0], kindOf = (word: string) => isIn(word, Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.name]))) ?? (/^(?:stocks?|candles?)$/.test(word) ? "candles" : undefined);
  // "Whole body" on its own is the shape, as long as no entry says those words.
  const alone = low.replace(/^(?:an?|the|my) /, "");
  if (!exact(alone) && (bodyOf(alone) || kindOf(alone)) && !c.store.seek(alone, {}, 1).every) return understand(`show ${alone}`, c);
  if ((m = low.match(/^(?:show|make|turn|switch|change|use|set)\b(?: it| me| the dots| (?:the|my) brain| the (?:shape|theme|graph|look))*(?: into| to| as)?(?: an?| the| my)? (.+?)(?: (?:theme|shape|graph|chart|view|form))?$/))) {
    const word = m[1].trim();
    // "Change the shape to heart" means the shape, also with a project called Heart.
    if (!exact(word) || /^(?:change|turn|set|switch|make|use)\b.*\b(?:shape|theme|look|dots)\b/.test(low)) {
      const body = bodyOf(word), kind = kindOf(word), theme = /theme/.test(low) || (!body && !kind && !/^show/.test(low)) ? isIn(word, Object.fromEntries(Object.keys(THEMES).map((k) => [k, k]))) : undefined;
      if (theme) return one("change_look", { theme }, () => tr("The {0} theme is on.", tr(theme)));
      if (kind && kind !== "waves") return one("graph", { kind }, () => tr("Here is the {0}.", lower(tr(KINDS[kind as KindName].name))));
      if (body === "grown" && word !== "growing body") return one("change_look", { shape: body, whole_body: "on" }, () => tr("Your dots now form the whole body."));
      if (body) return one("change_look", { shape: body }, () => tr("Your dots now form: {0}.", lower(tr(BODIES[body as BodyName]))));
      if (/^(?:make|turn|change|set|switch|use)\b.*\b(?:theme|shape|look|dots|brain)\b|^(?:make|turn|paint) (?:everything|it|all)\b(?! (?:private|secret|hidden)$)/.test(low)) return ask(tr("I can't do that from here. The button with three sliders has every shape, theme, colour and size."));
    }
  }

  // ---- changes of what is in the record ----

  if (!asks && ((m = text.match(/should (?:say|be|read) (.+?),? (?:and )?not (.+)$/i)) || (m = text.match(/^change (?!of\b|(?:the|my) (?:shape|theme|look|graph) (?:to|into)\b)(.+?) (?:to|into) (.+)$/i)))) {
    const change = /^change/i.test(m[0]), [find, replace] = change ? [clean(m[1]), clean(m[2])] : [clean(m[2]), clean(m[1])];
    const open = c.selected ? c.store.entry(c.selected) : null, there = open && placeOf(open.text, find);
    // In the middle of another word or number it may not be what was meant.
    if (c.selected && (!there || there.alone)) return one("correct_entry", { id: `e${c.selected}`, find, replace }, () => tr("Corrected to “{0}”. Your first wording stays in its history.", replace));
    const some = open ? [open] : c.store.search(find, {}, 20), e = some.find((e) => placeOf(e.text, find)?.alone) ?? some.find((e) => placeOf(e.text, find));
    if (!e) return ask(tr("No entry says “{0}”. Open the one you mean and tell me again.", find));
    return ask(tr("That would put “{0}” in place of “{1}” in this one: “{2}” Shall I?", replace, find, sentenceWith(e.text.slice(Math.max(0, ...[". ", "! ", "? ", "\n"].map((end) => e.text.lastIndexOf(end, placeOf(e.text, find)!.from - 1) + 1))), find)), { call: "correct_entry", args: { id: `e${e.id}`, find, replace } });
  }

  if (/^(?:which|what|are|is|how many|do|does|any|my|the|bring)\b.*\bnotes?\b.*\b(?:up to date|out of date|stale|updating)\b|^(?:review|update|refresh|freshen|check)\b.*\bnotes?\b/.test(low)) {
    // Only a question about them gets an answer in words. The rest is checked at once and shown before anything is written.
    if (/^(?:which|what|are|is|how many|do|does|any)\b/.test(low)) return one("stale_notes", {});
    return one(c.store.notes().some((x) => x.stale) ? "freshen_notes" : "stale_notes", {});
  }

  if (!asks && (m = low.match(/^(?:from now on,? )?(?:(?:keep|leave) (?:out (.+)|(.+?) out(?: (of .+))?)|(?:don't|do not|never|stop) (?:keep|keeping|save|saving|record|recording) (.+))$/))) {
    const said = m[1] ?? m[2] ?? m[4], value = clean(said).replace(/ (?:of|from) (?:my |the )?record$/, "").replace(/^(?:(?:anything|everything|all|entries|messages|chats|notes) (?:about|with|from|that (?:has|says|mentions)|containing|mentioning) )?(?:my |the |all )*(?:words? )?["“]?/, "").replace(/["”]$/, ""), app = value.replace(/ (?:chats|messages|conversations|sessions|entries)$/, "");
    const source = Object.entries(SOURCE_NAMES).find(([k, v]) => !/sample|written|assistant/.test(k) && v.toLowerCase() === app)?.[1];
    if (/^(?:this|that|it|these)(?: \w+)?$/.test(value)) return ask(tr("“Make private” under an open entry hides it from every assistant. “{0}” takes a whole conversation out.", tr("This isn't mine")));
    if (source) return one("keep_out", { kind: "source", value: source }, () => tr("From now on nothing from {0} is kept. What is already in your record stays.", tr(source)));
    if (value) {
      const got = c.store.seek(value, {}, 100000), n = got.every ? got.ids.length : 0, stay = n ? ` ${n === 1 ? tr("1 entry that already has it stays.") : tr("{0} that already have it stay.", entries(n))}` : "";
      // Without "of my record" it may only have been a sentence: "keep the cat out".
      const sure = /\bof (?:it|my|the|this)? ?(?:record|mindspeck|app|brain|here)$/.test(low) || /^(?:keep out|(?:from now on,? )?(?:keep|leave|don't|do not|never|stop)\b.* (?:(?:anything|everything|all|entries|messages|chats|notes) (?:about|with|from|that|containing|mentioning)|the words?)) /.test(low);
      return sure ? one("keep_out", { kind: "word", value }, () => tr("From now on anything with “{0}” is left out.", value) + stay) : ask(`${tr("From now on anything with “{0}” would be left out.", value)}${stay} ${tr("Shall I?")}`, { call: "keep_out", args: { kind: "word", value } });
    }
  }

  const memory = text.match(/^(?:i want to |i need to |help me )?remember(?: this)?(?:: ?|,? (that\b[: ]*)|\s+)(.{3,})$/is) ?? text.match(/^(?:(?:note|keep|save|note to self|make a note|take a note|write|jot|i want you to know)(?: this| that)?(?: down)?(?:: ?| (that)\b[: ]*)|(?:(?:jot|write|note)(?: this)? down|keep in mind|bear in mind|don['’]t forget|do not forget)(?::| (that)\b:?)? |(?:idea|thought|to ?do|reminder): ?)(.{3,})$/is);
  if (memory) {
    const that = memory.slice(1, -1).some(Boolean) || /^[^:]{0,24}:/.test(text), what = memory.at(-1)!.trim(), start = plain(what);
    if (/^(?:this|that|it)$/.test(start)) return ask(tr("Tell me what to keep, such as “{0}”.", cmd("Remember that {0}", tr("the barrel holds 200 litres"))));
    if ((!asks || (polite && that)) && (that || !ASKING.test(start)) && !/^(?:as|out) /.test(start)) return one("remember", { text: /^to\b/i.test(what) || /^(?:to ?do|idea)\b/i.test(text) ? upper(text) : polite ? what.replace(/\s*\?$/, "") : what }, kept);
  }
  if ((m = text.match(/^remind me (?:to|that|about) (.{3,})$/i))) return ask(tr("I can't remind you at a set time. Shall I keep it in your record?"), { call: "remember", args: { text: upper(m[1].trim()) } });

  if ((m = text.match(/^when did (?:i|we) (first |last |start )?(?:(?:mention|raise|talk(?:ing)? about|think(?:ing)? (?:of|about)|bring up|start(?: on| with)?|say|write about|have the idea (?:of|for)|working on|go(?: to)?|have|see|do|use|hear (?:of|about))\b)?\s*(.+)$/i)) || (m = text.match(/^when was the (first|last) time (?:that )?(?:(?:i|we) )?(?:(?:mentioned|raised|talked about|thought (?:of|about)|brought up|said|wrote about|went(?: to)?|had|saw|did|used)\b)?\s*(.+)$/i)) || (m = text.match(/^when did (.+) (first|last) come up\??$/i))) {
    const last = /last/i.test(/^(?:first|last)$/i.test(m[2]) ? m[2] : m[1] ?? ""), topic = clean(/^(?:first|last)$/i.test(m[2]) ? m[1] : m[2]).replace(/^(?:the|my|this|a|an) /i, "");
    return one("first_mention", { topic, ...(last && { last }) }, (r, ctx) => {
      const e = r.view?.entry && ctx.store.entry(r.view.entry), n = r.read?.length ?? 0;
      return e ? `${date(e.ts)}: “${sentenceWith(e.text, topic)}” ${n === 1 ? tr("1 entry mentions it, and it is lit.") : tr("{0} mention it, and they are lit.", entries(n))}` : tr("Nothing in your record mentions “{0}”.", topic);
    });
  }

  // ---- the views ----

  // "Show me my 2026" is the film of that year. With anything else in it, it is a search.
  if ((m = low.match(/^(?:(?:show|play|watch)(?: me)? )?my ((?:last |this |past )?.+?)(?: in dots)?$/)) && !exact(m[1])) {
    const now = new Date(), said = m[1] === "year" ? String(now.getFullYear() - (now.getMonth() ? 0 : 1)) : m[1], p = findPeriod(said);
    if (p && p.match.trim() === said && p.period.to - p.period.from > 6 * 86400000) return one("show_year", { period: said }, (r) => (r.year ? tr("Here is {0}.", p.period.label) : r.text));
  }
  const period = findPeriod(text);
  if ((m = low.match(/^(?:(?:show|open|read)(?: me)? )?(?:the |my |all )*(.+?) notes?$/)) && !noteCalled(m[1]) && exact(m[1])) return one("open_view", { view: "notes", folder: exact(m[1])!.name }, () => tr("Your notes are open on {0}.", exact(m![1])!.name));
  if ((m = low.match(/^(?:make|draw|build|create|give) (?:me )?(?:the |my |an? )?timeline\b(.*)$/)) || (m = low.match(/^(?:the |my |an? )?timeline( (?:of|for|on|in|from|since|last|this)\b.*)$/))) return understand(`show the timeline${m[1]}`, c);
  if ((m = low.match(/^(?:open|go to|show)(?: me)?(?: the| my)? (add|import|devices)(?: page)?$/)) && !exact(m[1])) return one("open_view", { view: m[1] === "devices" ? "connections" : "bring-in" }, () => (m![1] === "devices" ? tr("Connections is open. Your devices are there.") : tr("{0} is open.", tr("Add"))));
  if ((m = low.match(/^(?:open|show|go(?: back)? to|switch to|take me(?: back)? to|back to)(?: me)?(?: the| my| a)? (brain|table|timeline|notes?|review|write|bring in|connections|what's next|calendar)\b/)) || (m = low.match(/^(brain|table|timeline|notes|review|write|bring in|connections|what's next)$/))) {
    if (m[1] === "calendar") return one("graph", { kind: "calendar" }, () => tr("Here is the {0}.", lower(tr("Calendar"))));
    const view = ({ "what's next": "next", "bring in": "bring-in", note: "notes" } as Record<string, string>)[m[1]] ?? m[1], tail = clean(without(text, period?.match).replace(/[’‘]/g, "'").slice(m[0].length)), rest = tail.replace(/^(?:view|page|window)\b\s*/i, "").replace(/^(?:on|for|of|in|from|about|with|to|at)\b\s*/i, ""), f = rest ? exact(rest) : undefined;
    const note = view === "notes" && rest ? noteCalled(rest) ?? c.store.notes().find((n) => bareName(rest).length > 2 && ` ${n.title.toLowerCase()} `.includes(` ${bareName(rest)} `)) : undefined;
    if (note && (!f || m[1] === "note")) return one("read_note", { title: note.title }, () => tr("Here is {0}.", note.title));
    if (!rest || f) return one("open_view", { view, ...(period && { period: period.match }), ...(f && { folder: f.name }) }, (r) => {
      const { on } = r, name = upper(tr(m![1]));
      return view === "notes" ? (on ? tr("Your notes are open on {0}.", on) : tr("Your notes are open.")) : /^(?:brain|table|timeline)$/.test(view) ? (on ? tr("Here is the {0} on {1}.", tr(view), on) : tr("Here is the {0}.", tr(view))) : on ? tr("{0} is open on {1}.", name, on) : tr("{0} is open.", name);
    });
    if (/^(?:table|timeline)$/.test(m[1]) && /^(?:on|for|of|in|about)\b/i.test(tail)) return ask(tr("There is no project called “{0}”, so I can't open the {1} on it. “{2}” looks for the words.", rest, tr(m[1]), tr("Show me {0}", rest)));
  }
  if (/\b(?:focus(?:ed|ing)?|attention|busy|spent (?:my )?time)\b.*\b(?:over time|chang\w*|week by week|month by month)\b|^(?:show (?:me )?)?(?:the |my )?waves?$|^what have i been (?:working on|doing|up to)\b/.test(low)) {
    return one("open_view", { view: "waves", ...(period && { period: period.match }) }, () => tr("Each colour is a project. The thicker its band, the more you wrote about it that week."));
  }
  if (/^(?:(?:show (?:me )?)?everything|show (?:me )?all|show it all|clear|reset|start over|(?:close|leave)(?: the| this)? (?:table|timeline|graph|view)|show (?:me )?my (?:brain|record))$/.test(low)) return one("open_view", { view: "brain" }, () => tr("Everything is lit again."));

  // ---- what it can count, and what it can't do ----

  if ((m = text.match(/^(?:open|read|show)(?: me)? (.+)$/i)) && !exact(m[1])) { const note = noteCalled(m[1]) ?? noteCalled(m[1].replace(/^(?:the|my) /i, "")); if (note) return one("read_note", { title: note.title }, () => tr("Here is {0}.", note.title)); }
  if ((m = low.match(/^(?:(?:show|find|open|what (?:is|was|are|were))(?: me)? )?(?:the |my )*(?:very )?(last|latest|newest|most recent|first|oldest|earliest)(?: (\d+|two|three|five|ten|few))? (entry|entries|thoughts?|messages?|things? i (?:said|wrote))\??$/)) || (m = low.match(/^what(?:'s| is) (new)$/))) {
    const old = /^(?:first|old|earl)/.test(m[1]), many = m[2] ? { two: 2, three: 3, five: 5, ten: 10, few: 5 }[m[2]] ?? Math.min(500, +m[2] || 1) : /^(?:entry|thought|message|thing i .+)$/.test(m[3] ?? "") ? 1 : 20;
    const ids = c.store.list({}, many, 0, !old).map((e) => `e${e.id}`);
    if (!ids.length) return ask(tr("Nothing is in your record yet."));
    return one("show", { ids, label: ids.length === 1 ? (old ? tr("Oldest entry") : tr("Newest entry")) : old ? tr("Oldest {0}", ids.length) : tr("Newest {0}", ids.length) }, (_r, ctx) => ids.length > 1 ? (old ? tr("Your oldest {0} are lit.", entries(ids.length)) : tr("Your newest {0} are lit.", entries(ids.length))) : tr("It is from {0}: “{1}”", date(ctx.store.entry(+ids[0].slice(1))!.ts), sentenceWith(ctx.store.entry(+ids[0].slice(1))!.text, "")));
  }
  let look = text.replace(/^how often (?:do|did|have) (?=(?:i|we)\b)/i, "how many times did ").replace(/,? (?:please|for me)(?=[.!?]*$)/i, "");
  const asIs = look;
  if ((m = look.toLowerCase().match(/^how many (entries|notes|projects|folders|chats|conversations|messages|times)\b(.*)$/))) {
    const rest = clean(without(m[2], period?.match).replace(/^(?: (?:do|have|has|did|are|is|there|i|we|got|get|made|make|write|wrote|written|say|said|mention|mentioned|talk|talked|keep|kept|in total|altogether|in (?:my|the) record|so far))*(?=\s|\?|$)/, "")), all = c.store.brain();
    if (!rest && !period) {
      if (m[1] === "notes") { const n = c.store.notes().length; return { ...ask(tr("You have {0}.", count(n, key("{0} note"), key("{0} notes")))), guess: true }; }
      if (/^(?:projects|folders)$/.test(m[1])) { const n = folders().filter((f) => f.count).length; return { ...ask(tr("You have {0}, with {1}.", count(n, key("{0} project"), key("{0} projects")), entries(all.ids.length))), guess: true }; }
      if (/^(?:chats|conversations)$/.test(m[1])) { const n = new Set(all.thread.filter(Boolean)).size; return { ...ask(tr("You have {0}, with {1} in all.", count(n, key("{0} conversation"), key("{0} conversations")), entries(all.ids.length))), guess: true }; }
      return { ...ask(tr("You have {0}.", entries(all.ids.length))), guess: true };
    }
    look = `show ${rest} ${period?.match ?? ""}`;
  }
  if (/^(?:what|which) (?:projects?|folders?) (?:do i have|are there|have i got)$|^what(?:'s| is) in my record\??$|^(?:list|show(?: me)?) (?:all )?(?:my |the )?(?:projects|folders)$|^(?:what|which) (?:project|folder)s? .*\bmost\b/.test(low.replace(/\?+$/, "")) && !period) {
    const all = folders().filter((f) => f.count).sort((a, b) => b.count - a.count), num = (n: number) => n.toLocaleString(place("en")), list = (x: typeof all) => x.slice(0, 10).map((f) => `${f.name} (${num(f.count)})`).join(", ");
    if (all.length) return { ...ask(/\bmost\b/.test(low) ? (all[1] ? tr("{0} has the most, with {1}. Then {2}, with {3}.", all[0].name, entries(all[0].count), all[1].name, num(all[1].count)) : tr("{0} has the most, with {1}.", all[0].name, entries(all[0].count))) : all.length > 10 ? tr("{0}, in {1} and {2} more.", entries(c.store.brain().ids.length), list(all), all.length - 10) : tr("{0}, in {1}.", entries(c.store.brain().ids.length), list(all))), guess: true };
  }
  const CANNOT: [RegExp, string][] = [
    [/^(?:delete|remove|drop|get rid of) (?:the |my )?(?:folder|project)\b/, tr("I can't delete a project. “{0}” joins two, and “{1}” gives one another name.", tr("Merge {0} into {1}", tr("Chess"), tr("Games")), cmd("Rename {0} to {1}", tr("Chess"), tr("Games")))],
    [/^(?:delete|erase|remove|wipe|destroy|forget)\b/, tr("I don't erase anything from here. Open an entry and choose Erase under its words, or say “{0}” to take out a whole conversation.", cmd("This isn't mine"))],
    [/^(?:make|keep|mark|set) (?:this|it|that)(?: \w+)? (?:private|secret|hidden)$|^hide (?:this|it|that)\b/, tr("Open the entry and choose “Make private” under its words. No assistant sees it after that.")],
    [/^(?:(?:go to|open|show)(?: me)?(?: the| my)? |where (?:are|is) (?:the |my )?)?(?:settings|preferences|options)$/, tr("The button with three sliders changes the look. Your AIs and other apps are in Connections.")],
    [/^go back$/, tr("“{0}” lights it all again, and “{1}” takes back the last change.", tr("Show everything"), cmd("Undo"))],
    [/^(?:stop|wait|pause|keep going|continue|go on|quit|exit|close)$/, tr("Nothing is running. “{0}” clears what is lit.", tr("Show everything"))],
    [/^(?:export|back ?up|save) (?:a copy of |a backup of |all (?:of )?)?(?:my |the )?(?:record|everything|notes|chats|data)\b|^save (?:as|a)\b/, tr("I can't make a copy from here. Connections has what there is for that.")],
    [/^(?:import|bring in|add|load) (?:my |the |some )?(?:chats|files|notes|conversations|history|exports?)\b/, tr("“{0}” is where chats and files come in.", tr("Open bring in"))],
    [/^(?:sign|log) (?:me )?(?:in|out)\b|^connect\b/, tr("“{0}” is where your AIs are connected.", tr("Open connections"))],
    [/^(?:what is|what's|who is|who's) mindspeck$|^(?:who|what) (?:are|made) you$|^are you (?:an? |the )?(?:ai|bot|robot|human|real|person)\b.*$/, `${tr("This is Mindspeck itself, without an AI. It does what plain words ask.")} ${help()}`],
    [/^hide\b/, tr("I can't leave something out yet. I can light one project, some words or a stretch of time.")],
    [/^(?:make|draw|build|create|show(?: me)? an?|give(?: me)? an?)\b.*\b(?:table|chart|graph|grid)\b/, tr("Say what goes down the side and across the top, such as “{0}”.", cmd("Make a table of projects by month"))],
    [/^(?:this|that|it)(?:'s| is| was) (?:all )?(?:wrong|not right|incorrect|a mistake)$/, tr("Open the entry and tell me what it should say, such as “{0}”.", cmd("It should say {0}, not {1}", (400).toLocaleString(place("en")), (4000).toLocaleString(place("en"))))],
    [/^(?:make|shorten|improve|rewrite|polish|turn)\b.*\bnotes?\b/, tr(AI_ONLY)],
    [/^split\b/, lang === "en" ? "I can't split a project. Make a new one, open an entry and say “file this conversation in” it." : tr("I can't split a project. Make a new one, open an entry and say “{0}”.", cmd("File this conversation in {0}", DOTS))],
    [/^(?:show|find|light|list|give|everything|all)\b.*\b(?:except|without|other than|but not|not (?:in|about|from))\b/, tr("I can't leave something out yet. I can light one project, some words or a stretch of time.")],
    [/^(?:sort|order|group) by\b/, tr("Graphs sort and group the dots in many ways, such as “{0}” or “{1}”.", cmd("Show clock"), cmd("Make a table of projects by month"))],
  ];
  // Questions about the app itself. It knows the answers, and opens the page they are on.
  const HOW: [RegExp, "bring-in" | "connections" | "", string][] = [
    [/^(?:how (?:do|can) i |can i |where (?:do|can) i |i want to )?export (?:all )?(?:of )?(?:my |the )?(?:record|everything|notes|chats|data|entries)$/, "connections", tr("That is on this page. “Your whole record in one file” saves everything as one file, which any other device with Mindspeck can open.")],
    [/^(?:how (?:do|can) i |i want to )?(?:connect|link|pair|add) (?:my |a |an |the |another )?(?:phone|tablet|laptop|(?:second |other )?(?:computer|device)|mac)$/, "connections", tr("That is on this page. At the top you can connect a phone or another computer. Both keep every entry and catch up on the same Wi-Fi.")],
    [/^(?:how (?:do|can|should) i |where (?:do|can) i |can i |i want to |help me )?(?:import|bring in|add|upload|load|get|export)\b.*\b(?:chatgpt|claude|gemini|obsidian|notion|evernote|google keep|chats?|files?|vault|export)\b(?: (?:chats?|files?|notes?|messages|history|vault|export|in|into|here|from|to|this|the|app|mindspeck|my))*$/, "bring-in", tr("That is on this page, with the steps for every app. On a computer, files can also be dropped anywhere on the window.")],
    [/^(?:how (?:do|can) i |can i |where (?:do|can) i )?(?:use|get|open|have|install|put|sync|see|connect) (?:this|it|mindspeck|the app|my (?:record|notes|brain)|everything)?\s*(?:on|with|to|for) (?:my |a |an |the |another )?(?:phone|mobile|android|tablet|laptop|(?:other |second )?(?:computer|device)s?|mac)$|^is there (?:an? )?(?:phone |mobile |android )?(?:app|version)(?: for (?:my )?(?:phone|android|mobile))?$/, "connections", tr("That is on this page. At the top you can connect a phone or another computer. Both keep every entry and catch up on the same Wi-Fi.")],
    [/^(?:where (?:are|is|do i find) |how (?:do|can) i (?:make|get|find|restore|open) |show(?: me)? |open |restore |make |i (?:want|need) )?(?:my |the |a |an |old |older )*(?:back ?ups?|(?:safety |daily )?cop(?:y|ies))(?: of (?:my |the |all )?(?:record|notes|everything|data|chats))?$/, "connections", tr("That is on this page. A computer keeps a copy of every day under Copies, and any of them can be brought back. “Your whole record in one file” makes one to take along.")],
    [/^(?:is|are|how) (?:my |the |all my )?(?:data|record|notes|chats|entries|everything|this|it|mindspeck)(?: (?:here|really|all|kept))? (?:safe|private|secure|secret|online|uploaded)$|^(?:where|how) (?:is|are|do you (?:keep|store|save)) (?:my |the |all my |all )?(?:data|record|notes|chats|entries|everything)(?: (?:kept|stored|saved))?$|^who can (?:see|read) (?:my |this|it)\b.*$/, "", tr("Your record is a file on this device and is never uploaded. Words only leave it when you ask an AI something, and private entries never do. Other assistants can't read it unless you allow that.")],
    [/^(?:how (?:do|can) i )?(?:zoom|zoom (?:in|out)|move closer|get closer|go closer|come closer)$/, "", tr("Scroll over the brain, or pinch it on a phone. Dragging turns it, and dragging with the right button slides it.")],
    [/^(?:how (?:do|can) i )?(?:explode|take apart|pull apart|blow up|open up) (?:the |my )?(?:whole )?(?:body|organs|skeleton)$|^(?:how (?:do|can) i )?(?:take|pull|blow) (?:the |my )?(?:whole )?(?:body|organs|skeleton) apart$/, "", tr("Say “{0}”, then press E or the button at the top. Every organ comes out and can be pulled about.", cmd("Whole body"))],
    [/^how (?:do|can) i (?:turn on |turn off |switch to |change to |get |use |change |set |have )?(?:the )?(?:dark|light|black|white) (?:mode|theme|background)$|^how (?:do|can) i change (?:the |my )?(?:look|colou?rs?|theme|shape|background)$/, "", tr("Say “{0}” or “{1}”. The button with three sliders has every shape, theme, colour and size.", cmd("Dark mode"), cmd("Light mode"))],
  ];
  const asked = low.replace(/[?!.]+$/, "").trim();
  // One word that the record knows is looked up there.
  const bare = asked.replace(/^(?:(?:the|my|an?|old|older) )+/, ""), known = !/\s/.test(bare) && (!!partly(bare) || !!c.store.seek(bare, {}, 1).every);
  if (!exact(asked) && !known) for (const [re, view, said] of HOW) if (re.test(asked)) return view ? one("open_view", { view }, () => said) : ask(said);
  if ((m = asked.match(/^(?:show(?: me)? |light(?: up)? |open |which(?: of my)?(?: project| folder)?s? (?:is|has) |what(?:'s| is| are) )*(?:the |my )*(biggest|largest|smallest|busiest)(?: (?:project|folder|one))?$/)) && /project|folder/.test(asked)) {
    const all = folders().filter((f) => f.count).sort((a, b) => b.count - a.count), f = m[1] === "smallest" ? all.at(-1) : all[0];
    if (f) return one("show", { folder: f.name }, () => `${tr("{0} is your {1} project, with {2}.", f.name, tr(m![1]), entries(f.count))} ${f.count === 1 ? tr("It is lit.") : tr("They are lit.")}`);
  }
  const unfiled = /^(?:show|find|light|list|give)?(?: me)?(?: up)?(?: ?(?:all|everything|every|the|my|entries|entry|chats|notes|things|ones|conversations|that (?:is|are)))* ?without (?:a |any )?(?:folder|project)$/.test(low);
  for (const [re, said] of CANNOT) if (!unfiled && re.test(low.replace(/\?+$/, ""))) return { ...ask(said), guess: true };
  if (NEEDS.test(low) && !/^how (?:do|did|does) (?:i|we) (?:say|write)\b/.test(low) && look === asIs) return { ...ask(tr(AI_ONLY)), guess: true };

  // Whatever is left is a thing to look for, perhaps inside a period, a folder, an app or a tag.
  let topic = ` ${clean(without(look, period?.match)).replace(/[’‘]/g, "'").replace(/\s+/g, " ")} `, source: string | undefined, tag: string | undefined, speaker: string | undefined;
  const take = (re: RegExp, put = " ") => { const got = topic.match(re); if (got) topic = topic.replace(re, put); return got; };
  const APPS = "(chatgpt|claude code|claude|codex|gemini cli|gemini|antigravity)";
  if (take(/ (?:the |an |my )?(?:ai|assistant|bot|robot)(?:'s words)?(?= (?:said|say|told|tell|answered|wrote|think)\b| *$)/i)) speaker = "ai";
  else if (take(/ (?:only )?(?:my own|only my) (?:words|messages|entries)(?= )/i) || (/^(?:only|just) (?:show|find|light)/.test(low) && take(/ my (?:words|messages|entries)(?= )/i))) speaker = "me";
  else if (take(/ other people(?:'s words)?(?= (?:said|say|told|wrote)\b| *$)/i)) speaker = "other";
  let app = take(new RegExp(` (?:from|with|in|on|to|through) ${APPS}(?= )`, "i")) ?? take(new RegExp(` ${APPS}(?:'s)? (?:chats?|messages|conversations|sessions|entries)(?= )`, "i"));
  if (!app && (app = take(new RegExp(` ${APPS}(?= (?:said|say|told|answered)\\b)`, "i")))) speaker = "ai";
  if (!app && !exact(topic.replace(/^ (?:show|find|open|list)(?: me)?/i, ""))) app = topic.match(new RegExp(`^ (?:(?:show|find|open|list|get)(?: me)? )?(?:my |everything )?${APPS} $`, "i")) && take(new RegExp(` ${APPS}(?= )`, "i"));
  if (app) source = Object.values(SOURCE_NAMES).find((n) => n.toLowerCase() === app![1].toLowerCase());
  const marked = take(/ (?:that (?:is|are) )?(?:tagged|marked)(?: as| with)? (?:an? )?(to ?dos?|[a-z]+)(?= )/i) ?? take(/ (?:my|open|all|the) (?:open )?(to[ -]?dos?|decisions|questions|ideas|problems|important (?:entries|things))(?= )/i);
  if (marked) { const said = marked[1].toLowerCase().replace(/^to[ -]?dos?$/, "to do").replace(/^important.*/, "important"); tag = TAGS.find((t) => t === said || `${t}s` === said); if (!tag) topic = `${marked[0]}${topic}`; }
  topic = topic.trim().replace(/\s+/g, " ")
    .replace(/^(?:only |just )/i, "").replace(/^(?:what(?:'s| is| was)? (?:happened|happening|going on|new)$|what happened (?=in |with |to )|what (?:was|were|am|are|have) (?:i|we)(?: been)? (?:doing|up to|working on|thinking(?: about)?|saying|writing)|who (?:said|wrote)(?: that)?|where (?:did|do|have) (?:i|we) (?:write|written|say|said|mention|mentioned|talk|talked)|the (?:entry|entries|one|ones|chat)(?: (?:where|that|which|about))?)\b ?/i, "").replace(/^(?:do you )?remember (?=wh|how)(?:(?:when|where|how) (?:i|we) )?/i, "")
    .replace(/^(?:show|find|get|give|list|light(?: up)?|search|look(?: up)?|open|what else|what (?:did|do|have|has) (?:i|we|he|she|they)?\b ?(?:know|say|said|write|written|wrote|decided?|learn(?:ed)?|do|done|think|thought|told|tell|answer(?:ed)?)?|(?:who|what|where)(?:'s| is| are| was| were)|tell|which (?:entries|chats))\b\s*(?:(?:me|us)\b)?\s*(?:for\b)?\s*/i, "")
    .replace(/^(?:the |an? )?(?:entry|entries|chat|conversation|place|one|part) (?:where|in which|that says|which says|about|with) /i, "")
    .replace(/^my (?=(?:entries|notes|chats|messages) )/i, "")
    .replace(/^(?:(?:everything|anything|all|entries|chats|messages|stuff|things|information|info|something|what|only|just|the ones?|notes)\b\s*)*(?:(?:that )?(?:i|we)?\b ?(?:'ve )?(?:say|said|write|wrote|know|knew|decided|did|learned|told|answered|thought)\b\s*)?(?:(?:about|on|for|in|from|with|regarding|mentioning|containing|of)\b\s*)?(?:(?:the|my)\b\s*)?/i, "")
    .replace(/(?:^|\s+)(?:from|in|during|on|since|at|about|for|of|to)$/i, "");
  topic = clean(topic).replace(period ? /^(?:night|day|evening|morning|week)(?: of)?$/i : /^$/, "").replace(/^(?:entries|chats|messages|conversations|everything|anything|record|words|things|to)$/i, "");
  if (/^(?:unsorted|loose)(?: (?:entries|chats|ones|things|conversations))?$|^(?:without|no|with no) (?:a )?(?:folder|project)$/i.test(topic) || /\b(?:without (?:a |any )?|with no |has no |have no )(?:folder|project)\b/.test(low)) return one("show", { folder: "Unsorted" }, (r) => (r.view ? tr("{0} without a project, all lit. “{1}” files them.", entries(r.count ?? 0), tr("Sort everything into folders")) : tr("Everything has a project.")));
  const searched = /^(?:find|search|look)\b|["“]/i.test(text);
  const both = topic && !exact(topic) ? topic.split(/\s*(?:,|&|\band\b)\s*/i).filter(Boolean).map((s) => exact(s) ?? partly(s)) : [];
  let f: { name: string; count: number } | undefined = topic ? exact(topic) : undefined, called = "";
  // "The synth" is that project, unless it was asked for as a word.
  if (topic && !f && !searched && partly(topic)?.count) { f = partly(topic); called = topic; }
  if (!f && both.length > 1 && both.every(Boolean)) f = { name: both.map((x) => x!.name).join(` ${tr("and")} `), count: 0 };
  // "Vents in the greenhouse" are the vents of that project.
  if (topic && !f && (m = topic.match(/^(.+?) (?:in|from|inside|within|for) (?:the |my )?(.+)$/i)) && (exact(m[2]) || (partly(m[2]) && c.store.seek(clean(m[1]), { folders: [partly(m[2])!.id] }, 1).every))) { f = exact(m[2]) ?? partly(m[2]); topic = clean(m[1]); }
  else if (f) topic = "";
  const args: any = { ...(period && { period: period.match }), ...(f && { folder: f.name }), ...(topic && { query: topic }), ...(source && { source }), ...(tag && { tag }), ...(speaker && { speaker }) };
  if (!Object.keys(args).length) return { ...ask(help()), guess: true };
  const guess = !/^(?:please |can you |could you )*(?:show|find|light|search|look for|list|only show|just show)\b/i.test(text);
  if (guess && topic && /^(?:make|turn|change|set|organi[sz]e|create|build|improve|plan)\b/.test(low) && !c.store.seek(topic, {}, 1).every) return { ...ask(`${tr("I can't do that without an AI.")} ${help()}`), guess };
  // A thought typed here is not a search. It is offered a place, and never kept unasked.
  if (guess && !asks && topic && !f && !source && !tag && (/^(?:i|we|my|the|it|there|he|she|they|you|this|that|today|yesterday|a|an|our|note|jot|save)\b/.test(low) || low.length > 200 || (!ASKING.test(low) && /\b(?:i|i'm|i've|my|we|today|tonight|tomorrow|yesterday|felt)\b/.test(low))) && low.split(/\s+/).length > 3 && !c.store.seek(topic, {}, 1).every) return { ...ask(tr("Your record doesn't say that yet. Shall I keep it?"), { call: "remember", args: { text: upper(input.trim().replace(/^(?:note|jot|save)(?: down)? /i, "")) } }), guess };
  return { ...one("show", args, (r) => {
    const n = r.count ?? 0, all = entries(n), set = (s: string) => (period ? tr("{0}, and {1} is set for every view.", s, period.period.label) : `${s}.`), where = `${f ? ` in ${f.name}` : ""}${source ? ` from ${source}` : ""}${tag ? ` with the tag ${tag}` : ""}`;
    const near = r.near?.length ? ` ${r.near.length > 1 ? tr("The closest words in the record: {0}.", r.near.map((w) => `“${w}”`).join(", ")) : tr("The closest word in the record: {0}.", `“${r.near[0]}”`)}` : "";
    // These parts only go together like this in English.
    if ((!r.view || !n) && lang !== "en") {
      const at = [f?.name, source && tr(source), tag, period?.period.label].filter(Boolean).join(", "), more = topic && f ? ` ${tr("“{0}” lights all of it.", tr("Show me {0}", f.name))}` : "";
      return `${topic ? (at ? tr("Nothing says “{0}” ({1}).", topic, at) : tr("Nothing in your record says “{0}”.", topic)) : at ? tr("Nothing was found ({0}).", at) : tr("Nothing is in your record yet.")}${more}${near}`;
    }
    if (!r.view || !n) return `Nothing${where || " in your record"}${topic ? ` says “${topic}”` : where ? "" : " is"}${period ? ` in ${period.period.label}`.replace(/ in (?=since|before|after|until|yesterday|today|last|this)/, " ").replace(/ in (?=\w+day |\d{1,2} (?:to |\w+ \d{4}))/, " on ").replace(/ in (?=\d{4} to )/, " from ") : ""}.${topic && f ? ` “Show me ${f.name}” lights all of it.` : ""}${near}`;
    if (r.some) return n === 1 ? tr("Nothing has all of those words. 1 entry has some of them, and it is lit.") : tr("Nothing has all of those words. {0} have some of them, and they are lit.", all);
    if (called) return `${set(n === 1 ? tr("The one entry of {0} is lit", f!.name) : period ? tr("{0} of {1} are lit", all, f!.name) : tr("All {0} of {1} are lit", all, f!.name))} ${tr("“{0}” looks for the word.", tr("Find {0}", called))}`;
    return n === 1 ? `${tr("Here it is.")} ${set(tr("1 entry is lit"))}` : `${tr("Here they are.")} ${set(tr("{0} are lit", all))}`;
  }), guess };
}

/** Something that long is no command, unless its first words say to keep it or to put it in a note. */
function pasted(text: string, c: Ctx): Reply {
  const at = ([...text.slice(0, 1200).matchAll(/\w(?=\s)/g)].at(-1)?.index ?? 1199) + 1, rest = text.slice(at), r = understand(text.slice(0, at), c), [step] = r.steps, lines = step?.call === "write_note" ? step.args.lines : step?.call === "edit_note" ? step.args.add : null;
  if (step?.call === "remember") { step.args.text += rest; return r; }
  if (lines) {
    const [first, ...more] = rest.split(/\r?\n/);
    lines.at(-1).text = (lines.at(-1).text + first).trimEnd(); lines.push(...more.map((t) => ({ text: t.trimEnd() })));
    return r;
  }
  return { steps: [], ask: tr("That is long, so I didn't search for it. Shall I keep it in your record?"), then: { call: "remember", args: { text } }, guess: true };
}

/** What to try. In English the sentences run on into the commands, which no other language can follow. */
const help = () => (lang === "en" ? "Try “show me everything about” a project, “make a table of projects by month”, “when did I first mention” something, or “remember that” and a thought."
  : tr("Try “{0}”, “{1}”, “{2}” or “{3}”.", cmd("Show me everything about {0}", DOTS), cmd("Make a table of projects by month"), cmd("When did I first mention {0}?", DOTS), cmd("Remember that {0}", DOTS)));
/** Words a person typed that are said back to them. */
key("background"); key("menu"); key("chat"); key("text"); key("border"); key("borders"); key("nerve"); key("nerves"); key("pulse"); key("pulses"); key("biggest"); key("largest"); key("smallest"); key("busiest");
key("review"); key("write"); key("bring in"); key("connections"); key("what's next"); key("brain stem"); key("names"); key("turning"); key("spinning"); key("sounds"); key("sound effects"); key("strings"); key("Black"); key("White");

/** Runs a reply's steps and hands back what to say. */
export function act(reply: Reply, c: Ctx, onStep: (call: string, args: any, run: () => Result) => Result): string {
  if (!reply.steps.length) return reply.ask ?? help();
  try { return [...new Set(reply.steps.map((s) => s.say(onStep(s.call, s.args, () => ACTION.get(s.call)!.run(c, s.args)), c)))].join(" "); } catch (e) {
    // An assistant is told every name there is. A person wants the one they meant.
    const wrong = (e as { noProject?: string }).noProject;
    throw wrong === undefined ? e : new Error(noProject(c, wrong));
  }
}

/** The project whose name looks most like what was typed, if one does. */
function noProject(c: Ctx, typed: string) {
  const pairs = (s: string) => { const t = s.toLowerCase(); return new Set(Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2))); }, own = pairs(typed);
  const [best] = c.store.folders().map((f) => { const p = pairs(f.name); return { name: f.name, n: 2 * [...own].filter((x) => p.has(x)).length / (own.size + p.size || 1) }; }).sort((a, b) => b.n - a.n);
  return `${tr("There is no project called “{0}”.", typed)}${best?.n >= 0.3 ? ` ${tr("Did you mean {0}?", best.name)}` : ""}`;
}
