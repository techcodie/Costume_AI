/**
 * ══ WHAT A REFUSED COSTUME WRITE MEANS TO THE PERSON WHO PRESSED SAVE ══
 *
 * The costume editor used to put the API's own `error` string on the panel.
 * That string is written for whoever is holding the request, and it names
 * request shapes: `config.embroidery.sourceKey no longer accepted`,
 * `sceneId must be a uuid or null`. A costume supervisor reading that learns
 * nothing they can act on, and learns the name of a field they should never
 * have to know exists.
 *
 * ── WHY A CLOSED SET, MATCHED EXACTLY ──
 *
 * Only refusals a person can actually DO something about get their own
 * sentence. Everything else — a malformed id, a missing row, a message this
 * table has never seen — takes the generic one for the action being
 * attempted. Matching exactly rather than by substring means a reworded
 * server message falls back to the safe sentence instead of matching the
 * wrong rule, which is the failure direction to prefer.
 *
 * The technical text is not discarded; the caller logs it. It belongs in a
 * console, not on a panel beside a costume.
 */

/** Which write failed. The generic sentence has to say whether the work
 * survived, and that differs by action. */
export type CostumeAction = 'create' | 'save' | 'delete';

const GENERIC: Record<CostumeAction, string> = {
  create: 'We could not create this costume. Please try again.',
  /* "still here" is load-bearing: the draft is in component state and is not
     lost, and a person who thinks their work is gone will retype it. */
  save: 'We could not save this costume. Your changes are still here — please try again.',
  delete: 'We could not delete this costume. Please try again.',
};

/**
 * Refusals worth explaining, because each one names something the person can
 * change. Keyed on the server's exact string.
 */
const EXPLAINED: Record<string, string> = {
  'name is required': 'Give this costume a name before saving it.',
  'name cannot be empty': 'Give this costume a name before saving it.',
  'sceneId does not name a scene this character appears in':
    'That scene is not one this character appears in. Choose another, or leave the scene unset.',
  /* The client sends the digest and the server derives the key; a request
     carrying a key is a page that loaded before that changed. Reloading is
     genuinely the fix, so the sentence says so without naming the field. */
  'config.embroidery.sourceKey no longer accepted':
    'This costume’s design information is out of date. Reload the page and try again.',
};

/**
 * A sentence to show. Never the server's own words, and never a stack, a
 * column name, a route or raw JSON.
 */
export function costumeErrorMessage(raw: unknown, action: CostumeAction): string {
  if (typeof raw === 'string') {
    const explained = EXPLAINED[raw];
    if (explained !== undefined) return explained;
  }
  return GENERIC[action];
}
