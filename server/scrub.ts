/** Catches credentials before anything is written down. Order matters: specific shapes first. */
const SHAPES: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, "private key"],
  [/\bsk-(?:ant-|proj-|or-)?[A-Za-z0-9_-]{20,}/g, "API key"],
  [/\b[sr]k_(?:live|test)_[A-Za-z0-9]{16,}/g, "API key"],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{30,}|\bglpat-[\w-]{20,}/g, "GitHub token"],
  [/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, "AWS key"],
  [/\bAIza[0-9A-Za-z_-]{35}|\bya29\.[\w-]{20,}|\bGOCSPX-[\w-]{20,}/g, "Google key"],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, "Slack token"],
  [/\bhf_[A-Za-z0-9]{30,}|\bwhsec_[A-Za-z0-9+/=]{20,}|\bSG\.[\w-]{16,}\.[\w-]{20,}/g, "API key"],
  [/\bnpm_[A-Za-z0-9]{36}\b/g, "npm token"],
  [/\b\d{8,10}:AA[\w-]{32,}/g, "Telegram token"],
  [/\b[MNO][A-Za-z\d_-]{23,27}\.[\w-]{6}\.[\w-]{27,}/g, "Discord token"],
  [/https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+/g, "Discord webhook"],
  [/\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/g, "sign-in token"],
];
const URL_LOGIN = /(?<![a-z0-9+.-])([a-z][a-z0-9+.-]{0,20}:\/\/[^\s:/@]{1,200}:)[^\s/@]{3,200}(@)/gi;
const BEARER = /\b(authorization["']?\s*[:=]\s*["']?(?:bearer|basic|token)\s+)[\w.+/=~-]{12,}/gi;
// Also inside longer names, such as DB_PASSWORD or "clientSecret", and with quotes around the name.
const NAMED = /((?:pass(?:word|wd|phrase|wort|code)|pwd|secret(?:[_ -]?(?:access[_ -]?)?key)?|(?:api|account|access|private)[_ -]?key|(?:access|refresh|auth|id|bot)?[_ -]?token|recovery phrase|seed phrase)["'`]?\s{0,4}(?:(?:is|was|ist|war|lautet)\s{1,4}|[:=]\s{0,4})["'`]?)([^\s"'`,;]{6,})/gi;
const WORDS = /\b((?:recovery|seed|backup) (?:phrase|words)["']?\s{0,4}(?:is|are|[:=])\s{0,4}["'`]?)((?:[a-z]{3,8}[ ,]{1,2}){11,23}[a-z]{3,8})/gi;
// An ordinary word with a number and a hyphen, or a short name such as RS256, is not a password.
const ORDINARY = /^(?:\d{1,4}(?:st|nd|rd|th|[km]b?)?|[A-Za-z]{1,8}\d{0,4}|[A-Z]?[a-z]{1,8}\d{1,3})(?:-[A-Za-z]{2,}){1,3}[.!?]?$|^[A-Za-z]{2,8}\d(?:\.\d)?[.!?]?$|^[A-Z]{2,5}\d{1,4}[A-Z][a-z]+[.!?]?$/;
// Where a key is kept, the keys to press, or a name such as BRC-20.
const PLACE = /^(?:~|\.{1,2})[\\/]|^[A-Za-z]:\\|^\/(?:home|Users|usr|etc|var|srv|opt|mnt|tmp|root|app)\/|^(?:process|import\.meta)\.env\.|^(?:Ctrl|Alt|Shift|Cmd|Fn)\+|^[A-Z]{2,5}-\d{1,4}[.!?]?$/;

export function scrub(text: string): { text: string; caught: number } {
  let caught = 0;
  let out = text;
  for (const [re, name] of SHAPES) out = out.replace(re, () => (caught++, `[${name} kept out]`));
  out = out.replace(URL_LOGIN, (_, a, b) => (caught++, `${a}[password kept out]${b}`));
  for (const re of [BEARER, WORDS]) out = out.replace(re, (_, a) => (caught++, `${a}[kept out]`));
  out = out.replace(NAMED, (whole, lead: string, value: string) => {
    // "password = input()" and "the secret is patience" are code and prose, not credentials.
    const looksReal = /\d/.test(value) && /[a-z]/i.test(value) && !/[(){}[\]<>$]/.test(value) && !ORDINARY.test(value) && !PLACE.test(value);
    if (!looksReal) return whole;
    caught++;
    return `${lead}[kept out]`;
  });
  return { text: out, caught };
}
