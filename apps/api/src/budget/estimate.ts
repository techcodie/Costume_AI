/**
 * The arithmetic. Every figure here is a multiplication somebody can point at.
 *
 * ── WHAT THIS IS NOT ──
 *
 * It is not spend. Nothing in this system knows what anyone actually paid: no
 * invoice, no purchase order, no receipt has ever entered it. Every number
 * below is an ESTIMATE and says so in the data — `kind: 'estimate'` on the
 * envelope, not a caption the UI can drop. "Spent so far" is a label we cannot
 * honestly print, so there is nothing here that could produce one.
 *
 * ── WITH NO RATE CARD, EVERYTHING IS `cannot_estimate` ──
 *
 * Not zero, and not somebody else's defaults. A default rate card would
 * produce entirely plausible figures for a production that never gave us a
 * single number — the most expensive kind of wrong, because it looks right.
 * Same rule as an unknown model's cost being UNKNOWN rather than free.
 */
import type { Costume, Garment } from './costumes.js';
import { costStates, type GarmentState } from './states.js';
import { COSTUME_TIERS, type CostumeTier } from './tiers.js';

export interface RateCard {
  version: number;
  currency: string;
  /**
   * Cost of ONE COSTUME at each tier, in minor units. Integers — a budget in
   * floats loses lines.
   *
   * Per costume, not per garment. The itemisation covers about half an outfit
   * and costing from it underestimated by that much on every run; the tier is
   * derived from the parser's cast structure instead. See tiers.ts.
   */
  costume: Record<CostumeTier, number>;
  /**
   * How many characters this production counts as principals. Entered, because
   * the distribution of scenes per character has no natural break below the
   * lead and any boundary there would be a number somebody chose.
   */
  principalCount: number;
  bufferBps: number;
  totalBudget: number | null;
  /**
   * Shooting pace in EIGHTHS per day. NULL means nobody has set one, which
   * renders as CANNOT ESTIMATE — never a default and never zero, because zero
   * pages a day is a division rather than a slow shoot. See shoot-time.ts.
   */
  shootEighthsPerDay: number | null;
  /**
   * `seed` = example figures, not the production's. Carried into the estimate
   * so a panel cannot show money without saying whose numbers made it.
   */
  source: 'user' | 'seed';
}

/** One costume's cost, with the arithmetic left visible. */
export interface CostumeEstimate {
  costumeId: string;
  character: string;
  /** Derived from the parser's cast structure. Never from the model. */
  tier: CostumeTier;
  sceneCount: number;
  /** DESCRIPTION, not a cost input. How many garments the draws agreed on. */
  garmentCount: number;
  /** How many the script left unspecified. A count, never money. */
  unspecifiedGarments: number;
  /**
   * PHYSICAL ITEMS — one per garment plus every extra state-multiple.
   *
   * A SEPARATE FIGURE from `garmentCount`, and never added to it. A costume of
   * 12 garments with one blood double is 12 garments and 13 physical items;
   * reporting 25 would be the 267/644 defect arriving in a header.
   */
  physicalItems: number;
  /** How many EXTRA condition states this costume's garments carry. */
  stateCount: number;
  /**
   * States that exist but have no price, because the costume has no described
   * garments to take a share of. Counted, never rendered as zero — an
   * undescribed costume is not a free costume.
   */
  unpriceableStates: number;
  /** Per-line so a reader can check the total rather than trust it. */
  lines: { label: string; units: number; rate: number; amount: number }[];
  subtotal: number;
  buffer: number;
  total: number;
}

