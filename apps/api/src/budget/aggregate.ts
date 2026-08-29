/**
 * FIVE ANSWERS TO ONE QUESTION, COMBINED INTO ONE OUTFIT.
 *
 * ── WHY N DRAWS AT ALL ──
 *
 * Three complete runs of this pipeline over one script produced grand totals of
 * ₹8,59,625 / ₹10,25,570 / ₹7,90,050 — a 26.4% spread, on byte-identical input,
 * with 34 of 35 costumes moving. A single draw tells you the model produced an
 * answer. It does not tell you the answer is a property of the script.
 *
 * ── AND WHY THE DRAWS ARE WORTH MORE THAN A RANGE ──
 *
 * A range is the cheap use of N draws. The valuable one is AGREEMENT: a garment
 * five draws out of five agree on is a different object from one that appeared
 * once, and the difference is measurable rather than asserted.
 *
 * That is the whole point. Every confidence this system has shown a user until
 * now was the model's own report of itself, and this codebase has caught that
 * number mismeasuring three separate times — a "confidence" that scored one
 * thing while its name promised another, a detector whose score answered a
 * different question, a per-scene number read as being about the brief when it
 * was about the mood. Agreement across draws is not a self-report. It is a
 * count, of something we did, and it cannot flatter itself.
 *
 * ── THE MODE, NOT THE FIRST ANSWER ──
 *
 * `complexity` is drawn by the model too, and the rate card spreads 3x across
 * tiers — so on a single draw the model is choosing a price through a
 * classification, silently. Taking the modal tier across draws removes that for
 * nothing: the same calls, better used.
 *
 * WHAT THIS MEASURED, ONCE IT WAS RUN ON REAL MATERIAL.
 *
 * Three five-draw runs over the 112-scene script: committed core ₹4,84,725 /
 * ₹5,78,910 / ₹5,79,140, a 17.2% spread against 26.4% for a single draw. Real,
 * and not enough to print.
 *
 * TWO FINDINGS THAT QUALIFY EVERY NUMBER THIS FILE PRODUCES:
 *
 * 1. THE COMMITTED CORE IS STABLE TO 8.9% across three five-draw runs. Under
 *    the wrong key it was 17.2%; the split fixed the instrument, not the model.
 *
 * 2. AND IT COVERS ABOUT HALF AN OUTFIT. 4.2 garments per costume reach a
 *    majority, out of 12.2 the model names across the five draws. Head to foot
 *    with accessories is about eight. 49.3% of distinct garments are named
 *    exactly once; median agreement is 0.50.
 *
 * THOSE TWO FACTS ARE THE SAME FACT. The core was stable BECAUSE it discarded
 * the disputed half. A stable estimate of half a costume is not a stable
 * estimate of the wardrobe, and costing from it understated by that much on
 * every run, in one direction — a systematic error, which does not average out
 * and does not announce itself.
 *
 * ── SO NOTHING HERE PRICES ANYTHING ANY MORE ──
 *
 * The money is the parser's cast structure times the production's rates; see
 * tiers.ts. What this file produces is DESCRIPTION: the outfit a designer
 * reads, and the support count beside each garment, which is real information
 * about what the script specifies and is worth showing precisely because it no
 * longer moves a number.
 */
import { aggregationKey, isContingent, normaliseItem } from '@costume/llm';

import type { Garment } from './costumes.js';

export interface DrawItem {
  item: string;
  /**
   * What was in the parentheses, once the name was cleaned.
   *
   * `cigarette (prop)` keeps `prop` here rather than in its name. Nothing is
   * classified from it — whether a prop belongs in wardrobe is a breakdown
   * convention with production-specific boundaries, and guessing at one of
   * those is expensive and invisible.
   */
  note?: string;
  /** Closed vocabulary. Optional: draws before look-v5 have none. */
  layer?: string;
  /** Where it sits, when the script says. Optional: look-v1 draws have none. */
  worn?: string;
  /** Same-slot candidates the script offers. Optional for the same reason. */
  alternatives?: string[];
  complexity: string;
  sourcing: string;
}

export interface AggregatedGarment {
  /** Modal layer across the draws. Closed vocabulary, so a mode is meaningful. */
  layer: string;
  /** Where it sits. From the first draw that reported one — not a modal value. */
  worn: string;
  /** Same-slot candidates. From the first draw that reported any. */
  alternatives: string[];
  /** The clearest text seen for this garment across the draws. */
  item: string;
  /** MODAL across draws, not whichever draw happened to be first. */
  complexity: Garment['complexity'];
  sourcing: Garment['sourcing'];
  /** How many accepted draws named this garment. */
  support: number;
  /**
   * Out of how many ACCEPTED draws. Stored beside support: "3" alone is not a
   * claim, and the number of draws ASKED is a different figure that lives on
   * the look. Both were once called `draws` and they meant different things.
   */
  draws: number;
  /**
   * What was in the parentheses of the item name, from the first draw that
   * carried one. Free text, so not voted on — the same reasoning as `worn`.
   */
  note?: string;
}

