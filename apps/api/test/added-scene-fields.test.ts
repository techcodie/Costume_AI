/**
 * EVERY FIELD OF AN ADDED SCENE IS CLASSIFIED, OR THIS FAILS TO COMPILE.
 *
 * ── THE DEFECT THIS EXISTS TO END ──
 *
 * `addScene` builds an added scene as `{ ...template }` and then overrides the
 * fields that are NOT IN THE DOCUMENT. That override list was hand-written
 * against `MergeableScene`, which declared 19 fields while the concrete scene
 * flowing through `applyOperations` in production — `SceneDto` — has 31. The
 * twelve it did not declare rode through untouched, and nobody could see them
 * from `apply.ts` because the type did not mention them.
 *
 * What rode through, on a scene the script does not contain:
 *
 *   timeOfDayRaw     asserted THE PAGE PRINTED THIS TIME. There is no page, and
 *                    the value then fed the story-day rule as evidence — a
 *                    `stated-jump` printed on a different scene could begin a
 *                    day at a scene the writer never wrote
 *   bodyElements     the ANCHOR's action and dialogue, while `body` was set
 *                    fresh. The panel renders bodyElements, so an invented
 *                    scene displayed its neighbour's content
 *   locationParts    the anchor's segments, while `location` was nulled — the
 *                    two contradicted each other
 *   omitted          a `47 OMITTED` anchor made the invented scene omitted
 *   revisionMarked   claimed the production had marked it revised
 *   sceneKind        an intercut anchor made the invented scene an intercut
 *   intercutWith     claimed it cuts to a location
 *
 * ── WHY A COMPILE-TIME PARTITION AND NOT A LIST ──
 *
 * A list in a test is a THIRD hand-written enumeration — the same defect one
 * layer out, and it goes stale the same way. `Record<keyof SceneDto, Group>`
 * reads the keys FROM THE TYPE: add a field to `toScene` and this object is
 * missing a key, which is a compile error naming the field. There is nowhere to
 * forget it.
 *
 * The runtime half then proves the classification is TRUE of the scene
 * `applyOperations` actually produces, so a field can be neither unclassified
 * nor misclassified.
 *
 * Same shape as `KIND_GROUPS` in `orphans.ts`, for the same reason.
 */
import { describe, expect, it } from 'vitest';

import { applyOperations } from '../src/breakdown/apply.js';
import type { Operation } from '../src/breakdown/types.js';
import type { SceneDto } from '../src/scene-dto.js';

/**
 * WHAT AN ADDED SCENE DOES WITH EACH FIELD.
 *
 *   inherited   carried from the anchor, and TRUE of the added scene
 *   nulled      NOT IN THE DOCUMENT — null, empty or false
 *   fresh       set by the add itself, so it differs from the anchor
 *   knownWrong  carried from the anchor and NOT true of the added scene.
 *               Counted rather than hidden — see the block below.
 */
type Group = 'inherited' | 'nulled' | 'fresh' | 'knownWrong';

/**
 * ── `knownWrong` IS A COUNTER, NOT AN EXCUSE ──
 *
 * ONE field is still carried from the anchor and is still a lie, and it cannot
 * be fixed from this layer. `index` WAS parked here too and no longer is: it
 * turned out to be a live defect rather than a latent one — six surfaces render
 * `displayNumber ?? #index + 1`, and a spec script never has a displayNumber,
 * so one add produced two rows both labelled "#2". `applyOperations` now
 * derives index from document order.
 *
 *   boundaryRuleId  a member of a CLOSED union derived from the parser's rule
 *                   registry. There is no rule that produced an added scene, so
 *                   there is no honest value to write without extending that
 *                   registry — a parser change, and inventing a rule id for a
 *                   non-rule is worse than the lie. `ScenePanel` prints it as
 *                   "Boundary rule".
 *   index           the anchor's, so two scenes share one document index.
 *                   `SceneRef.index` is a last-resort positional match, which
 *                   this repo bans as an identity anyway, so nothing currently
 *                   matches on it — but a duplicate is still false.
 *
 * They are listed so they are COUNTED. A field that is absent from all four
 * groups fails to compile; a field parked here is visible in a diff and has to
 * be argued for. Silence was the whole defect.
 */
