/**
 * WHAT A CONDITION STATE COSTS.
 *
 * ── THE MODEL THIS SITS ON, WHICH IS NOT THE ONE THE SPEC FIRST DESCRIBED ──
 *
 * A costume is costed by its character's TIER, in one line. Garments are
 * counted and never costed — `costCostume` says so directly. So condition
 * state cannot be "garments × rate"; there is no per-garment rate on a rate
 * card and inventing one would be a figure nobody entered.
 *
 * What a costume's rate has always meant is ONE COMPLETE COSTUME: every
 * garment, one state each. That is why the default costs nothing new — a
 * wardrobe where nobody has added a state is exactly the wardrobe that is
 * already priced.
 *
 * An ADDITIONAL state-multiple is an additional physical item, and earns a
 * line.
 */
import type { RateCard } from './estimate.js';
import type { CostumeTier } from './tiers.js';

/**
 * ── UNVERIFIED ASSUMPTION. THE QUESTION FOR A COSTUME DESIGNER ──
 *
 *   "When a hero coat needs a blood double and a stunt copy, do those get
 *    costed at the same rate as the hero garment, or lower — and does that
 *    differ between a principal and a background player?"
 *
 * Until somebody in the industry answers that, an extra state costs THE SAME
 * as the garment it is a state of. Same-rate is the conservative error: a
 * producer who budgets high and spends low is fine, and the reverse is not.
 *
 * This is the one number to change when an answer arrives. It is a multiplier
 * on a garment's share of the costume rate, so `1` means "a blood double costs
 * what the coat costs".
 *
 * DO NOT tune this to make a total look right. It is a claim about how a
 * production buys things, and the only thing that should move it is somebody
 * who buys them saying so.
 */
export const EXTRA_STATE_RATE_MULTIPLIER = 1;

/**
 * A garment's share of the costume rate.
 *
 * The only per-garment figure this production has actually entered, derived
 * rather than invented: a costume of N garments priced at R implies each
 * garment carries R/N of it. Integer arithmetic throughout, like every other
 * figure here — a budget that disagrees with the sum of its own lines by a
 * rounding cent is a budget somebody spends an afternoon reconciling.
 *
 * Returns 0 when a costume has no garments, because a share of nothing is
 * nothing and dividing would be worse.
 */
export function garmentShareOf(costumeRate: number, garmentCount: number): number {
  if (garmentCount <= 0) return 0;
  return Math.floor(costumeRate / garmentCount);
}

/** One state of one garment, as stored. */
export interface GarmentState {
  aggregationKey: string;
  stateName: string;
  multiples: number;
  note: string | null;
}

export interface StateCostLine {
  label: string;
  units: number;
  rate: number;
  amount: number;
}

export interface StateCost {
  lines: StateCostLine[];
  /** What the extra states add. Zero when nobody has added one. */
  amount: number;
  /**
   * STATES THAT COULD NOT BE PRICED, counted rather than costed at zero.
   *
   * A costume with no described garments has no garment share to divide, so an
   * extra state on it has no price. Emitting a `rate: 0` line would put "two
   * coats to buy, £0" on a budget — which is `estimate.ts`'s own rule
   * violated: UNKNOWN IS NEVER ZERO, and an undescribed costume is not a free
   * costume.
   *
   * Counted and surfaced, because the state is real and the price is not
   * knowable — the caller decides what to say, and a number is not it.
   */
  unpriceable: number;
  /**
   * PHYSICAL ITEMS, which is not the garment count.
   *
   * Reported separately and NEVER added to it. "4 garments, 7 physical items"
   * is two facts; one number standing for both is the 267/644 defect, which
   * arrived in a header last time.
   */
  physicalItems: number;
}

/**
 * What a costume's condition states add to its price.
 *
 * ── EVERY GARMENT HAS AN IMPLICIT DEFAULT STATE ──
 *
 * `clean` is not stored. A garment with no rows here is one garment in one
 * state, which is what the costume rate already covers — so it adds nothing,
 * and the total for a wardrobe nobody has touched is byte-identical to what it
 * was before this existed.
 *
 * A stored state is therefore an EXTRA state, and its multiples are extra
 * items. A state with 2 multiples is 2 additional garments to buy.
 */
export function costStates(input: {
  states: readonly GarmentState[];
  tier: CostumeTier;
  rates: RateCard;
  /**
   * THE SAME COUNT THE ROW DISPLAYS.
   *
   * This took `costume.garments.length` — every entry — while the row reported
   * `described`, which excludes contingent ones. So with ZERO states,
   * `physicalItems - garmentCount` came out as the unspecified count rather
   * than 0: a 12-entry costume with 3 contingent showed 9 garments and 12
   * physical items, having added no states at all.
   *
   * That is the 267/644 defect inside the field built to prevent it, and the
   * live wardrobe carries ~275 unspecified garments, so it was not
   * hypothetical. The two counts must be the same count.
   */
  garmentCount: number;
  /** For the line labels, so a reader sees which garment each state belongs to. */
  labelFor?: (aggregationKey: string) => string;
}): StateCost {
  const costumeRate = input.rates.costume[input.tier];
  const share = garmentShareOf(costumeRate, input.garmentCount);
  const rate = Math.floor(share * EXTRA_STATE_RATE_MULTIPLIER);

  const lines: StateCostLine[] = [];
  let amount = 0;
  let extraItems = 0;
  let unpriceable = 0;
  for (const state of input.states) {
    const units = Math.max(1, Math.floor(state.multiples));
    extraItems += units;
    /*
     * NO SHARE MEANS NO PRICE, NOT A PRICE OF ZERO. A costume whose garments
     * were never described has nothing to divide, and a `rate: 0` line reads
     * as a computed figure meaning "free". Counted instead, so the caller can
     * say the state exists and cannot be priced.
     */
    if (rate <= 0) {
      unpriceable += 1;
      continue;
    }
    const lineAmount = units * rate;
    lines.push({
      label: `${input.labelFor?.(state.aggregationKey) ?? state.aggregationKey}, ${state.stateName}`,
      units,
      rate,
      amount: lineAmount,
    });
    amount += lineAmount;
  }

  return {
    lines,
    amount,
    unpriceable,
    /*
     * One item per garment for the implicit default state, plus every extra.
     * A costume of 12 garments with one blood double is 13 physical items.
     *
     * `garmentCount` is the SAME count the row displays, so with no states
     * this equals it exactly and the difference is always the extra items.
     */
    physicalItems: input.garmentCount + extraItems,
  };
}
