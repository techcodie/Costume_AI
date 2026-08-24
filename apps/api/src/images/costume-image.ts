/**
 * THE WHOLE COSTUME IN ONE FRAME — every garment, or it is not called whole.
 *
 * ── THE MEASUREMENT THAT SHAPED THIS ──
 *
 * Garments per costume across 91 current looks:
 *
 *     min 2   median 12   p90 17   max 21   mean 11.6
 *     above 12: 39 of 91 (43%)    above 16: 10 of 91 (11%)
 *
 * That number decided the design. A refusal above a legibility ceiling of 12 —
 * my judgement of what a single 1024x1024 flat-lay holds with each item still
 * individually recognisable, at which point each garment has roughly 290px
 * square — would take the feature away from 43% of costumes. A ceiling that
 * removes the feature for nearly half the corpus is not a guard, it is a
 * cancellation.
 *
 * So no arbitrary ceiling is imposed here. The prompt asks for every garment,
 * states the exact count, and enumerates them; whether the renderer can hold
 * that many is an empirical question and the measurement answers it. If images
 * come back short, the feature does not ship as "the whole costume" — the word
 * comes off it rather than the garments coming out of it.
 *
 * ── COMPOSITION SAYS NOTHING ABOUT RELATIONSHIP ──
 *
 * Arranging several garments in one frame is exactly where a template starts
 * inventing: "coordinated palette", "cohesive look", "colours that work
 * together", "styled as an outfit". Every one of those is a claim about the
 * ensemble that no script line supports, and they are harder to notice than an
 * invented colour because they sound like art direction rather than data.
 *
 * The ONLY organising principle used is the layer enum — base, mid, outer,
 * accessory, footwear, headwear — because layer is structural data the
 * extraction already carries. Position on the plate follows layer. Nothing is
 * said about how the pieces look beside one another.
 *
 * ── THE NO-MODEL CONSTRAINT IS WRITTEN AS IF THERE WERE NO TRACK RECORD ──
 *
 * The per-garment prompt scored 0 of 20 with a person in frame. That is not
 * evidence about this task and it is not inherited here.
 *
 * A single garment laid flat is an object photograph. A COMPLETE OUTFIT is the
 * thing a person wears — shirt, trousers, coat, shoes and hat together is the
 * strongest possible cue for a body, and "outfit" is a word whose training
 * distribution is full of people. The exclusions are therefore written longer,
 * earlier and more specifically than the per-garment ones, and the measurement
 * treats this as an open question.
 */
import { specifiedAttributes, type SpecifiedAttribute } from './attributes.js';
import { attributeBlock } from './attribute-block.js';

/** The parser's own layer order, base outwards. Structural, not aesthetic. */
export const LAYER_ORDER = [
  'base', 'mid', 'outer', 'accessory', 'footwear', 'headwear', 'unspecified',
] as const;

export interface CostumeGarment {
  item: string;
  layer?: string | undefined;
  /**
   * Our decision about this garment, when one has been made.
   *
   * Passed in rather than read here: this module stays pure so the enforcement
   * test can render the template bare. Absent is the common case and produces
   * exactly the prompt this function produced before the field existed.
   */
  chosen?: readonly SpecifiedAttribute[] | undefined;
}

function layerRank(layer: string | undefined): number {
  const i = LAYER_ORDER.indexOf((layer ?? 'unspecified') as (typeof LAYER_ORDER)[number]);
  return i === -1 ? LAYER_ORDER.length : i;
}

/**
 * Garments in layer order, ties keeping their extraction order.
 *
 * Exported because the prompt and the count shown on screen must come from one
 * ordering. Two orderings would let the caption say twelve while the plate was
 * asked for a different twelve.
 */
export function inLayerOrder(garments: readonly CostumeGarment[]): CostumeGarment[] {
  return garments
    .map((g, i) => ({ g, i }))
    .sort((a, b) => layerRank(a.g.layer) - layerRank(b.g.layer) || a.i - b.i)
    .map((x) => x.g);
}

/**
 * The garment names the prompt will number, in the order it will number them.
 *
 * ── ONE FUNCTION, TWO CONSUMERS, BECAUSE THE LIST IS THE CHECK ──
 *
 * The prompt numbers these lines and the screen renders the same numbers
 * beside the plate, so a reader can count object 7 in the frame against line 7
 * in the list. That only works if the two numberings are the same numbering.
 *
 * Rebuilding the list at the call site would be a second copy of an ordering
 * rule — and a second copy would not fail loudly, it would caption "3. coat"
 * over a plate whose third object is a shirt, which reads like the RENDERER
 * got it wrong. The one bug this whole surface exists to expose would become
 * the bug it hides.
 */
export function numberedGarmentList(garments: readonly CostumeGarment[]): string[] {
  return inLayerOrder(garments).map((g) => g.item.trim());
}

/**
 * The prompt for one whole costume.
 *
 * `character` and `garments` are the only inputs, and every attribute word that
 * can reach the output comes from a garment's own item text. The template
 * itself contains no attribute vocabulary at all, which is what makes the
 * guarantee mechanical — see the enforcement test.
 */
