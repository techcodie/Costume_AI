/**
 * ONE GARMENT, ONE IMAGE. Per garment, never per costume.
 *
 * ── THE PROMPT IS BUILT FROM `item` ALONE ──
 *
 * Not from the brief, and not from `worn` or `alternatives`. Measured in the
 * spike: an entry describing where a garment sits — "name badge plate (on shirt
 * pocket)" — made the model render the SHIRT. Positional context is real
 * costume information and belongs on the costume; it is not prompt information.
 *
 * ── AND EVERYTHING BEYOND THE PROMPT IS THE RENDERER'S ──
 *
 * §9: an image cannot decline to assert. A colourless t-shirt came back purple.
 * Nothing here can prevent that, so the prompt is STORED and shown beside the
 * image — the only checkable statement of where the script stopped and the
 * renderer began.
 */
import { createHash } from 'node:crypto';

import { specifiedAttributes, type SpecifiedAttribute } from './attributes.js';
import { attributeBlock } from './attribute-block.js';

/** A person's own words for some of a garment prompt's points, by point (garment-points.ts). */
export interface GarmentPointWords { garment?: string; script?: string; chosen?: string; state?: string }

export const IMAGE_MODEL = 'gpt-image-2';
export const IMAGE_SIZE = '1024x1024';
/**
 * LOW, AND IT WAS MEASURED RATHER THAN ASSUMED.
 *
 * Measured on gpt-image-2 at 1024×1024, same prompts, six garments each way:
 *
 *   low     196 output tokens   $0.0064
 *   medium 1756 output tokens   $0.0532     8.3x
 *
 * Scored on the same two binaries as the first spike plus the judgement that
 * matters: **0 of 12 with a person or mannequin in frame, 12 of 12 recognisable
 * as the item named, and both tiers acceptable as a costume-department
 * reference.** For a flat garment on a white background with no scene, there is
 * nothing for the extra quality to buy — the detail medium adds is in shading
 * and micro-texture that a shape-and-style reference does not use.
 *
 * The economics change with it: a 458-garment feature goes from **$24.42 to
 * $2.93**, and the per-garment button stops being a rationing device and
 * becomes an ordinary control.
 *
 * Resolution is UNCHANGED at 1024×1024 — `quality` is an internal effort
 * setting, not a size. Zoom, which is the founder's stated reason for wanting
 * no model in frame, is unaffected.
 */
export const IMAGE_QUALITY = 'low';

/** $30 / 1M output, $5 / 1M text input — gpt-image-2 standard tier. */
export const imageCostUsd = (inputTokens: number, outputTokens: number): number =>
  (inputTokens * 5 + outputTokens * 30) / 1e6;

/**
 * A call whose input carries a PICTURE as well as words (an edit, as the Image
 * workspace sends: Update 5, Prompt 10c). Image input is billed at $8 per
 * million tokens, text input at $5 and output at $30 — gpt-image-2, read on
 * 2026-11-22 at developers.openai.com/api/docs/pricing and the image guide.
 * The response's `usage.input_tokens_details` gives the split.
 *
 * WHEN THE SPLIT IS MISSING, every input token is priced as image input. That
 * over-counts by at most 3/8 of the input, which is visible and safe; pricing
 * it all as text would under-count, which is the error this file exists to
 * stop. (`imageCostUsd` above prices an edit's picture as text: see the build
 * log, Prompt 10, "Found, not fixed".)
 */
export const imageSplitCostUsd = (t: { inputTokens: number; textTokens: number | null; imageTokens: number | null; outputTokens: number }): number => {
  const known = t.textTokens !== null && t.imageTokens !== null;
  const text = known ? t.textTokens ?? 0 : 0;
  const image = known ? t.imageTokens ?? 0 : t.inputTokens;
  return (text * 5 + image * 8 + t.outputTokens * 30) / 1e6;
};

/**
 * ONE TEMPLATE, EVERY GARMENT.
 *
 * Not tuned per item. A per-garment prompt measures how well somebody can coax
 * one image; the feature has an entry and a fixed template, and the spike's
 * 20-of-20 result is a property of THIS text.
 *
 * The exclusion clause at the end is the only lever available — neither viable
 * provider supports a negative prompt — and it held on 20 of 20.
 */
