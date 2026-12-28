import type { Period } from "./types.ts";

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const SEASONS: Record<string, number> = { spring: 2, summer: 5, autumn: 8, fall: 8, winter: 11 };
const NUMBERS: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, twelve: 12 };
const DAY = 86400000;

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const monthIndex = (s: string) => MONTHS.findIndex((m) => m.startsWith(s.toLowerCase().slice(0, 3)));
const at = (y: number, m: number, d = 1) => new Date(y, m, d).getTime();
const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);

export interface Found {
  period: Period;
  /** The words that named the period, so a caller can take them out of a query. */
  match: string;
}

/** Finds a stretch of time named in plain words. A month or season without a year means the latest one. */
export function findPeriod(input: string, now = Date.now()): Found | null {
  const text = input.toLowerCase();
  const today = new Date(now);
  const Y = today.getFullYear();
  const M = today.getMonth();
  const make = (match: string, from: number, to: number, label: string): Found => ({ match, period: { from, to: to - 1, label } });
  const latestYear = (m: number, year?: string) => (year ? +year : m > M ? Y - 1 : Y);
  let m: RegExpMatchArray | null;

  if ((m = text.match(/(\d{4})-(\d\d)-(\d\d)\s*(?:to|\.\.|until|–|\/)\s*(\d{4})-(\d\d)-(\d\d)/))) {
    const from = at(+m[1], +m[2] - 1, +m[3]);
    return make(m[0], from, at(+m[4], +m[5] - 1, +m[6] + 1), `${m[1]}-${m[2]}-${m[3]} to ${m[4]}-${m[5]}-${m[6]}`);
  }
  if ((m = text.match(/(?:on |since )?(\d{4})-(\d\d)-(\d\d)/))) {
    const from = at(+m[1], +m[2] - 1, +m[3]);
    if (m[0].startsWith("since")) return make(m[0], from, now + DAY, `since ${m[0].slice(6)}`);
    return make(m[0], from, from + DAY, m[0].replace("on ", ""));
  }
  if ((m = text.match(/(?:in )?(\d{4})-(0[1-9]|1[0-2])\b/))) {
    return make(m[0], at(+m[1], +m[2] - 1), at(+m[1], +m[2]), `${cap(MONTHS[+m[2] - 1])} ${m[1]}`);
  }

  if ((m = text.match(new RegExp(`(?:from |between )?\\b${MONTH_RE}\\b(?: (\\d{4}))? (?:to|until|through|and|–) ${MONTH_RE}\\b(?: (\\d{4}))?`)))) {
    const a = monthIndex(m[1]);
    const b = monthIndex(m[3]);
    const endYear = latestYear(b, m[4]);
    const startYear = m[2] ? +m[2] : a > b ? endYear - 1 : endYear;
    return make(m[0], at(startYear, a), at(endYear, b + 1), `${cap(MONTHS[a])} to ${cap(MONTHS[b])} ${endYear}`);
  }
  if ((m = text.match(new RegExp(`(?:on )?(?:the )?\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MONTH_RE}\\b(?: (\\d{4}))?`)))) {
    const mo = monthIndex(m[2]);
    let y = latestYear(mo, m[3]);
    if (!m[3] && at(y, mo, +m[1]) > now) y--;
    const from = at(y, mo, +m[1]);
    return make(m[0], from, from + DAY, `${m[1]} ${cap(MONTHS[mo])} ${y}`);
  }
  if ((m = text.match(new RegExp(`(?:on )?\\b${MONTH_RE} (\\d{1,2})(?:st|nd|rd|th)?\\b(?:,? (\\d{4}))?`)))) {
    const mo = monthIndex(m[1]);
    let y = latestYear(mo, m[3]);
    if (!m[3] && at(y, mo, +m[2]) > now) y--;
    const from = at(y, mo, +m[2]);
    return make(m[0], from, from + DAY, `${m[2]} ${cap(MONTHS[mo])} ${y}`);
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

  if ((m = text.match(/\b(?:in |over |during |from )?(?:the )?(?:last|past) (\d+|a|one|two|three|four|five|six|seven|ten|twelve) (day|week|month|year)s?\b/))) {
    const n = NUMBERS[m[1]] ?? +m[1];
    const from = m[2] === "day" ? midnight(now) - (n - 1) * DAY
      : m[2] === "week" ? midnight(now) - n * 7 * DAY
      : m[2] === "month" ? at(Y, M - n, today.getDate()) : at(Y - n, M, today.getDate());
    return make(m[0], from, midnight(now) + DAY, `last ${n} ${m[2]}${n === 1 ? "" : "s"}`);
  }
  if ((m = text.match(/\b(?:from |in |during )?(today|yesterday|this week|last week|this month|last month|this year|last year)\b/))) {
    const day = midnight(now);
    const monday = day - ((today.getDay() + 6) % 7) * DAY;
    const spans: Record<string, [number, number]> = {
      today: [day, day + DAY],
      yesterday: [day - DAY, day],
      "this week": [monday, monday + 7 * DAY],
      "last week": [monday - 7 * DAY, monday],
      "this month": [at(Y, M), at(Y, M + 1)],
      "last month": [at(Y, M - 1), at(Y, M)],
      "this year": [at(Y, 0), at(Y + 1, 0)],
      "last year": [at(Y - 1, 0), at(Y, 0)],
    };
    return make(m[0], ...spans[m[1]], m[1]);
  }

  if ((m = text.match(new RegExp(`\\b(since|before|until) (?:last )?${MONTH_RE}\\b(?: (\\d{4}))?`)))) {
    const mo = monthIndex(m[2]);
    const y = latestYear(mo, m[3]);
    return m[1] === "since"
      ? make(m[0], at(y, mo), midnight(now) + DAY, `since ${cap(MONTHS[mo])} ${y}`)
      : make(m[0], 0, at(y, mo), `before ${cap(MONTHS[mo])} ${y}`);
  }
  // "may" and "march" are ordinary words, so on their own they need a preposition, a year, or to be the whole phrase.
  if ((m = text.match(new RegExp(`(?:\\b(?:in|from|during|on|for|last|of) )(?:last )?${MONTH_RE}\\b(?: (\\d{4}))?`))) ||
      (m = text.match(new RegExp(`\\b${MONTH_RE} (\\d{4})\\b`))) ||
      (m = text.trim().match(new RegExp(`^${MONTH_RE}()$`)))) {
    const mo = monthIndex(m[1]);
    const y = latestYear(mo, m[2]);
    return make(m[0], at(y, mo), at(y, mo + 1), `${cap(MONTHS[mo])} ${y}`);
  }
  if ((m = text.match(/\b(?:in |from |during )(20\d\d)\b/)) || (m = text.trim().match(/^(20\d\d)$/))) {
    return make(m[0], at(+m[1], 0), at(+m[1] + 1, 0), m[1]);
  }
  return null;
}
