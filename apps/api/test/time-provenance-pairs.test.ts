/**
 * THE FOUR COMBINATIONS OF (timeOfDayInherited, timeOfDayRaw), AND WHICH ARE LEGAL.
 *
 * ── WHY THIS FILE EXISTS ──
 *
 * The edit layer now emits a pair the PARSER NEVER EMITS: `inherited: true`
 * with `raw: null`. The parser's own inheritance is always triggered BY a
 * printed marker — `CONTINUOUS`, `SAME`, `MOMENTS LATER` — so every row it has
 * ever written pairs `inherited: true` with a non-null `raw`.
 *
 * That means the CORPUS CANNOT VALIDATE THIS. It contains parser output and
 * nothing else, so it can never produce the new pair and can never catch a
 * consumer that assumed the old co-occurrence. Until this file, the only thing
 * standing behind "nothing assumes it" was somebody having read the code once.
 *
 * So the meanings are written down as a table a consumer can fail against.
 *
 * ── THE THREE FIELDS ARE THREE QUESTIONS ──
 *
 *   timeOfDay            WHAT time is it
 *   timeOfDayRaw         did a PAGE print it
 *   timeOfDayInherited   did the value come from THIS heading, or from context
 *
 * They are independent, and every defect in this area came from treating two
 * of them as one.
 */
import { describe, expect, it } from 'vitest';

import { applyOperations } from '../src/breakdown/apply.js';
import type { MergeableScene, Operation } from '../src/breakdown/types.js';

/**
 * ── THE TABLE ──
 *
 * | inherited | raw    | meaning                                    | legal |
 * |-----------|--------|--------------------------------------------|-------|
 * | false     | set    | a page printed a time and it was read off  | YES   |
 * |           |        | this scene's own heading. Ordinary parsed  |       |
 * |           |        | scene, and the commonest row in the system.|       |
 * |-----------|--------|--------------------------------------------|-------|
 * | true      | set    | a page printed an INHERITING MARKER here   | YES   |
 * |           |        | (`CONTINUOUS`) and the value was copied    |       |
 * |           |        | from the scene before. The parser's own    |       |
 * |           |        | class 1. `raw` keeps CONTINUOUS because    |       |
 * |           |        | that is what the page says, even though    |       |
 * |           |        | `timeOfDay` resolves to something else.    |       |
 * |-----------|--------|--------------------------------------------|-------|
 * | true      | null   | NO PAGE PRINTED ANYTHING and the value     | YES,  |
 * |           |        | came from context. An ADDED SCENE whose    | edit  |
 * |           |        | typed heading states no usable time. NEW:  | layer |
 * |           |        | the parser cannot produce it.              | only  |
 * |-----------|--------|--------------------------------------------|-------|
 * | false     | null   | no page printed a time, and the value is   | YES   |
 * |           |        | this scene's own. Two shapes: a parsed     |       |
 * |           |        | scene with an untimed heading (timeOfDay   |       |
 * |           |        | null), or an ADDED scene whose typed       |       |
 * |           |        | heading states one (timeOfDay set).        |       |
 *
 * ALL FOUR ARE LEGAL. That is the finding, and it is worth stating plainly:
 * there is no pair to reject, so a consumer must not branch as though there
 * were. What is ILLEGAL is the INFERENCE that used to be safe by accident —
 * `inherited` implies `raw !== null` — and that is what the last test pins.
 */

function base(n: number, over: Partial<MergeableScene> = {}): MergeableScene {
  return {
    id: `row-${n}`, index: n, fingerprint: `fp-${n}`, slugFingerprint: `sfp-${n}`,
    slugOccurrence: 0, displayNumber: null, slug: `INT. ROOM ${n} - NIGHT`,
    intExt: 'INT', location: `ROOM ${n}`, locationParts: [`ROOM ${n}`],
    timeOfDay: 'NIGHT', timeOfDayRaw: 'NIGHT', timeOfDayInherited: false,
    pageStart: n, pageEnd: n, printedPageStart: null, printedPageEnd: null,
    eighths: 8, eighthsSource: 'measured', omitted: false, sceneKind: 'standard',
    intercutWith: [], revisionMarked: false,
    characters: [], body: `body ${n}`, bodyElements: [], metadata: null,
    moodTag: null, moodLabel: null,
    ...over,
  };
}

function addAfter(slug: string, scenes: MergeableScene[]): MergeableScene {
  const anchor = scenes[scenes.length - 1] as MergeableScene;
  const op: Operation = {
    seq: 1,
    body: {
      kind: 'add',
      after: {
        fingerprint: anchor.fingerprint, slugFingerprint: anchor.slugFingerprint,
        slugOccurrence: anchor.slugOccurrence, index: anchor.index,
        displayNumber: anchor.displayNumber, slug: anchor.slug,
      },
      slug,
      body: 'invented body',
    },
    createdBy: null, createdAt: '2026-09-04T00:00:00.000Z',
  };
  const added = applyOperations(scenes, [op]).scenes.find((s) => s.origin === 'added');
  expect(added, 'no added scene was produced').toBeDefined();
  return added as unknown as MergeableScene;
}

