/**
 * Shoot time: eighths times a rate the production sets.
 *
 * Pure arithmetic over a parse, so the tests are pure too. What they pin is not
 * the multiplication — it is the four places where a number must NOT appear.
 */
import { describe, expect, it } from 'vitest';

import { shootTimeFor } from '../src/budget/shoot-time.js';
import type { BreakdownScene } from '../src/breakdown/types.js';
import type { SceneDto } from '../src/scene-dto.js';

type Scene = BreakdownScene<SceneDto>;

/** Only the fields shoot-time reads. Cast once, here, rather than per test. */
const scene = (over: Partial<Scene> & { id: string }): Scene => ({
  id: over.id,
  slug: over.slug ?? 'INT. WAR ROOM - NIGHT',
  eighths: over.eighths === undefined ? 8 : over.eighths,
  eighthsSource: over.eighthsSource ?? 'measured',
  locationParts: over.locationParts ?? ['WAR ROOM'],
  omitted: over.omitted ?? false,
} as Scene);

const noTags = new Map<string, { category: string }[]>();

describe('shoot time', () => {
  it('is eighths divided by the pace, in days', () => {
    // 32 eighths per day is four pages a day. A full page is half a day.
    const report = shootTimeFor({
      scenes: [scene({ id: 'a', eighths: 8 }), scene({ id: 'b', eighths: 16 })],
      eighthsPerDay: 32,
      tagsByScene: noTags,
    });
    expect(report.pagesPerDay).toBe(4);
    expect(report.scenes[0]?.days).toBe(0.25);
    expect(report.scenes[1]?.days).toBe(0.5);
    expect(report.totals.days).toBe(0.75);
  });

  /**
   * THE RULE THIS FEATURE EXISTS UNDER. A pace is the number a crew gets
   * planned around, so a guessed one is worse than none.
   */
  it('with NO rate set, says CANNOT ESTIMATE and produces no number anywhere', () => {
    const report = shootTimeFor({
      scenes: [scene({ id: 'a' }), scene({ id: 'b' })],
      eighthsPerDay: null,
      tagsByScene: noTags,
    });
    expect(report.cannotEstimate).toMatch(/No shooting pace has been set/);
    expect(report.totals.days).toBeNull();
    expect(report.totals.flaggedDays).toBeNull();
    // Null on every scene, and NOT 0 — zero days is a claim that it shoots
    // instantly.
    expect(report.scenes.every((s) => s.days === null)).toBe(true);
    expect(report.scenes.every((s) => (s.reason ?? '').includes('guessed pace'))).toBe(true);
    expect(report.byPremises.every((p) => p.days === null)).toBe(true);
  });

  /**
   * An ADDED scene is not in the document, so it has no eighths and cannot have
   * a duration. Counting it as 0 would shorten the schedule by exactly the
   * scenes somebody cared enough about to add by hand.
   */
  it('an added scene gets NO estimate, not zero', () => {
    const report = shootTimeFor({
      scenes: [scene({ id: 'a', eighths: 8 }), scene({ id: 'b', eighths: null })],
      eighthsPerDay: 32,
      tagsByScene: noTags,
    });
    const added = report.scenes.find((s) => s.key === 'b');
    expect(added?.days).toBeNull();
    expect(added?.reason).toMatch(/Not zero/);
    expect(report.totals.unestimated).toBe(1);
    // And it is absent from the total rather than adding nothing to it.
    expect(report.totals.days).toBe(0.25);
  });

  /**
   * §9/§10. A song is one line of script and minutes of screen time, so an
   * eighths-derived estimate is wrong in a KNOWN direction on exactly the
   * scenes a schedule treats separately.
   */
  it('a scene tagged Music is flagged, and its days are totalled SEPARATELY', () => {
    const report = shootTimeFor({
      scenes: [scene({ id: 'a', eighths: 8 }), scene({ id: 'song', eighths: 8 })],
      eighthsPerDay: 32,
      tagsByScene: new Map([['song', [{ category: 'music' }]]]),
    });
    const song = report.scenes.find((s) => s.key === 'song');
    expect(song?.unreliable).toBe(true);
    // The DIRECTION of the error, named. "Unreliable" alone tells a scheduler
    // nothing about which way to move.
    expect(song?.reason).toMatch(/too LOW/);
    expect(song?.days).toBe(0.25);

    // Flagged and unflagged are not summed together.
    expect(report.totals.days).toBe(0.25);
    expect(report.totals.flaggedDays).toBe(0.25);
    expect(report.totals.flagged).toBe(1);
  });

  it('a tag in another category does not flag anything', () => {
    const report = shootTimeFor({
      scenes: [scene({ id: 'a', eighths: 8 })],
      eighthsPerDay: 32,
      tagsByScene: new Map([['a', [{ category: 'stunts' }]]]),
    });
    expect(report.scenes[0]?.unreliable).toBe(false);
    expect(report.totals.flagged).toBe(0);
  });

  it('OMITTED slots are not scenes and take no time', () => {
    const report = shootTimeFor({
      scenes: [scene({ id: 'a', eighths: 8 }), scene({ id: 'gone', eighths: 8, omitted: true })],
      eighthsPerDay: 32,
      tagsByScene: noTags,
    });
    expect(report.scenes).toHaveLength(1);
    expect(report.totals.days).toBe(0.25);
  });

  /**
   * THE DURATION IS OURS; THE LOCATION IS NOT.
   *
   * "15 minutes in London" pairs a duration with a place. A slugline names a
   * SET — `INT. FLAT` — and which real location that is shot at is a production
   * decision recorded nowhere in the screenplay.
   */
  it('aggregates by premises and leaves the shooting location UNSET', () => {
    const report = shootTimeFor({
      scenes: [
        scene({ id: 'a', eighths: 8, locationParts: ['WAR ROOM'] }),
        scene({ id: 'b', eighths: 24, locationParts: ['WAR ROOM', 'THE MAP TABLE'] }),
        scene({ id: 'c', eighths: 8, locationParts: ['THE STREET'] }),
      ],
      eighthsPerDay: 32,
      tagsByScene: noTags,
    });

    // Sub-areas fold into their premises: one place is secured, not two.
    const warRoom = report.byPremises.find((p) => p.premises === 'WAR ROOM');
    expect(warRoom?.scenes).toBe(2);
    expect(warRoom?.days).toBe(1);
    // The leading article is normalised exactly as the summary does it, so two
    // pages cannot disagree about how many places a script has.
    expect(report.byPremises.map((p) => p.premises)).toContain('STREET');

    for (const place of report.byPremises) {
      expect(place.shootingLocation).toBeNull();
      expect(place.shootingLocationReason).toMatch(/production decision/);
    }
    // Longest first: a schedule is read by where the days are.
    expect(report.byPremises[0]?.premises).toBe('WAR ROOM');
  });

  it('reports the pace in the unit it was entered in', () => {
    // Somebody typed 3.5 pages a day; 28 eighths is what was stored.
    const report = shootTimeFor({ scenes: [], eighthsPerDay: 28, tagsByScene: noTags });
    expect(report.pagesPerDay).toBe(3.5);
    expect(report.eighthsPerDay).toBe(28);
  });
});
