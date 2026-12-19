/**
 * THE STORYBOARD says what the video will say, in the order it will say it,
 * because it is built from the same filmed steps as the video. These tests
 * hold it to that for every tour in both shapes.
 */
import { describe, expect, it } from 'vitest';

import { storyboard } from '../../../scripts/promo/storyboard';
import { FORMAT_IDS, stepsFor } from '../../../scripts/promo/tour';
import { TOURS } from '../../../scripts/promo/tours/index';

const lines = (board: string, label: string): string[] =>
  board.split('\n').filter((l) => l.startsWith(`  ${label.padEnd(7)}`)).map((l) => l.slice(9));

describe('the storyboard', () => {
  it('shows every caption the video will show, in the same order, and nothing else as speech', () => {
    expect(TOURS.length).toBeGreaterThan(0);
    for (const tour of TOURS) {
      for (const format of FORMAT_IDS.filter((f) => tour.formats.includes(f))) {
        const filmed = stepsFor(tour.steps, format).flatMap((s) => (s.kind === 'caption' ? [s.text] : []));
        expect(filmed.length, `${tour.id} ${format}`).toBeGreaterThan(0);
        expect(lines(storyboard(tour, format), 'SAYS'), `${tour.id} ${format}`).toEqual(filmed);
      }
    }
  });

  it('opens on the tour\'s card and closes on its end card', () => {
    for (const tour of TOURS) {
      const board = storyboard(tour, 'landscape').split('\n');
      const firstStep = board.findIndex((l) => /^ {2}[A-Za-z]/.test(l));
      expect(board[firstStep]?.startsWith('  CARD'), tour.id).toBe(true);
      expect(board.at(-2), tour.id).toBe(`  END    ${tour.endCard.title}`);
      expect(board.at(-1)?.trim(), tour.id).toBe(tour.endCard.tagline);
    }
  });

  it('keeps a step that is only for one shape out of the other', () => {
    const tour = TOURS.find((t) => t.steps.some((s) => s.only === 'reel'));
    expect(tour, 'a tour with a reel-only step').toBeDefined();
    if (tour === undefined) return;
    const reel = storyboard(tour, 'reel').split('\n').length;
    const wide = storyboard(tour, 'landscape').split('\n').length;
    expect(reel).toBeGreaterThan(wide);
  });

  it('says what the recorder will refuse over, in the recorder\'s own words', () => {
    for (const tour of TOURS) {
      const board = storyboard(tour, 'landscape');
      for (const r of tour.requires) expect(board).toContain(`If it refuses to start: ${r.why}`);
    }
  });
});
