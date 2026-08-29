/**
 * WHERE A COSTUME IS WORN, AND HOW FIRM THAT COUNT IS.
 *
 * Pure arithmetic over a breakdown, so it is tested as arithmetic. No database
 * and no provider — the same reason `summarise` is tested this way: a figure
 * whose value is that a reader can check it has to be checkable here first.
 */
import { describe, expect, it } from 'vitest';

import { premisesByCostume } from '../src/budget/premises.js';
import type { Costume } from '../src/budget/costumes.js';
import type { BreakdownScene } from '../src/breakdown/types.js';
import type { SceneDto } from '../src/scene-dto.js';

type S = BreakdownScene<SceneDto>;

function scene(id: string, premises: string): S {
  return {
    id, slug: `INT. ${premises} - DAY`, body: 'action',
    locationParts: [premises], intExt: 'INT', timeOfDay: 'DAY',
    eighths: 8, eighthsSource: 'measured', omitted: false,
    characters: [{ cue: 'VESNA', speaking: true }],
    origin: 'parsed', isMerged: false, approvedAt: null,
  } as unknown as S;
}

function costume(id: string, sceneRowIds: string[]): Costume {
  return {
    id, character: 'VESNA', sceneRowIds, garments: [],
    startedBy: 'costume.continuity.v1', source: 'derived',
  } as unknown as Costume;
}

describe('premises per costume', () => {
  it('counts DISTINCT premises, not scenes', () => {
    const scenes = [
      scene('s1', 'WAR ROOM'), scene('s2', 'WAR ROOM'), scene('s3', 'PIER'),
    ];
    const got = premisesByCostume([costume('c1', ['s1', 's2', 's3'])], scenes);
    const entry = got.get('c1');
    expect(entry?.names).toEqual(['WAR ROOM', 'PIER']);
    expect(
      entry?.names.length,
      'three scenes in two places is two, or the column is a scene count',
    ).toBe(2);
  });

  it('keeps first-appearance order, so the list reads down the script', () => {
    const scenes = [scene('s1', 'PIER'), scene('s2', 'WAR ROOM'), scene('s3', 'PIER')];
    expect(premisesByCostume([costume('c1', ['s1', 's2', 's3'])], scenes).get('c1')?.names)
      .toEqual(['PIER', 'WAR ROOM']);
  });

  it('reports a FLOOR when suspected aliases fall inside the span', () => {
    /*
     * The summary shows its premises figure as a range for exactly this
     * reason. This is the screen where somebody decides whether a span is
     * wrong, so it is the worst place to overstate how scattered it is.
     */
    const scenes = [
      scene('s1', "JACK'S TRUCK"), scene('s2', "JACK'S TRUCK EARLY"), scene('s3', 'PIER'),
    ];
    const entry = premisesByCostume([costume('c1', ['s1', 's2', 's3'])], scenes).get('c1');
    expect(entry?.names.length, 'three distinct names are printed').toBe(3);
    expect(
      entry?.couldCollapseTo,
      'two of them may be one place, so the floor is two',
    ).toBe(2);
  });

  it('collapses a CHAIN to one place, not to two merges', () => {
    // A~B and B~C is one place, and counting groups would say two merges.
    const scenes = [
      scene('s1', "WADE'S TRAILER"),
      scene('s2', "WADE'S TRAILER HOME"),
      scene('s3', "WADE'S TRAILER HOME EARLY"),
    ];
    const entry = premisesByCostume([costume('c1', ['s1', 's2', 's3'])], scenes).get('c1');
    expect(entry?.names.length).toBe(3);
    expect(entry?.couldCollapseTo).toBe(1);
  });

  it('leaves an undisputed count flat — no permanent range', () => {
    const scenes = [scene('s1', 'WAR ROOM'), scene('s2', 'PIER')];
    const entry = premisesByCostume([costume('c1', ['s1', 's2'])], scenes).get('c1');
    expect(
      entry?.couldCollapseTo,
      'a range that is always shown teaches a reader to ignore it',
    ).toBe(entry?.names.length);
  });

  it('judges rarity against the SCRIPT, not against the span', () => {
    /*
     * Alias grouping is computed once for the whole script. Rarity is "how
     * many premises in this script share this token" — recomputing it inside a
     * two-scene span asks a different question and would get a different
     * answer for the same two names.
     */
    const scenes = [
      scene('s1', "JACK'S TRUCK"), scene('s2', "JACK'S TRUCK EARLY"),
      scene('s3', 'PIER'), scene('s4', 'WAR ROOM'), scene('s5', 'HARBOUR'),
    ];
    const short = premisesByCostume([costume('c1', ['s1', 's2'])], scenes).get('c1');
    const long = premisesByCostume(
      [costume('c2', ['s1', 's2', 's3', 's4', 's5'])], scenes,
    ).get('c2');
    expect(short?.couldCollapseTo).toBe(1);
    expect(long?.names.length).toBe(5);
    expect(long?.couldCollapseTo, 'the same pair collapses the same way').toBe(4);
  });

  it('a scene with no location contributes nothing rather than an empty name', () => {
    const nameless = { ...scene('s2', 'X'), locationParts: [] } as unknown as S;
    const scenes = [scene('s1', 'WAR ROOM'), nameless];
    const entry = premisesByCostume([costume('c1', ['s1', 's2'])], scenes).get('c1');
    expect(entry?.names).toEqual(['WAR ROOM']);
  });
});
