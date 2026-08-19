/**
 * THE SUMMARY IS ARITHMETIC, SO IT IS TESTED AS ARITHMETIC.
 *
 * No database and no provider. `summarise` takes scenes and returns figures,
 * which is the whole reason the counting was kept out of the service: a page
 * whose value is that every line is checkable has to be checkable here first.
 */
import { describe, expect, it } from 'vitest';

import { summarise } from '../src/summary/summary.js';
import { suspectedAliases, tokens } from '../src/summary/aliases.js';
import type { BreakdownScene } from '../src/breakdown/types.js';
import type { SceneDto } from '../src/scene-dto.js';

type S = BreakdownScene<SceneDto>;

function scene(over: Partial<{
  id: string; slug: string; intExt: string | null; locationParts: string[];
  timeOfDay: string | null; eighths: number | null; eighthsSource: string | null;
  omitted: boolean; cues: string[]; printedPageStart: string | null;
  origin: string; isMerged: boolean; approvedAt: string | null;
}>): S {
  return {
    id: over.id ?? 's1',
    slug: over.slug ?? 'INT. WAR ROOM - NIGHT',
    body: 'action',
    intExt: over.intExt === undefined ? 'INT' : over.intExt,
    locationParts: over.locationParts ?? ['WAR ROOM'],
    timeOfDay: over.timeOfDay === undefined ? 'NIGHT' : over.timeOfDay,
    eighths: over.eighths === undefined ? 8 : over.eighths,
    eighthsSource: over.eighthsSource === undefined ? 'measured' : over.eighthsSource,
    omitted: over.omitted ?? false,
    printedPageStart: over.printedPageStart ?? null,
    characters: (over.cues ?? ['VESNA']).map((cue) => ({ cue, speaking: true })),
    origin: over.origin ?? 'parsed',
    isMerged: over.isMerged ?? false,
    approvedAt: over.approvedAt ?? null,
  } as unknown as S;
}

const base = {
  scriptId: 'x', filename: 'f.pdf', pageCount: 10,
  operations: 0, conflicts: 0, currentParserVersion: '0.4.0',
  taggedMusicScenes: 0,
};

describe('the summary counts the current breakdown', () => {
  /*
   * AN OMITTED SLOT IS NOT A SCENE AND IS NOT NOTHING. `47 OMITTED` is a locked
   * number that survives a cut — folding it into either figure loses a fact a
   * shooting schedule depends on.
   */
  it('counts omitted slots apart from scenes', () => {
    const s = summarise({ ...base, scenes: [
      scene({ id: 'a' }), scene({ id: 'b' }), scene({ id: 'c', omitted: true }),
    ] });
    expect(s.scenes.total).toBe(2);
    expect(s.scenes.omitted).toBe(1);
  });

  it('an omitted slot contributes to no other figure either', () => {
    const s = summarise({ ...base, scenes: [
      scene({ id: 'a', eighths: 8 }),
      scene({ id: 'b', omitted: true, eighths: 8, cues: ['GHOST'] }),
    ] });
    expect(s.eighths.total).toBe(8);
    expect(s.cast.speaking).toBe(1);
  });

  it('says whether it describes a parse or an edited breakdown', () => {
    expect(summarise({ ...base, scenes: [scene({})] }).breakdown.source).toBe('parse');
    expect(summarise({ ...base, operations: 1, scenes: [scene({})] }).breakdown.source)
      .toBe('edited');
  });

  /*
   * THE SPLIT IS THE POINT. An estimate presented as a measurement is a day of
   * shooting nobody costed, so one number for eighths would hide the thing
   * worth knowing.
   */
  it('never reports one eighths number hiding measured and estimated', () => {
    const s = summarise({ ...base, scenes: [
      scene({ id: 'a', eighths: 8, eighthsSource: 'measured' }),
      scene({ id: 'b', eighths: 4, eighthsSource: 'estimated' }),
      scene({ id: 'c', eighths: 2, eighthsSource: 'unmeasurable' }),
      scene({ id: 'd', eighths: null, eighthsSource: null }),
    ] });
    expect(s.eighths).toEqual({
      total: 14, measured: 8, estimated: 4, unmeasurable: 2, unknown: 1,
    });
  });

  // UNKNOWN IS NEVER ZERO. A script is not zero eighths long.
  it('reports UNKNOWN eighths as null, not 0', () => {
    const s = summarise({ ...base, scenes: [scene({ eighths: null })] });
    expect(s.eighths.total).toBeNull();
  });

  it('reports an absent page count as null, not 0', () => {
    const s = summarise({ ...base, pageCount: null, scenes: [scene({})] });
    expect(s.pages.physical).toBeNull();
    expect(s.pages.printed).toBeNull();
  });

  /*
   * `none` IS A REAL ANSWER. 107 of 112 scenes on one real script state no time
   * of day, and folding that into `other` would make a spec script look like it
   * had 107 unusual times.
   */
  it('separates scenes that state no time of day from unusual ones', () => {
    const s = summarise({ ...base, scenes: [
      scene({ id: 'a', timeOfDay: 'DAY' }),
      scene({ id: 'b', timeOfDay: 'NIGHT' }),
      scene({ id: 'c', timeOfDay: 'MAGIC HOUR' }),
      scene({ id: 'd', timeOfDay: null }),
    ] });
    expect(s.timeOfDay).toEqual({ day: 1, night: 1, other: 1, none: 1 });
  });

  /* ── the two location numbers ─────────────────────────────────────────── */

  it('counts a place at two times of day ONCE', () => {
    const s = summarise({ ...base, scenes: [
      scene({ id: 'a', locationParts: ['WAR ROOM'], timeOfDay: 'DAY' }),
      scene({ id: 'b', locationParts: ['WAR ROOM'], timeOfDay: 'NIGHT' }),
    ] });
    expect(s.locations.premises).toBe(1);
    expect(s.locations.setups).toBe(1);
  });

  it('INT and EXT of one place is ONE location and TWO setups', () => {
    const s = summarise({ ...base, scenes: [
      scene({ id: 'a', intExt: 'INT', locationParts: ['TRAWLER'] }),
      scene({ id: 'b', intExt: 'EXT', locationParts: ['TRAWLER'] }),
    ] });
    expect(s.locations.premises).toBe(1);
    expect(s.locations.setups).toBe(2);
    expect(s.locations.bothIntAndExt).toBe(1);
  });

  /*
   * A SUB-AREA IS NOT A PREMISES. You secure the tavern, not the table. The
   * two scripts differ hugely here — 29 of 61 against 1 of 41 — which is why
   * it is a separate figure rather than folded either way.
   */
  it('sub-areas share a premises and are counted separately', () => {
    const s = summarise({ ...base, scenes: [
      scene({ id: 'a', locationParts: ['TAVERN'] }),
      scene({ id: 'b', locationParts: ['TAVERN', 'THE BAR'] }),
      scene({ id: 'c', locationParts: ['TAVERN', 'THE TABLE'] }),
    ] });
    expect(s.locations.premises).toBe(1);
    expect(s.locations.withSubArea).toBe(2);
  });

  it('collapses case, inner space and a leading THE', () => {
    const s = summarise({ ...base, scenes: [
      scene({ id: 'a', locationParts: ['THE  War Room'] }),
      scene({ id: 'b', locationParts: ['WAR ROOM'] }),
    ] });
    expect(s.locations.premises).toBe(1);
  });

  /* ── songs ────────────────────────────────────────────────────────────── */

  /*
   * NOT ZERO. Zero claims somebody looked and found none; no detection rule
   * exists and no script here contains a song. The reason ships with the field
   * so the page cannot render the number without it.
   */
  it('reports songs as UNKNOWN with a reason when nobody has tagged one', () => {
    const s = summarise({ ...base, scenes: [scene({})] });
    expect(s.songs.count).toBeNull();
    expect(s.songs.reason).toMatch(/tagged, not detected/i);
  });

  /*
   * ONCE A PERSON TAGS ONE it stops being UNKNOWN and becomes a fact with
   * somebody behind it. Nothing detected it; the provenance says so.
   */
  it('becomes a count once a person has tagged a scene', () => {
    const s = summarise({ ...base, taggedMusicScenes: 3, scenes: [scene({})] });
    expect(s.songs.count).toBe(3);
    expect(s.songs.reason).toMatch(/tagged by you/i);
  });

  /* ── the model is kept apart ──────────────────────────────────────────── */

  it('every count is outside the analysis field, which starts empty', () => {
    const s = summarise({ ...base, scenes: [scene({})] });
    expect(s.analysis.scenesAnalysed).toBe(0);
    expect(s.analysis.providers).toEqual([]);
    // The counts are populated regardless — nothing on this page waits on a model.
    expect(s.scenes.total).toBe(1);
    expect(s.cast.speaking).toBe(1);
  });
});

