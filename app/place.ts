/** Where the window stands and how large its text is. */
export interface Box { x: number; y: number; width: number; height: number }

/** Moved back until all of it is on the screen. */
export const inside = (b: Box, a: Box): Box => ({ ...b, x: Math.max(a.x, Math.min(b.x, a.x + a.width - b.width)), y: Math.max(a.y, Math.min(b.y, a.y + a.height - b.height)) });

/** Below this the menu turns into a narrow strip without updates. Half of a common laptop screen still fits. Larger text needs a larger window. */
export const least = (size: number, a: Box) => ({ width: Math.min(a.width, Math.round(764 * size)), height: Math.min(a.height, Math.round(520 * size)) });

/** The box for a thought: in the middle, a bit above the eye line, and never past the edges. `high` is how tall its page is, before the text size counts. */
export function jotPlace(a: Box, size: number, high: number): Box {
  const width = Math.min(a.width - 24, Math.round(620 * size)), height = Math.min(a.height - 24, Math.round((high || 72) * size));
  return inside({ x: Math.round(a.x + (a.width - width) / 2), y: Math.round(a.y + a.height * 0.2), width, height }, a);
}

const SIZES = [0.9, 1, 1.1, 1.25, 1.5];
/** The next text size up (1) or down (-1), or the usual one (0). */
export function textSize(now: number, by: number): number {
  if (!by) return 1;
  const at = SIZES.reduce((best, s, i) => (Math.abs(s - now) < Math.abs(SIZES[best] - now) ? i : best), 1);
  return SIZES[Math.max(0, Math.min(SIZES.length - 1, at + Math.sign(by)))];
}
/** The size as it was kept, if it is one of ours. */
export const knownSize = (n: unknown) => (SIZES.includes(n as number) ? (n as number) : 1);

/** Where a file is offered to be saved. A folder such as Videos can be deleted, and asking for one that is gone throws. */
export function saveIn(folder: "downloads" | "pictures" | "videos", pathOf: (name: "downloads" | "pictures" | "videos" | "home") => string): string {
  try { return pathOf(folder); } catch { return pathOf("home"); }
}
