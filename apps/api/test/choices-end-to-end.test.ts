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
import {
  addTerm, seedVocabulary, VocabularyRejected, vocabularyFor, vocabularyWords,
} from '../src/images/vocabulary.js';
import { PaletteRejected, writePalette } from '../src/images/palette.js';
import { promptFor } from '../src/images/garment-image.js';
import { wholeCostumePromptFor } from '../src/images/costume-image.js';
import { attributeBlock, attributeBlockFor } from '../src/images/attribute-block.js';
import { ATTRIBUTE_WORDS, specifiedAttributes } from '../src/images/attributes.js';
import { OWNER_URL } from './db-url.js';

const ORG = 'e2e0e2e0-e2e0-4e20-8e20-e2e0e2e0e2e0';
const SCRIPT = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
// An ANCHOR, not a span hash: `c:<character>:<derived scene key>` (0064).
// The CHECK refuses anything else, so a test fixture that drifted back to a
// hash would fail at insert rather than pass against a shape production
// cannot store.
const COSTUME = 'c:e2e:p:0001';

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

  /**
   * ── THE PHRASE THE OLD RULE COULD NOT EXPRESS ──
   *
   * `^[a-z0-9]+(-[a-z0-9]+)*$` applied to every kind, so `blood stage one` —
   * the example the condition-state design uses twice — was structurally
   * unrepresentable. A designer was locked to the seeded words with a comment
   * overhead calling the table open.
   */
  it('admits a multi-word CONDITION term, which is what a state is called', async () => {
    const term = await inOrg((tx) => addTerm(tx, {
      orgId: ORG, addedBy: userId, word: 'Blood  Stage One', kind: 'condition',
    }));
    expect(term.word, 'trimmed, lowercased, single-spaced').toBe('blood stage one');
    const words = await inOrg((tx) => vocabularyWords(tx, ORG));
    expect(words).toContain('blood stage one');
  });

  it('keeps a phrase out of the ATTRIBUTE picker, where it could not be checked', async () => {
    // A chosen attribute reaches the image prompt and is scanned a word at a
    // time. A phrase is invisible to that scan, so it must never be choosable.
    const choosable = await inOrg((tx) => vocabularyFor(tx, ORG, { choosableOnly: true }));
    expect(choosable.condition).not.toContain('blood stage one');
    const all = await inOrg((tx) => vocabularyFor(tx, ORG));
    expect(all.condition, 'but it must still be available to NAME a state')
      .toContain('blood stage one');
  });

  it('still refuses a phrase for a kind that is matched a token at a time', async () => {
    // The original reason, which is sound for the other five kinds: a colour
    // with a space could never be matched and would sit there looking usable.
    await expect(inOrg((tx) => addTerm(tx, {
      orgId: ORG, addedBy: userId, word: 'dusty rose', kind: 'colour',
    }))).rejects.toBeInstanceOf(VocabularyRejected);
  });

  it('refuses a sentence — four words is a name, five is a description', async () => {
    await expect(inOrg((tx) => addTerm(tx, {
      orgId: ORG, addedBy: userId,
      word: 'blood stage one after the fight', kind: 'condition',
    }))).rejects.toBeInstanceOf(VocabularyRejected);
  });

  it('refuses punctuation inside a phrase, so two people write it one way', async () => {
    await expect(inOrg((tx) => addTerm(tx, {
      orgId: ORG, addedBy: userId, word: 'blood, stage one', kind: 'condition',
    }))).rejects.toBeInstanceOf(VocabularyRejected);
  });

  it('writes chosen with source `proposed`, and only words in the vocabulary', async () => {
    /*
     * The fake returns one word that IS in the vocabulary and one that is NOT.
     * The invented one must be dropped rather than stored — a term entering the
     * record because a model used it is the one thing the table exists to make
     * impossible.
     */
    /*
     * Three draws, because the repair loop asks again for the UNRESOLVED
     * garments only. Round 0 answers both; rounds 1 and 2 answer the one that
     * is still failing, and keep failing it — so exhaustion is actually
     * reached rather than repaired away by a cycling fake.
     */
    const stubborn = {
      colour: 'chartreuse', material: 'wool', pattern: '', era: '', condition: '', fit: '',
    };
    setFakeJsonPlan({
      draws: [
        {
          chosen: [
            { colour: 'cream', material: '', pattern: '', era: '', condition: '', fit: '' },
            stubborn,
          ],
        },
        { chosen: [stubborn] },
        { chosen: [stubborn] },
      ],
    });
    const run = await inOrg((tx) => proposeChoices(tx, {
      orgId: ORG, model: 'fake-1',
      garments: [
        { key: aggregationKey(PLAIN_A), item: PLAIN_A },
        { key: aggregationKey(PLAIN_B), item: PLAIN_B },
      ],
    }));
    expect(run.providerError).toBeNull();
    expect(run.outcomes).toHaveLength(2);
    expect(run.outcomes[0]?.chosen.map((c) => c.word)).toEqual(['cream']);
    expect(run.outcomes[0]?.rejected, 'a usable answer should reject nothing').toEqual([]);
    expect(run.outcomes[0]?.repairs, 'a usable first answer needs no repair').toBe(0);

    /*
     * `chartreuse` is not in the vocabulary. It must NOT be dropped: the
     * repairs are spent, and what is left over is carried out so the caller
     * can record it. A silently dropped attribute is the inconsistency this
     * feature removes, with a feature on top that looks like it works.
     */
    expect(run.outcomes[1]?.rejected).toEqual(['colour:chartreuse']);
    expect(run.outcomes[1]?.repairs, 'the cap is 2 and the fake never relents').toBe(2);
    expect(run.calls, 'one ask plus two repairs').toBe(3);
    expect(
      run.outcomes[1]?.chosen.map((c) => c.word),
      'the usable half was thrown away because its neighbour failed',
    ).toEqual(['wool']);

    await inOrg((tx) => storeProposed(tx, {
      orgId: ORG, scriptId: SCRIPT, changeKey: COSTUME, outcomes: run.outcomes,
    }));
    const stored = await inOrg((tx) => choicesFor(tx, { scriptId: SCRIPT, changeKey: COSTUME }));
    expect(stored.get(aggregationKey(PLAIN_A))?.chosenSource).toBe('proposed');
    expect(stored.get(aggregationKey(PLAIN_A))?.chosen?.map((c) => c.word)).toEqual(['cream']);
    expect(stored.get(aggregationKey(PLAIN_A))?.state).toBe('chosen');

    /*
     * ── EXHAUSTION IS A RECORDED, VISIBLE OUTCOME ──
     *
     * Not an absence. Without the row this garment would look un-proposed, the
     * renderer would pick a colour anyway, and the screen would say "nothing
     * chosen yet" as though nobody had asked.
     */
    const failed = stored.get(aggregationKey(PLAIN_B));
    expect(failed?.state, 'exhaustion was recorded as an ordinary choice').toBe('proposal_rejected');
    expect(failed?.reason, 'the rejected word is not named, so nobody can act on it')
      .toContain('chartreuse');
    expect(failed?.repairs).toBe(2);
    expect(failed?.chosen?.map((c) => c.word), 'the usable half was discarded').toEqual(['wool']);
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

describe('1b · an empty batch is a recorded outcome', () => {
  it('marks a call that chose nothing, and stores it as its own state', async () => {
    /*
     * ── THE SHAPE THAT HID A COMPLETELY WRONG PROMPT ──
     *
     * The first real run returned an empty field for all 101 garments.
     * Vocabulary hit rate 101/101, zero repairs, zero rejections — every
     * counter perfect, because a rate over an empty set reads as success.
     *
     * A garment with no attribute inside a productive call is ORDINARY and is
     * what rule 5 asks for. A call where nothing was chosen for anything is a
     * different fact, and only the second one is recorded here.
     */
    const nothing = {
      colour: '', material: '', pattern: '', era: '', condition: '', fit: '',
    };
    setFakeJsonPlan({ draws: [{ chosen: [nothing, nothing] }] });
    const run = await inOrg((tx) => proposeChoices(tx, {
      orgId: ORG, model: 'fake-1',
      garments: [
        { key: 'empty-a', item: 'a hat' },
        { key: 'empty-b', item: 'a scarf' },
      ],
    }));
    expect(run.emptyBatch, 'a call that chose nothing was not marked').toBe(true);
    expect(run.calls, 'an empty batch is NOT retried — see the comment in choose.ts').toBe(1);
    expect(run.outcomes.every((o) => o.emptyBatch === true)).toBe(true);

    const stored = await inOrg((tx) => storeProposed(tx, {
      orgId: ORG, scriptId: SCRIPT, changeKey: 'c:e2e:p:empty01', outcomes: run.outcomes,
    }));
    expect(stored.emptyBatch).toBe(2);

    const back = await inOrg((tx) => choicesFor(tx, { scriptId: SCRIPT, changeKey: 'c:e2e:p:empty01' }));
    expect(back.get('empty-a')?.state).toBe('proposal_empty');
    expect(back.get('empty-a')?.reason, 'the outcome is recorded without saying what it was')
      .toContain('chose nothing');
    expect(back.get('empty-a')?.chosen, 'an empty batch stores no value').toBeNull();
  });

  it('does NOT mark a garment that merely declined some fields', async () => {
    /*
     * The distinction the state exists for. Most garments have no pattern and
     * no era; marking those would make the count meaningless by flooding it
     * with the ordinary case.
     */
    setFakeJsonPlan({
      draws: [{
        chosen: [
          { colour: 'cream', material: '', pattern: '', era: '', condition: '', fit: '' },
          { colour: '', material: '', pattern: '', era: '', condition: '', fit: '' },
        ],
      }],
    });
    const run = await inOrg((tx) => proposeChoices(tx, {
      orgId: ORG, model: 'fake-1',
      garments: [{ key: 'mixed-a', item: 'a hat' }, { key: 'mixed-b', item: 'a scarf' }],
    }));
    expect(run.emptyBatch, 'one garment choosing nothing is not an empty batch').toBeFalsy();
  });
});

describe('2b · nothing UNDECLARED reaches a prompt', () => {
  it('every attribute-shaped word in a prompt is in the item text or the vocabulary', async () => {
    /*
     * ── TEST B'S TEETH, AND WHY THEY ARE HERE AND NOT IN ITS OWN FILE ──
     *
     * `prompt-invents-nothing.test.ts` scans for lexicon words — the hardcoded
     * 232. A review found that a chosen word OUTSIDE that list, like
     * `oxblood`, is invisible to it: not in the scanned set, so not flagged,
     * so its comment claimed a check it was not performing.
     *
     * The spec's Test B is "reads the vocabulary, so it keeps its teeth", and
     * the vocabulary is a table — so the assertion needs a database and lives
     * where one is. The scanned set is the hardcoded lexicon UNION the table.
     */
    const words = await inOrg((tx) => vocabularyWords(tx, ORG));
    expect(words, 'the vocabulary is empty — the scan below is vacuous').toContain('oxblood');

    const chosen = [{ kind: 'colour' as const, word: 'oxblood' }];
    const scanned = new Set([...ATTRIBUTE_WORDS, ...words]);

    for (const [label, prompt, garments] of [
      ['per-garment', promptFor(PLAIN_A, chosen), [{ item: PLAIN_A, chosen }]],
      [
        'whole-costume',
        wholeCostumePromptFor([{ item: PLAIN_A, layer: 'base', chosen }, { item: SPECIFIED, layer: 'outer' }]),
        [{ item: PLAIN_A, chosen }, { item: SPECIFIED, chosen: [] }],
      ],
    ] as [string, string, { item: string; chosen: { kind: string; word: string }[] }[]][]) {
      const allowed = new Set<string>();
      for (const g of garments) {
        for (const a of specifiedAttributes(g.item)) allowed.add(a.word);
        for (const a of g.chosen) allowed.add(a.word);
      }
      const present = prompt.toLowerCase().replace(/[’']/g, '').split(/[^a-z0-9-]+/);
      const undeclared = [...scanned].filter((w) => present.includes(w) && !allowed.has(w));
      expect(undeclared, `${label}: ${undeclared.join(', ')} reached the prompt undeclared`)
        .toEqual([]);
    }

    // AND THE CHOSEN WORD REALLY IS THERE, or the scan proved nothing.
    expect(promptFor(PLAIN_A, chosen)).toContain('oxblood');
  });
});

describe('4 · the proposal is constrained to the palette', () => {
  /*
   * ── §11 STEP 4, WHICH HAD NO TEST AT ALL ──
   *
   * A review found the entire palette branch of `proposeChoices` uncovered:
   * no test passed `projectId`, so nothing asserted the enum narrows and
   * nothing asserted an off-palette colour cannot be stored. The code was
   * written, reviewed and shipped without ever running.
   */
  const PROJECT_PALETTE = ['blue', 'navy'];

  it('narrows the colour enum to the palette, and refuses everything else', async () => {
    const [proj] = await owner<{ id: string }[]>`
      select id::text from projects where org_id = ${ORG} limit 1`;
    const projectId = proj?.id ?? '';

    await inOrg((tx) => writePalette(tx, {
      orgId: ORG, projectId, createdBy: userId, name: 'Blues',
      colours: PROJECT_PALETTE.map((word) => ({ word, reason: 'the precinct' })),
    }));

    /*
     * The fake asks for `cream` — in the full vocabulary, NOT in the palette.
     * Under the palette it must be rejected exactly as an invented word is,
     * because the palette IS the vocabulary for colour while one exists.
     */
    const offPalette = {
      colour: 'cream', material: 'wool', pattern: '', era: '', condition: '', fit: '',
    };
    setFakeJsonPlan({ draws: [{ chosen: [offPalette] }, { chosen: [offPalette] }, { chosen: [offPalette] }] });
    const run = await inOrg((tx) => proposeChoices(tx, {
      orgId: ORG, projectId, model: 'fake-1',
      garments: [{ key: 'pal-a', item: 'a coat' }],
    }));
    expect(
      run.outcomes[0]?.rejected,
      'a colour outside the palette was accepted — the enum did not narrow',
    ).toEqual(['colour:cream']);
    expect(run.outcomes[0]?.chosen.map((c) => c.word), 'the material was in the vocabulary')
      .toEqual(['wool']);

    /* AND IT ACCEPTS A PALETTE COLOUR, or the test above passes on a broken enum. */
    const onPalette = {
      colour: 'navy', material: '', pattern: '', era: '', condition: '', fit: '',
    };
    setFakeJsonPlan({ draws: [{ chosen: [onPalette] }] });
    const ok = await inOrg((tx) => proposeChoices(tx, {
      orgId: ORG, projectId, model: 'fake-1',
      garments: [{ key: 'pal-b', item: 'a hat' }],
    }));
    expect(ok.outcomes[0]?.chosen.map((c) => c.word)).toEqual(['navy']);
    expect(ok.outcomes[0]?.rejected).toEqual([]);
  });

  it('refuses a palette colour the vocabulary does not hold', async () => {
    /*
     * The migration says `word` must exist in `attribute_vocabulary` and that
     * the write path enforces it. There WAS no write path — the only insert in
     * the tree was in a test — so the comment asserted a guard nobody had
     * built. This is that guard, watched refusing.
     */
    const [proj] = await owner<{ id: string }[]>`
      select id::text from projects where org_id = ${ORG} limit 1`;
    await expect(inOrg((tx) => writePalette(tx, {
      orgId: ORG, projectId: proj?.id ?? '', createdBy: userId, name: 'Bad',
      colours: [{ word: 'chartreuse', reason: 'because' }],
    }))).rejects.toBeInstanceOf(PaletteRejected);
  });

  it('refuses a palette colour with a blank reason', async () => {
    const [proj] = await owner<{ id: string }[]>`
      select id::text from projects where org_id = ${ORG} limit 1`;
    await expect(inOrg((tx) => writePalette(tx, {
      orgId: ORG, projectId: proj?.id ?? '', createdBy: userId, name: 'Bad',
      colours: [{ word: 'blue', reason: '   ' }],
    }))).rejects.toBeInstanceOf(PaletteRejected);
  });

  it('falls back to the FULL vocabulary when the project has no palette', async () => {
    /*
     * §11 step 6. The previous coverage omitted `projectId` entirely, which
     * exercises a different branch — the production route ALWAYS passes it, so
     * the branch that actually runs for a palette-less project (`paletteFor`
     * returning null) was executed by no test.
     */
    const [other] = await owner<{ id: string }[]>`
      insert into projects (org_id, title) values (${ORG}, 'No palette') returning id::text`;
    const cream = {
      colour: 'cream', material: '', pattern: '', era: '', condition: '', fit: '',
    };
    setFakeJsonPlan({ draws: [{ chosen: [cream] }] });
    const run = await inOrg((tx) => proposeChoices(tx, {
      orgId: ORG, projectId: other?.id ?? '', model: 'fake-1',
      garments: [{ key: 'nopal', item: 'a coat' }],
    }));
    expect(
      run.outcomes[0]?.chosen.map((c) => c.word),
      'a project with no palette must propose from the full vocabulary, not an empty enum',
    ).toEqual(['cream']);
  });
});

describe('5 · a labelled non-garment is never asked about', () => {
  /*
   * ── THE CATEGORY FILTER, WHICH HAD NO TEST ──
   *
   * A whole-costume plate recorded a cigarette as `gray twill` — the tool
   * asserting a fabricated material fact about an object that is not cloth,
   * with the renderer's good judgement hiding it. The fix reads the label the
   * extraction already wrote, and a review found it entirely unverified.
   */
  it('costs nothing, records a row, and stores no attribute', async () => {
    setFakeJsonPlan({
      draws: [{ chosen: [{ colour: 'cream', material: '', pattern: '', era: '', condition: '', fit: '' }] }],
    });
    const run = await inOrg((tx) => proposeChoices(tx, {
      orgId: ORG, model: 'fake-1',
      garments: [
        { key: 'lab-a', item: 'cigarette', note: 'prop' },
        { key: 'lab-b', item: 'a coat', note: null },
      ],
    }));
    const labelled = run.outcomes.find((o) => o.key === 'lab-a');
    expect(labelled?.categoryLabelled, 'the label the extraction wrote was ignored').toBe(true);
    expect(labelled?.chosen, 'a prop was given an attribute').toEqual([]);
    // Only the real garment was asked about, so the prop cost nothing.
    expect(run.outcomes.find((o) => o.key === 'lab-b')?.chosen.map((c) => c.word)).toEqual(['cream']);

    const stored = await inOrg((tx) => storeProposed(tx, {
      orgId: ORG, scriptId: SCRIPT, changeKey: 'c:e2e:p:label01', outcomes: run.outcomes,
    }));
    expect(stored.labelled).toBe(1);
    const back = await inOrg((tx) => choicesFor(tx, { scriptId: SCRIPT, changeKey: 'c:e2e:p:label01' }));
    expect(back.get('lab-a')?.state).toBe('not_applicable');
    expect(back.get('lab-a')?.chosen, 'a labelled entry stored a value').toBeNull();
    expect(back.get('lab-a')?.reason).toContain('not clothing');
  });

  it('does NOT skip an entry whose note is not a category', async () => {
    /*
     * The list is matched against the WHOLE note and is deliberately short, so
     * it under-catches. A glove noted `fingerless or full` is still a glove and
     * still needs a colour — over-catching would put it back in the hands of
     * the renderer, which is the problem being solved.
     */
    setFakeJsonPlan({
      draws: [{ chosen: [{ colour: 'cream', material: '', pattern: '', era: '', condition: '', fit: '' }] }],
    });
    const run = await inOrg((tx) => proposeChoices(tx, {
      orgId: ORG, model: 'fake-1',
      garments: [{ key: 'glove', item: 'gloves', note: 'fingerless or full' }],
    }));
    expect(run.outcomes[0]?.categoryLabelled).toBeFalsy();
    expect(run.outcomes[0]?.chosen.map((c) => c.word)).toEqual(['cream']);
  });
});

describe('3 · an edit outranks a proposal', () => {
  it('survives a re-run, and keeps its source', async () => {
    const key = aggregationKey(PLAIN_A);
    await inOrg((tx) => storeEdited(tx, {
      orgId: ORG, scriptId: SCRIPT, changeKey: COSTUME,
      aggregationKey: key, chosen: [{ kind: 'colour', word: 'oxblood' }],
    }));

    const result = await inOrg((tx) => storeProposed(tx, {
      orgId: ORG, scriptId: SCRIPT, changeKey: COSTUME,
      outcomes: [{ key, item: PLAIN_A, chosen: [{ kind: 'colour', word: 'cream' }], rejected: [], repairs: 0 }],
    }));
    expect(result.written, 'the proposal overwrote a designer').toBe(0);
    expect(result.keptEdited).toBe(1);

    const stored = await inOrg((tx) => choicesFor(tx, { scriptId: SCRIPT, changeKey: COSTUME }));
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
      orgId: ORG, scriptId: SCRIPT, changeKey: COSTUME, aggregationKey: key, chosen: [],
    }));
    const stored = await inOrg((tx) => choicesFor(tx, { scriptId: SCRIPT, changeKey: COSTUME }));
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

  it('differs from a chosen prompt by the BLOCK and by nothing else', () => {
    /*
     * A first version asserted `promptFor(X) === promptFor(X, [])`, which is
     * the same call twice — `[]` is the declared default — and its title
     * claimed compatibility with a prompt that no longer exists. A review
     * caught both. It asserted nothing and said something false.
     *
     * What is actually worth holding: adding a choice adds the BLOCK and
     * changes not one other character. If a chosen attribute ever leaked into
     * the craft sentences, the difference would be somewhere other than the
     * tail and this fails.
     */
    const chosen = [{ kind: 'colour' as const, word: 'cream' }];
    const specified = specifiedAttributes(SPECIFIED);
    const without = promptFor(SPECIFIED);
    const withChoice = promptFor(SPECIFIED, chosen);

    /*
     * Strip each prompt's OWN block and compare what is left. This garment
     * already has a block — it specifies a colour — so the choice adds a line
     * inside it rather than at the tail; a `startsWith` check was wrong for
     * that reason and is why this is done by subtraction.
     */
    const craft = (prompt: string, block: string) => prompt.replace(block, '').trim();
    expect(
      craft(withChoice, attributeBlock([{ item: SPECIFIED, specified, chosen }])),
      'the choice changed the craft text, not just the block',
    ).toBe(craft(without, attributeBlock([{ item: SPECIFIED, specified, chosen: [] }])));

    expect(withChoice).toContain('we have chosen');
    expect(withChoice).toContain('cream');
    expect(without, 'the no-choice prompt already mentions a choice').not.toContain('cream');
    expect(without, 'the no-choice prompt already claims a choice was made')
      .not.toContain('we have chosen');
  });
});