describe('a typed heading is read, and never recorded as printed', () => {
  it('BRANCH 1 — the slug states a time: it is this scene\'s own, not inherited', () => {
    const added = addAfter('INT. INVENTED GARAGE - DAY', [base(0), base(1)]);

    // Read from the heading the user typed, using the parser's own reader.
    expect(added.timeOfDay, 'the typed heading says DAY').toBe('DAY');
    // NOT inherited: it did not come from context, it came from this heading.
    expect(added.timeOfDayInherited).toBe(false);
    /*
     * AND THE PAGE IS STILL NOT CLAIMED. This is the whole point of the branch
     * existing: reading a typed heading and recording a printed one are
     * different acts, and only the second is a lie.
     */
    expect(
      added.timeOfDayRaw,
      'a typed heading is not a printed one — recording it as printed would '
      + 'launder the designer\'s words into the writer\'s',
    ).toBeNull();
  });

  it('BRANCH 2 — the slug states no time: the ambient time, marked as inherited', () => {
    const added = addAfter('INT. INVENTED GARAGE', [base(0), base(1)]);

    expect(added.timeOfDay, 'carried from the scene it was dropped after').toBe('NIGHT');
    expect(added.timeOfDayInherited, 'it came from context, and says so').toBe(true);
    expect(added.timeOfDayRaw, 'still nothing printed it').toBeNull();
  });

  it('a bare LATER is grouped with "states nothing", not with "states a time"', () => {
    /*
     * `LATER` can cross a midnight, so it pins nothing. The parser refuses to
     * inherit there because an inherited value would become evidence for a day
     * boundary. Here it cannot: `timeOfDayInherited` short-circuits the
     * boundary rule before it reads any time. Different risk, different answer,
     * and this pins which answer was chosen.
     */
    const added = addAfter('INT. INVENTED GARAGE - LATER', [base(0), base(1)]);
    expect(added.timeOfDay).toBe('NIGHT');
    expect(added.timeOfDayInherited).toBe(true);
    expect(added.timeOfDayRaw).toBeNull();
  });

  it('raw is null on an added scene however its heading reads', () => {
    /*
     * The invariant that does not depend on which branch ran. Stated as its own
     * test over every heading shape, because "raw stays null" is the property
     * the whole design rests on and it should fail on its own terms rather than
     * as a detail of a branch test.
     */
    for (const slug of [
      'INT. GARAGE - DAY', 'INT. GARAGE - NIGHT', 'INT. GARAGE',
      'INT. GARAGE - LATER', 'INT. GARAGE - CONTINUOUS', 'EXT. ROAD - MAGIC HOUR',
      'INT. GARAGE - THE NEXT MORNING',
    ]) {
      const added = addAfter(slug, [base(0), base(1)]);
      expect(added.timeOfDayRaw, `"${slug}" put something in timeOfDayRaw`).toBeNull();
    }
  });
});

describe('the four (inherited, raw) combinations', () => {
  /*
   * A CONSUMER'S CONTRACT. Every pair below is legal and a consumer must handle
   * it. They are constructed directly rather than produced, because the point
   * is the SHAPE a reader may encounter, not which code path made it.
   */
  const PAIRS = [
    { inherited: false, raw: 'NIGHT', time: 'NIGHT', means: 'parsed: read off this heading' },
    { inherited: true, raw: 'CONTINUOUS', time: 'NIGHT', means: 'parsed: an inheriting marker was printed' },
    { inherited: true, raw: null, time: 'NIGHT', means: 'ADDED: nothing printed, value from context' },
    { inherited: false, raw: null, time: 'DAY', means: 'ADDED: nothing printed, typed heading states it' },
  ] as const;

  it('are all legal, so no consumer may reject one', () => {
    expect(PAIRS).toHaveLength(4);
    for (const p of PAIRS) {
      const scene = base(0, {
        timeOfDay: p.time, timeOfDayRaw: p.raw, timeOfDayInherited: p.inherited,
      });
      expect(scene.timeOfDayInherited, p.means).toBe(p.inherited);
      expect(scene.timeOfDayRaw, p.means).toBe(p.raw);
    }
  });

  it('BREAKS the inference that inherited implies a printed value', () => {
    /*
     * THE ONE THING THAT CHANGED. Before the edit layer emitted the third row,
     * `inherited === true` implied `raw !== null` on every row in the system —
     * true by accident, and therefore safe to rely on by accident.
     *
     * A consumer written `if (inherited) use(raw.toUpperCase())` would have
     * been correct against every parser row and every corpus fixture, and would
     * throw on the first added scene. This asserts the counter-example exists
     * so that assumption fails here rather than in front of a user.
     */
    const counterExample = PAIRS.find((p) => p.inherited && p.raw === null);
    expect(
      counterExample,
      'no inherited-with-null-raw pair in the table — the inference this file '
      + 'exists to break is no longer broken, and a consumer could safely make it',
    ).toBeDefined();

    // And it is reachable through the real code path, not only as a literal.
    const added = addAfter('INT. INVENTED GARAGE', [base(0), base(1)]);
    expect(added.timeOfDayInherited).toBe(true);
    expect(added.timeOfDayRaw).toBeNull();
  });
});
