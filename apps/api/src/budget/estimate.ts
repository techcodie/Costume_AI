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
  garmentCount: number;
  /** Per-line so a reader can check the total rather than trust it. */
  lines: { label: string; garments: number; rate: number; amount: number }[];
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
  /** How many costumes the total actually covers. */
  costumesCosted: number;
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
    | 'look_failed';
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
  const byTier: Record<Garment['complexity'], number> = {
    simple: 0, standard: 0, complex: 0, specialist: 0,
  };
  let made = 0;
  let rented = 0;
  for (const g of costume.garments) {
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

  const subtotal = lines.reduce((sum, l) => sum + l.amount, 0);
  // Integer arithmetic throughout: basis points, then floor. A budget that
  // disagrees with the sum of its own lines by a rounding cent is a budget
  // somebody spends an afternoon reconciling.
  const buffer = Math.floor((subtotal * rates.bufferBps) / 10000);
  return {
    costumeId: costume.id,
    character: costume.character,
    sceneCount: costume.sceneKeys.length,
    garmentCount: costume.garments.length,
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
    if (c.garments.length > 0) return true;
    notCosted.push({
      costumeId: c.id,
      character: c.character,
      sceneCount: c.sceneKeys.length,
      reason: 'not_described',
      detail: null,
    });
    return false;
  });

  const costed = costable.map((c) => costCostume(c, rates));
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
  for (const [i, costume] of costable.entries()) {
    const estimate = costed[i];
    if (estimate === undefined || costume.sceneKeys.length === 0) continue;
    const share = Math.floor(estimate.total / costume.sceneKeys.length);
    const remainder = estimate.total - share * costume.sceneKeys.length;
    for (const [j, key] of costume.sceneKeys.entries()) {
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
    perScene: [...perScene].map(([sceneKey, amount]) => ({
      sceneKey, kind: 'allocation' as const, amount,
    })),
  };
}
