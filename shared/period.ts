import type { Period } from "./types.ts";

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const SEASONS: Record<string, number> = { spring: 2, summer: 5, autumn: 8, fall: 8, winter: 11 };
const NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, "a couple of": 2, "couple of": 2, three: 3, "a few": 3, few: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const NUMBER_RE = `(\\d{1,3}|${Object.keys(NUMBERS).sort((a, b) => b.length - a.length).join("|")})`;
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const WEEKDAY_RE = `(${WEEKDAYS.join("|")})`;
const DATE_RE = "(\\d{1,2})(?:st|nd|rd|th)?";
const TO = "\\s*(?:to|until|till|through|and|-|–)\\s*(?:the )?";
const DAY = 86400000, HOUR = 3600000;

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const monthIndex = (s: string) => MONTHS.findIndex((m) => m.startsWith(s.toLowerCase().slice(0, 3)));
const at = (y: number, m: number, d = 1) => new Date(y, m, d).getTime();
const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
/** The start of the day that is n days further on. Two days a year don't have 24 hours. */
const days = (t: number, n: number) => { const d = new Date(t); return +new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); };

export interface Found {
  period: Period;
  /** The words that named the period, so a caller can take them out of a query. */
  match: string;
}

/** Finds a stretch of time named in plain words. A month or season without a year means the latest one. */
export function findPeriod(input: string, now = Date.now()): Found | null {
  const text = input.toLowerCase();
  const span = between(text, now);
  if (span) return span;
  // "since", "after", "before" and "until" go with any of the ways to name a time.
  for (const b of text.matchAll(/\b(since|after|before|until|till|up to)\s+(?:the )?(?=\S)/g)) {
    const rest = `in ${text.slice(b.index + b[0].length)}`, base = one(rest, now), start = base ? rest.indexOf(base.match) : -1;
    // "March until May" is one stretch.
    if (!base || start > 3 || (b[1] !== "since" && new RegExp(`${MONTH_RE}(?: \\d{4})? $`).test(text.slice(0, b.index)))) continue;
    const { from, to, label } = base.period, end = start + base.match.length - 3, open = new Date(now).setHours(24, 0, 0, 0);
    const day = to - from < 26 * HOUR, make = (from: number, to: number, word: string): Found => ({ match: text.slice(b.index, b.index + b[0].length + end), period: { from, to: to - 1, label: `${word} ${label.replace(/^since /, "")}` } });
    return b[1] === "since" ? make(from, open, "since") : b[1] === "after" ? make(to + 1, Math.max(open, to + 2), "after") : b[1] !== "before" && day ? make(0, to + 1, "until") : make(0, from, "before");
  }
  return one(text, now);
}

/** From one day to another. */
function between(text: string, now: number): Found | null {
  const Y = new Date(now).getFullYear();
  const make = (match: string, d1: number, m1: number, y1: number | null, d2: number, m2: number, y2: number | null): Found | null => {
    if (Math.max(d1, d2) > 31 || !d1 || !d2) return null;
    // Over the turn of the year it ends a year after it began, and the latest one that has begun counts.
    const over = m1 > m2 ? 1 : 0;
    let y = y2 ?? (y1 ?? Y) + over;
    if (!y2 && !y1 && at(y - over, m1, d1) > now) y--;
    const from = at(y1 ?? y - over, m1, d1), to = at(y, m2, d2 + 1);
    return to > from ? { match, period: { from, to: to - 1, label: `${d1}${m1 === m2 ? "" : ` ${cap(MONTHS[m1])}`} to ${d2} ${cap(MONTHS[m2])} ${y}` } } : null;
  };
  let m: RegExpMatchArray | null;
  if ((m = text.match(new RegExp(`(?:\\bfrom |\\bbetween )?(?:the )?\\b${DATE_RE}(?: of)?(?: ${MONTH_RE}\\b)?(?: (\\d{4}))?${TO}${DATE_RE}(?: of)? ${MONTH_RE}\\b(?: (\\d{4}))?`)))) {
    const last = monthIndex(m[5]);
    return make(m[0], +m[1], m[2] ? monthIndex(m[2]) : last, m[3] ? +m[3] : null, +m[4], last, m[6] ? +m[6] : null);
  }
  if ((m = text.match(new RegExp(`(?:\\bfrom |\\bbetween )?\\b${MONTH_RE} ${DATE_RE}(?:,? (\\d{4}))?${TO}(?:${MONTH_RE} )?${DATE_RE}\\b(?:,? (\\d{4}))?`)))) {
    const first = monthIndex(m[1]);
    return make(m[0], +m[2], first, m[3] ? +m[3] : null, +m[5], m[4] ? monthIndex(m[4]) : first, m[6] ? +m[6] : null);
  }
  return null;
}