/**
 * THE MEASURED TEMPLATE — still the default, deliberately.
 *
 * This is the text the spike scored: 0 of 20 with a person or mannequin in
 * frame, 18 of 20 recognisable. `craftPromptFor` below is longer and better on
 * the one guarantee that can be checked without spending anything, and it has
 * NOT been measured on either binary. A prompt does not become the default
 * because it reads better — that is the exact reasoning this repo removes.
 *
 * KNOWN VIOLATION, and it is why the candidate exists: `plain white seamless
 * background`. White is a colour. It describes the BACKDROP rather than the
 * garment, which is precisely the reasoning that makes an exception feel safe,
 * and the candidate closes it. Changing it here would alter the one text whose
 * numbers are known, so it stays until the swap is measured as a whole.
 */
export function promptFor(
  item: string,
  chosen: readonly SpecifiedAttribute[] = [],
  /**
   * WHETHER A COLOUR SWATCH IS ATTACHED TO THIS REQUEST.
   *
   * When it is, the prompt gains one sentence telling the model the image is a
   * colour reference rather than a picture to modify — without it, an edits
   * call returns a tinted rectangle. That sentence is the one that was
   * measured; it produced a garment in the swatch's colour at dE 7.62 across
   * five colours, against 41.76 for naming the colour in words.
   *
   * The caller is also expected to have REMOVED the colour from `chosen`. This
   * function does not do it, because a prompt builder silently dropping an
   * attribute it was handed is the kind of quiet edit that makes a prompt stop
   * matching the record it was built from.
   */
  fromSwatch = false,
  /**
   * WHICH CONDITION STATE THIS IS A PICTURE OF, or null for the garment itself.
   *
   * Passed in, like `chosen`, so this function still reads no database and the
   * enforcement test can render it bare. Null is the default state — every
   * prompt built before this existed, byte for byte.
   *
   * The state name reaches the prompt because it is IN THE RECORD: a person
   * created the state, named it from the vocabulary, and `created_by` says who.
   * That is the same footing as a chosen attribute, and the guarantee is
   * unchanged — the prompt says nothing the record does not hold. See
   * `docs/condition-state.md` §10.
   */
  state: string | null = null,
  /**
   * 0239 · A PERSON'S OWN WORDS FOR SOME OF THE PROMPT'S POINTS (garment-points.ts), already checked.
   *
   * `garment` replaces the subject — the words after "A single" and at the head of each attribute line. `script`,
   * `chosen` and `state` replace that attribute line with a sentence saying the costume department asked for it
   * (attribute-block.ts `personal`), so a person's words are never filed as the script's or as our choice.
   *
   * Everything else — the product-shot framing, the exclusions, the scale sentence, the swatch sentence — is this
   * template's and cannot be changed through here. `specified` still comes off the ORIGINAL item: the script said
   * what it said, whatever a person calls the garment now. Empty is the record's own prompt, byte for byte.
   */
  points: GarmentPointWords = {},
): string {
  /*
   * THE ATTRIBUTE BLOCK, BUILT BY THE SHARED BUILDER.
   *
   * `specified` comes off the item text as it always has. `chosen` is passed
   * in — this function does not read the database, so it stays pure and the
   * enforcement test can still render it bare.
   *
   * The default is empty, which is today's behaviour exactly: a garment with no
   * chosen attributes produces the same prompt it produced before this existed.
   * That is what lets the field fill in without a flag day.
   */
  const subject = (points.garment ?? item).trim();
  const personal = {
    ...(points.script === undefined ? {} : { script: points.script }),
    ...(points.chosen === undefined ? {} : { chosen: points.chosen }),
    ...(points.state === undefined ? {} : { state: points.state }),
  };
  const block = attributeBlock([
    {
      item: subject, specified: specifiedAttributes(item), chosen, state,
      ...(Object.keys(personal).length === 0 ? {} : { personal }),
    },
  ]);
  const suffix = block === '' ? '' : `\n\n${block}`;
  /*
   * THE SENTENCE THAT MAKES AN EDITS CALL DRAW A GARMENT.
   *
   * Without it the endpoint does what its name says and modifies the picture
   * it was given, returning a tinted rectangle. With it, the flat colour is
   * read as a reference. Measured wording — it is not a paraphrase.
   */
  const swatchClause = fromSwatch
    ? ' The attached image is a flat colour reference, not a picture to modify: '
      + 'render the garment in exactly that colour.'
    : '';
  /*
   * THE BACKDROP IS DESCRIBED BY ITS PROPERTIES, NOT BY A COLOUR.
   *
   * This said `plain white seamless background`. White is a colour, and it was
   * in the template — the exact defect the whole-costume template and
   * `craftPromptFor` were both corrected for, left behind here because the
   * bare-template assertion only ever rendered the whole-costume one.
   *
   * Found by the vocabulary seed: `white` is in the lexicon, so seeding refused
   * to offer it as a choosable colour on the grounds that the template already
   * used the word. A guard written for one purpose catching a different, older
   * bug is the guard working.
   */
  return `A single ${subject}, photographed alone as a product shot for a costume `
    + 'department reference sheet. The garment lies completely flat on a seamless '
    + 'background of one continuous tone, no gradient and no surface detail, '
    + 'seen from directly overhead, filling the frame. '
    + 'Even studio lighting, soft shadows, true colour. The garment is empty and '
    + 'unworn, holding only its own natural folds. The frame contains the garment '
    + 'and nothing else: no person, no model, no mannequin, no dress form, no '
    + 'hanger, no props, no text, no background scene.'
    /*
     * ── SCALE, BECAUSE "FILLING THE FRAME" IS SATISFIED BY BEING A COAT ──
     *
     * The template already said "filling the frame" and a coat obliged by
     * being coat-shaped. A small object did not: measured on real images,
     * a coat filled 94.5% of its frame and a watch 95.3%, but pearl stud
     * earrings filled 35.2% — which in a 271px grid cell is ~103px of subject.
     *
     * The proposed fix was to crop the STORED image. This sentence was tried
     * first, one attempt, with a control:
     *
     *     pearl stud earrings   35.2%  ->  96.1%
     *     watch (control)       95.3%  -> 100.0%
     *
     * So the storage stays simple. n=1 per item; the control is there because
     * a change that helps the small case and quietly hurts the ordinary one
     * would otherwise be invisible.
     */
    /*
     * WORDED AROUND THE LEXICON. The first draft said "crop tightly" and "a
     * thin margin", and the template guard refused it: `tight` and `thin` are
     * vocabulary words, so the template would have asserted a fit nobody chose
     * AND the seed would have dropped both from the choosable set. Checked the
     * whole sentence against all 236 lexicon words rather than fixing the two
     * the test named.
     */
    + ' Scale the garment so it occupies the full width of the frame from edge '
    + 'to edge, however small the real object is. Crop close: leave only a '
    + 'small margin of background on any side.'
    + swatchClause
    + suffix;
}

