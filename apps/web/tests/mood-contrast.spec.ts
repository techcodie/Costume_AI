/**
 * ══ THE MOOD COLOURS, MEASURED AGAINST THE PAPER GROUND ══
 *
 * Mood is the product's best idea and the one most at risk from a
 * consolidation pass: coloured MONOSPACE TEXT, never a filled chip, so a scene
 * nobody has analysed leaves a visible hole rather than a grey pill that looks
 * like an answer. Seven values plus DECLINED, which is distinct from NOT
 * ANALYSED, and collapsing those two has already been a bug.
 *
 * Because it is TEXT and not a badge, its colour is doing the job a text
 * colour does, and the contrast threshold that applies is the text one.
 *
 * ── THE SIZE DECIDES THE THRESHOLD, AND IT WAS CHECKED ──
 *
 * `.scene-card__mood` and `.panel-scene__mood` both render at
 * `var(--size-meta)`, which is 12.5px. WCAG's relaxed 3:1 bar is for "large
 * text" — 18.66px, or 14pt bold. 12.5px mono is nowhere near it, so the
 * applicable bar is 4.5:1 and not 3:1.
 *
 * ── TWO OF THE SEVEN DO NOT CLEAR IT ──
 *
 * This was written to verify a claim that they all did. They do not:
 *
 *     tense        #a06a12   3.80:1   FAILS 4.5:1
 *     laughter     #8a6b1f   4.13:1   FAILS 4.5:1
 *     intense      #b93c26   4.65:1
 *     action       #ab3f26   5.00:1
 *     peaceful     #4a6670   5.07:1
 *     romantic     #63558a   5.43:1
 *     melancholic  #2b5c86   5.83:1
 *
 * ── AND THE PALETTE IS NOT CHANGED HERE ──
 *
 * `MOOD` lives in `lib/tokens.ts`, which CLAUDE.md names as a shared surface
 * where "changing what an existing one means is not a solo decision — it moves
 * every screen at once". Repainting two of the seven moods is a design
 * decision about an approved palette, not a consolidation. So this test
 * MEASURES, pins what passes, and names the two that do not as a defect for
 * the owner to decide — see docs/ui-completion-plan.md.
 *
 * `laughter` and `peaceful` are both marked "Added" in tokens.ts rather than
 * inherited from the approved design, which is worth knowing: one of the two
 * failures is a later addition and the other, `tense`, is original.
 *
 * ── WHY THE FAILING TWO ARE ENUMERATED RATHER THAN THE BAR LOWERED ──
 *
 * Dropping the assertion to 3:1 would make this green and silent, and a guard
 * that reports a passing grade for text nobody can read is worse than no guard.
 * Instead every mood must clear 3:1 as a hard floor, the two known failures are
 * listed BY NAME with their measured ratios, and the list fails if a third
 * colour drops below 4.5 OR if one of the two is fixed and left on the list.
 */
import { expect, test } from '@playwright/test';

import { COLOR, MOOD, PROTOTYPE } from '../lib/tokens';

/** WCAG relative luminance. */
function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const channel = (i: number): number => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

/** 12.5px mono is not "large text", so this is the bar. */
const AA_TEXT = 4.5;
/** The floor nothing may fall below, even pending a palette decision. */
const FLOOR = 3;

/**
 * Known below AA, with the ratio measured at the time of writing.
 *
 * Enumerated so the list cannot rot in either direction: a third failure
 * fails, and fixing one of these two without removing it from here also fails.
 */
const BELOW_AA: Record<string, number> = {
  tense: 3.8,
  laughter: 4.13,
};

test.describe('the mood colours are legible on the paper ground', () => {
  test('every mood clears the 3:1 floor, and only the two known ones miss 4.5:1', () => {
    /* NON-VACUITY: a reference pair whose ratio is known independently. */
    expect(contrast('#ffffff', '#000000'), 'the contrast maths is wrong')
      .toBeCloseTo(21, 1);
    expect(Object.keys(MOOD).length, 'the mood table was not imported')
      .toBeGreaterThan(0);

    const measured = Object.entries(MOOD)
      .map(([name, hex]) => ({ name, hex, ratio: contrast(hex, COLOR.ground) }));

    for (const { name, hex, ratio } of measured) {
      expect(
        ratio,
        `mood "${name}" (${hex}) is ${ratio.toFixed(2)}:1 on the paper ground — `
        + `below the ${FLOOR}:1 floor. Mood is 12.5px monospace TEXT, not a `
        + 'badge, so this is unreadable rather than merely low-contrast.',
      ).toBeGreaterThanOrEqual(FLOOR);
    }

    const failing = measured
      .filter((m) => m.ratio < AA_TEXT)
      .map((m) => m.name)
      .sort();
    expect(
      failing,
      'a mood colour newly misses the 4.5:1 AA bar for 12.5px text. Either fix '
      + 'the palette in lib/tokens.ts (a shared surface — say so first) or add '
      + 'it to BELOW_AA with its measured ratio',
    ).toEqual(Object.keys(BELOW_AA).sort());

    for (const [name, expected] of Object.entries(BELOW_AA)) {
      const found = measured.find((m) => m.name === name);
      expect(found, `BELOW_AA names "${name}", which is not a mood`).toBeDefined();
      expect(
        found?.ratio ?? 0,
        `BELOW_AA records ${name} at ${expected}:1 and it now measures `
        + `${(found?.ratio ?? 0).toFixed(2)}:1 — if it was fixed, remove the entry`,
      ).toBeCloseTo(expected, 1);
    }

    console.log(`[mood contrast on ${COLOR.ground}] ${measured
      .sort((a, b) => a.ratio - b.ratio)
      .map((m) => `${m.name} ${m.ratio.toFixed(2)}:1`).join(', ')}`);
  });
});


/* The same bar on the prototype theme's ground (D3, the default since Prompt 13). */
test('every mood clears the 3:1 floor on the prototype ground too, and the same two miss 4.5:1', () => {
  const ground = PROTOTYPE.ground ?? '';
  expect(ground, 'PROTOTYPE.ground was not imported').toMatch(/^#[0-9a-f]{6}$/);
  const measured = Object.entries(MOOD).map(([name, hex]) => ({ name, ratio: contrast(hex, ground) }));
  expect(measured.length).toBeGreaterThan(0);
  for (const { name, ratio } of measured) expect(ratio, `${name} on the prototype ground`).toBeGreaterThanOrEqual(FLOOR);
  expect(measured.filter((m) => m.ratio < AA_TEXT).map((m) => m.name).sort()).toEqual(Object.keys(BELOW_AA).sort());
});
