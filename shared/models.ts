/** Which Claude answers. The short names always mean the newest of each. */
export const MODELS = ["haiku", "sonnet", "opus"] as const;
export type Model = (typeof MODELS)[number];
export const cleanModel = (m: string): Model => (MODELS as readonly string[]).includes(m) ? (m as Model) : "haiku";
export const modelName = (m: string) => `Claude ${cleanModel(m).replace(/^./, (c) => c.toUpperCase())}`;
/** Putting a whole record in order takes judgement, and happens once in a while: the strongest does it. */
export const ORGANISER: Model = "opus";
