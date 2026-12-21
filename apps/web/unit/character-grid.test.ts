/**
 * THE CHARACTERS TAB'S CARD GRID, AS A RULE (lib/character-grid.ts).
 *
 * Counts and identities only. Every assertion names a scene by its id and a
 * costume by its key; nothing finds a card or a dot by where it sits, because
 * a cue repeats by design and a slug repeats whenever a story goes back to a
 * place. Anonymised corpus vocabulary only.
 */
import { describe, expect, it } from 'vitest';

import type { BodyElement, Scene, SceneCharacter } from '../lib/api';
import type { PlanView } from '../lib/budget-plan';
import type { CostumeFacts, SceneCostume } from '../lib/character-script';
import {
  characterGrid, costumeTone, dotSize, moneyWords, placeOf, placesOf, placesSentence, planFactsFrom,
  sortCards, type PlanFacts,
} from '../lib/character-grid';

const person = (cue: string, present = true): SceneCharacter => ({
  cue, speaking: true, physicallyPresent: present, extensions: present ? [] : ['V.O.'], jointCues: [],
});
const speech = (cue: string, line: string): BodyElement[] => [
  { type: 'character', text: cue },
  { type: 'dialogue', text: line },
];

function scene(id: string, index: number, cast: SceneCharacter[], parts: string[] = ['HARBOUR', 'OFFICE']): Scene {
  return {
    id, index, displayNumber: null, slug: `INT. ${parts.join(' - ')} - NIGHT`,
    location: parts[0] ?? null, locationParts: parts, timeOfDay: 'NIGHT',
    characters: cast,
    bodyElements: cast.flatMap((c) => speech(c.physicallyPresent ? c.cue : `${c.cue} (V.O.)`, 'A line.')),
    fingerprint: `fp-${id}`, origin: 'parsed', omitted: false,
  } as unknown as Scene;
}

/* Five scenes. VESNA speaks in s1, s3, s5 (two costumes: s1+s3, then s5);
   DRAGUTIN MILOSAVLJEVIC in s2 and s3; SERGEI only as a voice, in s4. */
const SCENES: Scene[] = [
  scene('s1', 0, [person('VESNA')]),
  scene('s2', 1, [person('DRAGUTIN MILOSAVLJEVIC')], ['QUAY']),
  scene('s3', 2, [person('VESNA'), person('DRAGUTIN MILOSAVLJEVIC')]),
  scene('s4', 3, [{ ...person('SERGEI', false) }], ['RADIO ROOM']),
  scene('s5', 4, [person('VESNA')], ['HARBOUR', 'ROOF']),
];

const wear = (key: string, ordinal: number, ofTotal: number, startsHere: boolean): SceneCostume => ({
  key, ordinal, ofTotal, startsHere, described: false,
});

const FACTS: CostumeFacts = {
  scenes: {
    s1: { storyDay: null, costumes: { VESNA: wear('c-vesna-1', 1, 2, true) } },
    s2: { storyDay: null, costumes: { 'DRAGUTIN MILOSAVLJEVIC': wear('c-drag-1', 1, 1, true) } },
    s3: {
      storyDay: null,
      costumes: { VESNA: wear('c-vesna-1', 1, 2, false), 'DRAGUTIN MILOSAVLJEVIC': wear('c-drag-1', 1, 1, false) },
    },
    s4: { storyDay: null, costumes: { SERGEI: wear('c-sergei-1', 1, 1, true) } },
    s5: { storyDay: null, costumes: { VESNA: wear('c-vesna-2', 2, 2, true) } },
  },
  headingsTimed: { printed: 5, resolved: 5, scenes: 5 },
};

const PLAN: PlanFacts = {
  currency: 'INR',
  rateCardSource: 'user',
  costumes: [
    { costumeId: 'c-vesna-1', who: 'VESNA', tier: 'principal', plannedMinor: 1_250_000 },
    { costumeId: 'c-vesna-2', who: 'VESNA', tier: 'principal', plannedMinor: null },
    { costumeId: 'c-drag-1', who: 'DRAGUTIN MILOSAVLJEVIC', tier: 'supporting', plannedMinor: 400_050 },
    { costumeId: 'c-sergei-1', who: 'SERGEI', tier: 'incidental', plannedMinor: null },
  ],
};

const byKey = (model: ReturnType<typeof characterGrid>) => new Map(model.cards.map((c) => [c.key, c]));

