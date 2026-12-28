import { BODIES, type BodyName, THEMES, colour } from "../shared/look.ts";
import { KINDS, type KindName } from "../shared/sight.ts";
import type { Dim, Form } from "../shared/types.ts";
import { findPeriod } from "../shared/period.ts";
import { ACTION, type Ctx, type Result, entries, firstSentence } from "./actions.ts";

/** What the window says and does when no AI is chosen: plain patterns over the same actions. */
export interface Step { call: string; args: any; say: (r: Result, c: Ctx) => string }
/** `guess` marks a sentence that wasn't clearly a command, so a real assistant should answer it if there is one. */
export interface Reply { steps: Step[]; ask?: string; then?: string; guess?: boolean }

const DIM_NAMES: [RegExp, Dim][] = [
  [/^(?:projects?|folders?|topics?)$/, "folder"], [/^months?$/, "month"], [/^weeks?$/, "week"],
  [/^(?:weekdays?|days?(?: of the week)?)$/, "weekday"], [/^(?:hours?|times?(?: of day)?)$/, "hour"],
  [/^(?:sources?|apps?|where)$/, "source"], [/^(?:speakers?|who|whose words|people)$/, "speaker"], [/^(?:tags?|kinds?)$/, "tag"],
];
const dim = (s: string) => DIM_NAMES.find(([re]) => re.test(s.trim().replace(/^the /, "")))?.[1];
const clean = (s: string) => s.trim().replace(/^["“'‘]|["”'’]$/g, "").replace(/[.?!]+$/, "").trim();
const same = (r: Result) => r.text;

/** Other words for the parts of the body. */
const ORGANS: [BodyName, RegExp][] = [["thyroid", /^thyroid gland$/], ["kidneys", /^kidney$/], ["stomach", /^(?:belly|tummy)$/], ["gut", /^(?:guts|bowels?|intestine|colon)$/], ["gallbladder", /^(?:gall(?: bladder)?|bile ducts?)$/], ["ear", /^(?:ears?|cochlea)$/], ["hand", /^hands$/], ["foot", /^(?:feet|ankle)$/], ["skeleton", /^(?:skeletons|bones)$/], ["airways", /^(?:airway|windpipe|bronchi|trachea)$/], ["lungs", /^lung$/]];

export function understand(input: string, c: Ctx, pending?: string): Reply {
  const text = input.trim();
  const low = text.toLowerCase().replace(/[’‘]/g, "'").replace(/[.!]+$/, "");
  const one = (call: string, args: any, say: Step["say"] = same): Reply => ({ steps: [{ call, args, say }] });
  let m: RegExpMatchArray | null;

  if (pending && /^(?:yes|yep|yeah|sure|ok|okay|do it|go ahead|please)\b/.test(low)) return one(pending, {});
  if (pending && /^(?:no|nope|not now|later)\b/.test(low)) return { steps: [], ask: "Left as they are." };
  if (/^(?:undo|take (?:that|it) back|put (?:that|it) back)/.test(low)) return one("undo", {});

  if ((m = low.match(/\b(?:table|grid|chart|heat ?map|bars?)\b.*?\b(?:of )?([\w ]+?) (?:by|per|against|across) ([\w ]+?)(?: (?:for|in|of|from|during|since|last|this)\b.*)?$/))) {
    const rows = dim(m[1].split(/\bof\b/).pop()!);
    const cols = dim(m[2]);
    if (rows && cols) {
      const form: Form = /heat/.test(low) ? "heat" : /\bbars?\b/.test(low) ? "bars" : /number|count/.test(low) ? "numbers" : "dots";
      const rest = low.slice(low.indexOf(m[2], low.indexOf(m[1])) + m[2].length);
      const args: any = { rows, cols, form };
      const p = findPeriod(rest);
      if (p) args.period = p.match;
      const f = rest.match(/ for (?:my )?(.+)$/) && c.store.findFolder(clean(rest.replace(p?.match ?? "", "").match(/ for (.+)$/)?.[1] ?? ""));
      if (f) args.folder = f.name;
      return one("table", args, () => `${m![1].split(/\bof\b/).pop()!.trim().replace(/^(\w+[^s])$/, "$1s").replace(/^./, (x) => x.toUpperCase())} run down the side and ${m![2].trim().replace(/^(day|week|month|season|year|folder|project|source|person|kind|topic|tag)$/, "$1s")} across. ${form === "dots" ? "Each dot is one entry." : "Hover a cell for its count."}`);
    }
  }

  // Without two properties to count by it is a table of everything, or of one subject.
  if ((m = text.match(/^(?:(?:please|now|ok(?:ay)?|hey|can you|could you|i want(?: you to)?|i need)[, ]+)*(?:(?:build|make|create|show|give|draw|open|do|put)\b(?: me| up| together)?\s+)?(?:an?|the|my|another|one)?\s*(?:new |big |full |whole |dot(?:ted)? |heat ?|bar )*(?:table|heat ?map)(?: with (?:dots|numbers|bars))?(?:\s+(?:of|on|about|for|with|from|that shows|showing)\s+(.+))?$/i)) && (m[1] || /^(?:[\w ,]*\b(?:build|make|create|draw|give|want|need|another|new)\b)/i.test(text))) {
    const p = m[1] ? findPeriod(m[1]) : null, form: Form = /heat/.test(low) ? "heat" : /\bbars?\b/.test(low) ? "bars" : /\bnumbers?\b|\bcounts?\b/.test(low) ? "numbers" : "dots";
    const about = clean((p ? m[1].replace(p.match, " ") : m[1] ?? "").replace(/[.!?]+$/, "").replace(/\s+(?:with|as|in|using) (?:dots|numbers|bars|counts)$/i, "").replace(/\s+(?:from|in|during|on|since)\s*$/i, "")
      .replace(/^(?:absolutely |just )?(?:everything|anything|all|every ?thing|entries|stuff|things)?\s*(?:(?:that |which )?(?:i|we)(?:'ve| have)? (?:said|wrote|written|know|did|done|have|got)\b\s*)?(?:about|on|for|in|from|with|regarding|related to|to do with)?\s*(?:the |my |all )?/i, "").replace(/^(?:entries|notes|chats|record|messages|stuff|things|there is|i have|of it|it)$/i, ""));
    return one("table", { ...(about && { about }), ...(p && { period: p.match }), form }, (r) => (r.view ? `The table is open${about ? `, with everything on ${about}` : ""}. ${form === "dots" ? "Each dot is one entry." : "Hover a cell for its count."}` : `Nothing in your record matches “${about}”, so there is no table to show.`));
  }

  const titled = (s: string) => clean(s.replace(/^(?:called|named|titled|about|on)\s+/i, "")), linesOf = (s: string) => s.trim().split(/\r?\n/).map((t) => ({ text: t.trimEnd() }));
  const noteCalled = (s: string) => c.store.notes().find((n) => n.title.toLowerCase() === titled(s).toLowerCase());
  if ((m = text.match(/^(?:please )?(?:add|write|make|create|start) (?:a |an |this )?(?:new )?note\s+([^:\n]{1,120}?)\s*[:\n]\s*(\S[\s\S]*)$/i)) || (m = text.match(/^(?:please )?add to (?:the |my )?note\s+([^:\n]{1,120}?)\s*[:\n]\s*(\S[\s\S]*)$/i))) {
    const old = noteCalled(m[1]), title = old?.title ?? titled(m[1]);
    if (!old && /^(?:please )?add to/i.test(text)) return { steps: [], ask: `There is no note called “${title}”. “Add a note ${title}:” and its text makes one.` };
    return old ? one("edit_note", { title, add: linesOf(m[2]) }, () => `Added that to ${title}.`) : one("write_note", { title: title.replace(/^./, (x) => x.toUpperCase()), lines: linesOf(m[2]) }, () => `${title.replace(/^./, (x) => x.toUpperCase())} is in your notes.`);
  }
  if ((m = text.match(/^(?:please )?(?:remove|delete|drop) (?:the |my )?note\s+(.+)$/i))) {
    const old = noteCalled(m[1]);
    return old ? one("remove_note", { title: old.title }, () => `Removed ${old.title}.`) : { steps: [], ask: `There is no note called “${titled(m[1])}”.` };
  }

  if ((m = low.match(/^(.+?) and (.+?) (?:are|is) (?:really |actually |all )?(?:the )?same(?: (?:project|folder|thing))?$/)) || (m = low.match(/^merge (.+?) (?:into|with|and) (.+)$/))) {
    const [a, b] = [c.store.findFolder(m[1]), c.store.findFolder(m[2])];
    if (!a || !b) return { steps: [], ask: `I can't find a folder called “${clean(a ? m[2] : m[1])}”. The key beside the brain lists them.` };
    const [from, into] = a.count > b.count ? [b, a] : [a, b];
    return one("merge_folders", { from: from.name, into: into.name }, () => `${from.name} is now part of ${into.name}. Its old name still finds it, and “undo” takes this back.`);
  }
  if ((m = text.match(/^rename (?:the )?(?:folder )?(.+?) to (.+)$/i))) return one("rename_folder", { folder: clean(m[1]), name: clean(m[2]) });
  if ((m = text.match(/^(?:make|create|add) (?:a |the )?(?:new )?folder (?:called |named |for )?(.+)$/i))) return one("make_folder", { name: clean(m[1]) });
  if (/^(?:make|sort|tidy|organi[sz]e|file)\b.*\b(?:folders?|record|everything|unsorted|loose)/.test(low)) return one("tidy_folders", {});

  if (/\b(?:isn't|is not|wasn't|was not|not) mine\b|\bsomeone else (?:used|wrote)/.test(low)) {
    if (!c.selected) return { steps: [], ask: "Open an entry from that conversation first, then tell me again." };
    return one("not_mine", { id: `e${c.selected}` });
  }
  if ((m = text.match(/should (?:say|be|read) (.+?),? (?:and )?not (.+)$/i)) || (m = text.match(/change (.+?) to (.+)$/i))) {
    const change = /^.*change/i.test(m[0]);
    const [find, replace] = change ? [clean(m[1]), clean(m[2])] : [clean(m[2]), clean(m[1])];
    const id = c.selected ?? c.store.search(find, {}, 5).find((e) => e.text.toLowerCase().includes(find.toLowerCase()))?.id;
    if (!id) return { steps: [], ask: `No entry says “${find}”. Open the one you mean and tell me again.` };
    return one("correct_entry", { id: `e${id}`, find, replace }, () => `Corrected to “${replace}”. Your first wording stays in its history.`);
  }
  if ((m = text.match(/^(?:file|move|put) (?:this|it)(?: entry| conversation)? (?:in|into|to|under) (.+)$/i))) {
    if (!c.selected) return { steps: [], ask: "Open the entry you mean first, then tell me where it goes." };
    return one("file_entries", { ids: [`e${c.selected}`], folder: clean(m[1]), conversations: /conversation/i.test(text) });
  }

  if (/\bnotes?\b.*\b(?:up to date|out of date|stale)\b|\breview\b.*\bnotes?\b|\b(?:update|refresh|freshen)\b.*\bnotes\b/.test(low)) {
    // Only a question about them gets an answer in words. The rest is checked at once and shown before anything is written.
    if (/^(?:which|what|are|is|how many|do i|any)\b/.test(low)) return one("stale_notes", {});
    return one(c.store.notes().some((x) => x.stale) ? "freshen_notes" : "stale_notes", {});
  }

  if ((m = text.match(/^(?:remember|note|keep|save|jot down)(?: that|:| this:?)? (.{3,})$/is)) && !/^out\b/i.test(m[1]) && !/out of (?:my |the )?record/i.test(text)) return one("remember", { text: m[1].trim() });
  if ((m = text.match(/^keep (.+?) out(?: of (?:my |the )?record)?$/i))) {
    const v = clean(m[1]).replace(/^my /i, "").replace(/ (?:chats|messages|conversations|sessions)$/i, "");
    const isSource = /^(?:claude code|codex|chatgpt|claude|gemini(?: cli)?|antigravity|notes folder|files)$/i.test(v);
    return one("keep_out", { kind: isSource ? "source" : "word", value: v });
  }

  if ((m = text.match(/when did (?:i|we) (?:first |start )?(?:mention|raise|talk(?:ing)? about|think(?:ing)? (?:of|about)|bring up|start(?: on| with)?|say|write about|have the idea (?:of|for)|working on)?\s*(.+)$/i))) {
    const topic = clean(m[1]).replace(/^(?:the|my|this) /i, "");
    return one("first_mention", { topic }, (r, ctx) => {
      const e = r.view?.entry && ctx.store.entry(r.view.entry);
      return e ? `${new Date(e.ts).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}: “${firstSentence(e.text)}” ${entries(r.read!.length)} mention it, and they are lit.` : r.text;
    });
  }

  const COLOURED = "(background|menu|chat|text|borders?|nerves?|pulses?)";
  if ((m = low.match(new RegExp(`^(?:make|change|turn|set|paint) (?:the |my )?${COLOURED}(?: colou?r)?(?: to)? (.+)$`))) && colour(m[2])) {
    const k = m[1].startsWith("border") ? "borders" : m[1].startsWith("nerve") ? "nerves" : m[1].startsWith("pulse") ? "pulse" : m[1];
    return one("change_look", { [k]: m[2] }, () => `The ${m![1]} is now ${m![2]}. The button with three sliders has every other colour.`);
  }
  if ((m = low.match(/^(?:turn |switch )?(?:(on|off) )?(?:show |hide |enable |disable |add |remove )?(?:the |all )?(brain ?stem|(?:notes (?:all )?(?:on|over) the )?back(?: notes)?|connections|strings|names|pulses|turning|spinning)(?: (on|off))?$/))) {
    const off = m[1] === "off" || m[3] === "off" || /^(?:hide|disable|remove)/.test(low), k = /stem/.test(m[2]) ? "stem" : /back/.test(m[2]) ? "back" : /conn|string/.test(m[2]) ? "connections" : /puls/.test(m[2]) ? "pulses" : m[2] === "names" ? "names" : "turning";
    return one("change_look", { [k]: off ? "off" : "on" }, () => `${m![2][0].toUpperCase()}${m![2].slice(1)} ${off ? "off" : "on"}.`);
  }
  if ((m = low.match(/^(?:show|make|turn|switch|change|use|set)\b(?: it| me| the dots| the brain)*(?: into| to)?(?: an?| the| my)? (.+?)(?: (?:theme|shape|graph|chart|view|form))?$/))) {
    const word = m[1].trim(), is = (list: Record<string, string>) => Object.entries(list).find(([k, v]) => k.toLowerCase() === word || v.toLowerCase() === word || v.toLowerCase() === word.replace(/s$/, ""))?.[0];
    if (!c.store.findFolder(word)) {
      const body = is(BODIES) ?? ORGANS.find(([, said]) => said.test(word))?.[0], kind = is(Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.name]))) ?? (/stock|candle/.test(word) ? "candles" : undefined), theme = /theme$/.test(low) || !body && !kind ? is(Object.fromEntries(Object.keys(THEMES).map((k) => [k, k]))) : undefined;
      if (theme) return one("change_look", { theme }, () => `The ${theme} theme is on.`);
      if (kind && kind !== "waves") return one("graph", { kind }, () => KINDS[kind as KindName].ask);
      if (body) return one("change_look", { shape: body }, () => `Your dots now form: ${BODIES[body as BodyName].toLowerCase()}.`);
    }
  }

  const period = findPeriod(text);
  if ((m = low.match(/^(?:open|show|go to|switch to|take me to)(?: me)?(?: the| my)? (brain|table|timeline|notes|review|write|bring in|connections)\b/))) {
    const view = m[1].replace(" ", "-");
    const rest = clean((period ? text.replace(new RegExp(period.match.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), "") : text).slice(m[0].length)).replace(/^(?:on|for|of|in)\s+/i, "");
    const f = rest && c.store.findFolder(rest);
    return one("open_view", { view, ...(period && { period: period.match }), ...(f && { folder: f.name }) }, (r) => `Here is the ${m![1]}${r.text.match(/ on .+/)?.[0].replace(/\.$/, "") ?? ""}.`);
  }
  if (/\b(?:focus(?:ed|ing)?|attention|busy|spent (?:my )?time)\b.*\b(?:over time|chang\w*|week by week|month by month)\b|\bwaves?\b/.test(low)) {
    return one("open_view", { view: "waves", ...(period && { period: period.match }) }, () => "Each colour is a project. The thicker its band, the more you wrote about it that week.");
  }
  if (/^(?:show (?:me )?everything|show all|clear|reset|show (?:me )?my (?:brain|record))$/.test(low)) return one("open_view", { view: "brain" }, () => "Everything is lit again.");

  // Whatever is left is a thing to look for, perhaps inside a period or a folder.
  let topic = clean(period ? text.replace(new RegExp(period.match.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ") : text)
    .replace(/^(?:please |can you |could you |hey,? )+/i, "")
    .replace(/^(?:show|find|get|give|list|light(?: up)?|search(?: for)?|look for|open|what (?:did|have) (?:i|we) (?:say|said|write|written|decided?|do|done|think)|what do i (?:know|think)|tell)\b\s*(?:me|us)?\s*/i, "")
    .replace(/^(?:everything|anything|all|entries|stuff|things)?\s*(?:i (?:said|wrote|know|decided)\s*)?(?:about|on|for|in|from|with|regarding)?\s*(?:the |my )?/i, "")
    .replace(/\s+(?:from|in|during|on|since)$/i, "").trim();
  topic = clean(topic);
  const f = topic ? c.store.findFolder(topic) : null;
  const args: any = { ...(period && { period: period.match }) };
  if (f) args.folder = f.name; else if (topic) args.query = topic;
  if (!f && !topic && !period) return { steps: [], ask: HELP };
  const guess = !/^(?:please |can you |could you )*(?:show|find|light|search|look for|list)\b/i.test(text);
  return { ...one("show", args, (r) => {
    const n = r.text.match(/^([\d,]+) entr/)?.[1];
    if (!n) return `Nothing in your record matches ${topic ? `“${topic}”` : "that"}${period ? ` in ${period.period.label}` : ""}.`;
    return `Here ${n === "1" ? "it is. 1 entry is" : `they are. ${n} entries are`} lit${period ? `, and ${period.period.label} is set for every view` : ""}.`;
  }), guess };
}

export const HELP = "Try “show me everything about” a project, “make a table of projects by month”, “when did I first mention” something, or “remember that” and a thought.";

/** Runs a reply's steps and hands back what to say. */
export function act(reply: Reply, c: Ctx, onStep: (call: string, args: any, run: () => Result) => Result): string {
  if (!reply.steps.length) return reply.ask ?? HELP;
  return reply.steps.map((s) => s.say(onStep(s.call, s.args, () => ACTION.get(s.call)!.run(c, s.args)), c)).join(" ");
}