export function wholeCostumePromptFor(
  garments: readonly CostumeGarment[],
): string {
  const ordered = inLayerOrder(garments);
  const names = numberedGarmentList(garments);
  const count = ordered.length;

  /*
   * ENUMERATED, NUMBERED, AND COUNTED TWICE.
   *
   * The count is stated before the list and again after it. Enumeration is the
   * failure mode of every image model — asked for twelve things it returns
   * nine and looks pleased — so the number is repeated rather than implied,
   * and the list is numbered so a reader scoring the output has something to
   * count against.
   *
   * The numbering comes from `numberedGarmentList` rather than from `ordered`
   * so that the stored list and this text cannot be numbered differently.
   */
  const list = names
    .map((name, i) => `${i + 1}. ${name}`)
    .join('\n');

  const block = attributeBlock(ordered.map((g) => ({
    item: g.item.trim(),
    specified: specifiedAttributes(g.item),
    chosen: g.chosen ?? [],
  })));

  /*
   * A garment whose layer the extraction could not place is grouped last and
   * SAID to be unplaced, rather than being silently assigned somewhere. The
   * enum has `unspecified` in it for the same reason.
   */
  const anyUnplaced = ordered.some((g) => (g.layer ?? 'unspecified') === 'unspecified');

  return (
    // WHAT THE DOCUMENT IS. "the costume worn in this scene" — a costume is a
    // continuity span across several scenes, not a property of one, and a user
    // reading this in scene 12 must not take it as specific to scene 12.
    'A costume department reference plate showing the complete costume worn in '
    + 'this scene, laid out as a flat-lay.\n\n'

    // THE CONTENTS, COUNTED.
    + `The plate contains exactly ${count} `
    + `${count === 1 ? 'garment' : 'garments'}, listed here in full:\n\n`
    + `${list}\n\n`
    + `All ${count} must appear, each one whole, separate and individually `
    + 'identifiable. Do not omit any. Do not merge two into one. Do not add any '
    + 'garment that is not on this list.\n\n'

    // WHAT MAY BE SAID ABOUT THEM — nothing beyond the list and the block.
    + 'The list above is the whole of what is known. Render only what it '
    + 'states and add no characteristic it does not state.\n\n'

    /*
     * THE ATTRIBUTE BLOCK, IN THE SAME ORDER AS THE NUMBERED LIST.
     *
     * Built by the shared builder, from `ordered` rather than from the raw
     * argument, so line 7 of the list and line 7 of the block describe the same
     * garment. Empty when nothing is known, which is every costume today.
     */
    + (block === '' ? '' : `${block}\n\n`)

    // COMPOSITION — layer order only. Deliberately silent about relationship.
    + 'Arrange them in reading order from the top of the plate to the bottom, '
    + 'following the order of the list, which runs from the layers closest to '
    + 'the body outwards to accessories, footwear and headwear'
    + (anyUnplaced ? ', with any garment the list does not place gathered last' : '')
    + '. Even spacing, none touching, none overlapping, generous margin at the '
    /*
     * The arrangement is an INVENTORY and is said to carry no meaning.
     *
     * An earlier draft ended "this is an inventory, not a styling" — and the
     * relational-language test flagged `styling` even inside a negation. It
     * was right to: exempting a word because it appears in a denial is exactly
     * the carve-out that lets the affirmative through six months later, and
     * the model reads the word either way.
     */
    + 'edge of the frame. The order is an inventory order and carries no '
    + 'meaning beyond it. Nothing is implied about how the pieces look beside '
    + 'one another.\n\n'

    // CRAFT.
    + 'Every garment lies completely flat, seen from directly overhead with the '
    + 'camera square to the surface. Construction is legible on each: seams, '
    + 'topstitching, hems, closures, fastenings, pockets, cuffs and collars. '
    + 'Sleeves and legs laid straight, each garment holding only its own '
    + 'natural folds. Even diffuse studio lighting from above, soft shadow '
    + 'beneath the edges, no glare. A plain seamless studio backdrop of one '
    + 'continuous tone, no gradient and no surface detail. Sharp focus edge to '
    + 'edge, high resolution, square format.\n\n'

    /*
     * THE EXCLUSIONS — first-class, not a trailing clause.
     *
     * A complete outfit is the single strongest cue for a body there is, so
     * these are stated at length, in several ways, and include the specific
     * things a full-outfit render reaches for: a flat-lay arranged into a
     * person's silhouette, a garment stuffed to hold a shape, a partial limb.
     */
    + 'CRITICAL: there is no wearer. The frame contains the garments and '
    + 'nothing else. No person, no body, no figure, no model, no torso, no '
    + 'limbs, no hands, no feet, no head, no face, no skin. No mannequin, no '
    + 'dress form, no tailor’s dummy, no bust, no stand. No hanger, no rail, no '
    + 'hook. The garments are empty and unfilled — none is stuffed, padded or '
    + 'shaped to suggest a body inside it, and they are not laid out in the '
    + 'outline or silhouette of a person. No props, no furniture, no text, no '
    + 'labels, no tags, no watermark, no scene or setting.'
  );
}

/**
 * Attribute words a whole-costume prompt is permitted: its garments' SPECIFIED
 * words, plus whatever we CHOSE for them.
 *
 * The union is the containment set Test B checks against, and widening it to
 * include `chosen` is what makes that test weaker — it can no longer tell the
 * script's words from ours. The provenance guarantee moved to the output-surface
 * test; see `chosen-is-never-specified.test.ts`.
 */
export function allowedAttributeWords(garments: readonly CostumeGarment[]): string[] {
  const out = new Set<string>();
  for (const g of garments) {
    for (const a of specifiedAttributes(g.item)) out.add(a.word);
    for (const a of g.chosen ?? []) out.add(a.word);
  }
  return [...out];
}
