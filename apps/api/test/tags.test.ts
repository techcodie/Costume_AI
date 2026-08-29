/**
 * TAGGING, NOT DETECTION — and the mechanism proved on one category.
 *
 * The song survey found zero markers across 54 sources, which read as a thin
 * corpus and was not: no standard convention exists for marking a musical
 * number, and every breakdown tool in the industry treats Music as one of
 * about thirteen MANUALLY tagged categories. The marker is not in the corpus
 * because it is not in the craft.
 *
 * So the thing worth building is the mechanism. These tests pin its shape.
 */
import { describe, expect, it } from 'vitest';

import { countTagged, propagationCandidates, tagsByScene } from '../src/breakdown/tags.js';
import type { Operation, SceneRef } from '../src/breakdown/types.js';

const scene = (id: string, body = 'action') => ({
  id, body, slug: `INT. ROOM ${id} - DAY`,
  fingerprint: `fp-${id}`, slugFingerprint: `sfp-${id}`, slugOccurrence: 0,
});
const ref = (id: string): SceneRef => ({
  fingerprint: `fp-${id}`, slugFingerprint: `sfp-${id}`, slugOccurrence: 0,
  index: 0, displayNumber: null, slug: '',
} as SceneRef);

let seq = 0;
const tag = (id: string, text: string, over: Record<string, unknown> = {}): Operation => ({
  seq: (seq += 1),
  body: { kind: 'tag', category: 'music', at: ref(id), text, ...over },
  createdBy: null, createdAt: '',
} as unknown as Operation);
const untag = (id: string, text: string): Operation => ({
  seq: (seq += 1),
  body: { kind: 'untag', category: 'music', at: ref(id), text },
  createdBy: null, createdAt: '',
} as unknown as Operation);
const undo = (target: number): Operation => ({
  seq: (seq += 1), body: { kind: 'undo', undoes: target }, createdBy: null, createdAt: '',
} as unknown as Operation);

describe('a tag is an operation, so it replays and undoes', () => {
  const scenes = [scene('a'), scene('b'), scene('c')];

  it('tags the scene it names', () => {
    const t = tagsByScene([tag('a', 'THE WEDDING SONG')], scenes);
    expect(t.get('a')?.[0]?.category).toBe('music');
    expect(t.get('a')?.[0]?.text).toBe('THE WEDDING SONG');
    expect(t.get('b')).toBeUndefined();
  });

  /*
   * THE EVIDENCE IS THE POINT. A count of tagged scenes is worth nothing
   * without the spans behind it — the same rule as the costume support counts.
   */
  it('keeps the text that triggered it', () => {
    const t = tagsByScene([tag('a', 'a lyric line')], scenes);
    expect(t.get('a')?.[0]?.text).toBe('a lyric line');
  });

  it('undo removes it, like every other edit', () => {
    const first = tag('a', 'SONG');
    const t = tagsByScene([first, undo(first.seq)], scenes);
    expect(t.get('a') ?? []).toHaveLength(0);
  });

  it('untag removes it too, and the log stays append-only', () => {
    const t = tagsByScene([tag('a', 'SONG'), untag('a', 'SONG')], scenes);
    expect(t.get('a')).toHaveLength(0);
  });

  /*
   * TWO SONGS IN ONE SCENE ARE TWO ELEMENTS. Untagging one must not take the
   * other with it, so removal matches the (category, text) pair rather than
   * the category.
   */
  it('untag removes ONE element, not the whole category', () => {
    const t = tagsByScene([
      tag('a', 'FIRST SONG'), tag('a', 'SECOND SONG'), untag('a', 'FIRST SONG'),
    ], scenes);
    expect(t.get('a')?.map((x) => x.text)).toEqual(['SECOND SONG']);
  });

  // A double-click must not become two elements.
  it('re-tagging the same span is a no-op', () => {
    const t = tagsByScene([tag('a', 'SONG'), tag('a', 'song')], scenes);
    expect(t.get('a')).toHaveLength(1);
  });

  /*
   * SURVIVES A RE-PARSE. Two strategies, no positional fallback — the same
   * resolution every other operation uses. A tag whose scene is gone is absent
   * rather than misapplied to whatever now sits at that index.
   */
  it('follows the scene by fingerprint, not by position', () => {
    const moved = [scene('z'), scene('a')];
    expect(tagsByScene([tag('a', 'SONG')], moved).get('a')).toHaveLength(1);
  });

  it('a tag whose scene is gone simply does not apply', () => {
    expect(tagsByScene([tag('a', 'SONG')], [scene('b')]).size).toBe(0);
  });

  it('counts scenes, not tags — two songs in one scene is one scene', () => {
    const t = tagsByScene([tag('a', 'ONE'), tag('a', 'TWO'), tag('b', 'THREE')], scenes);
    expect(countTagged(t, 'music')).toBe(2);
  });

  it('counts only the category asked for', () => {
    const t = tagsByScene([tag('a', 'X', { category: 'props' })], scenes);
    expect(countTagged(t, 'music')).toBe(0);
    expect(countTagged(t, 'props')).toBe(1);
  });
});

/**
 * PROPAGATION IS AN OFFER, AND CONFIRMATION IS WHAT KEEPS IT HONEST.
 *
 * The industry tools propagate a tag to repeats and let a person confirm.
 * Applying it automatically would be a detector wearing a tag's clothes — it
 * would put elements into a count that nobody looked at, which is the one thing
 * this whole mechanism exists to avoid.
 */
describe('propagation offers, and never applies', () => {
  const scenes = [
    scene('a', 'they sing THE WEDDING SONG'),
    scene('b', 'THE WEDDING SONG plays again'),
    scene('c', 'nothing here'),
  ];

  it('offers the scenes where the text recurs', () => {
    const t = tagsByScene([tag('a', 'THE WEDDING SONG')], scenes);
    expect(propagationCandidates('THE WEDDING SONG', 'music', scenes, t)).toEqual(['b']);
  });

  it('does not offer a scene already carrying that tag', () => {
    const t = tagsByScene([tag('a', 'THE WEDDING SONG'), tag('b', 'THE WEDDING SONG')], scenes);
    expect(propagationCandidates('THE WEDDING SONG', 'music', scenes, t)).toEqual([]);
  });

  it('matches case-insensitively — a capitalised cue is the same element', () => {
    const t = tagsByScene([], scenes);
    expect(propagationCandidates('the wedding song', 'music', scenes, t)).toEqual(['a', 'b']);
  });

  /*
   * AN OFFER IS NOT A TAG. Nothing here writes, and the count does not move
   * until a `tag` operation is appended — which only a person's confirmation
   * produces.
   */
  it('offering changes no count', () => {
    const t = tagsByScene([tag('a', 'THE WEDDING SONG')], scenes);
    propagationCandidates('THE WEDDING SONG', 'music', scenes, t);
    expect(countTagged(t, 'music')).toBe(1);
  });

  it('an empty selection offers nothing', () => {
    expect(propagationCandidates('   ', 'music', scenes, tagsByScene([], scenes))).toEqual([]);
  });
});
