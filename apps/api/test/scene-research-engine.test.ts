/**
 * SCENE RESEARCH — the engine (src/scene-research/engine.ts), as pure functions: his colour maths, a check that
 * warns and one that passes, an input nobody set staying NULL rather than becoming a default, his OR decided by
 * one known true part, and a planted-and-removed motif read as a clue.
 */
import { describe, expect, it } from 'vitest';

import {
  EMPTY_INPUT, analyseAll, analyseFilm, analyseScene, clues, contrastRatio, suggest,
  type EngineFilm, type EngineLook, type EngineScene, type SceneInput,
} from '../src/scene-research/engine.js';

const VESNA = 'v-1';
const DRAG = 'd-1';
const key = (n: number): string => `p:${String(n).repeat(32).slice(0, 32)}`;

function scene(n: number, looks: Record<string, string | null>, input: Partial<SceneInput> = {}, extra: Partial<EngineScene> = {}): EngineScene {
  const cast = Object.keys(looks).map((id) => ({ id, name: id === VESNA ? 'VESNA' : 'DRAGUTIN MILOSAVLJEVIC' }));
  return {
    key: key(n), timeOfDay: 'DAY', cast, looks: new Map(Object.entries(looks)), dialogueFromScript: 'light',
    input: { ...EMPTY_INPUT, ...input, statement: { ...EMPTY_INPUT.statement, ...input.statement } }, ...extra,
  };
}
function look(characterId: string, over: Partial<EngineLook> = {}): EngineLook {
  return { characterId, name: 'costume', colour: null, accent: null, silhouette: null, texture: null, motif: null, fabric: null, ...over };
}
function film(scenes: EngineScene[], looks: Record<string, EngineLook>, over: Partial<EngineFilm['story']> = {}, skin: Record<string, number | null> = {}): EngineFilm {
  return {
    scenes, looks: new Map(Object.entries(looks)), skin: new Map(Object.entries(skin)),
    story: { hingeKey: null, endingKey: null, altEndingKey: null, shape: null, culture: 'global', ...over },
  };
}

describe('his colour maths', () => {
  it('reads black on white at 21:1 and a colour against itself at 1:1', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#3b4a3a', '#3b4a3a')).toBeCloseTo(1, 5);
  });
});

describe('an input nobody set is null, never a default', () => {
  const f = film([scene(1, { [VESNA]: 'c:VESNA:a' })], { 'c:VESNA:a': look(VESNA) });
  const a = analyseScene(f, 0);
  it('leaves every garment figure null, and names what it needs', () => {
    expect(a.brain.amyg).toBeNull();
    expect(a.needs.amyg).toEqual(expect.arrayContaining(['tension', 'the focal character']));
    expect(a.brain.visual).toBeNull();
    expect(a.needs.visual).toEqual(expect.arrayContaining(['the focal character', 'the set colour', "VESNA's costume colour"]));
    expect(a.focalContrastToSet).toBeNull();
    expect(a.hues).toBeNull();
    expect(a.saliency).toEqual([]);
  });
  it('lists the checks it could not run, with their reasons, and claims no score', () => {
    expect(a.checks.filter((c) => c.status !== 'info')).toEqual([]);
    expect(a.notChecked.map((c) => c.id)).toEqual(expect.arrayContaining(['sep', 'hue', 'acc', 'tension', 'hinge', 'echo']));
    expect(a.notChecked.find((c) => c.id === 'tension')?.needs).toEqual(['tension']);
    expect(a.score).toBeNull();
  });
  it('gives no job that rests on an unset input, and does not claim the scene has none', () => {
    expect(a.jobs.map((j) => j.title)).not.toContain('Raise the visual stakes');
    expect(a.jobs.map((j) => j.title)).not.toContain('Support the story quietly');
  });
  it('still reads what the script gives: the language load from its dialogue level', () => {
    expect(a.brain.lang).toBeCloseTo(100 * 0.3 * (0.75 + 0.25 * 1 / 4), 1);
  });
});