export interface BudgetEstimate {
  /** NEVER 'spend'. This system has no idea what anyone paid. */
  kind: 'estimate';
  status: 'ok';
  currency: string;
  /** The rate card version these figures were computed against. */
  rateCardVersion: number;
  /** Whose figures produced this. `seed` must be visible wherever money is. */
  rateCardSource: 'user' | 'seed';
  costumes: CostumeEstimate[];
  subtotal: number;
  buffer: number;
  total: number;
  totalBudget: number | null;
  /** Null when no total budget is set — not zero, and not "under". */
  remaining: number | null;
  /**
   * A scene's share of the costumes worn in it. An ALLOCATION, and the field
   * name says so: presenting it as the price of that scene's wardrobe would
   * be the per-scene multiplication this whole model exists to avoid.
   */
  perScene: { sceneKey: string; kind: 'allocation'; amount: number }[];
  /**
   * Costumes NOT in the total, with the reason for each.
   *
   * Part of the answer, not a footnote: a total that quietly covers fewer
   * costumes than the production has reads as complete and is not. Every
   * surface showing `total` must also show `notCosted.length`.
   */
  notCosted: NotCosted[];
  /** How many costumes the total actually covers. Now: all of them. */
  costumesCosted: number;
  /** Money in the subtotal that reached no scene allocation. Normally 0. */
  unallocated: number;
  /**
   * Garments the script left unspecified, across every costume. A COUNT.
   *
   * There is no money attached and there is none to attach: the itemisation
   * prices nothing. It is here because "the script leaves 275 garments
   * undetermined" is a real and useful thing to tell a costume director.
   */
  unspecifiedGarments: number;
  /** Where the money is, by tier. The whole of the total, decomposed once. */
  byTier: { tier: CostumeTier; costumes: number; total: number }[];
}

/**
 * A costume that is NOT COSTED, and why.
 *
 * ── AN UNDESCRIBED COSTUME IS NOT A FREE COSTUME ──
 *
 * A costume with no garments used to be costed at zero: no lines, subtotal 0,
 * and it sat in the total contributing nothing. That reads as "this costume is
 * free" when the truth is "nobody has described it yet" — and it is the same
 * error as an unknown model costing zero, an unset rate card defaulting, or an
 * estimate presented as a measurement. UNKNOWN IS NEVER ZERO.
 *
 * It has a specific way of biting. Splitting a costume creates sub-spans with
 * no look; both cost zero; the total does not move; and the screen says the
 * split was free when what actually happened is that two costumes stopped
 * being described.
 */
export interface NotCosted {
  costumeId: string;
  character: string;
  sceneCount: number;
  reason:
    /** No look has been asked for. The common case, and the most actionable. */
    | 'not_described'
    /** A look came back and the validator refused it as implausible. */
    | 'look_invalid'
    /** The provider failed on this one. */
    | 'look_failed'
    /**
     * Every garment the model listed is conditional, so nothing is committed.
     *
     * Distinct from `not_described` on purpose: the script was read and an
     * answer came back. What came back is a list of maybes, which is a
     * different problem needing a different fix.
     */
    | 'all_contingent'
    /**
     * The script offers a CHOICE this costume still contains, and nobody has
     * made it.
     *
     * "Ankle boots or flats" is ONE slot with two candidates. Splitting it into
     * two garments would double-count the wardrobe by exactly the tier rate —
     * the phantom-character failure with a price attached — and silently
     * picking one is a choice made invisibly, which is the thing this codebase
     * refuses everywhere else.
     *
     * So it is not costed until a person chooses. CANNOT ESTIMATE, with the
     * remedy named, is the honest answer and it is a worse-looking total.
     */
    | 'choice_not_made';
  /**
   * WHAT WAS WRONG, in the words of whatever refused it.
   *
   * A count of refusals is not a reason, and "refused" on its own reads as a
   * defect in the SCRIPT. Every refusal seen so far is a defect in OUR output —
   * a model told to give one garment per entry returning `shirt over t-shirt` —
   * and a director shown it as theirs will search a screenplay for a problem
   * that is not in it.
   *
   * Null where there is genuinely nothing to say: `not_described` means nobody
   * has asked yet, which the reason already states. Null on a refusal means the
   * refusal predates the column that records reasons — stated as that, never
   * back-filled with the current validator's opinion of an old answer.
   */
  detail: string | null;
}

/** @deprecated Kept as an alias while callers migrate. */
export type Excluded = NotCosted;

export interface CannotEstimate {
  kind: 'estimate';
  status: 'cannot_estimate';
  reason: 'no_rate_card';
  detail: string;
  /** What WOULD be costed, so the UI can say how much is waiting on rates. */
  costumes: number;
  garments: number;
}

