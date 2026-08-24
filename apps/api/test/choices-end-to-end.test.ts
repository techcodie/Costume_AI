/**
 * THE FEATURE, END TO END, AGAINST THE FAKE — spec §11.
 *
 * The design argument is elsewhere. This is the step that says whether the
 * BUILT thing works, and it costs nothing because `completeJson` has a fake.
 *
 * Five properties, in the order the spec lists them:
 *
 *   1. proposing writes `chosen` with `chosen_source = 'proposed'`, and every
 *      word is in the vocabulary
 *   2. the attribute block is BYTE-IDENTICAL in both scopes — the assertion the
 *      whole design rests on, and the only one that proves it
 *   3. an edit outranks a proposal and survives a re-run
 *   4. Test C's surfaces stay apart (asserted in its own file; the leak-fails
 *      half is proved there by a deliberate merge)
 *   5. a garment with no choice still images, with no block — today's behaviour
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';
import { aggregationKey, setFakeJsonPlan } from '@costume/llm';

import { withOrgContext } from '../src/org-context.js';
import { proposeChoices } from '../src/images/choose.js';
import { choicesFor, storeEdited, storeProposed } from '../src/images/choices-store.js';
import { seedVocabulary, vocabularyWords, addTerm, VocabularyRejected } from '../src/images/vocabulary.js';
import { promptFor } from '../src/images/garment-image.js';
import { wholeCostumePromptFor } from '../src/images/costume-image.js';
import { attributeBlockFor } from '../src/images/attribute-block.js';
import { OWNER_URL } from './db-url.js';

const ORG = 'e2e0e2e0-e2e0-4e20-8e20-e2e0e2e0e2e0';
const SCRIPT = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const COSTUME = 'c:e2e:0001';

/** Two garments the script says nothing about, and one it specifies. */
const PLAIN_A = 'work trousers';
const PLAIN_B = 'plain shirt';
const SPECIFIED = 'Dark burgundy blazer';

