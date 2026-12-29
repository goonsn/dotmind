const STOP = new Set(("a about above after again all also am an and any are as at be because been before being below between both but by can could did do does doing done down during each else ever every everything few for from further get getting give go going gonna got had has have having he her here hers him his how i if im in into is it its itself just know last least less let lets like look make makes making many may maybe me might mine more most much must my need never new no nor not nothing now of off ok okay on once one only or other our out over own please put really right said same say see she should show so some something still stuff such sure take tell than that thats the their them then there these they thing things think this those through to too try two under until up us use used using very want was way we well were what when where which while who why will with wont work working would yeah yes you your youre").split(" "));

export const WORD = /[\p{L}\p{N}\p{M}]+/gu;
export const isStop = (w: string) => STOP.has(w);
/** Without accents, the way the search keeps words. */
export const bare = (w: string) => /^[\x00-\x7f]*$/.test(w) ? w.toLowerCase() : w.toLowerCase().normalize("NFD").replace(/\p{M}+/gu, "");
/** How many slips turn one word into the other: a letter too many, too few, wrong, or two that changed places. Stops counting past `most`. */
export function slip(a: string, b: string, most = 2): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let two: number[] = [], one = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], two[j - 2] + 1);
    }
    if (Math.min(...row) > most) return most + 1;
    two = one; one = row;
  }
  return one[b.length];
}

/** Whether `typed` can be a slip of `word`. One other letter makes a short word a different word, so there only swapped, missing and doubled letters count. */
export function likely(typed: string, word: string): boolean {
  const longer = word.length - typed.length, off = slip(typed, word);
  if (Math.abs(longer) > 1 || off > (typed.length > 7 ? 2 : 1)) return false;
  if (typed.length > 6 || longer === 1) return true;
  if (!longer) return [...typed].sort().join() === [...word].sort().join();
  return [...typed].some((c, i) => i > 0 && c === typed[i - 1] && typed.slice(0, i) + typed.slice(i + 1) === word);
}

export function words(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}][\p{L}\p{N}]{2,}/gu) ?? []).filter((w) => !STOP.has(w) && w.length < 30);
}

/** Folds simple English endings so "logger" and "loggers", or "filed" and "files", meet. */
export const stem = (w: string) => w.length > 5 ? w.replace(/(?:ies|ing|ed|es|s)$/, "") : w.length > 3 ? w.replace(/s$/, "") : w;

export const terms = (text: string) => words(text).map(stem);

/** Somebody says they still have something to do, and not that a word like it came by. */
export const TODO = /(?:^|[.!?\n]\s*)(?:[-*#]+ )?(?:(?:todo|to-do)\b|to do:)|\b(?:i|we) (?:still |also |really )?(?:need|have) to\b|\bremember to\b|\bdon['’]?t forget to\b|\bnext step:/i;
/** What went by that name before. */
export const TODO_WAS = /\b(?:todo|to do|need to|have to|remember to|don'?t forget|next step)\b/i;
/** Whether a sentence that is no question says so. */
export const saysTodo = (text: string) => (text.match(/[^.!?\n]+[.!?]*/g) ?? []).some((s) => !s.endsWith("?") && TODO.test(s.trim()));

const TAG_RULES: [string, { test(t: string): boolean }][] = [
  ["decision", /\b(?:decided|we(?:'ll| will) go with|i(?:'ll| will) go with|going with|settled on|let'?s (?:go with|use|do)|final answer|chose|from now on)\b/i],
  ["question", /\?\s*$|\?\s|^(?:how|what|why|when|where|who|which|can|could|should|is|are|do|does)\b/i],
  ["idea", /\b(?:idea|what if|maybe we could|could be cool|it would be (?:cool|nice)|imagine)\b/i],
  ["problem", /\b(?:bug|broken|error|crash(?:es|ed|ing)?|doesn'?t work|not working|wrong|fails?|failed|stuck|glitch)\b/i],
  ["to do", { test: saysTodo }],
];
export const TAGS = [...TAG_RULES.map((r) => r[0]), "important"];

export const guessTags = (text: string) => {
  const head = text.slice(0, 1200);
  return TAG_RULES.filter(([, re]) => re.test(head)).map(([t]) => t);
};