/**
 * SUSPECTED ALIASES ARE A PROMPT FOR A PERSON, NEVER A MERGE.
 *
 * Declining to merge makes the premises count an overcount. Leaving that
 * silent would be the worse half of the trade, so the suspicions surface with
 * the evidence that raised them.
 */
describe('suspected aliases suspect, and never merge', () => {
  it('flags a name that sits inside a longer one', () => {
    const found = suspectedAliases(['LOFT', 'LOFT BUILDING']);
    expect(found).toHaveLength(1);
    expect(found[0]?.premises).toEqual(['LOFT', 'LOFT BUILDING']);
    expect(found[0]?.sharedTokens).toEqual(['LOFT']);
  });

  // A writer switching between `X'S LOFT` and `LOFT` is the case this is for.
  it('sees through a possessive', () => {
    expect(tokens("VESNA'S LOFT")).toEqual(['VESNA', 'LOFT']);
    expect(suspectedAliases(['LOFT', "VESNA'S LOFT"])).toHaveLength(1);
  });

  it('does NOT flag two places that merely share a word order', () => {
    expect(suspectedAliases(['WAR ROOM', 'SITUATION ROOM'])).toHaveLength(0);
  });

  /*
   * THE FALSE POSITIVE, KEPT AND RANKED RATHER THAN FILTERED. `STREET` sits
   * inside `48TH STREET` and they are two different streets. A stop-list of
   * generic nouns would be a hand-written English lexicon, wrong in the next
   * language and silently dropping real aliases — so instead the shared token
   * is scored by how common it is IN THIS SCRIPT, and the pair sorts down.
   */
  it('ranks a shared common word below a shared rare one', () => {
    const found = suspectedAliases([
      'STREET', '48TH STREET', 'MAIN STREET', 'HIGH STREET',
      'TRAWLER', 'TRAWLER DECK',
    ]);
    expect(found[0]?.sharedTokens).toEqual(['TRAWLER']);
    expect(found[0]?.rarity).toBe(2);
    const streets = found.filter((f) => f.sharedTokens.includes('STREET'));
    expect(streets.every((f) => f.rarity > 2)).toBe(true);
  });

  it('is deterministic — the same premises give the same order', () => {
    const input = ['LOFT', 'LOFT BUILDING', 'TRAWLER', 'TRAWLER DECK'];
    expect(JSON.stringify(suspectedAliases(input)))
      .toBe(JSON.stringify(suspectedAliases([...input].reverse())));
  });
});