describe('a card per speaking character', () => {
  const model = characterGrid(SCENES, FACTS, PLAN);
  const cards = byKey(model);

  it('is the parser roster, with its scene and line counts', () => {
    expect([...cards.keys()].sort()).toEqual(['DRAGUTIN MILOSAVLJEVIC', 'SERGEI', 'VESNA']);
    expect(cards.get('VESNA')?.scenes).toBe(3);
    expect(cards.get('VESNA')?.lines).toBe(3);
    expect(cards.get('DRAGUTIN MILOSAVLJEVIC')?.scenes).toBe(2);
  });

  it('draws every timeline across the whole script, with a dot exactly where they have a cue', () => {
    expect(model.sceneCount).toBe(SCENES.length);
    expect(cards.get('VESNA')?.dots.map((d) => d.sceneId)).toEqual(['s1', 's3', 's5']);
    expect(cards.get('DRAGUTIN MILOSAVLJEVIC')?.dots.map((d) => d.sceneId)).toEqual(['s2', 's3']);
    // The derived key travels with the dot, never a position.
    expect(cards.get('VESNA')?.dots.map((d) => d.sceneKey)).toEqual(['p:fp-s1', 'p:fp-s3', 'p:fp-s5']);
    // A spec script: both ends of the line are OUR count, marked.
    expect(model.ends).toEqual({ first: { text: '#1', ours: true, missing: false }, last: { text: '#5', ours: true, missing: false } });
  });

  it('colours a dot by its costume KEY, and rings only where a new costume starts', () => {
    const dots = cards.get('VESNA')?.dots ?? [];
    expect(dots).toHaveLength(3);
    expect(dots.map((d) => d.costumeKey)).toEqual(['c-vesna-1', 'c-vesna-1', 'c-vesna-2']);
    expect(dots.map((d) => d.ordinal)).toEqual([1, 1, 2]);
    // Her first costume is not a change; her second is.
    expect(dots.map((d) => d.starts)).toEqual([false, false, true]);
    expect(costumeTone(1)).not.toBe(costumeTone(2));
    expect(costumeTone(7)).toBe(costumeTone(1));
  });

  it('counts a voice as no costume, and says no money is needed for it', () => {
    const voice = cards.get('SERGEI');
    expect(voice?.heardOnly).toBe(true);
    expect(voice?.costumes).toBe(0);
    expect(voice?.dots.map((d) => [d.sceneId, d.voice, d.costumeKey])).toEqual([['s4', true, null]]);
    expect(voice?.money).toEqual({ state: 'none-needed' });
  });

  it('takes the standing from the budget tier, by character', () => {
    expect(cards.get('VESNA')?.standing).toBe('principal');
    expect(cards.get('DRAGUTIN MILOSAVLJEVIC')?.standing).toBe('supporting');
  });
});

describe('the money on a card', () => {
  it('is a floor when some costumes have no plan lines, never a guess at the rest', () => {
    const vesna = byKey(characterGrid(SCENES, FACTS, PLAN)).get('VESNA');
    expect(vesna?.money).toEqual({ state: 'partial', minor: 1_250_000, priced: 1, of: 2, currency: 'INR' });
    const words = moneyWords(vesna?.money ?? { state: 'unread' });
    expect(words.text.startsWith('≥ ')).toBe(true);
    expect(words.text).toContain('12,500');
    expect(words.title).toContain('1 of their 2 costumes');
  });

  it('is the exact sum when every costume has lines', () => {
    const dragutin = byKey(characterGrid(SCENES, FACTS, PLAN)).get('DRAGUTIN MILOSAVLJEVIC');
    expect(dragutin?.money).toEqual({ state: 'planned', minor: 400_050, of: 1, currency: 'INR' });
    // Paise shown when there are any: the figure is never rounded up into a claim.
    expect(moneyWords(dragutin?.money ?? { state: 'unread' }).text).toContain('4,000.50');
  });

  it('says "not priced yet" with no lines at all, and UNKNOWN when the plan was not read', () => {
    const none: PlanFacts = { ...PLAN, costumes: PLAN.costumes.map((c) => ({ ...c, plannedMinor: null })) };
    expect(byKey(characterGrid(SCENES, FACTS, none)).get('VESNA')?.money).toEqual({ state: 'unpriced', costumes: 2 });
    expect(moneyWords({ state: 'unpriced', costumes: 2 }).text).toBe('not priced yet');

    const unread = byKey(characterGrid(SCENES, FACTS, null));
    expect(unread.get('VESNA')?.money).toEqual({ state: 'unread' });
    expect(moneyWords({ state: 'unread' }).text).toBe('plan not read');
    // And no standing is shown without a plan to take it from.
    expect(unread.get('VESNA')?.standing).toBeNull();
  });

  it('shows no standing where no rate card set the tiers', () => {
    const noCard: PlanFacts = { ...PLAN, rateCardSource: null };
    expect(byKey(characterGrid(SCENES, FACTS, noCard)).get('VESNA')?.standing).toBeNull();
  });
});

