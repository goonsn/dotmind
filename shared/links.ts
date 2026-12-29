/** The text with its links to a note that got another title. */
export const relinked = (text: string, was: string, now: string) => text.replace(/\[\[([^[\]]+)\]\]/g, (m, t) => (t.toLowerCase() === was.toLowerCase() ? `[[${now}]]` : m));