const ADDED_SCENE_FIELDS: Record<keyof SceneDto, Group> = {
  // Set by the add.
  id: 'fresh',
  fingerprint: 'fresh',
  slugFingerprint: 'fresh',
  slugOccurrence: 'fresh',
  displayNumber: 'fresh',
  slug: 'fresh',
  body: 'fresh',
  eighthsSource: 'fresh',
  // TRUE of the added scene: it is in this script, at this time of day, and
  // the row says the time came from context rather than a heading.
  scriptId: 'inherited',
  // The fixture's typed heading says DAY, so the time is READ FROM IT and is
  // not the anchor's NIGHT. `time-provenance-pairs.test.ts` covers the other
  // branch, where the heading states nothing and the ambient time is carried.
  timeOfDay: 'fresh',
  timeOfDayInherited: 'fresh',
  // NOT IN THE DOCUMENT.
  location: 'nulled',
  locationParts: 'nulled',
  intExt: 'nulled',
  timeOfDayRaw: 'nulled',
  pageStart: 'nulled',
  pageEnd: 'nulled',
  printedPageStart: 'nulled',
  printedPageEnd: 'nulled',
  eighths: 'nulled',
  omitted: 'nulled',
  revisionMarked: 'nulled',
  intercutWith: 'nulled',
  bodyElements: 'fresh',
  characters: 'nulled',
  moodTag: 'nulled',
  moodLabel: 'nulled',
  metadata: 'nulled',
  // Set by the add, to the standard default rather than the anchor's kind.
  sceneKind: 'fresh',
  // Derived from position now that the list is renumbered — see apply.ts.
  index: 'fresh',
  // Carried, and false. See the block above.
  boundaryRuleId: 'knownWrong',
};

/** The two that are allowed to be wrong, named so a third cannot join quietly. */
const KNOWN_WRONG: readonly (keyof SceneDto)[] = ['boundaryRuleId'];

/**
 * An anchor with a DISTINCT, NON-DEFAULT value in every field.
 *
 * Every value differs from what a correctly-nulled added scene would hold, so
 * "nulled" cannot pass by coincidence — an anchor with `omitted: false` would
 * make a leaked `omitted` look correctly nulled.
 */
const ANCHOR = {
  id: 'row-uuid-10',
  scriptId: 'script-1',
  index: 1,
  fingerprint: 'fp-10',
  slugFingerprint: 'sfp-10',
  slugOccurrence: 3,
  displayNumber: '10',
  slug: 'INT. ANCHOR ROOM - NIGHT',
  intExt: 'INT',
  location: 'ANCHOR ROOM',
  locationParts: ['ANCHOR ROOM', 'CORNER'],
  timeOfDay: 'NIGHT',
  timeOfDayRaw: 'NIGHT',
  // `true` with a printed raw is the parser's own class 1, and it must
  // differ from what a correct added scene holds or `fresh` passes by luck.
  timeOfDayInherited: true,
  pageStart: 10,
  pageEnd: 11,
  printedPageStart: '10',
  printedPageEnd: '11',
  eighths: 12,
  eighthsSource: 'measured',
  omitted: true,
  sceneKind: 'intercut',
  intercutWith: ['EXT. ELSEWHERE - NIGHT'],
  revisionMarked: true,
  boundaryRuleId: 'slug.intext.v1',
  characters: [{ cue: 'ANCHORCHAR', speaking: true }],
  body: 'anchor body',
  bodyElements: [{ type: 'action', text: 'anchor action' }],
  moodTag: 'tense',
  moodLabel: 'Tense',
  metadata: { costumeBrief: 'anchor brief' },
} as unknown as SceneDto;

const FIRST = { ...ANCHOR, id: 'row-uuid-9', index: 0, displayNumber: '09', fingerprint: 'fp-9' };

function addedScene(): Record<string, unknown> {
  const op: Operation = {
    seq: 1,
    body: {
      kind: 'add',
      after: {
        fingerprint: 'fp-10', slugFingerprint: 'sfp-10', slugOccurrence: 3,
        index: 1, displayNumber: '10', slug: 'INT. ANCHOR ROOM - NIGHT',
      },
      slug: 'INT. INVENTED GARAGE - DAY',
      body: 'invented body',
    },
    createdBy: null,
    createdAt: '2026-09-04T00:00:00.000Z',
  };
  const result = applyOperations([FIRST, ANCHOR], [op]);
  const added = result.scenes.find((s) => s.origin === 'added');
  expect(added, 'no added scene was produced — the partition would check nothing').toBeDefined();
  return added as unknown as Record<string, unknown>;
}

