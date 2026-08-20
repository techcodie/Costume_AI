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

export const IMAGE_MODEL = 'gpt-image-2';
export const IMAGE_SIZE = '1024x1024';
/**
 * MEDIUM, and the tier is a cost decision rather than a quality one.
 *
 * Measured on gpt-image-2 at 1024×1024: low 272 output tokens, medium 1756,
 * high 4160 — the same button at high quality costs ~2.4× medium. Medium was
 * what the spike ran at, so it is the tier the 20-of-20 result describes, and
 * changing it invalidates that measurement.
 */
export const IMAGE_QUALITY = 'medium';

/** $30 / 1M output, $5 / 1M text input — gpt-image-2 standard tier. */
export const imageCostUsd = (inputTokens: number, outputTokens: number): number =>
  (inputTokens * 5 + outputTokens * 30) / 1e6;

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
export function promptFor(item: string): string {
  return `A single ${item.trim()}, photographed alone as a product shot for a costume `
    + 'department reference sheet. The garment lies completely flat on a plain '
    + 'white seamless background, seen from directly overhead, filling the frame. '
    + 'Even studio lighting, soft shadows, true colour. The garment is empty and '
    + 'unworn, holding only its own natural folds. The frame contains the garment '
    + 'and nothing else: no person, no model, no mannequin, no dress form, no '
    + 'hanger, no props, no text, no background scene.';
}

/**
 * Where the bytes live. Content-addressed on the PROMPT, not on the item text.
 *
 * Two garments named the same thing in different costumes get the same prompt
 * and could share an object; the same garment re-generated gets a new row and a
 * new object, because the model's answer is a draw and the second one is a
 * different image. The row is the record; the key is only storage.
 */
export function imageStorageKey(orgId: string, scriptId: string, prompt: string): string {
  const digest = createHash('sha256')
    .update(`${scriptId}\n${prompt}\n${Date.now()}\n${Math.random()}`)
    .digest('hex');
  return `orgs/${orgId}/scripts/${scriptId}/garments/${digest}.png`;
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