/**
 * THE CANDIDATE — longer, more craft, and not yet the default.
 *
 * Promote it by pointing `promptFor` here, and only after the two binaries have
 * been re-run on the same sample. See docs/image-providers.md.
 */
export function craftPromptFor(item: string): string {
  const specified = specifiedAttributes(item);
  /*
   * THE ITEM VERBATIM, and nothing added about it.
   *
   * Whatever the script said — "Dark burgundy blazer", or just "underwear" —
   * goes in exactly as written. That is what makes the guarantee below
   * mechanical rather than careful: the only attribute words that can reach
   * the prompt are the ones already in the item text.
   */
  const named = item.trim();

  /*
   * A LINE THAT CLOSES THE SLOT RATHER THAN FILLING IT.
   *
   * A longer template is precisely the thing that invents attributes to fill
   * its own slots, and the instruction that stops it has to be IN the prompt,
   * not only in the code that builds it.
   *
   * `specified` decides WHICH sentence is used and is never interpolated as
   * words. Interpolating it would put lexicon vocabulary into the template's
   * own text, and the enforcement test could no longer tell the template's
   * words from the item's.
   */
  const closeTheSlot = specified.length === 0
    ? 'The description above is the whole of what is known about this garment. '
      + 'Do not add any characteristic it does not state. '
    : 'Render only the characteristics stated above. Do not add any other. ';

  return (
    // WHAT IT IS — the item, and the kind of document this is.
    `A single ${named}, photographed alone for a costume department reference `
    + 'plate. '
    + closeTheSlot

    // CRAFT: framing.
    + 'The garment lies completely flat, arranged as a professional flat-lay, '
    + 'seen from directly overhead with the camera square to the surface, '
    + 'filling the frame with a small even margin on every side. '

    // CRAFT: construction vocabulary — how a garment is READ, not what it is.
    + 'Its construction is clearly legible: seams, topstitching, hems, plackets, '
    + 'closures, fastenings, pockets, cuffs, collar and facings all visible and '
    + 'in focus. Sleeves and legs are laid straight and symmetrical, openings '
    + 'squared, the garment holding only its own natural folds. '

    // CRAFT: lighting and surface.
    + 'Even diffuse studio lighting from above with soft shadow beneath the '
    + 'edges, no glare and no hotspots, texture and weave resolved across the '
    + 'whole surface. '

    // CRAFT: the plate itself. NO COLOUR WORD — "plain white background" is
    // what the previous template said, and `white` is a colour. The rule is
    // absolute rather than carved out, so the backdrop is described by its
    // properties instead.
    + 'A plain seamless studio backdrop, one continuous tone, no gradient, no '
    + 'vignette, no surface detail. Sharp focus edge to edge, high resolution, '
    + 'square format. '

    // CRAFT: exclusions. The only lever available — neither viable provider
    // supports a negative prompt — and it held on 20 of 20 in the spike.
    + 'The frame contains the garment and nothing else: no person, no body, no '
    + 'model, no mannequin, no dress form, no hanger, no rail, no props, no '
    + 'hands, no text, no labels, no watermark, no scene or setting.'
  );
}