export type BudgetResult = BudgetEstimate | CannotEstimate;

/**
 * Cost one costume: ONE COSTUME AT ITS TIER, and that is the whole sum.
 *
 * The line is kept in the same shape the panel already renders — label, count,
 * rate, amount — so the arithmetic stays reachable. It is a shorter chain than
 * the garment breakdown it replaces, and that is the point: every term in it
 * came from the parser or from the production, and none from a model.
 */
function costCostume(
  costume: Costume, tier: CostumeTier, rates: RateCard,
  /**
   * EXTRA CONDITION STATES for this costume's garments.
   *
   * Empty by default and empty for every costume nobody has touched, which is
   * why adding this moved no existing figure: a garment with no stored state
   * is one garment in one state, which is exactly what the costume rate has
   * always covered.
   */
  states: readonly GarmentState[] = [],
): CostumeEstimate {
  const rate = rates.costume[tier];
  const lines: CostumeEstimate['lines'] = [
    { label: `${tier} costume`, units: 1, rate, amount: rate },
  ];
  /*
   * A CONDITION STATE IS A DISTINCT PHYSICAL GARMENT — a blood double is a
   * second coat to buy. Its own lines, so a producer sees what the states cost
   * rather than a total that moved for no visible reason.
   */
  /*
   * DESCRIBED, not every entry — and the SAME number the row reports below.
   * Passing `garments.length` here while reporting `described` made
   * `physicalItems - garmentCount` equal the unspecified count instead of the
   * extra state-multiples, with no states involved at all.
   */
  const described = costume.garments.filter((g) => g.contingent !== true).length;
  const stateCost = costStates({
    states, tier, rates, garmentCount: described,
  });
  lines.push(...stateCost.lines);
  const subtotal = rate + stateCost.amount;
  // Integer arithmetic throughout: basis points, then floor. A budget that
  // disagrees with the sum of its own lines by a rounding cent is a budget
  // somebody spends an afternoon reconciling.
  const buffer = Math.floor((subtotal * rates.bufferBps) / 10000);

  /*
   * THE GARMENTS ARE COUNTED, NOT COSTED.
   *
   * They stay on the row because a designer reads them and because the support
   * counts are real information about what the script specifies. They no longer
   * contribute to any figure — which is exactly the separation this redesign
   * exists to make, and the reason the counts can be shown without the numbers
   * moving when the model changes its mind.
   */
  return {
    costumeId: costume.id,
    character: costume.character,
    tier,
    sceneCount: costume.sceneRowIds.length,
    garmentCount: described,
    unspecifiedGarments: costume.garments.length - described,
    /*
     * PHYSICAL ITEMS, A SEPARATE FIGURE. Never added to `garmentCount` — "4
     * garments, 7 physical items" is two facts, and one number standing for
     * both is the 267/644 defect arriving in a header again.
     */
    physicalItems: stateCost.physicalItems,
    stateCount: states.length,
    /** States that exist and cannot be priced. Never costed at zero. */
    unpriceableStates: stateCost.unpriceable,
    lines,
    subtotal,
    buffer,
    total: subtotal + buffer,
  };
}

