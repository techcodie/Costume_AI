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

export interface RateCard {
  version: number;
  currency: string;
  /** Minor units (paise, cents). Integers — a budget in floats loses lines. */
  design: Record<Garment['complexity'], number>;
  fabricPerGarment: number;
  tailoringPerGarment: number;
  rentalPerGarment: number;
  bufferBps: number;
  totalBudget: number | null;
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
  sceneCount: number;
  /** COMMITTED garments only. The contingent ones are counted separately. */
  garmentCount: number;
  /** Per-line so a reader can check the total rather than trust it. */
  lines: { label: string; garments: number; rate: number; amount: number }[];
  subtotal: number;
  buffer: number;
  total: number;
  /**
   * Garments the model made conditional, costed but NOT in `total`.
   *
   * A separate figure rather than a discount on the main one: the production
   * may buy these and may not, and averaging that uncertainty into a single
   * number is how an estimate stops being checkable.
   */
  contingent: { garments: number; subtotal: number; buffer: number; total: number };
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
  /** How many costumes the total actually covers. */
  costumesCosted: number;
  /**
   * GARMENTS THE SCRIPT LEAVES UNSPECIFIED. Show the COUNT, never the money.
   *
   * Two ways in: the model made the garment conditional (`if worn for scenes
   * outside`), or the draws did not agree on it. Either way it is not something
   * a production has been told to buy, so `total` must not contain it.
   *
   * ── WHY `total` HERE MUST NOT REACH A SCREEN ──
   *
   * It was shown, as "+ ₹17.2L if also needed", and then measured: on the real
   * script it ran 3.1x the committed core — 352 garments against 105. Five
   * draws of ONE outfit union to the set of everything the model might say, not
   * to a plausible addition, which is the per-scene garment union failure one
   * layer along.
   *
   * A figure of that size beside a total invites a producer to add them, and
   * the sum is not a quantity. The COUNT is true under every reading and is
   * what the panel renders. The money stays computed because dropping it would
   * lose the ability to answer "how much would that be" if the itemisation ever
   * becomes reliable enough to ask — but it is not an answer today.
   */
  contingent: { garments: number; subtotal: number; buffer: number; total: number };
  /**
   * WHAT THE SAME QUESTION COST ON EACH OF THE N DRAWS.
   *
   * A RANGE OF THE MODEL'S ANSWERS — not a range of what the wardrobe might
   * cost. Those are different claims and a producer will read the second into
   * the first unless the screen says otherwise, so every surface showing this
   * must say what it is a range OF.
   *
   * Null when the looks predate multi-draw runs. Not a zero-width range: one
   * draw is not a measurement of spread, and rendering `₹8.2L–₹8.2L` would
   * claim a stability nobody measured.
   */
  drawRange: { draws: number; low: number; high: number } | null;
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
    | 'all_contingent';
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
 * Cost one costume.
 *
 * Design fee is per GARMENT at its own tier. Fabric and tailoring apply only
 * when the garment must be made; rental only when it is hired. `either` is
 * costed as RENTAL, and that is a stated assumption rather than a neutral
 * one — it is the cheaper branch, so a total built from `either` garments is a
 * floor. The alternative, costing `either` as `make`, would inflate every
 * ordinary shirt into a build.
 */
function costCostume(costume: Costume, rates: RateCard): CostumeEstimate {
  /*
   * CONTINGENT GARMENTS ARE COSTED WITH THE SAME ARITHMETIC AND KEPT APART.
   *
   * `jacket or outer layer (if worn for scenes outside)` is not something a
   * production buys. Putting it in the committed total is the same error as
   * costing an undescribed costume at zero, pointed the other way: one turns an
   * unknown into a free thing, this turns an unknown into a purchase.
   *
   * They are not dropped, because they are not nothing — 11 of 215 entries on
   * the real script, ~₹51,300 before buffer. A director needs to see what the
   * bill becomes if they all turn out to be real.
   */
  const committed = costume.garments.filter((g) => g.contingent !== true);
  const contingent = costume.garments.filter((g) => g.contingent === true);
  const lines = costLines(committed, rates);
  const contingentLines = costLines(contingent, rates);
  const contingentSubtotal = contingentLines.reduce((sum, l) => sum + l.amount, 0);
  const contingentBuffer = Math.floor((contingentSubtotal * rates.bufferBps) / 10000);

  const subtotal = lines.reduce((sum, l) => sum + l.amount, 0);
  // Integer arithmetic throughout: basis points, then floor. A budget that
  // disagrees with the sum of its own lines by a rounding cent is a budget
  // somebody spends an afternoon reconciling.
  const buffer = Math.floor((subtotal * rates.bufferBps) / 10000);
  return {
    costumeId: costume.id,
    character: costume.character,
    sceneCount: costume.sceneKeys.length,
    garmentCount: committed.length,
    lines,
    subtotal,
    buffer,
    total: subtotal + buffer,
    contingent: {
      garments: contingent.length,
      subtotal: contingentSubtotal,
      buffer: contingentBuffer,
      total: contingentSubtotal + contingentBuffer,
    },
  };
}

/** The lines for one set of garments. Same rates, whatever the set is. */
function costLines(
  garments: readonly Garment[], rates: RateCard,
): CostumeEstimate['lines'] {
  const byTier: Record<Garment['complexity'], number> = {
    simple: 0, standard: 0, complex: 0, specialist: 0,
  };
  let made = 0;
  let rented = 0;
  for (const g of garments) {
    byTier[g.complexity] = (byTier[g.complexity] ?? 0) + 1;
    if (g.sourcing === 'make') made += 1;
    else rented += 1;
  }

  const lines: CostumeEstimate['lines'] = [];
  for (const tier of ['simple', 'standard', 'complex', 'specialist'] as const) {
    const n = byTier[tier];
    if (n === 0) continue;
    lines.push({
      label: `design (${tier})`, garments: n, rate: rates.design[tier],
      amount: n * rates.design[tier],
    });
  }
  if (made > 0) {
    lines.push({ label: 'fabric', garments: made, rate: rates.fabricPerGarment, amount: made * rates.fabricPerGarment });
    lines.push({ label: 'tailoring', garments: made, rate: rates.tailoringPerGarment, amount: made * rates.tailoringPerGarment });
  }
  if (rented > 0) {
    lines.push({ label: 'rental', garments: rented, rate: rates.rentalPerGarment, amount: rented * rates.rentalPerGarment });
  }

  return lines;
}

export function estimateBudget(
  costumes: readonly Costume[],
  rates: RateCard | null,
  /** Costumes the caller already knows cannot be costed — a refused look. */
  knownNotCosted: readonly NotCosted[] = [],
  /**
   * Each draw's raw garment list per costume, for the range.
   *
   * Costed HERE from stored garments rather than stored as a computed range:
   * the rate card changes, and a frozen range would quietly become yesterday's
   * rates presented as today's — the same staleness this whole model avoids by
   * holding garments instead of money.
   */
  drawGarments: readonly (readonly (readonly Garment[])[])[] = [],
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
   * A COSTUME WITH NO GARMENTS CANNOT BE COSTED. It is not worth zero.
   *
   * Filtered here rather than at the call site so no caller can forget: every
   * path into this function gets the same treatment, and a costume that leaves
   * the total is named in `notCosted` with its reason.
   */
  const notCosted: NotCosted[] = [...knownNotCosted];
  const costable = costumes.filter((c) => {
    const committed = c.garments.filter((g) => g.contingent !== true).length;
    if (committed > 0) return true;
    /*
     * A COSTUME WHOSE EVERY GARMENT IS CONDITIONAL IS THE SAME HOLE AGAIN.
     *
     * Separating contingent garments out of the committed subtotal opened it:
     * such a costume still HAS garments, so it passed the old test, and then
     * costed to zero and sat in the total contributing nothing — which reads as
     * free. It is not undescribed either; the model described it entirely in
     * conditionals, and that is its own finding.
     */
    notCosted.push({
      costumeId: c.id,
      character: c.character,
      sceneCount: c.sceneKeys.length,
      reason: c.garments.length === 0 ? 'not_described' : 'all_contingent',
      detail: c.garments.length === 0 ? null
        : `every one of the ${c.garments.length} garments listed is conditional `
          + '("if worn", "optional") — nothing here is committed',
    });
    return false;
  });

  const costed = costable.map((c) => costCostume(c, rates));
  const subtotal = costed.reduce((sum, c) => sum + c.subtotal, 0);
  const buffer = costed.reduce((sum, c) => sum + c.buffer, 0);
  const total = subtotal + buffer;
  /*
   * Contingent garments on costumes that ARE costed. A costume made entirely of
   * conditionals left above as `all_contingent`, so this is the addition to a
   * bill somebody is otherwise committed to — which is the number a director
   * asked "what if these all turn out to be real" wants.
   */
  const contingentSubtotal = costed.reduce((sum, c) => sum + c.contingent.subtotal, 0);
  const contingentBuffer = costed.reduce((sum, c) => sum + c.contingent.buffer, 0);

  /*
   * ALLOCATION, not price. A costume worn in 30 scenes contributes a THIRTIETH
   * of itself to each. Any remainder from the integer division stays with the
   * first scene rather than vanishing, so the allocations sum to the total
   * exactly — a per-scene column that does not add up to the header is the
   * first thing a producer notices and the last thing they forgive.
   */
  const perScene = new Map<string, number>();
  for (const [i, costume] of costable.entries()) {
    const estimate = costed[i];
    if (estimate === undefined || costume.sceneKeys.length === 0) continue;
    const share = Math.floor(estimate.total / costume.sceneKeys.length);
    const remainder = estimate.total - share * costume.sceneKeys.length;
    for (const [j, key] of costume.sceneKeys.entries()) {
      perScene.set(key, (perScene.get(key) ?? 0) + share + (j === 0 ? remainder : 0));
    }
  }

  /*
   * THE RANGE, from costing each draw whole.
   *
   * Draw i of every costume, summed, is what this script would have cost if
   * that draw had been the only one — which is exactly the counterfactual a
   * producer is asking about when they run it twice and get two answers.
   */
  const drawCount = Math.max(0, ...drawGarments.map((d) => d.length));
  const drawTotals: number[] = [];
  for (let i = 0; i < drawCount; i += 1) {
    let sum = 0;
    for (const perCostume of drawGarments) {
      const garments = perCostume[i];
      if (garments === undefined) continue;
      const lines = costLines(garments.filter((g) => g.contingent !== true), rates);
      const sub = lines.reduce((n, l) => n + l.amount, 0);
      sum += sub + Math.floor((sub * rates.bufferBps) / 10000);
    }
    drawTotals.push(sum);
  }

  return {
    kind: 'estimate',
    status: 'ok',
    drawRange: drawTotals.length < 2 ? null : {
      draws: drawTotals.length,
      low: Math.min(...drawTotals),
      high: Math.max(...drawTotals),
    },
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
    contingent: {
      garments: costed.reduce((n, c) => n + c.contingent.garments, 0),
      subtotal: contingentSubtotal,
      buffer: contingentBuffer,
      total: contingentSubtotal + contingentBuffer,
    },
    perScene: [...perScene].map(([sceneKey, amount]) => ({
      sceneKey, kind: 'allocation' as const, amount,
    })),
  };
}
