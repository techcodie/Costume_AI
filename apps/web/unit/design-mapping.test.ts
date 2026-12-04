/**
 * His Design Mapping's working (lib/design-mapping.ts): a genre's segments with a production's rewrites over them,
 * and each principle's best test scene in this film — from what is set, and nothing when it is not.
 */
import { describe, expect, it } from 'vitest';

import { DESIGN_GENRES, DESIGN_PSYCHOLOGY } from '../lib/design-mapping-content';
import { bestTestScene, saturation, segmentsOf } from '../lib/design-mapping';
import type { SceneResearch, SrScene } from '../lib/scene-research';

const KEY = (n: number): string => `p:${String(n).repeat(32)}`;

function scene(n: number, over: { people?: number; tension?: number | null; action?: number | null; dialogue?: SrScene['dialogueFromScript']; costumes?: string[] } = {}): SrScene {
  return {
    key: KEY(n), label: `INT. WAR ROOM - NIGHT · page ${n}`, slug: 'INT. WAR ROOM - NIGHT', intExt: 'INT', timeOfDay: 'NIGHT', eighths: 8,
    characters: Array.from({ length: over.people ?? 1 }, (_, i) => ({ id: `c${i}`, name: `C${i}`, speaking: true, lines: 1 })),
    looks: (over.costumes ?? []).map((id, i) => ({ characterId: `c${i}`, costumeId: id })),
    dialogueLines: 1, dialogueFromScript: over.dialogue ?? 'light', mood: null,
    input: {
      light: null, setColour: null, tension: over.tension ?? null, action: over.action ?? null, dialogue: null, emotion: null, intent: null,
      focalCharacterId: null, drama: null, takeaway: null, pixarStage: null, statement: { who: null, what: null, why: null },
    },
  } as SrScene;
}

function film(scenes: SrScene[], extra: { hinge?: string; ending?: string; costumes?: { id: string; colour: string | null; motif?: string }[]; contrast?: Record<string, number> } = {}): SceneResearch {
  return {
    scenes,
    story: { hingeKey: extra.hinge ?? null, endingKey: extra.ending ?? null },
    costumes: (extra.costumes ?? []).map((c) => ({ id: c.id, characterId: 'c0', name: c.id, attrs: { colour: c.colour, accent: null, silhouette: null, texture: null, motif: c.motif ?? null, fabric: null } })),
    analysis: { scenes: Object.fromEntries(Object.entries(extra.contrast ?? {}).map(([k, v]) => [k, { focalContrastToSet: v }])), film: {} },
  } as unknown as SceneResearch;
}

describe('segmentsOf', () => {
  it('lays a production\'s rewrites over his segments, and keeps his where nothing was rewritten', () => {
    const action = DESIGN_GENRES.find((g) => g.n === 'Action');
    if (action === undefined) throw new Error('his Action genre is missing');
    const segs = segmentsOf(action, [
      { genre: 'Action', segment: 1, name: 'Our villain', note: null, weight: 20, colour: '#123456' },
      { genre: 'Horror', segment: 0, name: 'Not this genre', note: null, weight: null, colour: null },
    ]);
    expect(segs).toHaveLength(action.seg.length);
    expect(segs[0]).toEqual(action.seg[0]);
    expect(segs[1]).toEqual({ w: 20, c: '#123456', n: 'Our villain', note: action.seg[1]?.note });
  });
});

describe('bestTestScene', () => {
  it('picks the scene with the most people for grouping, the earlier on a tie', () => {
    const f = film([scene(1, { people: 2 }), scene(2, { people: 4 }), scene(3, { people: 4 })]);
    expect(bestTestScene('gestalt', f)?.key).toBe(KEY(2));
  });
  it('picks nothing for tension, action or the peak until somebody sets them', () => {
    const f = film([scene(1), scene(2)]);
    expect(bestTestScene('emotional', f)).toBeNull();
    expect(bestTestScene('embody', f)).toBeNull();
    expect(bestTestScene('peakend', f)).toBeNull();
    const set = film([scene(1, { tension: 3 }), scene(2, { tension: 8, action: 2 })], { ending: KEY(1) });
    expect(bestTestScene('emotional', set)?.key).toBe(KEY(2));
    expect(bestTestScene('embody', set)?.key).toBe(KEY(2));
    expect(bestTestScene('peakend', set)?.key).toBe(KEY(1));
  });
  it('prefers the hinge to the ending for the peak, and the heaviest dialogue for load', () => {
    const f = film([scene(1, { dialogue: 'heavy' }), scene(2, { dialogue: 'medium' })], { hinge: KEY(2), ending: KEY(1) });
    expect(bestTestScene('peakend', f)?.key).toBe(KEY(2));
    expect(bestTestScene('load', f)?.key).toBe(KEY(1));
  });
  it('reads costume colours and planted details only where they are set', () => {
    const f = film([scene(1, { costumes: ['a'] }), scene(2, { people: 2, costumes: ['b', 'c'] })], {
      costumes: [{ id: 'a', colour: '#808080' }, { id: 'b', colour: '#c2415a', motif: 'a red thread' }, { id: 'c', colour: '#2a8f8a' }],
    });
    expect(bestTestScene('miller', f)?.key).toBe(KEY(2));
    expect(bestTestScene('colourpsy', f)?.key).toBe(KEY(2));
    expect(bestTestScene('exposure', f)?.key).toBe(KEY(2));
    expect(bestTestScene('colourpsy', film([scene(1)]))).toBeNull();
  });
  it('picks the lowest contrast to the set for figure and ground, and nothing for his sample-film rule', () => {
    const f = film([scene(1), scene(2), scene(3)], { contrast: { [KEY(1)]: 0.4, [KEY(3)]: 0.1 } });
    expect(bestTestScene('figure', f)?.key).toBe(KEY(3));
    expect(bestTestScene('isolation', f)).toBeNull();
  });
  it('has a rule, or a said absence, for every one of his principles', () => {
    const f = film([scene(1, { people: 2, tension: 5, action: 5 })], { hinge: KEY(1) });
    const picked = DESIGN_PSYCHOLOGY.map((p) => [p.id, bestTestScene(p.id, f)?.key ?? null]);
    expect(picked.filter(([, k]) => k === null).map(([id]) => id).sort()).toEqual(['colourpsy', 'exposure', 'figure', 'isolation', 'miller']);
  });
});

describe('saturation', () => {
  it('is 0 for a grey and 1 for a pure colour', () => {
    expect(saturation('#808080')).toBe(0);
    expect(saturation('#ff0000')).toBe(1);
  });
});