describe('his checks', () => {
  // A near-neutral dark (saturation about 0.03): his saturation part of the OR is false, so it cannot decide it.
  const looks = { 'c:VESNA:a': look(VESNA, { colour: '#2b2b2e', silhouette: 'flowing', texture: 4 }) };
  it('warns when the focal garment melts into the set, and passes when it separates', () => {
    const dark = analyseScene(film([scene(1, { [VESNA]: 'c:VESNA:a' }, { focalCharacterId: VESNA, setColour: '#2a2d33' })], looks), 0);
    const sep = dark.checks.find((c) => c.id === 'sep');
    expect(sep?.status).toBe('warn');
    expect(sep?.detail).toMatch(/^VESNA reads at only 1\.\d:1 against the location/);
    const pale = analyseScene(film([scene(1, { [VESNA]: 'c:VESNA:a' }, { focalCharacterId: VESNA, setColour: '#d9d4c7' })], looks), 0);
    expect(pale.checks.find((c) => c.id === 'sep')?.status).toBe('ok');
  });
  it('decides his OR on one known true part, and leaves it unchecked when no part is known true', () => {
    // Tense, dark set, a soft garment: contrast is the one part known — it is high, so the stakes read.
    const lit = analyseScene(film([scene(1, { [VESNA]: 'c:VESNA:a' }, { focalCharacterId: VESNA, setColour: '#f4f1ea', tension: 9 })], looks), 0);
    expect(lit.checks.find((c) => c.id === 'tension')?.status).toBe('ok');
    // Same tension, a set colour nobody gave: the contrast part is unknown, saturation and silhouette are false.
    const unknown = analyseScene(film([scene(1, { [VESNA]: 'c:VESNA:a' }, { focalCharacterId: VESNA, tension: 9 })], looks), 0);
    expect(unknown.checks.find((c) => c.id === 'tension')).toBeUndefined();
    expect(unknown.notChecked.find((c) => c.id === 'tension')?.needs).toEqual(['the set colour']);
  });
  it('suggests a palette only from a scene whose mood, set, skin, tension and dialogue are known', () => {
    const f = film([scene(1, { [VESNA]: 'c:VESNA:a' }, { setColour: '#2a2d33', tension: 8 })], looks, {}, { [VESNA]: 3 });
    expect(suggest(f, 0, VESNA)).toEqual({ suggestions: null, needs: ['the emotion'] });
    const ready = film([scene(1, { [VESNA]: 'c:VESNA:a' }, { setColour: '#2a2d33', tension: 8, emotion: 'dread' })], looks, {}, { [VESNA]: 3 });
    const s = suggest(ready, 0, VESNA);
    expect(s.needs).toEqual([]);
    expect(s.suggestions?.map((x) => x.role).slice(0, 4)).toEqual(['Base', 'Support', 'Neutral', 'Accent']);
    // Tense: the base is pushed to at least 3:1 against the set.
    expect(contrastRatio(s.suggestions?.[0]?.hex ?? '#000000', '#2a2d33')).toBeGreaterThanOrEqual(3);
  });
});

describe('read the ending backward', () => {
  const brass = look(VESNA, { colour: '#3b4a3a', motif: 'brass button' });
  const plain = look(VESNA, { colour: '#3b4a3a' });
  const scenes = [
    scene(1, { [VESNA]: 'c:VESNA:1' }),
    scene(2, { [VESNA]: 'c:VESNA:1', [DRAG]: 'c:DRAG:2' }),
    scene(3, { [VESNA]: 'c:VESNA:3' }),
    scene(4, { [VESNA]: 'c:VESNA:3' }),
  ];
  const looks = { 'c:VESNA:1': brass, 'c:VESNA:3': plain, 'c:DRAG:2': look(DRAG, { colour: '#5b5445', motif: 'red cuff' }) };
  it('says nothing until the hinge and ending are set', () => {
    expect(clues(film(scenes, looks), key(4))).toBeNull();
  });
  it('reads a detail planted twice before the hinge and gone at it as a clue, and one seen once as noise', () => {
    const c = clues(film(scenes, looks, { hingeKey: key(3), endingKey: key(4) }), key(4));
    expect(c).toEqual([
      { motif: 'brass button', ownerId: VESNA, setups: 2, status: 'clue' },
      { motif: 'red cuff', ownerId: DRAG, setups: 1, status: 'noise' },
    ]);
  });
  it('compares the saturation arc with a shape only over scenes whose colours are known', () => {
    const f = analyseFilm(film(scenes, looks, { shape: 'descent' }));
    expect(f.actualSaturation[key(2)]).not.toBeNull();
    expect(f.targetSaturation?.[key(1)]).toBeCloseTo(0.06 + 0.36 * 0.85, 3);
    expect(f.arcMatch).not.toBeNull();
    expect(analyseFilm(film(scenes, looks)).arcMatch).toBeNull();
  });
});

