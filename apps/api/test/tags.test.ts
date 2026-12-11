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

import {
  countTagged, groupElements, propagationCandidates, tagsByScene,
} from '../src/breakdown/tags.js';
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
const untag = (id: string, text: string, category = 'music'): Operation => ({
  seq: (seq += 1),
  body: { kind: 'untag', category, at: ref(id), text },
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

/**
 * EVERY CATEGORY IS THE SAME MECHANISM.
 *
 * Music proved the replay; 0195 enabled the other twelve without a second code
 * path. These pin that nothing in the replay is music-shaped — a Prop undoes,
 * untags and de-duplicates exactly as a song does.
 */
describe('a non-music category replays exactly as music does', () => {
  const scenes = [scene('a'), scene('b')];
  const props = (id: string, text: string): Operation => tag(id, text, { category: 'props' });

  it('tags, and keeps its own category', () => {
    const t = tagsByScene([props('a', 'brass dividers')], scenes);
    expect(t.get('a')?.map((x) => [x.category, x.text])).toEqual([['props', 'brass dividers']]);
  });

  it('undo removes it', () => {
    const first = props('a', 'brass dividers');
    expect(tagsByScene([first, undo(first.seq)], scenes).get('a') ?? []).toHaveLength(0);
  });

  it('untag removes it, and only from its own category', () => {
    const t = tagsByScene([
      props('a', 'LAMP'),
      tag('a', 'LAMP', { category: 'set_dressing' }),
      untag('a', 'LAMP', 'props'),
    ], scenes);
    expect(t.get('a')?.map((x) => x.category)).toEqual(['set_dressing']);
  });

  it('the same text in two categories is two elements', () => {
    const t = tagsByScene([props('a', 'LAMP'), tag('a', 'LAMP', { category: 'set_dressing' })], scenes);
    expect(t.get('a')).toHaveLength(2);
  });
});

/**
 * THE COLUMN RULE FOR PAPER: a category earns a column only when somebody
 * tagged it. A blank Vehicles column on every row reads as "no vehicles in this
 * film", which is a person's silence printed as a zero.
 */
describe('groupElements: only tagged categories reach the sheet', () => {
  const scenes = [scene('a'), scene('b'), scene('c')];
  const VOCAB = [
    { key: 'cast', label: 'Cast', sort: 10 },
    { key: 'props', label: 'Props', sort: 30 },
    { key: 'vehicles', label: 'Vehicles', sort: 70 },
    { key: 'music', label: 'Music', sort: 120 },
  ];

  it('nothing tagged: no category, no scene groups', () => {
    const out = groupElements(tagsByScene([], scenes), VOCAB);
    expect(out.categories).toEqual([]);
    expect(out.byScene.size).toBe(0);
  });

  it('lists only the categories tagged, in the vocabulary order, with their labels and counts', () => {
    // Logged vehicles first, so a list in LOG order would put Vehicles before Props.
    const out = groupElements(tagsByScene([
      tag('b', 'the van', { category: 'vehicles' }),
      tag('a', 'map table', { category: 'props' }),
      tag('a', 'cold tea', { category: 'props' }),
      tag('c', 'cold tea', { category: 'props', propagated: true }),
    ], scenes), VOCAB);
    expect(out.categories).toEqual([
      { key: 'props', label: 'Props', scenes: 2, elements: 3 },
      { key: 'vehicles', label: 'Vehicles', scenes: 1, elements: 1 },
    ]);
    // Cast and Music were never tagged, so neither is a column.
    expect(out.categories.map((c) => c.key)).not.toContain('music');
    expect(out.byScene.get('a')).toEqual([{
      category: 'props',
      items: [
        { text: 'map table', propagated: false, seq: expect.any(Number) },
        { text: 'cold tea', propagated: false, seq: expect.any(Number) },
      ],
    }]);
    // Each element carries its own log entry: two items, two identities.
    const seqs = out.byScene.get('a')?.[0]?.items.map((i) => i.seq) ?? [];
    expect(new Set(seqs).size).toBe(2);
    expect(out.byScene.get('c')?.[0]?.items[0]?.propagated).toBe(true);
  });

  it('a scene with tags in two categories groups them in the vocabulary order', () => {
    const out = groupElements(tagsByScene([
      tag('a', 'SONG', { category: 'music' }),
      tag('a', 'VESNA', { category: 'cast' }),
    ], scenes), VOCAB);
    expect(out.byScene.get('a')?.map((g) => g.category)).toEqual(['cast', 'music']);
  });

  it('a category whose every tag was removed loses its column', () => {
    const first = tag('a', 'the van', { category: 'vehicles' });
    const out = groupElements(tagsByScene([
      first,
      tag('b', 'map table', { category: 'props' }),
      undo(first.seq),
    ], scenes), VOCAB);
    expect(out.categories.map((c) => c.key)).toEqual(['props']);
    expect(out.byScene.has('a')).toBe(false);
  });

  it('a key the vocabulary does not hold is printed under its key, after the known ones', () => {
    const out = groupElements(tagsByScene([
      tag('a', 'gulls', { category: 'birds' }),
      tag('a', 'map table', { category: 'props' }),
    ], scenes), VOCAB);
    expect(out.categories.map((c) => [c.key, c.label])).toEqual([['props', 'Props'], ['birds', 'birds']]);
  });

  /*
   * THE ROW groupElements CANNOT PRODUCE: a listed category with nothing
   * behind it. Asserted over a busy log so the check is not satisfied by an
   * empty list.
   */
  it('never lists a category with zero scenes or zero elements', () => {
    const out = groupElements(tagsByScene([
      tag('a', 'one', { category: 'props' }),
      tag('b', 'two', { category: 'vehicles' }),
      tag('c', 'three', { category: 'music' }),
      untag('c', 'three'),
    ], scenes), VOCAB);
    expect(out.categories.length).toBeGreaterThan(0);
    for (const c of out.categories) {
      expect(c.scenes, c.key).toBeGreaterThan(0);
      expect(c.elements, c.key).toBeGreaterThan(0);
    }
  });
});
