/**
 * ══ AN ERROR TABLE KEYED ON EXACT STRINGS NEEDS SOMETHING TO HOLD THE KEYS ══
 *
 * `lib/costume-errors.ts` turns a refusal from the costume API into a sentence a
 * costume supervisor can act on. It matches the server's message EXACTLY, and
 * that is a deliberate choice with a documented reason: a substring match would
 * let a reworded server message hit the wrong rule, and falling back to the safe
 * generic sentence is the better failure direction.
 *
 * ── BUT THAT FAILURE DIRECTION IS SILENT, WHICH IS WHY THIS EXISTS ──
 *
 * Rewording one of those server messages — a tidy-up, a typo fix, a rename —
 * does not break anything that anybody would notice. The lookup misses, the
 * generic sentence appears, and an authored remedy simply stops being reachable.
 * Nothing fails. Nothing logs. The panel still shows a real sentence, so even
 * looking at the screen does not reveal it.
 *
 * Two of the four remedies are the whole reason the table exists:
 *
 *   config.embroidery.sourceKey no longer accepted
 *       -> "Reload the page and try again." Reloading GENUINELY fixes it: the
 *          tab loaded before the API stopped taking a storage key. Lose this
 *          and the user retries the same doomed save indefinitely.
 *   sceneId does not name a scene this character appears in
 *       -> names the one thing to change. The generic sentence does not.
 *
 * So this asserts the keys are still the strings the API actually sends. It does
 * NOT assert the sentences are good — that is a judgement, not a fact — only
 * that they are still REACHABLE.
 *
 * ── WHY SOURCE TEXT ──
 *
 * The web suite cannot import a Fastify route module, and the honest alternative
 * is a second copy of these four strings in this file, which drifts from the API
 * exactly as the first one can. So the API source is searched for each key as a
 * literal, and the search asserts its own premise below.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

import {
  EXPLAINED_SERVER_MESSAGES, costumeErrorMessage, explainedCostumeError,
} from '../lib/costume-errors';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const API_SRC = path.join(HERE, '..', '..', 'api', 'src');

/** Every `.ts` file under the API's source, concatenated. A message that moves
 * from one route file to another is still being sent, so the whole tree is the
 * honest haystack rather than one file. */
function apiSource(at: string = API_SRC): string {
  return readdirSync(at, { withFileTypes: true })
    .map((entry) => {
      const full = path.join(at, entry.name);
      if (entry.isDirectory()) return apiSource(full);
      return entry.name.endsWith('.ts') ? readFileSync(full, 'utf8') : '';
    })
    .join('\n');
}

test.describe('every explained costume refusal is still a message the API sends', () => {
  test('the table and the API source were both actually read', () => {
    /*
     * THE PREMISE. Both assertions below iterate the key list, so an empty
     * table makes this whole file pass having checked nothing — and an unread
     * source tree would fail every key at once for the wrong reason, which is a
     * confusing way to learn the path is wrong.
     */
    expect(
      EXPLAINED_SERVER_MESSAGES.length,
      'EXPLAINED in lib/costume-errors.ts is empty, so every assertion in this file '
      + 'iterates nothing and passes having checked no message at all.',
    ).toBeGreaterThan(0);

    expect(
      apiSource().length,
      `no TypeScript was read under ${API_SRC}. Every key would be reported missing, and `
      + 'the cause would be this path rather than the API.',
    ).toBeGreaterThan(1000);
  });

  for (const message of EXPLAINED_SERVER_MESSAGES) {
    test(`the API still sends "${message}"`, () => {
      expect(
        apiSource().includes(message),
        `lib/costume-errors.ts has an authored remedy for "${message}", and no file under `
        + 'apps/api/src contains that string any more. The table matches EXACTLY, so this '
        + 'does not fail at runtime — the lookup misses and the generic sentence is shown '
        + 'instead, which means an authored remedy has silently stopped being reachable. '
        + 'Either update the key to the API\'s new wording, or delete the entry if the '
        + 'refusal is gone.',
      ).toBe(true);
    });
  }

  test('the table recognises its own keys and nothing else', () => {
    /*
     * Proves the lookup DISCRIMINATES. Without this, a table that returned a
     * sentence for every input — or for none — would satisfy the assertions
     * above just as well.
     */
    for (const message of EXPLAINED_SERVER_MESSAGES) {
      expect(explainedCostumeError(message), `${message} has no remedy`).not.toBeNull();
    }

    /* A message this table has never seen must NOT be explained away, and must
       not reach a panel either: the caller gets null and supplies its own. */
    expect(explainedCostumeError('sceneId must be a uuid or null')).toBeNull();
    expect(explainedCostumeError(undefined)).toBeNull();
    expect(explainedCostumeError({ error: 'nested' })).toBeNull();

    /* And the generic path still stands behind it, per action, so an
       unrecognised refusal never reaches a person as the server's own words. */
    const generic = costumeErrorMessage('sceneId must be a uuid or null', 'save');
    expect(generic).not.toContain('sceneId');
    expect(generic).toContain('could not save');
  });
});