/* JSON writes NaN and Infinity as null: a figure that went non-finite would reach the page as "not set" with nothing
   needed. A round trip that changes the value is that hole. */
const roundTrips = (v: unknown): void => { expect(JSON.parse(JSON.stringify(v))).toEqual(v); };
const all = (a: { checks: { id: string }[]; notChecked: { id: string }[] }): string[] => [...a.checks.map((c) => c.id), ...a.notChecked.map((c) => c.id)];

describe('the edges', () => {
  const coloured = { 'c:VESNA:a': look(VESNA, { colour: '#3b4a3a' }), 'c:VESNA:b': look(VESNA, { colour: '#7a1f2b' }), 'c:DRAG:a': look(DRAG, { colour: '#5b5445' }) };

  it('reads an empty draft as no scenes, no arc and no clues, whatever the story says', () => {
    const a = analyseAll(film([], {}, { shape: 'descent', hingeKey: key(1), endingKey: key(2) }));
    expect(Object.keys(a.scenes)).toHaveLength(0);
    expect(a.film.arcMatch).toBeNull();
    expect(a.film.targetSaturation).toEqual({});
    expect(a.film.clues).toBeNull();
    roundTrips(a);
  });

  it('reads a scene with nobody on screen as needing someone on screen, and still reads its dialogue', () => {
    const a = analyseAll(film([scene(1, {}, { tension: 5, action: 5, setColour: '#202020' })], {}, { shape: 'journey' }));
    const s = a.scenes[key(1)];
    expect(s).toBeDefined();
    expect(s?.brain.visual).toBeNull();
    expect(s?.needs.visual).toContain('someone on screen');
    expect(s?.saliency).toEqual([]);
    expect(s?.brain.lang).toBeCloseTo(100 * 0.3 * 0.75, 1);
    expect(a.film.arcMatch).toBeNull();
    expect(Object.keys(a.film.targetSaturation ?? {})).toHaveLength(1);
    roundTrips(a);
  });

  it('leaves the face figure null when the costume colour is set and the skin tone is not, and says which', () => {
    const f = film([scene(1, { [VESNA]: 'c:VESNA:b' }, { focalCharacterId: VESNA, setColour: '#d9d4c7' }, { dialogueFromScript: 'heavy' })], coloured);
    const a = analyseScene(f, 0);
    expect(a.focalContrastToSet).not.toBeNull();
    expect(a.focalContrastToSkin).toBeNull();
    expect(a.needs.face).toEqual(["VESNA's skin tone"]);
    expect(a.notChecked.find((c) => c.id === 'face')?.needs).toEqual(["VESNA's skin tone"]);
    roundTrips(a);
  });

  it('says a focal character chosen but not on screen here is that, not "not set"', () => {
    const a = analyseScene(film([scene(1, { [VESNA]: 'c:VESNA:a' }, { focalCharacterId: DRAG, setColour: '#d9d4c7' })], coloured), 0);
    expect(a.focalContrastToSet).toBeNull();
    expect(a.needs.visual).toContain('a focal character on screen here (the one chosen is not in this scene)');
    expect(a.needs.visual).not.toContain('the focal character');
  });

  it('asks both checks of a hinge that is also the ending, and reads the clues', () => {
    const brass = look(VESNA, { colour: '#3b4a3a', motif: 'brass button' });
    const f = film([
      scene(1, { [VESNA]: 'c:VESNA:1' }),
      scene(2, { [VESNA]: 'c:VESNA:1' }),
      scene(3, { [VESNA]: 'c:VESNA:3' }, { focalCharacterId: VESNA }),
    ], { 'c:VESNA:1': brass, 'c:VESNA:3': look(VESNA, { colour: '#3b4a3a' }) }, { hingeKey: key(3), endingKey: key(3) });
    const a = analyseScene(f, 2);
    expect(a.checks.find((c) => c.id === 'hinge')?.status).toBe('ok');
    expect(a.checks.find((c) => c.id === 'echo')?.status).toBe('warn');
    expect(clues(f, key(3))).toEqual([{ motif: 'brass button', ownerId: VESNA, setups: 2, status: 'clue' }]);
    roundTrips(analyseAll(f));
  });

  it('compares the focal look at the hinge with their LAST APPEARANCE, not with a scene they are not in', () => {
    // VESNA wears costume a, is absent from scene 2, and wears costume a again at the hinge: no costume signal.
    const f = film([
      scene(1, { [VESNA]: 'c:VESNA:a' }),
      scene(2, { [DRAG]: 'c:DRAG:a' }),
      scene(3, { [VESNA]: 'c:VESNA:a' }, { focalCharacterId: VESNA }),
    ], coloured, { hingeKey: key(3), endingKey: key(3) });
    const hinge = analyseScene(f, 2).checks.find((c) => c.id === 'hinge');
    expect(hinge?.status).toBe('warn');
    expect(hinge?.detail).toMatch(/same look as in their last scene before the hinge/);
  });

  it('does not check a hinge at the first scene — and says why, rather than dropping the check', () => {
    const a = analyseScene(film([scene(1, { [VESNA]: 'c:VESNA:a' }, { focalCharacterId: VESNA })], coloured, { hingeKey: key(1), endingKey: key(1) }), 0);
    expect(a.checks.map((c) => c.id)).not.toContain('hinge');
    expect(a.notChecked.find((c) => c.id === 'hinge')?.needs).toEqual(['a scene before the hinge with VESNA on screen']);
  });

  it('does not pass an ending at the opening for echoing itself', () => {
    const motif = { 'c:VESNA:a': look(VESNA, { colour: '#3b4a3a', motif: 'brass button' }) };
    const f = film([scene(1, { [VESNA]: 'c:VESNA:a' }), scene(2, { [VESNA]: 'c:VESNA:a' })], motif, { hingeKey: key(2), endingKey: key(1) });
    const a = analyseScene(f, 0);
    expect(a.checks.map((c) => c.id)).not.toContain('echo');
    expect(a.notChecked.find((c) => c.id === 'echo')?.needs).toEqual(['an ending after the opening scene']);
  });

  it('reads a hinge set to a scene this draft does not have as unknown, never as "not this scene"', () => {
    const known = { tension: 3, action: 2, intent: 'establish', emotion: 'focus', light: 'flat daylight' } as const;
    const scenes = [scene(1, { [VESNA]: 'c:VESNA:a' }, known), scene(2, { [VESNA]: 'c:VESNA:a' }, known)];
    // With a hinge in the draft, scene 1 is known to be no pivot: an unaccented scene passes, and has no special job.
    const here = analyseScene(film(scenes, coloured, { hingeKey: key(2), endingKey: key(2) }), 0);
    expect(here.checks.find((c) => c.id === 'acc')?.status).toBe('ok');
    expect(here.jobs.map((j) => j.title)).toEqual(['Support the story quietly']);
    // The same story with the hinge gone from the draft: neither claim can be made, and each says why.
    const gone = analyseScene(film(scenes, coloured, { hingeKey: key(9), endingKey: key(2) }), 0);
    const why = 'the hinge scene (the one chosen is not in this draft)';
    expect(gone.checks.map((c) => c.id)).not.toContain('acc');
    expect(gone.notChecked.find((c) => c.id === 'acc')?.needs).toEqual([why]);
    expect(gone.notChecked.find((c) => c.id === 'hinge')?.needs).toEqual([why]);
    expect(gone.jobs).toEqual([]);
    expect(gone.brain.reward).toBeNull();
    expect(gone.needs.reward).toContain(why);
  });

  it('counts every check at a hinge and an ending: asked, or listed with its reason', () => {
    const f = film([scene(1, { [VESNA]: 'c:VESNA:a' }), scene(2, { [VESNA]: 'c:VESNA:b' })], coloured, { hingeKey: key(2), endingKey: key(2) });
    const ids = all(analyseScene(f, 1));
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ['sep', 'hue', 'acc', 'tension', 'hinge', 'echo']) expect(ids).toContain(id);
  });
});
