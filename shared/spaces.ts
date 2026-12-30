import type { Folder } from "./types.ts";
import { key } from "./lang.ts";

/** Clicking the name in the corner steps through these, and the word goes behind it. Each shows only the projects that belong to it. */
export interface Space { id: string; word: string; color: string; about: string; hint: RegExp | null }
export const SPACES: Space[] = [
  { id: "all", word: "", color: "", about: key("Everything"), hint: null },
  { id: "build", word: "build", color: "#4ade5b", about: key("Things you make"), hint: /\b(?:app|build|code|mod|game|dev|engine|web|site|software|repo|rust|script|plugin|hardware|print|cad|mindspeck|dotmind|brainbow|robot|synth|rack|cli|ui|bot)\w*/i },
  { id: "home", word: "home", color: "#ffb02e", about: key("Home and family"), hint: /\b(?:home|house|garden|green ?house|kitchen|cook|recipe|family|pet|dog|cat|diy|furniture|travel|trip|holiday)\w*/i },
  { id: "money", word: "money", color: "#ffe14a", about: key("Money"), hint: /\b(?:money|budget|tax|bank|invest|stock|crypto|saving|finance|loan|rent)\w*/i },
  { id: "biz", word: "biz", color: "#4aa5ff", about: key("Work and business"), hint: /\b(?:business|biz|client|sales|startup|company|market|order|customer|work|job|career|ads?)\b/i },
  { id: "med", word: "med", color: "#ff5a72", about: key("Health"), hint: /\b(?:med|medical|health|doctor|run|running|trail|gym|fitness|sleep|diet|training|therapy)\w*/i },
  { id: "right", word: "right", color: "#c084fc", about: key("Learning and ideas"), hint: /\b(?:novel|book|write|writing|learn|study|school|spanish|language|course|chess|philosophy|art|photo\w*|music|night|research|thesis)\b/i },
  { id: "year", word: String(new Date().getFullYear()), color: "#2dd4bf", about: key("This year"), hint: null },
];
export type SpaceMap = Record<string, number[]>;
/** Puts each project where its name fits, until you choose yourself. */
export function guessSpaces(folders: Folder[]): SpaceMap {
  const out: SpaceMap = {};
  for (const s of SPACES) if (s.hint) out[s.id] = [];
  for (const f of folders) { const s = SPACES.find((x) => x.hint?.test(f.name)); if (s) out[s.id].push(f.id); }
  return out;
}
