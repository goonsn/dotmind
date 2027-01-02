import { key, tr } from "./lang.ts";
export type Speaker = "me" | "ai" | "other";

export interface Folder {
  id: number;
  name: string;
  color: number;
  aliases: string[];
  /** The numbers of the folders that were merged into this one. */
  was?: number[];
  count: number;
}

export interface Entry {
  id: number;
  threadId: number | null;
  threadTitle: string | null;
  source: string;
  kind: string;
  speaker: Speaker;
  author: string;
  ts: number;
  folderId: number | null;
  text: string;
  version: number;
  private: boolean;
  tags: string[];
}

/** One thing an assistant did, shown for you to keep or undo. */
export interface ReviewItem {
  key: string; kind: "note" | "entry" | "other"; id: number; did: string; title: string; was?: string; folderId: number | null;
  before: NoteLine[] | null; after: NoteLine[] | null; changes: number[];
  /** Changed again since, so undoing it would lose something newer. */
  later: boolean;
}
/** A note that was checked against newer words, and what would become of it. Nothing is written until the person says it looks right. */
export interface Check { id: number; title: string; folderId: number | null; holds: boolean; before: NoteLine[]; after: NoteLine[]; by: string; updated: number }
/** `total` is how many there will be, and `working` says more are on their way. */
export interface Checks { items: Check[]; total: number; working: boolean }
export interface NoteLine {
  text: string;
  cites: number[];
  by: string;
}

export interface NoteMeta {
  id: number;
  title: string;
  folderId: number | null;
  created: number;
  updated: number;
  reviewed: number;
  by: string;
  stale: number;
}

export interface Period {
  from: number;
  to: number;
  label: string;
}

export interface Filter {
  folders?: number[];
  period?: Period;
  speaker?: Speaker;
  ids?: number[];
  /** The first two of them are joined by a line. */
  tied?: boolean;
  label?: string;
  /** The part of the growing body that is open. Its entries are in `ids`. */
  part?: string;
  /** What that part is made of, seen even closer. */
  small?: string;
  /** What you came through to get there, for the way back. */
  via?: string;
}

export type Dim = "folder" | "year" | "month" | "week" | "day" | "weekday" | "hour" | "source" | "speaker" | "tag";
export type Form = "dots" | "heat" | "bars" | "numbers";

export interface TableSpec {
  rows: Dim;
  cols: Dim;
  form: Form;
}

export type Screen =
  | "brain" | "table" | "waves" | "timeline" | "notes" | "write" | "review" | "bring-in" | "connections" | "next";

export interface View {
  screen: Screen;
  filter: Filter;
  table?: TableSpec;
  entry?: number;
  note?: number;
  /** The title a new note begins with. */
  begin?: string;
  /** The project or conversation “Where was I” is open on. */
  pickup?: { folder?: number; thread?: number };
  /** Which part of “What's next” is open. Without it, the connections. */
  part?: "swings";
}

/** What was found on the web, and where. */
export interface Answered { text: string; sources: { title: string; url: string }[]; by: string; at: number }
export interface Question { q: string; found?: Answered }
export interface LinkSide {
  name: string;
  /** Whose colour it wears. */
  folderId: number | null;
  /** How many entries are about it. */
  count: number;
  entries: Pick<Entry, "id" | "ts" | "source" | "kind" | "speaker" | "text">[];
}
/** Two subjects and what they share. `ties` joins entries of one side with the other, by their place in the lists. */
export interface Linked {
  key: string; a: LinkSide; b: LinkSide; ties: [number, number][]; mine: boolean; fresh: boolean; ask?: string;
  told?: { say: string; real: boolean; by: string; at: number }; next: Question[];
}
export interface Nexts { asked: Linked[]; found: Linked[]; swings?: Swing[] }
/** Two subjects an AI compared, and whether there was anything in it. Without `real` it is still reading them. */
export interface NextStep { a: Pick<LinkSide, "name" | "folderId">; b: Pick<LinkSide, "name" | "folderId">; real?: boolean }
/** The projects an AI reads at once while it looks for changes of mind, and how many places it marked there. */
export interface NextLook { names: string[]; found?: number }
/** What an AI is busy with in “What's next”: looking for connections by itself, understanding a question, explaining a connection, looking something up, or looking for changes of mind. `reads` is how many subjects or sentences it goes through, `checks` how many places it reads closely. */
export interface NextJob { doing: "search" | "ask" | "tell" | "research" | "swings"; key: string; q?: string; reads?: number; steps?: NextStep[]; looks?: NextLook[]; checks?: number }
/** How far it is. */
export type NextAt = Pick<NextJob, "reads" | "steps" | "looks" | "checks">;

/** Which of two things you said still counts. `no` means it never was a change of mind. */
export type Counts = "first" | "newer" | "both" | "no";
export interface SwingSide { id: number; ts: number; source: string; folderId: number | null; quote: string }
/** A change of mind: what you said, and the opposite you said later. */
export interface Swing { key: string; about: string; change: string; then: SwingSide; now: SwingSide; by: string; at: number; fresh: boolean; pick?: Counts }
/** What an entry carries that no longer counts. `id` and `ts` are of the one that does, `newer` says that it came later. */
export interface Mark { key: string; id: number; ts: number; about: string; quote: string; was: string; newer: boolean }

/** Column arrays, one slot per entry, so tens of thousands of dots stay cheap to send. */
export interface BrainData {
  ids: number[];
  folder: number[];
  ts: number[];
  speaker: number[];
  thread: number[];
  source: number[];
  tags: number[];
  /** Letters in each entry. */
  size: number[];
  sources: string[];
  tagNames: string[];
}

export const SPEAKERS: Speaker[] = ["me", "ai", "other"];

/** Sources that are talks with an assistant. Everything else is the person's own: notes, documents and files. */
export const CHATS = ["claude-code", "codex", "chatgpt", "claude", "gemini", "gemini-cli", "antigravity", "assistant"];
export const SOURCE_NAMES: Record<string, string> = {
  "claude-code": "Claude Code",
  codex: "Codex",
  chatgpt: "ChatGPT",
  claude: "Claude",
  gemini: "Gemini",
  "gemini-cli": "Gemini CLI",
  whatsapp: "WhatsApp",
  antigravity: "Antigravity",
  folder: key("Notes folder"),
  file: key("Files"),
  written: key("Written here"),
  assistant: key("Saved by an assistant"),
  sample: key("Sample"),
};
/** Where something was said, at the end of a line: " in Claude". */
export const inSource = (s: string) => (s === "written" || s === "assistant" || s === "sample" ? "" : ` ${tr("in {0}", s === "folder" ? tr("your notes folder") : s === "file" ? tr("a file") : SOURCE_NAMES[s] ?? s)}`);
