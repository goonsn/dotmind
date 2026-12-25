/** Catches credentials before anything is written down. Order matters: specific shapes first. */
const SHAPES: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, "private key"],
  [/\bsk-(?:ant-|proj-|or-)?[A-Za-z0-9_-]{20,}/g, "API key"],
  [/\b[sr]k_(?:live|test)_[A-Za-z0-9]{16,}/g, "API key"],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{30,}/g, "GitHub token"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "AWS key"],
  [/\bAIza[0-9A-Za-z_-]{35}/g, "Google key"],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, "Slack token"],
  [/\bhf_[A-Za-z0-9]{30,}/g, "API key"],
  [/\bnpm_[A-Za-z0-9]{36}\b/g, "npm token"],
  [/\b[MNO][A-Za-z\d_-]{23,27}\.[\w-]{6}\.[\w-]{27,}/g, "Discord token"],
  [/https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+/g, "Discord webhook"],
  [/\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/g, "sign-in token"],
];
const URL_LOGIN = /(\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:)[^\s/@]{3,}(@)/gi;
const NAMED = /\b((?:password|passwd|passphrase|secret|api[_ -]?key|access[_ -]?token|recovery phrase|seed phrase)\s*(?:is\s+|[:=]\s*)["'`]?)([^\s"'`,;]{6,})/gi;

export function scrub(text: string): { text: string; caught: number } {
  let caught = 0;
  let out = text;
  for (const [re, name] of SHAPES) out = out.replace(re, () => (caught++, `[${name} kept out]`));
  out = out.replace(URL_LOGIN, (_, a, b) => (caught++, `${a}[password kept out]${b}`));
  out = out.replace(NAMED, (whole, lead: string, value: string) => {
    // "password = input()" and "the secret is patience" are code and prose, not credentials.
    const looksReal = /\d/.test(value) && /[a-z]/i.test(value) && !/[(){}[\]<>$]/.test(value);
    if (!looksReal) return whole;
    caught++;
    return `${lead}[kept out]`;
  });
  return { text: out, caught };
}