export interface Aggregate {
  garments: AggregatedGarment[];
  /** Draws the validator accepted. Refused ones contribute nothing. */
  acceptedDraws: number;
  /**
   * Mean support ratio, 0..1. AN EMPIRICAL CONFIDENCE, not a self-report.
   *
   * 1.0 means every draw named exactly the same garments. 0.2 with five draws
   * means almost nothing was named twice, and the outfit on screen is one
   * sample of a wide distribution rather than a description of the script.
   */
  agreement: number;
}

const TIERS: Garment['complexity'][] = ['simple', 'standard', 'complex', 'specialist'];
const SOURCINGS: Garment['sourcing'][] = ['either', 'rent', 'make'];

/**
 * The most common value, ties broken toward the CHEAPER option.
 *
 * A tie is not evidence for the more expensive branch. This is the same
 * direction the `either`-is-costed-as-rental assumption already takes, and for
 * the same reason: the estimate is a floor, and it says so.
 */
/**
 * The layer vocabulary, `unspecified` FIRST so ties and empties land there.
 * See the use site — order is the tie-break, and the honest answer must win it.
 */
type LayerName =
  'unspecified' | 'base' | 'mid' | 'outer' | 'accessory' | 'footwear' | 'headwear';
const LAYER_TIE_BREAK: readonly LayerName[] = [
  'unspecified', 'base', 'mid', 'outer', 'accessory', 'footwear', 'headwear',
];

function mode<T extends string>(values: readonly T[], cheapestFirst: readonly T[]): T {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best = cheapestFirst[0] as T;
  let bestCount = -1;
  for (const candidate of cheapestFirst) {
    const n = counts.get(candidate) ?? 0;
    if (n > bestCount) { best = candidate; bestCount = n; }
  }
  return best;
}

/**
 * Combine the accepted draws into one outfit with support counts.
 *
 * `accepted` is the item list from each draw the validator ACCEPTED. A refused
 * draw is excluded entirely rather than contributing its garments: it failed
 * validation, so its list is known to contain a defect, and letting it vote
 * would put that defect into the tally with a straight face.
 */
export function aggregateDraws(accepted: readonly (readonly DrawItem[])[]): Aggregate {
  /*
   * NORMALISED AT THE DOOR, before anything is tallied.
   *
   * An entry that says nothing — `none`, `n/a`, `scarf (none)` — is the
   * extraction declining, and storing it as a garment is storing a refusal as
   * an answer. It reached the whole-costume plate and was rendered as literal
   * "N/A" text, which is what a garment list containing non-answers looks like
   * once something draws it.
   *
   * Done HERE and not in a display filter: a filter leaves the rows in the
   * store and the next surface renders them again. It is also done before the
   * tally so a dropped entry does not consume support that belongs to a real
   * garment.
   */
  const cleaned = accepted.map((draw) => draw.flatMap((d) => {
    const n = normaliseItem(d.item);
    if (n.empty) return [];
    return [{ ...d, item: n.item, ...(n.note === null ? {} : { note: n.note }) }];
  }));
  return aggregateCleaned(cleaned);
}