export function estimateBudget(
  costumes: readonly Costume[],
  rates: RateCard | null,
  /** Costumes the caller already knows cannot be costed — a refused look. */
  knownNotCosted: readonly NotCosted[] = [],
  /**
   * A costume's tier, from the parser's cast structure. See tiers.ts.
   *
   * Passed in rather than computed here because it needs the whole breakdown —
   * who speaks in which scene — and this function is deliberately given only
   * costumes and rates, so that everything it does is arithmetic somebody can
   * check by hand.
   */
  tierFor: (costume: Costume) => CostumeTier = () => 'incidental',
  /**
   * A costume's stored condition states.
   *
   * Defaults to NONE, so every existing caller — and every costume nobody has
   * added a state to — prices exactly as it did before this parameter existed.
   */
  statesFor: (costume: Costume) => readonly GarmentState[] = () => [],
): BudgetResult {
  if (rates === null) {
    return {
      kind: 'estimate',
      status: 'cannot_estimate',
      reason: 'no_rate_card',
      detail:
        'This production has entered no rates, so nothing can be costed. Every figure '
        + 'would otherwise be somebody else\'s numbers presented as this production\'s.',
      costumes: costumes.length,
      garments: costumes.reduce((n, c) => n + c.garments.length, 0),
    };
  }

  /*
   * EVERY COSTUME IS COSTED. THAT IS THE CHANGE.
   *
   * A costume used to leave the total when the model had not described it, or
   * had described it only in conditionals, because the garments WERE the price.
   * They are not any more: the price is the character's tier and the parser
   * always knows that. A costume the model has never seen still costs what a
   * costume of its tier costs.
   *
   * The whole family of "not costed" reasons therefore disappears from the
   * money, which is the point — it existed to stop an undescribed costume
   * reading as free, and nothing is undescribed for costing purposes now. The
   * DESCRIPTION can still be missing, and the panel still says so, but that is
   * a note to a designer rather than a hole in a total.
   */
  const notCosted: NotCosted[] = [...knownNotCosted];
  const costed = costumes.map((c) => costCostume(c, tierFor(c), rates, statesFor(c)));
  const subtotal = costed.reduce((sum, c) => sum + c.subtotal, 0);
  const buffer = costed.reduce((sum, c) => sum + c.buffer, 0);
  const total = subtotal + buffer;

  /*
   * ALLOCATION, not price. A costume worn in 30 scenes contributes a THIRTIETH
   * of itself to each. Any remainder from the integer division stays with the
   * first scene rather than vanishing, so the allocations sum to the total
   * exactly — a per-scene column that does not add up to the header is the
   * first thing a producer notices and the last thing they forgive.
   */
  const perScene = new Map<string, number>();
  /*
   * A DROPPED COSTUME BREAKS THE PROMISE MADE DIRECTLY ABOVE.
   *
   * The comment above says the allocations sum to the total exactly, and this
   * `continue` is what makes that false: a costume with no scenes to allocate
   * to keeps its money out of every per-scene figure, so the column silently
   * stops adding up to the header — which the comment itself calls the first
   * thing a producer notices.
   *
   * The unallocated total is returned rather than logged. A figure a reader
   * can subtract is the only version of this they can act on.
   */
  let unallocated = 0;
  for (const [i, costume] of costumes.entries()) {
    const estimate = costed[i];
    if (estimate === undefined || costume.sceneRowIds.length === 0) {
      unallocated += estimate?.total ?? 0;
      continue;
    }
    const share = Math.floor(estimate.total / costume.sceneRowIds.length);
    const remainder = estimate.total - share * costume.sceneRowIds.length;
    for (const [j, key] of costume.sceneRowIds.entries()) {
      perScene.set(key, (perScene.get(key) ?? 0) + share + (j === 0 ? remainder : 0));
    }
  }

  return {
    kind: 'estimate',
    status: 'ok',
    currency: rates.currency,
    rateCardVersion: rates.version,
    rateCardSource: rates.source,
    costumes: costed,
    subtotal,
    buffer,
    total,
    totalBudget: rates.totalBudget,
    remaining: rates.totalBudget === null ? null : rates.totalBudget - total,
    notCosted,
    costumesCosted: costed.length,
    unspecifiedGarments: costed.reduce((n, c) => n + c.unspecifiedGarments, 0),
    byTier: COSTUME_TIERS.map((tier) => ({
      tier,
      costumes: costed.filter((c) => c.tier === tier).length,
      total: costed.filter((c) => c.tier === tier).reduce((n, c) => n + c.total, 0),
    })),
    perScene: [...perScene].map(([sceneKey, amount]) => ({
      sceneKey, kind: 'allocation' as const, amount,
    })),
    /**
     * Money in the total that reached no scene. Normally 0.
     *
     * Stated rather than absorbed: `sum(perScene) + unallocated === subtotal`
     * is the identity, and without this field a reader adding the column up
     * would find it short with nothing to explain the difference.
     */
    unallocated,
  };
}
