import { createHash } from "node:crypto";
import { BOX, boxesIn } from "../shared/boxes.ts";
import { firstSentence } from "./actions.ts";
import { MINE, cutAt, ids, own, sentences } from "./pickup.ts";
import type { Store } from "./store.ts";
import { TODO, TODO_WAS, isStop, saysTodo, stem, words } from "./words.ts";
import { tr } from "../shared/lang.ts";

/** One thing you still mean to do. `line` is set when it is one line with a square in it, in an entry or in a note. */
export interface End { key: string; id?: number; note?: number; line?: string; ts: number; folderId: number | null; text: string }
export interface Ends { open: End[]; found: End[] }
export type EndState = "open" | "done" | "later" | "no" | "again";
export const LOOSE = "loose end", DONE = "done";

const DAY = 86_400_000, WEEK = 7 * DAY, CODING = "('claude-code', 'codex', 'gemini-cli', 'antigravity')";
const flat = (t: string) => t.replace(/^\s*(?:#{1,6}|>|[-*•])\s+/gm, "").replace(/\*\*|__|`/g, "").replace(/\[\[([^\]]+)\]\]/g, "$1").replace(/\s+/g, " ").trim();
/** What one is known by. Of a line only a mark is kept, for its words may be erased one day. */
export const endKey = (e: { id?: number; note?: number; line?: string }) => `${e.note ? `n${e.note}` : `e${e.id}`}${e.line ? `|${createHash("sha256").update(e.line).digest("hex").slice(0, 12)}` : ""}`;

// ---- lines with a square ----

/** The lines that wait to be ticked, whole. */
const waiting = (t: string) => own(t).split("\n").flatMap((l) => { const m = l.match(BOX); return m && m[2] === " " ? [m[4]] : []; });
/** The same words with that one line ticked, or with its square empty again. `nth` says which, where several say the same. */
export function ticked(t: string, line: string, on: boolean, nth?: number): string | null {
  const all = t.split("\n"), same = boxesIn(t).filter((b) => b.text === line.trim()), hit = nth === undefined ? same.find((b) => b.on !== on) : same[nth];
  if (!hit || hit.on === on) return null;
  const i = hit.at;
  all[i] = all[i].replace(BOX, (m, a, was, b) => `${a}${on ? "x" : " "}${b}${m.slice(a.length + was.length + b.length)}`);
  return all.join("\n");
}

// ---- sentences that sound like one ----

/** Things one goes and does, each with how it sounds once it is done. */
const ERRANDS: Record<string, string> = Object.fromEntries("order:ordered|buy:bought|pick up:picked up|call:called|phone:phoned|ring:rang|book:booked|pay:paid|renew:renewed|return:returned|collect:collected|post:posted|mail:mailed|sign:signed|water:watered|plant:planted|repot:repotted|prune:pruned|sow:sowed|feed:fed|repair:repaired|solder:soldered|sand:sanded|varnish:varnished|glue:glued|paint:painted|oil:oiled|sharpen:sharpened|clean:cleaned|wash:washed|cancel:cancelled|email:emailed|send:sent|bring:brought|fetch:fetched|pack:packed|measure:measured|weigh:weighed|borrow:borrowed|hang:hung|mend:mended|sew:sewed|bake:baked|defrost:defrosted|empty:emptied|refill:refilled|replace:replaced|reply:replied|visit:visited|register:registered|apply:applied|hand in:handed in|take back:took back|give back:gave back|drop off:dropped off|tidy:tidied".split("|").map((p) => p.split(":")));
/** Some more for what you write down yourself. In a chat these are mostly said to the assistant. */
const MORE: Record<string, string> = Object.fromEntries("ask:asked|tell:told|finish:finished|fix:fixed|thank:thanked|invite:invited|print:printed|practise:practised|look for:looked for|speak to:spoke to".split("|").map((p) => p.split(":")));
/** These mean one thing only, so they count in a chat as well. The others need something from the world outside beside them. */
const PLAIN = /^(?:order|buy|pick up|phone|ring|book|pay|renew|collect|water|repot|prune|repair|solder|sand|varnish|glue|cancel|borrow|hand in|take back|give back|drop off|defrost|refill|email)$/;
const WORLD = /\b(?:mum|mom|dad|mother|father|grandma|grandpa|granny|wife|husband|sister|brother|son|daughter|aunt|uncle|neighbou?rs?|friends?|landlord|landlady|plumber|electrician|doctor|dentist|vet|nurse|teacher|school|bank|council|insurance|garage|shop|store|library|pharmacy|post office|hotel|restaurant|books?|parcels?|packages?|letters?|cards?|gifts?|presents?|forms?|contracts?|passports?|licen[cs]e|bills?|rent|invoice|car|bike|boat|van|house|flat|kitchen|bathroom|bedroom|garden|garage|shed|roof|fence|gate|hall(?:way)?|walls?|floor|oven|fridge|dishwasher|bulbs?|batter(?:y|ies)|filters?|tyres?|tires?|chain|wheels?|cat|dog|chickens?|rabbit|hamster|birds?|fish|plants?|seeds?|tomatoes|trees?|roses|laundry|clothes|shoes|coat|curtains|keys?|tools?|drill|ladder|paint|wood|screws?|kids|children|baby)\b/i;
/** Words that belong to a program, or to work an assistant is asked to do. */
const WORK = /```|[{}<>;|\\=]|\w\(|https?:|\w\/\w+\/|\w\.(?:[cm]?[jt]sx?|py|rs|go|java|json|md|css|html?|exe|dll|sh|ps1|ya?ml|toml|txt|log|cs|cpp|h)\b|\b(?:codes?|coding|scripts?|functions?|errors?|exceptions?|bugs?|debug|compiles?r?|commits?|repo|github|git|npm|api|json|sql|regex|terminal|servers?|database|deploy|plugins?|typescript|javascript|python|rust|react|css|html|claude|chatgpt|gemini|codex|prompts?|class(?:es)?|variables?|tests?|branch|merge|pull request|users?|clicks?|buttons?|button|windows?|screens?|app|apps|website|pages?|version|parameters?|imports?|requests?|payload|config|answers?|data(?:sets?|base)?|arrays?|lists?|rows?|values?|callbacks?|spacing|totals?|words?|titles?|headers?|texts?|drafts?|graph|chart|game|character|story|level|sentences?|paragraphs?|essay|email template|table|column|format)\b/i;
/** Anything before it that makes it a condition, a doubt, or somebody else's. */
const DOUBT = /\b(?:not|never|\w+n['’]t|cannot|if|should|could|would|might|may|maybe|perhaps|whether|unless|until|when|whenever|once|how|where|why|what|which|who|that|because|suppose|imagine|thought|think|say|says|said|told|asked|wish|was|were|he|she|they|you|people|everyone|usually|sometimes|often)\b/i;
/** A story, or a rule about how to sort. */
const TALE = /^in (?:the|my|this|a|that)\b|\border\b.* by (?!(?:mon|tues|wednes|thurs|fri|satur|sun)day|the end|tomorrow|tonight|noon|phone|post|mail)/i;
const LEAD = /^(?:(?:and|but|also|oh|ok(?:ay)?|so|right|btw|hey|then|first|lastly|finally|anyway|please|now|today|tonight|tomorrow|(?:this|next) (?:week|weekend|month|morning|afternoon|evening)|(?:on )?(?:mon|tues|wednes|thurs|fri|satur|sun)day|note to self|reminder(?: to self)?|note|for me)[\s,:;.–-]*)*$/i;
const SOON = /\b(?:today|tonight|tomorrow|this (?:week|weekend|month|morning|afternoon|evening)|next (?:week|weekend|month)|(?:on |by |before |until )(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:before|by) (?:the|it|we|noon|lunch|dinner|christmas|easter)|at the weekend|asap)\b/i;
/** What it is about has to be in the sentence itself, and it is no rule for every day. */
const VAGUE = /^\s*(?:(?:in|on|to|for|with|about|at|back|up)\s+)?(?:this|that|these|those|it|its|you|your|me|him|her|them|something|anything|everything|more|and|or|sure)\b/i;
/** Nothing one can do with one's hands: thoughts get ordered too, and claims watered down. */
const LOFTY = /^\s*(?:for (?:my|our)|down|true|low|high|what|how|why|out the)\b|\b(?:thoughts?|ideas?|arguments?|attention|respect|tribute|help|advice|permission|forgiveness|sleep|habits?|mistakes?|life|mind|self|\w+sel(?:f|ves)|claims?|terms?|trust|truth|lies?|feedback|evidence|examples?|opinions?|events?|steps?|points?|sides?|priorit\w+|facts?|numbers?|digits?|column|respects|relationships?|friendship|damage|network|models?|modules?|price|toll|cost|faith|curiosity|changes|metaphor|validation|edges)\b|^\s*an? \w+ an? /i;
const HABIT = /\b(?:every|each|always|never|not|any ?time|whenever|if|unless|otherwise|or else|in order to|instead|you|your)\b/i;

/** The verb of a sentence that says you still have something to do. In doubt there is none. `wrote` when you put it down for yourself, and not to an assistant. */
export function meant(said: string, wrote = false): string | null {
  const s = flat(said).replace(/[*_]+/g, "").replace(/’/g, "'");
  if (s.length > 200 || !TODO.test(s) || /\?["”')*]*$/.test(s) || WORK.test(s) || TALE.test(s)) return null;
  const list = s.match(/^(?:todo|to-do|to do)\s*[:–-]?\s+(.+)$/i), step = s.match(/^next step:\s*(.+)$/i);
  const m = list || step ? null : s.match(/\b(?:(?:i|we) (still |also |really )?(?:need|have) to|(?:remember|don'?t forget) to) (?:(?:go and|quickly|finally|also) )?/i);
  let rest = (list ?? step)?.[1] ?? "";
  if (m) {
    const before = s.slice(0, m.index).split(/[,;] (?:and |but |so )?| [–-] | but /i).at(-1)!, chat = !wrote && /^(?:i|we)/i.test(m[0]);
    if (DOUBT.test(s.slice(0, m.index)) || !(LEAD.test(before) || (/^(?:remember|don)/i.test(m[0]) && /^(?:i|we) (?:must|should|need to|have to)\s*$/i.test(before)))) return null;
    if ((s.slice(0, m.index).match(/["“”]/g) ?? []).length % 2) return null;
    rest = s.slice(m.index! + m[0].length);
    // To an assistant this is mostly how a question begins.
    if (chat && !/still /i.test(m[1] ?? "") && !SOON.test(rest)) return null;
  }
  if (!rest || words(rest).length < (wrote ? 1 : 2) || HABIT.test(rest)) return null;
  const known = { ...ERRANDS, ...(wrote && MORE) }, verb = Object.keys(known).filter((v) => rest.toLowerCase().startsWith(v) && !/^[\w-]/.test(rest.slice(v.length))).sort((a, b) => b.length - a.length)[0];
  if (!verb) return list && wrote && rest.split(" ").length > 1 ? "" : null;
  const what = rest.slice(verb.length);
  return VAGUE.test(what) || LOFTY.test(what) || !words(what).length || (!wrote && !PLAIN.test(verb) && !WORLD.test(what)) ? null : verb;
}
const about = (t: string) => new Set(words(t).filter((w) => !isStop(w)).map(stem));
const SAID_DONE = /^(?:(?:ok(?:ay)?|yes|yep|great|all|that'?s|it'?s|now)[\s,.!]*)*(?:done|sorted|finished|did (?:it|that)|never ?mind|not needed any ?more|no longer needed)\b/i;
/** Whether these later words say that it was done after all. */
function over(verb: string, what: Set<string>, later: string, same: boolean): boolean {
  const t = later.replace(/’/g, "'");
  if (same && SAID_DONE.test(t.trim())) return true;
  const past = verb && (ERRANDS[verb] ?? MORE[verb]);
  if (!past || !new RegExp(`\\b${past}\\b`, "i").test(t)) return false;
  return same || [...about(t)].some((w) => what.has(w) && w !== stem(verb));
}

type Mine = { id: number; ts: number; text: string; thread: number | null; folderId: number | null; source: string; tags: string };
/** Your own sentences of the last 60 days that sound like something you meant to do, newest first. */
function sounding(store: Store, no: Set<string>, open: Set<string>, now: number): End[] {
  const own60 = ids(store, `${MINE} AND e.kind <> 'file' AND e.source NOT IN ${CODING} AND e.source <> 'assistant' AND e.ts > ${now - 60 * DAY} AND e.ts <= ${now + DAY} AND length(e.text) <= 4000`, 4000);
  const all: Mine[] = own60.flatMap((id) => { const e = store.entry(id); return e ? [{ id, ts: e.ts, text: e.text, thread: e.threadId, folderId: e.folderId, source: e.source, tags: e.tags.join() }] : []; });
  const out: End[] = [], once = new Set(open);
  for (let i = 0; i < all.length && out.length < 40; i++) {
    const e = all[i], wrote = e.source === "written" || e.source === "folder" || !e.thread;
    if (no.has(`e${e.id}`) || (`,${e.tags},`).includes(`,${LOOSE},`) || (`,${e.tags},`).includes(`,${DONE},`) || !TODO.test(e.text) || (!wrote && e.text.length > 1500) || waiting(e.text).length) continue;
    const said = sentences(e.text);
    for (let j = 0; j < said.length; j++) {
      const verb = meant(said[j], wrote);
      if (verb === null) continue;
      const text = flat(said[j]), what = about(text), like = [...what].sort().join();
      const after = said.slice(j + 1).some((s) => over(verb, what, s, true)) || all.slice(0, i).some((x) => over(verb, what, x.text.slice(0, 1500), !!e.thread && x.thread === e.thread));
      if (after || once.has(like)) continue;
      once.add(like);
      out.push({ key: `e${e.id}`, id: e.id, ts: e.ts, folderId: e.folderId, text: cutAt(text, 200) });
      break;
    }
  }
  return out;
}

const parse = (store: Store): { later: Record<string, number>; no: string[] } => {
  try { const e = JSON.parse(store.setting("ends", "{}")); return { later: e.later ?? {}, no: Array.isArray(e.no) ? e.no : [] }; } catch { return { later: {}, no: [] }; }
};

/** What was put off and what never was one, on its way to another device. As a list, since numbers are only swapped in values. */
export interface KeptEnds { later: [string, number][]; no: string[] }
export const keptEnds = (store: Store): KeptEnds | null => { const { later, no } = parse(store), all = Object.entries(later); return all.length || no.length ? { later: all, no } : null; };
/** The same with other numbers for the entries and notes. What has none goes. */
export function movedEnds(e: KeptEnds, to: (table: "entries" | "notes", id: number) => number | null): KeptEnds {
  const now = (key: unknown) => { const m = String(key).match(/^([en])(\d+)(\|[0-9a-f]{12})?$/), id = m && to(m[1] === "e" ? "entries" : "notes", +m[2]); return id ? [`${m[1]}${id}${m[3] ?? ""}`] : []; };
  return { later: (e.later ?? []).flatMap(([k, t]) => now(k).map((x): [string, number] => [x, Number(t) || 0])), no: (e.no ?? []).flatMap(now) };
}
/** Puts them beside what was put off here. What one of both calls no loose end is none. */
export function takeEnds(store: Store, e: KeptEnds, is: (id: number) => number | null) {
  const own = parse(store), more = movedEnds(e, (_, id) => is(id)), no = [...new Set([...more.no, ...own.no])].slice(-2000);
  for (const [k, t] of more.later) own.later[k] = Math.max(t, own.later[k] ?? 0);
  store.setSetting("ends", JSON.stringify({ later: Object.fromEntries(Object.entries(own.later).filter(([k]) => !no.includes(k))), no }));
}

/** Everything you still mean to do, newest first, and what only sounds like it. Nothing private is in it. */
export function looseEnds(store: Store, now = Date.now()): Ends {
  const { later, no } = parse(store), gone = new Set(no), open: End[] = [], put = (e: Omit<End, "key">) => { const key = endKey(e); if (!gone.has(key)) open.push({ ...e, key }); };
  for (const e of store.entries(ids(store, `',' || e.tags || ',' LIKE '%,${LOOSE},%'`, 500))) {
    // Of a long entry only the sentence that counts is shown.
    const said = e.text.length > 160 ? sentences(e.text).find((s) => meant(s, true) !== null) : undefined, box = waiting(e.text).length;
    if (!box) put({ id: e.id, ts: e.ts, folderId: e.folderId, text: cutAt(flat(said ?? firstSentence(e.text, 200)), 200) });
  }
  // A file that came in is only asked for its squares while it is fairly new.
  for (const e of store.entries(ids(store, `e.speaker = 'me' AND e.author NOT LIKE 'You, through%' AND e.source NOT IN ${CODING} AND e.text LIKE '%[ ] %' AND (e.source = 'written' OR e.ts > ${now - 90 * DAY})`, 300)))
    for (const line of new Set(waiting(e.text))) put({ id: e.id, line, ts: e.ts, folderId: e.folderId, text: cutAt(flat(line), 200) });
  for (const n of store.notes()) for (const l of store.open(store.note(n.id)?.lines ?? [])) if (l.by === "You") for (const line of waiting(l.text)) put({ note: n.id, line, ts: n.updated, folderId: n.folderId, text: cutAt(flat(line), 200) });
  open.sort((a, b) => b.ts - a.ts);
  const like = new Set(open.map((e) => [...about(e.text)].sort().join())), waits = (e: End) => (later[e.key] ?? 0) > now;
  return { open: open.filter((e) => !waits(e)), found: sounding(store, gone, like, now).filter((e) => !waits(e)) };
}

/** Marks one as finished, open again, not now, or never one. The first two are changes one can take back. */
export function setEnd(store: Store, actor: string, at: { id?: number; note?: number; line?: string; nth?: number }, state: EndState, now = Date.now()): number {
  const key = endKey(at), was = parse(store), { later, no } = was;
  const keep = () => {
    // What has come back by itself needs no place any more.
    for (const [k, t] of Object.entries(later)) if (t <= now) delete later[k];
    const text = JSON.stringify({ later, no: [...new Set(no)].slice(-2000) });
    if (text !== store.setting("ends", "")) store.setSetting("ends", text);
  };
  if (state === "later" || state === "no" || state === "again") {
    delete later[key];
    const i = no.indexOf(key);
    if (i >= 0) no.splice(i, 1);
    if (state === "later") later[key] = now + WEEK;
    if (state === "no") no.push(key);
    keep();
    return 0;
  }
  const done = state === "done", e = at.id ? store.entry(at.id, actor === "You") : null, note = at.note ? store.note(at.note) : null;
  if (!e && !note) throw new Error(tr("That is gone."));
  const name = cutAt(flat(at.line ?? firstSentence(e!.text, 80)), 60).replace(/[.!]$/, ""), says = done ? tr("Finished “{0}”", name) : tr("“{0}” is open again", name);
  if (key in later || no.includes(key)) { delete later[key]; no.splice(0, no.length, ...no.filter((k) => k !== key)); keep(); }
  if (at.line) {
    const none = () => new Error(done ? tr("That line is not open any more.") : tr("That line is not there any more."));
    if (e) {
      const text = ticked(e.text, at.line, done, at.nth);
      if (text === null) throw none();
      return store.change(actor, says, () => store.editEntry(e.id, text, actor === "You" ? "you" : actor)).changeId;
    }
    const seen = new Set(actor === "You" ? note!.lines : store.open(note!.lines));
    let hit = false, before = 0;
    const lines = note!.lines.map((l) => {
      if (hit || !seen.has(l)) return l;
      const n = boxesIn(l.text).filter((b) => b.text === at.line!.trim()).length, nth = at.nth === undefined ? undefined : at.nth - before, text = nth !== undefined && (nth < 0 || nth >= n) ? null : ticked(l.text, at.line!, done, nth);
      before += n;
      if (text === null) return l;
      hit = true; return { ...l, text };
    });
    if (!hit) throw none();
    return store.change(actor, says, () => store.saveNote({ id: note!.id, title: note!.title, lines, by: actor, looked: false })).changeId;
  }
  if (!e) throw new Error(tr("Which line of the note?"));
  return store.change(actor, done ? says : e.tags.includes(DONE) ? says : tr("“{0}” is a loose end", name), () => { store.tag([e.id], LOOSE, !done); store.tag([e.id], DONE, done); }).changeId;
}

/** Takes "to do" from old entries that only had it because a common word was in them. Nobody's own tag is touched. A little at a time, and written down in one go. */
export function* untag(store: Store): Generator<void> {
  if (store.setting("retagged")) return;
  const own = new Set<number>(), wrong: number[] = [];
  for (const r of store.all(`SELECT undo FROM changes WHERE undo LIKE '%"tags"%'`)) for (const u of JSON.parse(r.undo) as any[]) if (u.table === "entries" && u.before && "tags" in u.before) own.add(u.id);
  yield;
  for (let last = 0; ;) {
    const rows = store.all("SELECT id, substr(text, 1, 1200) text FROM entries WHERE id > ? AND text <> '' AND ',' || tags || ',' LIKE '%,to do,%' ORDER BY id LIMIT 300", last);
    if (!rows.length) break;
    last = rows.at(-1)!.id;
    for (const r of rows) if (!own.has(r.id) && !/^\s*[-*•]\s+\[ \]/m.test(r.text) && TODO_WAS.test(r.text) && !saysTodo(r.text)) wrong.push(r.id);
    yield;
  }
  store.tx(() => { if (wrong.length) store.tag(wrong, "to do", false); store.setSetting("retagged", "1"); });
}
/** The same with rests in between, once the window has had its start. */
export function untagSoon(store: Store, may = () => true, ms = 20_000) {
  if (store.setting("retagged")) return;
  const work = untag(store), step = () => { try { if (may() && !work.next().done) setTimeout(step, 60).unref?.(); } catch (e) { console.error(e); } };
  setTimeout(step, ms).unref?.();
}