describe('when the costume numbering could not be read', () => {
  it('still draws every cue, with no colour and no costume count — unknown, not none', () => {
    const cards = byKey(characterGrid(SCENES, null, PLAN));
    const vesna = cards.get('VESNA');
    expect(vesna?.dots.map((d) => d.sceneId)).toEqual(['s1', 's3', 's5']);
    expect(vesna?.dots.every((d) => d.costumeKey === null && d.ordinal === null)).toBe(true);
    expect(vesna?.costumes).toBeNull();
  });
});

describe('the order of the cards', () => {
  const cards = characterGrid(SCENES, FACTS, PLAN).cards;
  it('defaults to most scenes first', () => {
    expect(sortCards(cards, 'scenes').map((c) => c.key)).toEqual(['VESNA', 'DRAGUTIN MILOSAVLJEVIC', 'SERGEI']);
  });
  it('can follow the script, by first cue', () => {
    expect(sortCards(cards, 'first').map((c) => c.key)).toEqual(['VESNA', 'DRAGUTIN MILOSAVLJEVIC', 'SERGEI']);
    const reordered = [...SCENES.slice(1), ...SCENES.slice(0, 1)].map((s, index) => ({ ...s, index }));
    expect(sortCards(characterGrid(reordered, FACTS, PLAN).cards, 'first')[0]?.key).toBe('DRAGUTIN MILOSAVLJEVIC');
  });
  it('can be by name', () => {
    expect(sortCards(cards, 'name').map((c) => c.key)).toEqual(['DRAGUTIN MILOSAVLJEVIC', 'SERGEI', 'VESNA']);
  });
});

describe('the dots shrink as the script grows', () => {
  it('never grows with more scenes', () => {
    const sizes = [5, 20, 21, 40, 41, 80, 81, 117, 400].map(dotSize);
    for (let i = 1; i < sizes.length; i += 1) expect(sizes[i]).toBeLessThanOrEqual(sizes[i - 1] ?? 0);
    expect(dotSize(117)).toBeGreaterThan(0);
  });
});

describe('places, for the character script', () => {
  it('names a place by every segment its heading prints, once each, in order', () => {
    expect(placeOf(SCENES[0] as Scene)).toBe('HARBOUR › OFFICE');
    expect(placesOf(SCENES)).toEqual(['HARBOUR › OFFICE', 'QUAY', 'RADIO ROOM', 'HARBOUR › ROOF']);
    expect(placeOf({ locationParts: [], location: null })).toBeNull();
  });

  it('says what it counts and never that a place decides a costume', () => {
    const sentence = placesSentence(['HARBOUR › OFFICE', 'HARBOUR › ROOF'], 2, false, 1);
    expect(sentence).toContain('2 places');
    expect(sentence).toContain('HARBOUR › OFFICE · HARBOUR › ROOF');
    expect(sentence).toContain('1 scene where they are only heard left out');
    expect(sentence).toContain('our numbering');
    expect(sentence).not.toMatch(/decide/);
  });

  it('names six places and counts the rest', () => {
    const eight = Array.from({ length: 8 }, (_, i) => `PLACE ${i + 1}`);
    expect(placesSentence(eight, 1, false)).toContain('and 2 more');
  });

  it('says so when costumes are unread, none, or a voice needs none', () => {
    expect(placesSentence(['QUAY'], null, false)).toContain('could not be read');
    expect(placesSentence(['QUAY'], 0, false)).toContain('No costume is derived');
    expect(placesSentence([], 0, true)).toContain('no costume is planned');
  });
});

describe('the plan, cut down on the server', () => {
  it('keys each costume by the roster key and keeps only a known tier', () => {
    const view = {
      totals: { currency: 'INR' },
      rateCard: { source: 'seed' },
      costumes: [
        { costumeId: 'c1', character: "VESNA (CONT'D)", tier: 'principal', plannedMinor: 100, lines: [] },
        { costumeId: 'c2', character: 'SERGEI', tier: 'mystery', plannedMinor: null, lines: [] },
      ],
    } as unknown as PlanView;
    expect(planFactsFrom(view)).toEqual({
      currency: 'INR',
      rateCardSource: 'seed',
      costumes: [
        { costumeId: 'c1', who: 'VESNA', tier: 'principal', plannedMinor: 100 },
        { costumeId: 'c2', who: 'SERGEI', tier: null, plannedMinor: null },
      ],
    });
  });
});
