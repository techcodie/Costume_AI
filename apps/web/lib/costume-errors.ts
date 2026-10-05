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
  /*
   * THE CONCURRENT-WRITE REFUSAL, and the one sentence here that reports
   * somebody ELSE'S action rather than a mistake of the reader's.
   *
   * It says what happened, that their work is not lost, and the one action
   * that resolves it. Saying only "could not save" would be true and useless:
   * a person who retries gets refused again, because retrying sends the same
   * stale copy. Reloading is genuinely the fix, so the sentence names it.
   */
  'the costume changed while you were working':
    'Somebody else changed this costume while you were working. Reload to see their '
    + 'change, then make yours again — nothing you typed has been sent.',
  /*
   * A write that carried no version at all. A person cannot have caused this
   * and cannot fix it by editing anything, so the remedy is the same as the
   * stale-field one above: the page is older than the API it is talking to.
   */
  'version is required when config is sent':
    'This page is out of date and cannot save safely. Reload it and try again.',
};

/**
 * THE SERVER MESSAGES THIS TABLE CLAIMS TO RECOGNISE.
 *
 * Exported so something can check they are still the strings the API actually
 * sends. The whole table works by EXACT match, so a reworded server message
 * does not fail — it silently falls through to the generic sentence, and an
 * authored remedy stops being reachable with nothing to show that it has.
 * `costume-errors-match-the-api.spec.ts` is what notices.
 */
export const EXPLAINED_SERVER_MESSAGES: readonly string[] = Object.keys(EXPLAINED);

/**
 * The authored remedy for a refusal, or null when there is no specific one.
 *
 * Separate from `costumeErrorMessage` because a caller with its own good
 * sentence needs to know whether this table has something BETTER, not merely
 * something. The embroidery studio already says "The costume did not accept the
 * design." — more precise than the generic costume sentence — so it wants the
 * explained remedy where one exists and its own wording otherwise. Returning
 * the generic message would have made that surface less specific, not more.
 */
export function explainedCostumeError(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  return EXPLAINED[raw] ?? null;
}

/**
 * A sentence to show. Never the server's own words, and never a stack, a
 * column name, a route or raw JSON.
 */
export function costumeErrorMessage(raw: unknown, action: CostumeAction): string {
  return explainedCostumeError(raw) ?? GENERIC[action];
}
