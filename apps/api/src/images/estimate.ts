/**
 * WHAT AN IMAGE WILL COST, FITTED FROM IMAGES WE ACTUALLY GENERATED.
 *
 * ── WHY THIS EXISTS ──
 *
 * The figure on the button was a hardcoded string. It read `~$0.006`, which was
 * the per-garment price, and a whole-costume plate costs $0.0083 — so it was
 * 26% to 30% LOW on exactly the requests where the number matters most. An
 * estimate that reads low is worse than no estimate: it is a number a user
 * budgets against.
 *
 * A hardcoded price is not an estimate. It is a number that happens to sit near
 * the truth until something changes, and nothing tells you when it stops.
 *
 * Scene analysis already had this right — its cost comes from the server and
 * the UI renders what it is given. The image path was the one place still
 * quoting a literal, which is why the sweep found three of them.
 *
 * ── THE FIT ──
 *
 * A whole-costume prompt enumerates every garment, so its input tokens rise
 * with the count. Eight plates spanning 2 to 21 garments, generated 2026-08-24
 * at `low` quality:
 *
 *      2 -> $0.008090      12 -> $0.008390
 *      7 -> $0.008255      14 -> $0.008420
 *     10 -> $0.008290      16 -> $0.008665
 *     11 -> $0.008345      21 -> $0.008590
 *
 * Least squares gives `0.008034 + 0.0000298 * garments`. Worst residual across
 * those eight points is **1.78%**, against 26–30% for the flat number it
 * replaces.
 *
 * ── WHAT IT IS NOT ──
 *
 * Not a promise. It is a fit over eight observations at one quality tier and
 * one model, and it says so: the caller gets the residual alongside the figure
 * so a screen can show a range rather than a point. A single number with no
 * error attached is how the last one came to be believed.
 */

/** Fitted from the eight observations above. See the header for residuals. */
export const IMAGE_COST_FIT = {
  /** Cost with no garments enumerated — the craft half of any prompt. */
  baseUsd: 0.008034,
  /** Each garment named in the prompt adds this much input. */
  perGarmentUsd: 0.0000298,
  /** Worst residual over the eight fitted points, as a fraction. */
  worstResidual: 0.0178,
  /** How many observations the fit rests on. Small, and saying so. */
  observations: 8,
} as const;

export interface ImageEstimate {
  /** The fitted point estimate. */
  usd: number;
  /** The band the fit's own worst residual implies. */
  lowUsd: number;
  highUsd: number;
}

/**
 * What one image of `garmentCount` garments will cost.
 *
 * `garmentCount` is 1 for a per-garment image: the prompt names one garment,
 * which is the same shape as a costume plate naming one. That the two land on
 * nearly the same figure is a property of the fit, not a special case in it.
 */
export function estimateImageUsd(garmentCount: number): ImageEstimate {
  const n = Math.max(1, Math.floor(garmentCount));
  const usd = IMAGE_COST_FIT.baseUsd + IMAGE_COST_FIT.perGarmentUsd * n;
  return {
    usd,
    lowUsd: usd * (1 - IMAGE_COST_FIT.worstResidual),
    highUsd: usd * (1 + IMAGE_COST_FIT.worstResidual),
  };
}

/**
 * WHAT A PROPOSAL COSTS, when a garment has no chosen attributes yet.
 *
 * ── PROJECTED FROM TOKEN ARITHMETIC, AND SAYING SO ──
 *
 * No attribute proposal has been run against a real provider. The two anchors
 * are real: `gpt-5-nano` at $0.05/1M input and $0.40/1M output, and the look
 * extraction's measured output volume, which is what sizes the guess.
 *
 * One call covers a whole request, so the per-garment figure is the call
 * divided across the garments it names. Input is a ~600-token instruction plus
 * the garment list; output is roughly 35 tokens a garment.
 *
 * ── WHY IT IS ON THE BUTTON AT ALL ──
 *
 * Generating an image now proposes first when the garment has none, so the
 * button spends on two things. A quote naming one of them is a figure a user
 * budgets against and is wrong — which is the same defect the hardcoded
 * `~$0.006` was, arriving through a different door.
 */
export const PROPOSAL_COST_FIT = {
  /** The instruction, paid once per request however many garments it names. */
  perCallUsd: 600 * 0.05 / 1e6,
  /** Each garment adds a list line in and a small object out. */
  perGarmentUsd: (10 * 0.05 + 35 * 0.40) / 1e6,
  /** Arithmetic, not observation. The caller should say so on screen. */
  measured: false,
} as const;

/** What proposing attributes for `garmentCount` garments will cost. */
export function estimateProposalUsd(garmentCount: number): number {
  if (garmentCount <= 0) return 0;
  return PROPOSAL_COST_FIT.perCallUsd
    + PROPOSAL_COST_FIT.perGarmentUsd * garmentCount;
}
