/**
 * WHAT AN IMAGE WILL COST — from the price table, not from a regression.
 *
 * ── WHY THE PREVIOUS VERSION WENT STALE, SILENTLY ──
 *
 * It was `0.008034 + 0.0000298 * garments`, fitted over eight plates, worst
 * residual 1.78%. Then the attribute block was added to the prompt and a
 * sixteen-garment plate cost $0.01029 against a quote of $0.00851 — 21% low,
 * with nothing saying so.
 *
 * The fit was not wrong. It measured a system that then changed underneath it,
 * which is exactly what the hardcoded `~$0.006` literal it replaced had done.
 * Refitting alone would buy the same silence again the next time a template
 * moves, which is why the conditions are now recorded.
 *
 * ── WHAT THE COST ACTUALLY IS ──
 *
 * Garment count was never the driver; it was a PROXY for input tokens, and the
 * proxy held only while tokens-per-garment was constant. The block changed that
 * ratio and the proxy broke.
 *
 * Priced directly, over all fourteen images this database holds — nine plates
 * without a block, one with, three garment images without, one with:
 *
 *     cost = 196 * $0.00003  +  inputTokens * $0.000005
 *
 * RESIDUAL 0.00000000 ON EVERY ONE OF THE FOURTEEN. It is not a fit; it is the
 * price table. $5.00 per 1M input tokens, and a fixed 196 output tokens for a
 * 1024x1024 `low` image at $30 per 1M.
 *
 * ── SO THE UNCERTAINTY MOVED, IT DID NOT GO AWAY ──
 *
 * The price is exact. What is estimated is HOW MANY INPUT TOKENS the prompt
 * will have, and that is where the conditions matter — which is why they sit
 * on the model rather than being assumed by it.
 */

/** The published rates for the image model. Quoted, not measured. */
export const IMAGE_PRICE = {
  inputUsdPerToken: 0.000005,
  outputUsdPerToken: 0.00003,
  /** A 1024x1024 `low` image. Constant across all fourteen observations. */
  outputTokens: 196,
} as const;

/**
 * HOW MANY INPUT TOKENS A PROMPT WILL HAVE, and what that was measured against.
 *
 * `promptVersion` and the block figures are the CONDITIONS. A quote issued
 * under conditions this model has barely measured says so rather than quoting
 * confidently — which is the whole change. A refit carrying no conditions
 * would go stale again the next time a template moved, and again in silence.
 */
