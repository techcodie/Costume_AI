/**
 * ONE PRICE MODEL, AND A TEST THAT FAILS IF A SECOND APPEARS.
 *
 * ── WHAT HAPPENED ──
 *
 * `estimateImageUsd` had no caller. The quote a user actually read was
 * re-implemented in `apps/web/components/GarmentImages.tsx`, so the exact cost
 * model — residual zero over fourteen observations — stopped one layer short of
 * the screen, and the figure people acted on came from a second copy.
 *
 * The two agreed on the day they were written. That is always true of two
 * copies, and it is why "they agree today" is not a defence: the failure is
 * drift, and drift is silent by construction.
 *
 * ── WHY A SOURCE SCAN AND NOT A COMPARISON ──
 *
 * Comparing the browser's numbers against the server's would prove they agree
 * at the moment of comparison, which is the property that was never in doubt.
 * The thing worth asserting is that there is nothing to compare — that the
 * browser holds no price arithmetic at all.
 *
 * So this reads the file. A scan is a blunt instrument and it is the right one
 * here: the failure mode is somebody adding a formula, and a formula is
 * visible in the text.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  estimateImageUsd, estimateProposalUsd, priceFor, quoteFor, IMAGE_PRICE,
} from '../src/images/estimate.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.resolve(HERE, '../../web');

/**
 * The numbers that must not appear outside `estimate.ts`.
 *
 * Each is a rate or a constant from the price table. A file containing one is
 * a file doing pricing arithmetic, whatever it calls the variable.
 */
const PRICE_LITERALS = [
  '0.000005', '0.00003', '0.0000298', '0.008034',
  '433.4', '5.6', '104.7', '22.4', '71.3',
];

/** Files that render a cost and therefore have the opportunity to compute one. */
const SUSPECTS = [
  'components/GarmentImages.tsx',
  'components/CostumeDetail.tsx',
  'components/BudgetPanel.tsx',
  'components/CostumeRecord.tsx',
  'lib/api.ts',
];

describe('the browser holds no price model', () => {
  it.each(SUSPECTS)('%s contains no price constant', async (relative) => {
    const source = await readFile(path.join(WEB, relative), 'utf8');
    const found = PRICE_LITERALS.filter((n) => source.includes(n));
    expect(
      found,
      `${relative} contains ${found.join(', ')} — a second price model. The server `
      + 'renders the quote as a string precisely so there is nothing here to '
      + 'compute, and therefore nothing to drift.',
    ).toEqual([]);
  });

  it('and no arithmetic on a token count either', async () => {
    /*
     * The subtler copy: not the constants, but the SHAPE — multiplying a token
     * count by a rate. A file doing that is pricing, whatever it names things.
     */
    const source = await readFile(path.join(WEB, 'components/GarmentImages.tsx'), 'utf8');
    for (const pattern of [/perGarment\s*\*/, /outputTokens\s*\*/, /inputUsdPerToken/, /toFixed\(4\)/]) {
      expect(
        pattern.test(source),
        `GarmentImages.tsx matches ${pattern} — it is computing a price again`,
      ).toBe(false);
    }
  });
});

describe('the one model, exercised through the function the product calls', () => {
  it('quoteFor is what the route serves, and it is a band', () => {
    /*
     * The previous test file exercised `estimateImageUsd`, which the product
     * did not call. This one exercises `quoteFor`, which the routes do.
     */
    const q = quoteFor({
      scope: 'costume', garmentCount: 16, hasAttributeBlock: true, proposing: 0, rendersFromSwatch: false,
    });
    expect(q).toMatch(/^~\$0\.\d{4}–\$0\.\d{4}/);
  });

  it('marks a thinly-measured quote, and does not mark a solid one', () => {
    // The block rests on one observation. A figure standing on one point must
    // not read like one standing on nine.
    expect(quoteFor({
      scope: 'costume', garmentCount: 16, hasAttributeBlock: true, proposing: 0, rendersFromSwatch: false,
    })).toContain('(est.)');
    expect(quoteFor({
      scope: 'costume', garmentCount: 16, hasAttributeBlock: false, proposing: 0, rendersFromSwatch: false,
    })).not.toContain('(est.)');
  });

  it('includes the proposal, which is BELOW the displayed precision', () => {
    /*
     * Generating a garment with no chosen attributes spends on two things, and
     * the figure covers both. But proposing for one garment is ~$0.000045
     * against an image's $0.0064, so at four decimal places the two quotes
     * render identically.
     *
     * Asserted on the NUMBERS rather than the strings, because a first version
     * compared the strings and failed — which is how this was found. The
     * display is correct and the difference is genuinely negligible; a screen
     * that wants to say a proposal happens says it in words.
     */
    const image = estimateImageUsd({
      scope: 'garment', garmentCount: 1, hasAttributeBlock: true, rendersFromSwatch: false,
    });
    expect(estimateProposalUsd(1)).toBeGreaterThan(0);
    expect(
      estimateProposalUsd(1) / image.usd,
      'the proposal is no longer negligible — the quote should show it',
    ).toBeLessThan(0.01);
    /*
     * ── ASSERTED ON THE NUMBERS, NOT ON THE STRINGS ──
     *
     * This compared the two rendered strings and required them to be equal.
     * That held at the old token base and stopped holding when the scale
     * clause moved it — not because the proposal became significant, but
     * because the total landed on the other side of a rounding boundary. A
     * string comparison was asserting where the boundary happens to fall.
     *
     * The real claim is that the proposal is below the displayed precision, so
     * that is what is checked: under half of the last displayed digit.
     */
    const withProposal = estimateProposalUsd(1);
    expect(
      withProposal,
      'the proposal is no longer below four decimal places — the quote should show it',
    ).toBeLessThan(0.00005);
  });

  it('rests on the same arithmetic as the exact price function', () => {
    // `quoteFor` formats `estimateImageUsd`, which prices through `priceFor`.
    // One chain, asserted, so the string cannot come from somewhere else.
    const e = estimateImageUsd({ scope: 'garment', garmentCount: 1, hasAttributeBlock: false, rendersFromSwatch: false });
    expect(e.usd).toBeCloseTo(priceFor(e.assumedInputTokens), 6);
    expect(priceFor(0)).toBeCloseTo(
      IMAGE_PRICE.outputTokens * IMAGE_PRICE.outputUsdPerToken, 9,
    );
  });
});