function aggregateCleaned(accepted: readonly (readonly DrawItem[])[]): Aggregate {
  const acceptedDraws = accepted.length;
  if (acceptedDraws === 0) return { garments: [], acceptedDraws: 0, agreement: 0 };

  interface Tally {
    support: number;
    texts: string[];
    complexities: string[];
    sourcings: string[];
    /**
     * `worn` and `alternatives` are NOT voted on like complexity is.
     *
     * A modal value needs the candidates to be comparable, and these are free
     * text and free lists — "beneath the coverall" and "under the coveralls"
     * are the same fact and would split a vote three ways across five draws,
     * producing a modal answer of "no context" for a garment every draw gave
     * context to.
     *
     * So: the value from the draw that FIRST reported one, kept whole. It is a
     * weaker claim than the modal complexity beside it, and saying which is
     * which matters more than making them look uniform. `support` already
     * records how many draws named the garment at all.
     */
    worn: string;
    alternatives: string[];
    /** First draw to carry one, like `worn`. Free text is not votable. */
    note: string;
    /**
     * VOTED ON, unlike `worn`. A closed vocabulary IS comparable across draws —
     * that is the point of closing it — so the modal answer is meaningful here
     * where it was not for free text.
     */
    layers: string[];
  }
  const tallies = new Map<string, Tally>();

  for (const draw of accepted) {
    /*
     * ONE VOTE PER DRAW PER GARMENT, and now it does real work.
     *
     * `aggregationKey` is LOOSER than the validator's duplicate key on purpose,
     * so a single draw can legitimately contain two items that share an
     * aggregation key — `trousers` and `dark slacks` pass the duplicate check
     * and fold to one here. Without `seen` that draw would vote twice and
     * produce "named in 6 of 5", which is not a number anybody can read.
     */
    const seen = new Set<string>();
    for (const entry of draw) {
      const key = aggregationKey(entry.item);
      if (key === '' || seen.has(key)) continue;
      seen.add(key);
      const tally = tallies.get(key)
        ?? {
          support: 0, texts: [], complexities: [], sourcings: [],
          worn: '', alternatives: [], layers: [], note: '',
        };
      tally.support += 1;
      tally.texts.push(entry.item.trim());
      tally.complexities.push(entry.complexity);
      tally.sourcings.push(entry.sourcing);
      if ((entry.layer ?? '') !== '') tally.layers.push(entry.layer ?? '');
      // First draw to report one wins. See the note on Tally.
      if (tally.worn === '' && (entry.worn ?? '') !== '') tally.worn = entry.worn ?? '';
      // Same rule as `worn`: first draw to carry one. Free text is not votable.
      if (tally.note === '' && (entry.note ?? '') !== '') tally.note = entry.note ?? '';
      if (tally.alternatives.length === 0 && (entry.alternatives ?? []).length > 0) {
        tally.alternatives = [...(entry.alternatives ?? [])];
      }
      tallies.set(key, tally);
    }
  }

  const garments: AggregatedGarment[] = [...tallies.values()].map((t) => ({
    item: clearestText(t.texts),
    ...(t.note === '' ? {} : { note: t.note }),
    /*
     * MODAL LAYER, with `unspecified` FIRST in the tie-break order.
     *
     * `mode` resolves a tie — and a total absence of votes — to the earliest
     * candidate given. Passing the vocabulary in its natural order would make
     * "no draw said anything" come back as `base`, a confident answer built
     * from nothing. Leading with `unspecified` makes silence resolve to
     * silence.
     */
    layer: mode(t.layers as LayerName[], LAYER_TIE_BREAK),
    worn: t.worn,
    alternatives: t.alternatives,
    complexity: mode(t.complexities as Garment['complexity'][], TIERS),
    sourcing: mode(t.sourcings as Garment['sourcing'][], SOURCINGS),
    support: t.support,
    draws: acceptedDraws,
  }));
  // Most agreed first. A reader scanning the list meets the certain things
  // before the ones that turned up once.
  garments.sort((a, b) => b.support - a.support || a.item.localeCompare(b.item));

  const agreement = garments.length === 0
    ? 0
    : garments.reduce((sum, g) => sum + g.support / acceptedDraws, 0) / garments.length;

  return { garments, acceptedDraws, agreement };
}

/**
 * THE MOST COMMON WORDING, not the longest.
 *
 * Longest would systematically pick the most hedged phrasing — `jacket or outer
 * layer (if worn for scenes outside)` over `jacket` — and hedging is the thing
 * the contingent rule exists to catch. Ties go to the shorter string, because a
 * designer reads these.
 */
function clearestText(texts: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const t of texts) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts].sort(
    (a, b) => b[1] - a[1] || a[0].length - b[0].length || a[0].localeCompare(b[0]),
  )[0]?.[0] ?? texts[0] ?? '';
}

/**
 * IS THIS GARMENT COMMITTED, OR A MAYBE?
 *
 * Two independent ways to be a maybe, and both land in the same place:
 *
 *   the model SAID SO       `hat (if specified in any scene; otherwise omit)`
 *   the model DID NOT AGREE named in 2 of 5 draws
 *
 * The second is the one worth having. A garment that appears in a minority of
 * draws is one the model invented on that occasion, and until now it was costed
 * at full rate with nothing on screen to distinguish it from a coat the script
 * names outright.
 *
 * MAJORITY, not a tuned threshold. With five draws that is three, and the rule
 * needs no constant anybody could quietly move.
 */
export function isCommitted(g: Pick<AggregatedGarment, 'item' | 'support' | 'draws'>): boolean {
  if (isContingent(g.item)) return false;
  return g.support * 2 > g.draws;
}