function one(text: string, now: number): Found | null {
  const today = new Date(now);
  const Y = today.getFullYear();
  const M = today.getMonth();
  const make = (match: string, from: number, to: number, label: string): Found => ({ match, period: { from, to: to - 1, label } });
  const latestYear = (m: number, year?: string) => (year ? +year : m > M ? Y - 1 : Y);
  let m: RegExpMatchArray | null;

  if ((m = text.match(/\b(?:from |between )(20\d\d)\s*(?:to|until|till|through|and|-|–)\s*(20\d\d)\b(?!-)/)) || (m = text.trim().match(/(?<=^(?:show me )?)(20\d\d)\s*(?:to|until|till|through|-|–)\s*(20\d\d)$/))) {
    const [a, b] = [+m[1], +m[2]].sort();
    return make(m[0], at(a, 0), at(b + 1, 0), `${a} to ${b}`);
  }
  if ((m = text.match(/\b(?:in |from |during )?(?:the )?(?:q([1-4])|(first|second|third|fourth|last) (quarter|half)) (?:of )?(20\d\d|this year|last year)\b/)) || (m = text.match(/\b(?:in |from |during )?(?:the )?(?:q([1-4])|(first|second|third|fourth|last) (quarter))()\b/))) {
    const n = m[3] === "half" ? 6 : 3, i = m[1] ? +m[1] - 1 : m[2] === "last" ? 12 / n - 1 : ["first", "second", "third", "fourth"].indexOf(m[2]);
    if (!m[4] && m[2] === "last") { const q = Math.floor(M / 3) - 1; return make(m[0], at(Y, q * 3), at(Y, q * 3 + 3), "last quarter"); }
    const y = m[4] ? (m[4] === "last year" ? Y - 1 : m[4] === "this year" ? Y : +m[4]) : at(Y, i * n) > now ? Y - 1 : Y;
    if (i * n < 12) return make(m[0], at(y, i * n), at(y, i * n + n), `the ${["first", "second", "third", "fourth"][i]} ${n === 6 ? "half" : "quarter"} of ${y}`);
  }
  if ((m = text.match(/\b(?:around |at |from )?(?:this|the same) time last year\b/))) return make(m[0], at(Y - 1, M), at(Y - 1, M + 1), `${cap(MONTHS[M])} ${Y - 1}`);
  if ((m = text.match(new RegExp(`\\b(?:in )?(last|this) year,? in ${MONTH_RE}\\b`)))) {
    const mo = monthIndex(m[2]), y = m[1] === "last" ? Y - 1 : Y;
    return make(m[0], at(y, mo), at(y, mo + 1), `${cap(MONTHS[mo])} ${y}`);
  }

  if ((m = text.match(/(\d{4})-(\d\d)-(\d\d)\s*(?:to|\.\.|until|–|\/)\s*(\d{4})-(\d\d)-(\d\d)/))) {
    const from = at(+m[1], +m[2] - 1, +m[3]);
    return make(m[0], from, at(+m[4], +m[5] - 1, +m[6] + 1), `${m[1]}-${m[2]}-${m[3]} to ${m[4]}-${m[5]}-${m[6]}`);
  }
  if ((m = text.match(/(?:on |since )?(\d{4})-(\d\d)-(\d\d)/))) {
    const from = at(+m[1], +m[2] - 1, +m[3]);
    if (m[0].startsWith("since")) return make(m[0], from, now + DAY, `since ${m[0].slice(6)}`);
    return make(m[0], from, days(from, 1), m[0].replace("on ", ""));
  }
  if ((m = text.match(/(?:in )?(\d{4})-(0[1-9]|1[0-2])\b/))) {
    return make(m[0], at(+m[1], +m[2] - 1), at(+m[1], +m[2]), `${cap(MONTHS[+m[2] - 1])} ${m[1]}`);
  }

  if ((m = text.match(new RegExp(`(?:from |between )?\\b${MONTH_RE}\\b(?: (\\d{4}))? (?:to|until|till|through|and|–) ${MONTH_RE}\\b(?: (\\d{4}))?`)))) {
    const a = monthIndex(m[1]);
    const b = monthIndex(m[3]);
    const endYear = latestYear(b, m[4]);
    const startYear = m[2] ? +m[2] : a > b ? endYear - 1 : endYear;
    return make(m[0], at(startYear, a), at(endYear, b + 1), `${cap(MONTHS[a])} to ${cap(MONTHS[b])} ${endYear}`);
  }
  if ((m = text.match(new RegExp(`(?:\\b(?:in|from|during|at) )?(?:the )?\\b(early|mid|late|start of|beginning of|end of|first half of|second half of|first week of|last week of)[ -]${MONTH_RE}\\b(?: (\\d{4}))?`)))) {
    const mo = monthIndex(m[2]), y = latestYear(mo, m[3]), days = new Date(y, mo + 1, 0).getDate();
    const [from, to] = /^(?:early|start|begin)/.test(m[1]) ? [1, 10] : m[1] === "mid" ? [11, 20] : /^(?:late|end)/.test(m[1]) ? [21, days] : m[1] === "first half of" ? [1, 15] : m[1] === "second half of" ? [16, days] : m[1] === "first week of" ? [1, 7] : [days - 6, days];
    return make(m[0], at(y, mo, from), at(y, mo, to + 1), `${/ of$/.test(m[1]) ? "the " : ""}${m[1]} ${cap(MONTHS[mo])} ${y}`);
  }
  if ((m = text.match(new RegExp(`(?:\\b(?:in|from|during) )?\\b${MONTH_RE} (last|this) year\\b`)))) {
    const mo = monthIndex(m[1]), y = m[2] === "last" ? Y - 1 : Y;
    return make(m[0], at(y, mo), at(y, mo + 1), `${cap(MONTHS[mo])} ${y}`);
  }
  if ((m = text.match(new RegExp(`(?:\\b(?:on|over|during|at|from|in) )?(?:the )?\\bweekend of (?:the )?${DATE_RE}(?: of)? ${MONTH_RE}\\b(?: (\\d{4}))?`)))) {
    const mo = monthIndex(m[2]), y = latestYear(mo, m[3]), d = +m[1], sat = d - ((new Date(y, mo, d).getDay() + 1) % 7 > 1 ? new Date(y, mo, d).getDay() - 6 : (new Date(y, mo, d).getDay() + 1) % 7);
    return make(m[0], at(y, mo, sat), at(y, mo, sat + 2), `the weekend of ${new Date(y, mo, sat).getDate()} ${cap(MONTHS[new Date(y, mo, sat).getMonth()])} ${new Date(y, mo, sat).getFullYear()}`);
  }

  if ((m = text.match(new RegExp(`(?:on )?(?:the )?\\b(3[01]|[12]\\d|0?[1-9])(?:st|nd|rd|th)?(?: of)? ${MONTH_RE}\\b(?: (\\d{4}))?`)))) {
    const mo = monthIndex(m[2]);
    let y = latestYear(mo, m[3]);
    if (!m[3] && at(y, mo, +m[1]) > now) y--;
    const from = at(y, mo, +m[1]);
    if (new Date(from).getMonth() !== mo) return null;
    return make(m[0], from, days(from, 1), `${m[1]} ${cap(MONTHS[mo])} ${y}`);
  }
  if ((m = text.match(new RegExp(`(?:on )?\\b${MONTH_RE} (3[01]|[12]\\d|0?[1-9])(?:st|nd|rd|th)?\\b(?:,? (\\d{4}))?`)))) {
    const mo = monthIndex(m[1]);
    let y = latestYear(mo, m[3]);
    if (!m[3] && at(y, mo, +m[2]) > now) y--;
    const from = at(y, mo, +m[2]);
    return make(m[0], from, days(from, 1), `${m[2]} ${cap(MONTHS[mo])} ${y}`);
  }

  if ((m = text.match(/(?:from |in |during |over )?(?:the )?(last |this |past )?\b(spring|summer|autumn|fall|winter)\b(?: (?:of )?(\d{4}))?/))) {
    const start = SEASONS[m[2]];
    let y = m[3] ? +m[3] : Y;
    if (!m[3]) {
      const running = now >= at(y, start) && now < at(y, start + 3);
      const janFebWinter = start === 11 && M < 2;
      if (m[1]?.trim() === "this") y = janFebWinter ? y - 1 : y;
      else if (janFebWinter) y -= m[1] ? 2 : 1;
      else if (at(y, start) > now || (running && m[1])) y--;
    }
    return make(m[0], at(y, start), at(y, start + 3), `${cap(m[2])} ${y}`);
  }

  /** The same day so many months ago, or the last one of a month that is shorter. */
  const monthsAgo = (n: number) => at(Y, M - n, Math.min(today.getDate(), new Date(Y, M - n + 1, 0).getDate()));
  const D = today.getDate(), ago = (n: number) => at(Y, M, D - n), named = (t: number) => { const d = new Date(t); return `${d.getDate()} ${cap(MONTHS[d.getMonth()])} ${d.getFullYear()}`; };
  if ((m = text.match(new RegExp(`(?:\\b(?:from|in|on|about|around) )?(?:the )?\\b${NUMBER_RE} (hour|day|week|month|year)s? ago(?: (today|this month))?\\b`)))) {
    const n = NUMBERS[m[1]] ?? +m[1], monday = D - ((today.getDay() + 6) % 7) - n * 7;
    if (m[2] === "hour") return make(m[0], now - (n + 1) * HOUR, now - (n - 1) * HOUR, `${n} hour${n === 1 ? "" : "s"} ago`);
    if (m[2] === "day" || m[3] === "today") { const t = m[2] === "day" ? ago(n) : m[2] === "week" ? ago(n * 7) : monthsAgo(m[2] === "month" ? n : n * 12); return make(m[0], t, new Date(t).setHours(24, 0, 0, 0), named(t)); }
    if (m[2] === "week") return make(m[0], at(Y, M, monday), at(Y, M, monday + 7), `the week of ${named(at(Y, M, monday))}`);
    if (m[2] === "year" && n > 1 && !m[3]) return make(m[0], at(Y - n, 0), at(Y - n + 1, 0), String(Y - n));
    const t = m[2] === "month" ? at(Y, M - n) : at(Y - n, M), d = new Date(t);
    return make(m[0], t, at(d.getFullYear(), d.getMonth() + 1), `${cap(MONTHS[d.getMonth()])} ${d.getFullYear()}`);
  }
  if ((m = text.match(new RegExp(`\\b(?:in |over |during |from )?(?:the )?(?:last|past) (?:${NUMBER_RE} )?hours?\\b`)))) {
    const n = m[1] ? NUMBERS[m[1]] ?? +m[1] : 1;
    return make(m[0], now - n * HOUR, now + 1, n === 1 ? "the last hour" : `last ${n} hours`);
  }
  if ((m = text.match(/\b(?:in |over |during |from )?(?:the )?past (day|week|month|year)\b/))) {
    return make(m[0], m[1] === "day" ? ago(1) : m[1] === "week" ? ago(6) : monthsAgo(m[1] === "month" ? 1 : 12), at(Y, M, D + 1), `the past ${m[1]}`);
  }
  if ((m = text.match(/\b(?:from |in |during )?(this morning|this afternoon|this evening|tonight|last night|yesterday morning|yesterday afternoon|yesterday evening)\b/))) {
    const d = /^(?:last|yesterday)/.test(m[1]) ? D - 1 : D, [from, to] = /morning/.test(m[1]) ? [0, 12] : /afternoon/.test(m[1]) ? [12, 18] : m[1] === "last night" ? [18, 30] : [18, 24];
    return make(m[0], new Date(Y, M, d, from).getTime(), new Date(Y, M, d, to).getTime(), m[1]);
  }
  if ((m = text.match(/\b(?:on |over |during |at |from |in )?(?:(last|this|the|past) )?weekend\b/)) && (!/^(?:the )?weekend$/.test(m[0]) || text.trim() === m[0])) {
    const sat = D - ((today.getDay() + 1) % 7), running = (today.getDay() + 1) % 7 < 2, from = running && m[1] === "last" ? sat - 7 : sat;
    return make(m[0], at(Y, M, from), at(Y, M, from + 2), `${m[1] === "last" ? "last" : running ? "this" : "last"} weekend`);
  }
  // On its own a day of the week needs a word before it, or to be the whole request.
  if ((m = text.match(new RegExp(`\\b(?:on|in|from|during) (?:(last|this) )?${WEEKDAY_RE}\\b(?! (?:to|and|until)\\b)`))) || (m = text.match(new RegExp(`\\b(last|this) ${WEEKDAY_RE}\\b`))) || (m = text.trim().match(new RegExp(`(?<=^(?:show me )?)()${WEEKDAY_RE}$`)))) {
    const back = (today.getDay() - WEEKDAYS.indexOf(m[2]) + 7) % 7, t = ago(back || (m[1] === "last" ? 7 : 0));
    return make(m[0], t, new Date(t).setHours(24, 0, 0, 0), `${cap(m[2])} ${named(t)}`);
  }

  if ((m = text.match(new RegExp(`\\b(?:in |over |during |from )?(?:the )?(?:last|past) ${NUMBER_RE} (day|week|month|year)s?\\b`)))) {
    const n = NUMBERS[m[1]] ?? +m[1];
    const from = m[2] === "day" ? days(now, 1 - n)
      : m[2] === "week" ? days(now, -7 * n)
      : monthsAgo(m[2] === "month" ? n : n * 12);
    return make(m[0], from, days(now, 1), `last ${n} ${m[2]}${n === 1 ? "" : "s"}`);
  }
  if ((m = text.match(/\b(?:from |in |during )?(today|yesterday|this week|last week|this month|last month|this year|last year)\b/))) {
    const day = midnight(now);
    const monday = days(now, -((today.getDay() + 6) % 7));
    const spans: Record<string, [number, number]> = {
      today: [day, days(now, 1)],
      yesterday: [days(now, -1), day],
      "this week": [monday, days(monday, 7)],
      "last week": [days(monday, -7), monday],
      "this month": [at(Y, M), at(Y, M + 1)],
      "last month": [at(Y, M - 1), at(Y, M)],
      "this year": [at(Y, 0), at(Y + 1, 0)],
      "last year": [at(Y - 1, 0), at(Y, 0)],
    };
    return make(m[0], ...spans[m[1]], m[1]);
  }

  // "may" and "march" are ordinary words, so on their own they need a preposition, a year, or to be the whole phrase.
  if ((m = text.match(new RegExp(`(?:\\b(?:in|from|during|on|for|last|of) )(?:last )?${MONTH_RE}\\b(?: (\\d{4}))?`))) ||
      (m = text.match(new RegExp(`\\b${MONTH_RE} (\\d{4})\\b`))) ||
      (m = text.trim().match(new RegExp(`(?<=^(?:show me )?)${MONTH_RE}()$`)))) {
    const mo = monthIndex(m[1]);
    // The one that is running is not the last one.
    const y = latestYear(mo, m[2]) - (!m[2] && mo === M && /\blast /.test(m[0]) ? 1 : 0);
    return make(m[0], at(y, mo), at(y, mo + 1), `${cap(MONTHS[mo])} ${y}`);
  }
  // "for 2000 euros" is no year.
  if ((m = text.match(/\b(?:in |from |during |for (?=20\d\d\s*(?:$|[.,!?]|(?:and|or|as|with|using|in|for|by|on)\b)))(20\d\d)\b/)) || (m = text.trim().match(/(?<=^(?:show me )?)(20\d\d)$/))) {
    return make(m[0], at(+m[1], 0), at(+m[1] + 1, 0), m[1]);
  }
  return null;
}