let owner: postgres.Sql;
let userId = '';

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'E2E Co')`;
  const [user] = await owner<{ id: string }[]>`
    insert into users (email) values ('e2e-choices@test') returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role)
              values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'E2E') returning id`;
  await owner`
    insert into scripts (id, org_id, project_id, sha256, source_format, parser_version)
    values (${SCRIPT}, ${ORG}, ${project?.id ?? ''}, 'sha-e2e', 'text', '0.5.0')`;
}, 60_000);

afterAll(async () => {
  setFakeJsonPlan(null);
  await owner?.end({ timeout: 5 });
});

const inOrg = <T>(body: (tx: Parameters<Parameters<typeof withOrgContext>[3]>[0]) => Promise<T>) =>
  withOrgContext(owner, userId, ORG, async (tx) => body(tx));

describe('1 · proposing', () => {
  it('seeds the vocabulary from the lexicon, skipping nothing today', async () => {
    const result = await inOrg((tx) => seedVocabulary(tx, { orgId: ORG, addedBy: userId }));
    expect(result.inserted, 'the vocabulary seeded empty').toBeGreaterThan(0);
    /*
     * NOTHING COLLIDES TODAY, and the assertion says so rather than assuming
     * it. The craft language contains `flat`, `soft`, `plain`, `even` — the
     * seed would silently drop a lexicon word if one of them were ever added
     * to the hardcoded list, and this is what would say so.
     */
    expect(result.skippedForCollision,
      'a lexicon word collides with the prompt template — the seed dropped it')
      .toEqual([]);
  });

  it('is idempotent — a second seed does not re-assert over a designer', async () => {
    const again = await inOrg((tx) => seedVocabulary(tx, { orgId: ORG, addedBy: userId }));
    expect(again.inserted).toBe(0);
  });

  it('refuses a term that collides with the prompt template', async () => {
    /*
     * The guard the growing vocabulary needs. Without it a designer adding
     * `plain` as a colour breaks the bare-template assertion — in a file about
     * the template, because of an edit made somewhere else entirely.
     */
    await expect(inOrg((tx) => addTerm(tx, {
      orgId: ORG, addedBy: userId, word: 'plain', kind: 'colour',
    }))).rejects.toBeInstanceOf(VocabularyRejected);
  });

  it('accepts a term the vocabulary did not have — the point of the table', async () => {
    const term = await inOrg((tx) => addTerm(tx, {
      orgId: ORG, addedBy: userId, word: 'oxblood', kind: 'colour',
    }));
    expect(term.word).toBe('oxblood');
    const words = await inOrg((tx) => vocabularyWords(tx, ORG));
    expect(words).toContain('oxblood');
  });

  it('writes chosen with source `proposed`, and only words in the vocabulary', async () => {
    /*
     * The fake returns one word that IS in the vocabulary and one that is NOT.
     * The invented one must be dropped rather than stored — a term entering the
     * record because a model used it is the one thing the table exists to make
     * impossible.
     */
    setFakeJsonPlan({
      draws: [{
        chosen: [
          { colour: 'cream', material: '', pattern: '', era: '', condition: '', fit: '' },
          { colour: 'chartreuse', material: 'wool', pattern: '', era: '', condition: '', fit: '' },
        ],
      }],
    });
    const run = await inOrg((tx) => proposeChoices(tx, {
      orgId: ORG, model: 'fake-1',
      garments: [
        { key: aggregationKey(PLAIN_A), item: PLAIN_A },
        { key: aggregationKey(PLAIN_B), item: PLAIN_B },
      ],
    }));
    expect(run.providerError).toBeNull();
    expect(run.choices).toHaveLength(2);
    expect(run.choices[0]?.chosen.map((c) => c.word)).toEqual(['cream']);
    expect(
      run.choices[1]?.chosen.map((c) => c.word),
      '`chartreuse` is not in the vocabulary and was stored anyway',
    ).toEqual(['wool']);

    await inOrg((tx) => storeProposed(tx, {
      orgId: ORG, scriptId: SCRIPT, costumeKey: COSTUME, choices: run.choices,
    }));
    const stored = await inOrg((tx) => choicesFor(tx, { scriptId: SCRIPT, costumeKey: COSTUME }));
    expect(stored.get(aggregationKey(PLAIN_A))?.chosenSource).toBe('proposed');
    expect(stored.get(aggregationKey(PLAIN_A))?.chosen?.map((c) => c.word)).toEqual(['cream']);
  });
});

describe('2 · one block, both scopes', () => {
  it('is BYTE-IDENTICAL in the per-garment prompt and the whole-costume plate', () => {
    /*
     * ── THE ASSERTION THE WHOLE DESIGN RESTS ON ──
     *
     * The two scopes are different documents. That is why the same coat came
     * back a different colour in each: nothing said what colour it was, so the
     * renderer picked, twice, differently. A locked block fixes that ONLY if it
     * is the same block.
     *
     * Compared as a substring of both real prompts rather than by calling the
     * builder twice — calling it twice would agree with itself no matter what
     * either prompt contained.
     */
    const chosen = [{ kind: 'colour' as const, word: 'cream' }];
    const block = attributeBlockFor({ item: PLAIN_A, specified: [], chosen });
    expect(block, 'the block is empty — the comparison below is vacuous').not.toBe('');

    const single = promptFor(PLAIN_A, chosen);
    const plate = wholeCostumePromptFor([
      { item: PLAIN_A, layer: 'base', chosen },
      { item: SPECIFIED, layer: 'outer' },
    ]);
    expect(single, 'the per-garment prompt does not carry the block').toContain(block);
    expect(plate, 'the plate does not carry the SAME block').toContain(block);
  });

  it('states a chosen attribute as ours, in both scopes', () => {
    const chosen = [{ kind: 'colour' as const, word: 'cream' }];
    for (const prompt of [
      promptFor(PLAIN_A, chosen),
      wholeCostumePromptFor([{ item: PLAIN_A, layer: 'base', chosen }]),
    ]) {
      expect(prompt).toContain('we have chosen');
    }
  });
});

describe('3 · an edit outranks a proposal', () => {
  it('survives a re-run, and keeps its source', async () => {
    const key = aggregationKey(PLAIN_A);
    await inOrg((tx) => storeEdited(tx, {
      orgId: ORG, scriptId: SCRIPT, costumeKey: COSTUME,
      aggregationKey: key, chosen: [{ kind: 'colour', word: 'oxblood' }],
    }));

    const result = await inOrg((tx) => storeProposed(tx, {
      orgId: ORG, scriptId: SCRIPT, costumeKey: COSTUME,
      choices: [{ key, chosen: [{ kind: 'colour', word: 'cream' }] }],
    }));
    expect(result.written, 'the proposal overwrote a designer').toBe(0);
    expect(result.keptEdited).toBe(1);

    const stored = await inOrg((tx) => choicesFor(tx, { scriptId: SCRIPT, costumeKey: COSTUME }));
    expect(stored.get(key)?.chosen?.map((c) => c.word)).toEqual(['oxblood']);
    expect(stored.get(key)?.chosenSource).toBe('user_edited');
  });

  it('distinguishes CLEARED from NEVER PROPOSED', async () => {
    /*
     * `[]` is a designer having looked and removed everything. NULL is nobody
     * having been here. Both render no block; they are different facts about
     * who has been, and the schema holds both.
     */
    const key = aggregationKey(PLAIN_B);
    await inOrg((tx) => storeEdited(tx, {
      orgId: ORG, scriptId: SCRIPT, costumeKey: COSTUME, aggregationKey: key, chosen: [],
    }));
    const stored = await inOrg((tx) => choicesFor(tx, { scriptId: SCRIPT, costumeKey: COSTUME }));
    expect(stored.get(key)?.chosen, 'a cleared choice became "never proposed"').toEqual([]);
    expect(stored.get('never-touched')).toBeUndefined();
  });
});

describe('5 · nothing regresses for a garment with no choice', () => {
  it('still builds a prompt, and that prompt carries no block', () => {
    const withNone = promptFor(SPECIFIED);
    expect(withNone).toContain(SPECIFIED);
    expect(withNone, 'a garment with no choice grew an attribute block')
      .not.toContain('we have chosen');
  });

  it('produces the SAME prompt it produced before the field existed', () => {
    // The default argument is the compatibility guarantee: no flag day, and no
    // costume changes behaviour until somebody chooses something for it.
    expect(promptFor(SPECIFIED)).toBe(promptFor(SPECIFIED, []));
  });
});