export const TOKEN_MODEL = {
  /**
   * Bump when a prompt template changes. A stale version invalidates below.
   *
   * `image-v3`: the garment template gained the scale sentence, which added 38
   * input tokens. The whole point of this field is that a template move
   * invalidates the fit — leaving it at v2 while changing the template is
   * exactly the silence it was added to break.
   */
  promptVersion: 'image-v3',
  plate: {
    /** tokens = base + perGarment * n. Nine observations, 2 to 21 garments. */
    base: 433.4,
    perGarment: 5.6,
    worstResidualTokens: 34,
    observations: 9,
  },
  garment: {
    /**
     * WAS 104.7 ON THREE OBSERVATIONS, AND THE TEMPLATE THEN GREW.
     *
     * The scale sentence ("occupies the full width of the frame") was added
     * after measuring that a small object filled 35% of its frame. Measured
     * before and after on the same two items, same run:
     *
     *     watch                113 -> 151     +38
     *     pearl stud earrings  115 -> 153     +38
     *
     * Exactly +38 both times, which is what a fixed sentence should add. An
     * earlier draft of this comment said +39, measured on wording the template
     * guard then REFUSED — `tight` and `thin` are vocabulary words. These are
     * the shipped sentence's numbers. Not
     * bumping this is the silent staleness this whole file exists to prevent —
     * the previous model went 21% low the last time a template moved and
     * nothing said so.
     */
    base: 142.7,
    observations: 2,
    /** The figure before the scale sentence, kept so the delta is checkable. */
    baseBeforeScaleClause: 104.7,
  },
  /**
   * WHAT THE ATTRIBUTE BLOCK ADDS — ONE OBSERVATION EACH, AND IT SAYS SO.
   *
   * A single point is not a measurement of a slope; it is a point. These are
   * used because quoting WITHOUT them was measurably 21% low, and a figure
   * that reads low is worse than one carrying a stated doubt. The doubt is
   * `observations: 1`, and every quote that relies on it is flagged.
   */
  block: {
    /** Per garment on a plate. From one 16-garment observation: 882 - 523. */
    platePerGarment: 22.4,
    /** A per-garment prompt's whole block. From one observation: 176 - 105. */
    garmentFlat: 71.3,
    observations: 1,
  },
  /**
   * WHAT ATTACHING A COLOUR SWATCH ADDS.
   *
   * The swatch path posts a 1024x1024 PNG to `/v1/images/edits`, and the image
   * is charged as INPUT TOKENS. That roughly doubles the price of a garment
   * image, so a quote that ignored it would be about half — the cost-estimate
   * defect again, in a new place.
   *
   * MEASURED BY ISOLATION, NOT BY SUBTRACTION. The totals on hand were 1077
   * for an edits call and 35 for a generations call, but those prompts differ,
   * so their difference is the image PLUS a prompt delta. One call with a
   * four-token prompt returned 1034 input tokens, which puts the image itself
   * at about 1030 — and 1030 + ~60 tokens of prompt reproduces the 1077
   * observed six times over, so the two agree.
   */
  swatch: {
    /** Input tokens a 1024x1024 flat swatch adds. One isolated observation. */
    imageTokens: 1030,
    observations: 1,
    /** Totals the isolated figure was checked against. */
    corroboratingTotals: 6,
  },
} as const;

export interface ImageEstimate {
  usd: number;
  lowUsd: number;
  highUsd: number;
  /**
   * True when this quote rests on a condition the token model has barely
   * measured. A screen should widen or qualify rather than state a figure.
   */
  thinlyMeasured: boolean;
  /** The input tokens assumed, so a reader can check the arithmetic. */
  assumedInputTokens: number;
}

/** Price a known input-token count. Exact — see the header. */
export function priceFor(inputTokens: number): number {
  return IMAGE_PRICE.outputTokens * IMAGE_PRICE.outputUsdPerToken
    + Math.max(0, inputTokens) * IMAGE_PRICE.inputUsdPerToken;
}

/**
 * What one image will cost.
 *
 * `hasAttributeBlock` is REQUIRED rather than defaulted. Defaulting it to
 * `false` would let a caller quote the no-block figure for a block-carrying
 * request without deciding to, which is the exact silence this rewrite ends.
 */
export function estimateImageUsd(input: {
  scope: 'garment' | 'costume';
  garmentCount: number;
  hasAttributeBlock: boolean;
  /**
   * REQUIRED, for the same reason `hasAttributeBlock` is. Defaulting it to
   * `false` would let a caller quote the word-path price for a swatch-path
   * request without deciding to — and the swatch path is nearly double, so
   * that silence would be a user quoted $0.006 and billed $0.011.
   */
  rendersFromSwatch: boolean;
}): ImageEstimate {
  const n = Math.max(1, Math.floor(input.garmentCount));
  let tokens = input.scope === 'costume'
    ? TOKEN_MODEL.plate.base + TOKEN_MODEL.plate.perGarment * n
    : TOKEN_MODEL.garment.base;
  if (input.hasAttributeBlock) {
    tokens += input.scope === 'costume'
      ? TOKEN_MODEL.block.platePerGarment * n
      : TOKEN_MODEL.block.garmentFlat;
  }
  if (input.rendersFromSwatch) tokens += TOKEN_MODEL.swatch.imageTokens;

  /*
   * ROUNDED BEFORE PRICING, because there is no fractional token. Pricing the
   * unrounded figure and reporting the rounded one made `usd` and
   * `assumedInputTokens` disagree by a fifteenth of a cent — small, and the
   * kind of small that makes a reader who checks the arithmetic distrust the
   * rest of it.
   */
  const whole = Math.round(tokens);

  /*
   * THE BAND COMES FROM THE TOKEN MODEL'S OWN RESIDUAL, not from a fudge
   * factor. A block-carrying quote widens because the block rests on a single
   * observation, and the width is where that shows.
   */
  const slack = Math.round(
    TOKEN_MODEL.plate.worstResidualTokens + (input.hasAttributeBlock ? 0.25 * whole : 0),
  );
  return {
    usd: priceFor(whole),
    lowUsd: priceFor(whole - slack),
    highUsd: priceFor(whole + slack),
    /*
     * The swatch figure rests on ONE isolated observation, same as the block,
     * so a swatch quote carries the same stated doubt. It is corroborated by
     * six totals, which is why it is used at all rather than withheld.
     */
    thinlyMeasured: input.hasAttributeBlock || input.rendersFromSwatch,
    assumedInputTokens: whole,
  };
}

