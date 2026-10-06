/**
 * ══ THE REFUSALS, COMPILED ══
 *
 * A test that the two kinds of money cannot meet. It runs under `pnpm
 * typecheck` (`tsc --noEmit` over every `.ts` in this app), and it is written
 * so that it fails in BOTH directions:
 *
 *   - if `addWardrobe` ever accepts an `ApiUsd`, the line below stops being an
 *     error and TypeScript reports "Unused '@ts-expect-error' directive" —
 *     the guard going quiet is itself a compile failure;
 *   - if the brands collapse into `number`, the same.
 *
 * Nothing here runs. It is imported by nobody and emits nothing; it exists so
 * that the separation `money.ts` promises is checked by the compiler on every
 * gate rather than asserted in a comment.
 */
import {
  addApiUsd, addWardrobe, apiUsd, formatApiUsd, formatWardrobe, subtractWardrobe,
  sumWardrobe, wardrobeMinor, type ApiUsd, type WardrobeMinor,
} from './money';

const rupees: WardrobeMinor = wardrobeMinor(6_72_750_00);
const dollars: ApiUsd = apiUsd(0.4408);

/* ── these must NOT compile ─────────────────────────────────────────────── */

// @ts-expect-error — wardrobe money plus API spend is not a sum anybody can name.
addWardrobe(rupees, dollars);

// @ts-expect-error — nor the other way round.
addApiUsd(dollars, rupees);

// @ts-expect-error — a difference across ledgers is not a variance.
subtractWardrobe(rupees, dollars);

// @ts-expect-error — a list of dollars is not a wardrobe total.
sumWardrobe([dollars]);

// @ts-expect-error — a bare number is not money of either kind; brand it at the edge.
addWardrobe(rupees, 100);

// @ts-expect-error — a rupee figure cannot be printed as dollars.
formatApiUsd(rupees);

// @ts-expect-error — nor dollars as rupees.
formatWardrobe(dollars, 'INR');

/* ── and these must ────────────────────────────────────────────────────── */

export const stillWardrobe: WardrobeMinor = addWardrobe(rupees, wardrobeMinor(1));
export const stillDollars: ApiUsd = addApiUsd(dollars, apiUsd(0.0001));