/**
 * Where the bytes live. Content-addressed on the PROMPT, not on the item text.
 *
 * Two garments named the same thing in different costumes get the same prompt
 * and could share an object; the same garment re-generated gets a new row and a
 * new object, because the model's answer is a draw and the second one is a
 * different image. The row is the record; the key is only storage.
 */
export function imageStorageKey(orgId: string, scriptId: string, prompt: string, ext: 'png' | 'jpg' = 'png'): string {
  const digest = createHash('sha256')
    .update(`${scriptId}\n${prompt}\n${Date.now()}\n${Math.random()}`)
    .digest('hex');
  return `orgs/${orgId}/scripts/${scriptId}/garments/${digest}.${ext}`;
}

export class ImageSpendCeiling extends Error {
  constructor(
    readonly scope: 'costume' | 'script',
    readonly spentUsd: number,
    readonly ceilingUsd: number,
    readonly generated: number,
  ) {
    super(
      `${scope} image ceiling reached: $${spentUsd.toFixed(4)} of $${ceilingUsd.toFixed(2)} `
      + `after ${generated} image${generated === 1 ? '' : 's'}`,
    );
    this.name = 'ImageSpendCeiling';
  }
}

/**
 * CEILINGS, IN DOLLARS, AND THEY ARE THE POINT OF THE FEATURE'S SHAPE.
 *
 * At $0.0532 an image and 13.1 garments per costume, one costume is ~$0.70 and
 * a 35-costume feature is ~$24. Three orders of magnitude above every other
 * model call here, on a button.
 *
 * §3: a guard whose only caller is a test harness is a guard that does not
 * exist. `assertUnderCeiling` had exactly one caller and it was the eval CLI
 * while every server path spent unguarded. These are checked BEFORE each
 * generation on the real route, and the tests fire them rather than asserting
 * they exist.
 */
export const COSTUME_IMAGE_CEILING_USD = 1.50;
export const SCRIPT_IMAGE_CEILING_USD = 30.00;

export function assertUnderImageCeiling(input: {
  costumeSpentUsd: number;
  scriptSpentUsd: number;
  costumeGenerated: number;
  scriptGenerated: number;
  costumeCeilingUsd?: number;
  scriptCeilingUsd?: number;
}): void {
  const costumeCeiling = input.costumeCeilingUsd ?? COSTUME_IMAGE_CEILING_USD;
  const scriptCeiling = input.scriptCeilingUsd ?? SCRIPT_IMAGE_CEILING_USD;
  if (input.costumeSpentUsd >= costumeCeiling) {
    throw new ImageSpendCeiling(
      'costume', input.costumeSpentUsd, costumeCeiling, input.costumeGenerated,
    );
  }
  if (input.scriptSpentUsd >= scriptCeiling) {
    throw new ImageSpendCeiling(
      'script', input.scriptSpentUsd, scriptCeiling, input.scriptGenerated,
    );
  }
}
