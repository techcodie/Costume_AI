/**
 * A PICTURE'S PROMPT AS POINTS A PERSON MAY CHANGE — the pure half both picture flows share (sir, 20 December 2026:
 * "the AI gives its suggestion — say it has 3 points — and the user changes one of them, then the image is
 * generated"; 0239).
 *
 * The API builds the points by rule (a mood board's notes; a garment's costume record) and builds the prompt from
 * them inside its own fixed words. This side only keeps what a person typed, by the point's KEY — never by its place
 * in the list and never by its words, which are what is being typed — and says what is wrong before anything is sent.
 * The API checks everything again and is the one that decides.
 */

/** One point as a screen shows it: its identity, where its words came from, and the words the API suggests. */
export interface EditablePoint { key: string; label: string; suggested: string }

/**
 * A point's words as the API will read them: line breaks and runs of spaces become one space, the ends trimmed
 * (apps/api/src/images/board-prompt.ts cleanNote). Used here only to tell a real change from added spaces.
 */
export const tidyPoint = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** Is this draft a change from the suggestion? A draft that only adds spaces is not. */
export const isChanged = (suggested: string, draft: string | undefined): boolean => draft !== undefined && tidyPoint(draft) !== suggested;

/** What is wrong with a point's words before they are sent, in a sentence; null when nothing is. */
export function pointProblem(draft: string | undefined, max: number): string | null {
  if (draft === undefined) return null;
  const t = tidyPoint(draft);
  if (t === '') return 'This point is empty. Write what you want, or press “Back to suggested”.';
  const over = t.length - max;
  if (over > 0) return `Too long by ${over.toLocaleString('en-IN')} ${over === 1 ? 'character' : 'characters'} (a point holds ${max.toLocaleString('en-IN')}).`;
  return null;
}

/** The changed points to send, by key, in the order the points are listed: only those that differ from the suggestion. */
export function pointEdits(lines: readonly Pick<EditablePoint, 'key' | 'suggested'>[], drafts: Readonly<Record<string, string>>): { key: string; text: string }[] {
  const out: { key: string; text: string }[] = [];
  for (const line of lines) {
    const draft = drafts[line.key];
    if (draft !== undefined && isChanged(line.suggested, draft)) out.push({ key: line.key, text: tidyPoint(draft) });
  }
  return out;
}

/** Does any point hold words that cannot be sent? */
export const anyPointProblem = (lines: readonly Pick<EditablePoint, 'key'>[], drafts: Readonly<Record<string, string>>, max: number): boolean =>
  lines.some((l) => pointProblem(drafts[l.key], max) !== null);

/** Beside the button: the click uses the points a person changed. */
export const changedPointsLine = (n: number): string => (n === 1 ? 'Uses the 1 point you changed.' : `Uses the ${n} points you changed.`);

/** Under a picture: how many of its points a person changed. Empty when none. */
export const changedByHand = (n: number): string => (n === 0 ? '' : n === 1 ? '1 point changed by hand' : `${n} points changed by hand`);

/** The API's refusal of one point, read from its answer: `{error, message, point}`. Null when the answer names none. */
export function refusedPointOf(body: unknown): { key: string; message: string } | null {
  const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  const key = b['point'];
  const message = b['message'];
  return typeof key === 'string' && typeof message === 'string' && message.trim() !== '' ? { key, message } : null;
}
