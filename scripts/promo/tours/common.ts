/** What every tour ends on. No digits and no claim about a model: the validator checks both. */
export const END_CARD = {
  title: 'Costume AI',
  tagline: 'Script breakdown and costume design for film and TV',
} as const;

/**
 * The invented script the tours upload, and the one character they follow.
 * scripts/promo/fixtures/README.md says where the script came from;
 * promo-tour.test.ts checks the tours' choices against its hand-written truth.
 */
export const SCRIPT_FIXTURE = 'web-series-episode.pdf';
export const CHARACTER = 'JUNO';