/** Null, empty array, or false. The three shapes of "not in the document". */
function isEmpty(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (Array.isArray(value)) return value.length === 0;
  return value === false;
}

describe('an added scene claims nothing about a page it is not on', () => {
  it('never carries a printed time — it is on no page', () => {
    const added = addedScene();
    expect(
      added['timeOfDayRaw'],
      'an invented scene inherited a neighbour\'s printed time, which asserts the '
      + 'script stated a time for a scene that is on no page — and the story-day '
      + 'rule reads that value as evidence',
    ).toBeNull();
    /*
     * AND IT SAYS WHERE THE VALUE DID COME FROM. This fixture's typed heading
     * reads `INT. INVENTED GARAGE - DAY`, so the time is READ OFF IT — the
     * scene's own, not the anchor's NIGHT, and therefore not inherited.
     *
     * The other branch — a heading stating nothing, so the ambient time is
     * carried and `inherited` is true — is covered in
     * `time-provenance-pairs.test.ts`, along with the four legal combinations.
     * Both branches leave `timeOfDayRaw` null, which is the invariant this
     * test exists for.
     */
    expect(added['timeOfDay'], 'read from the typed heading').toBe('DAY');
    expect(added['timeOfDayInherited'], 'it came from this heading, not context')
      .toBe(false);
  });

  it('does not display its neighbour\'s content', () => {
    // `body` was always set fresh; `bodyElements` was not, and the panel
    // renders bodyElements. This is the field that was visibly wrong on screen.
    const added = addedScene();
    expect(added['body']).toBe('invented body');
    /*
     * ITS OWN TEXT, not the anchor's and not empty. `[]` would make the panel
     * say "This scene has no body text." about a scene whose text the user
     * typed — a different false statement, not a fix.
     */
    expect(added['bodyElements']).toEqual([{ type: 'action', text: 'invented body' }]);
  });

  it('classifies every field of the concrete scene type, and each behaves as classified', () => {
    const added = addedScene();
    const anchor = ANCHOR as unknown as Record<string, unknown>;

    /*
     * NON-VACUITY. `Record<keyof SceneDto, Group>` cannot be missing a key —
     * that is a compile error — but it CAN be checked against an empty scene if
     * the fixture ever stops producing one. Both counts are asserted.
     */
    const keys = Object.keys(ADDED_SCENE_FIELDS) as (keyof SceneDto)[];
    expect(keys.length, 'no fields to partition').toBeGreaterThan(20);
    expect(Object.keys(added).length, 'the added scene has no fields').toBeGreaterThan(20);

    const wrong: string[] = [];
    for (const key of keys) {
      const group = ADDED_SCENE_FIELDS[key];
      const value = added[key as string];
      const from = anchor[key as string];
      const same = JSON.stringify(value) === JSON.stringify(from);

      if (group === 'nulled' && !isEmpty(value)) {
        wrong.push(`${key}: classified nulled, got ${JSON.stringify(value)}`);
      }
      if (group === 'inherited' && !same) {
        wrong.push(`${key}: classified inherited, got ${JSON.stringify(value)} not ${JSON.stringify(from)}`);
      }
      if (group === 'fresh' && same) {
        wrong.push(`${key}: classified fresh, but it equals the anchor's ${JSON.stringify(from)}`);
      }
      if (group === 'knownWrong' && !same) {
        // If it stopped being carried, somebody fixed it — say so rather than
        // leaving a stale exemption sitting in the list.
        wrong.push(`${key}: parked as knownWrong but no longer carried. Reclassify it.`);
      }
    }

    expect(wrong, `added-scene fields disagree with their classification:\n  ${wrong.join('\n  ')}`)
      .toEqual([]);
  });

  it('parks exactly the fields it admits are wrong, and no more', () => {
    /*
     * The exemption list is asserted as a SET. Adding a field to the codebase
     * and quietly classifying it `knownWrong` to get green would change this
     * and fail here, which is the point: an exemption has to be argued for in a
     * diff, not taken.
     */
    const parked = (Object.keys(ADDED_SCENE_FIELDS) as (keyof SceneDto)[])
      .filter((k) => ADDED_SCENE_FIELDS[k] === 'knownWrong')
      .sort();
    expect(parked).toEqual([...KNOWN_WRONG].sort());
  });
});
