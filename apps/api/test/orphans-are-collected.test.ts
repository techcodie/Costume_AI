/**
 * WHAT THE REPLAY DECLINED IS COLLECTED — AND THE REPLAY IS UNCHANGED.
 *
 * ── THE TWO HALVES, AND WHY BOTH ARE HERE ──
 *
 * The change was additive or it was nothing. So this asserts both directions in
 * one file: that an unresolvable operation is still NOT applied, and that it is
 * now NAMED. Either alone is misleading — a collector that also changed what
 * lands would be a silent behaviour change wearing a diagnostic's clothes.
 *
 * ── AND THE PARTITION, WHICH IS THE PART THAT LASTS ──
 *
 * The list of kinds that decline in silence is a list, and a list is something
 * somebody forgets to add to. `KIND_GROUPS` classifies EVERY declared kind into
 * exactly one of three groups, and the test below fails if any kind is in none
 * or in two. A new kind therefore cannot be added without deciding whether it
 * names a scene — which is the decision that, left implicit, produces the next
 * kind that orphans invisibly.
 */
import { describe, expect, it } from 'vitest';

import { KIND_GROUPS, orphanedOperations } from '../src/breakdown/orphans.js';
import { tagsByScene } from '../src/breakdown/tags.js';
import { OPERATION_KINDS, type Operation, type SceneRef } from '../src/breakdown/types.js';

const scene = (n: string) => ({
  id: `id-${n}`,
  fingerprint: `fp-${n}`,
  slugFingerprint: `slug-${n}`,
  slugOccurrence: 0,
});

const ref = (n: string): SceneRef => ({
  fingerprint: `fp-${n}`,
  slugFingerprint: `slug-${n}`,
  slugOccurrence: 0,
  index: 0,
  displayNumber: n,
  slug: 'INT. SOMEWHERE - DAY',
});

const op = (seq: number, body: Operation['body']): Operation => ({
  seq, body, createdBy: 'user-1', createdAt: '2026-01-01T00:00:00.000Z',
});

describe('every operation kind is classified', () => {
  it('the three groups PARTITION the declared kinds — none missing, none twice', () => {
    const groups = [
      ...KIND_GROUPS.silentlyDeclined,
      ...KIND_GROUPS.reportedAsConflict,
      ...KIND_GROUPS.namesNoScene,
    ];

    const missing = OPERATION_KINDS.filter((k) => !groups.includes(k));
    expect(
      missing,
      'a kind in no group is a kind nobody decided about: if it names a scene it '
      + 'will orphan in silence, and if it does not, say so. See orphans.ts.',
    ).toEqual([]);

    const undeclared = groups.filter((k) => !(OPERATION_KINDS as readonly string[]).includes(k));
    expect(undeclared, 'a group names a kind the type does not').toEqual([]);

    const twice = groups.filter((k, i) => groups.indexOf(k) !== i);
    expect(twice, 'a kind cannot both report a conflict and decline in silence').toEqual([]);
  });

  it('the silent group is exactly the kinds whose replay ends an iteration', () => {
    /*
     * Named rather than counted, because the membership is the claim. `merge`,
     * `add` and `approve` are deliberately absent: they already return
     * `scene_not_found` as a conflict on the breakdown, and collecting them
     * here would report one loss twice.
     */
    expect([...KIND_GROUPS.silentlyDeclined].sort()).toEqual([
      // 0241. Attached at replay only when its key resolves, so it joins here.
      'correct_heading',
      'costume_join', 'costume_split',
      'story_day_continue', 'story_day_examined', 'story_day_start',
      'tag', 'untag',
    ]);
  });
});

describe('collect, do not apply', () => {
  const scenes = [scene('a'), scene('b')];

  it('an operation whose scene is gone is STILL not applied', () => {
    const log = [
      op(1, { kind: 'tag', category: 'vehicle', at: ref('a'), text: 'the car' }),
      op(2, { kind: 'tag', category: 'vehicle', at: ref('zz'), text: 'the van' }),
    ];
    const tags = tagsByScene(log, scenes);
    expect(tags.get('id-a')?.map((t) => t.text)).toEqual(['the car']);
    expect(
      [...tags.values()].flat().map((t) => t.text),
      'a stale tag must not be attached to a scene the person never chose',
    ).toEqual(['the car']);
  });

  it('and it IS named, with what it was trying to say', () => {
    const log = [
      op(1, { kind: 'tag', category: 'vehicle', at: ref('a'), text: 'the car' }),
      op(2, { kind: 'costume_split', character: 'VESNA', at: ref('zz') }),
    ];
    const orphans = orphanedOperations(log, scenes);
    expect(orphans.length).toBe(1);
    expect(orphans[0]?.seq).toBe(2);
    expect(orphans[0]?.kind).toBe('costume_split');
    expect(orphans[0]?.reference).toBe('scene-ref');
    expect(orphans[0]?.pointsAt).toBe('fp-zz');
    expect(orphans[0]?.says).toContain('costume');
  });

  it('resolves by SLUG IDENTITY when the body was rewritten', () => {
    // The second strategy, and the reason a `SceneRef` degrades where a bare
    // fingerprint key orphans. A rewritten scene is not a lost one.
    const rewritten = [{ ...scene('a'), fingerprint: 'fp-a-rewritten' }];
    const log = [op(1, { kind: 'tag', category: 'vehicle', at: ref('a'), text: 'the car' })];
    expect(orphanedOperations(log, rewritten), 'the slot is the same; the words changed')
      .toEqual([]);
  });

  it('an UNDONE operation is not orphaned — it was withdrawn on purpose', () => {
    /*
     * Reporting it would put a line in front of a designer about work they had
     * already taken back, and a list nobody can read is a list nobody reads.
     */
    const log = [
      op(1, { kind: 'tag', category: 'vehicle', at: ref('zz'), text: 'the van' }),
      op(2, { kind: 'undo', undoes: 1 }),
    ];
    expect(orphanedOperations(log, scenes)).toEqual([]);
  });

  it('a story-day correction orphans on its DERIVED KEY, not on a row id', () => {
    const log = [
      op(1, { kind: 'story_day_examined', sceneKey: 'p:fp-a' }),
      op(2, { kind: 'story_day_start', sceneKey: 'p:fp-gone' }),
    ];
    const orphans = orphanedOperations(log, scenes);
    expect(orphans.length, 'the first resolves; the second cannot').toBe(1);
    expect(orphans[0]?.reference).toBe('scene-key');
    expect(orphans[0]?.pointsAt).toBe('p:fp-gone');
  });

  it('a merged scene is reachable by its m: key, which a SceneRef cannot name', () => {
    // The reason story day keys on a derived breakdown key at all. A `SceneRef`
    // always names a scene the PARSER produced; a boundary can sit on a merged
    // one, which the parser never produced.
    const merged = [{ ...scene('a'), id: 'm:9f8e7d6c' }];
    const log = [op(1, { kind: 'story_day_start', sceneKey: 'm:9f8e7d6c' })];
    expect(orphanedOperations(log, merged)).toEqual([]);
  });
});