/**
 * WHAT PROPOSING COSTS, when a garment has no chosen attributes yet.
 *
 * Projected against the TEXT price table, not measured per call. Untouched by
 * the rewrite above: that is about images, and a text call is priced
 * differently.
 */
export const PROPOSAL_COST_FIT = {
  perCallUsd: 600 * 0.05 / 1e6,
  perGarmentUsd: (10 * 0.05 + 35 * 0.4) / 1e6,
  measured: false,
} as const;

/** What proposing attributes for `garmentCount` garments will cost. */
export function estimateProposalUsd(garmentCount: number): number {
  if (garmentCount <= 0) return 0;
  return PROPOSAL_COST_FIT.perCallUsd + PROPOSAL_COST_FIT.perGarmentUsd * garmentCount;
}

/**
 * A BAND, RENDERED — the string a screen shows.
 *
 * ── WHY THE SERVER FORMATS IT ──
 *
 * A review found `estimateImageUsd` had no caller: the quote a user actually
 * read was re-implemented in the browser, so the exact cost model — residual
 * zero over fourteen observations — stopped one layer short of the screen, and
 * the figure people acted on came from a second copy that could drift from it.
 *
 * Returning coefficients invites that copy. Returning the STRING does not:
 * there is nothing left for a client to compute, so there is no second
 * implementation to keep in step.
 *
 * `(est.)` marks a quote resting on a condition measured once. A figure
 * standing on one observation should not read like one standing on nine.
 */
export function quoteFor(input: {
  scope: 'garment' | 'costume';
  garmentCount: number;
  hasAttributeBlock: boolean;
  /** Garments with no chosen attributes, which generating will propose for. */
  proposing: number;
  /**
   * Whether this request will attach a colour swatch. Nearly doubles a garment
   * image, so the quote a user reads before clicking has to include it.
   */
  rendersFromSwatch: boolean;
}): string {
  const image = estimateImageUsd(input);
  const proposal = estimateProposalUsd(input.proposing);
  const lo = image.lowUsd + proposal;
  const hi = image.highUsd + proposal;
  const mark = image.thinlyMeasured ? ' (est.)' : '';
  /*
   * ── THE PROPOSAL IS INSIDE THIS FIGURE AND BELOW ITS PRECISION ──
   *
   * Proposing for one garment is about $0.000045 against an image's $0.0064 —
   * two orders of magnitude down, so at four decimal places it disappears.
   *
   * That is left as it is rather than padded out to six, because four is the
   * precision at which the IMAGE figure is meaningful and widening it would
   * imply a confidence the token model does not have. The number is correct
   * and the difference is genuinely negligible; a screen wanting to say the
   * proposal happens should say so in words, which the button already does.
   */
  return `~$${lo.toFixed(4)}\u2013$${hi.toFixed(4)}${mark}`;
}
