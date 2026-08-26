/**
 * DOES A COLOUR SWATCH AS THE IMAGE-TO-EDIT PRODUCE A GARMENT, OR A SWATCH?
 *
 * ── THE SEMANTIC QUESTION COMES FIRST, AND IT MAY END THE IDEA ──
 *
 * The proposal is to stop describing a colour in words and hand the model the
 * colour itself. That only works if `/v1/images/edits` treats a flat swatch as
 * a COLOUR REFERENCE. The other plausible reading — and the one the endpoint's
 * name suggests — is that it treats the swatch as a picture to modify, in
 * which case it returns a tinted rectangle and the whole mechanism is wrong.
 *
 * Price is downstream of that. A cheaper way to get the wrong picture is not
 * an improvement, so nothing here measures cost until the semantics hold.
 *
 * ── ONE CALL, ONE GARMENT, ONE SWATCH ──
 *
 * Not a plate. A plate cannot say which swatch governed which garment, so a
 * plate cannot answer this question even if it looks right.
 *
 * ── WHAT IT PRINTS ──
 *
 * The provider's OWN usage numbers and the cost computed from them, plus the
 * image written to disk so the semantic call is made by looking rather than by
 * this script asserting something it cannot see.
 *
 * Usage:
 *   OPENAI_API_KEY=… npx tsx scripts/swatch-probe.mts [--hex '#722f37'] [--word wine]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { editGarmentImage, generateGarmentImage } from '../apps/api/src/images/provider.js';
import { swatchPng } from '../apps/api/src/images/swatch.js';
import { imageCostUsd, IMAGE_MODEL, IMAGE_QUALITY, IMAGE_SIZE } from '../apps/api/src/images/garment-image.js';

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? fallback) : fallback;
}

/** A colour the vocabulary knows, with a representative hex. */
const HEX = arg('hex', '#722f37');
const WORD = arg('word', 'wine');
const GARMENT = arg('garment', 'a single-breasted wool overcoat');

const OUT = path.join(process.cwd(), 'tmp', 'swatch-probe');

/**
 * THE CEILING IS ENFORCED, NOT STATED.
 *
 * Two calls at the measured low-quality rate is well inside $0.05, but the
 * edit path's input-token cost is the unknown this probe exists to measure —
 * so the run stops if the first call comes back dearer than expected rather
 * than continuing to the second on an assumption.
 */
const CEILING_USD = 0.05;

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  let spent = 0;

  const swatch = swatchPng(HEX);
  if (swatch === null) throw new Error(`not a drawable hex: ${HEX}`);
  writeFileSync(path.join(OUT, 'swatch-input.png'), swatch);
  console.log(`swatch  ${HEX} → ${swatch.length} bytes, ${IMAGE_SIZE}`);
  console.log(`model   ${IMAGE_MODEL}, quality ${IMAGE_QUALITY}`);
  console.log(`rate    $5/1M input tokens, $30/1M output tokens`);
  console.log(`ceiling $${CEILING_USD.toFixed(4)}\n`);

  /*
   * ── ARM 1: THE SEMANTIC CHECK ──
   *
   * The prompt names the garment and says the image is a colour reference. It
   * deliberately does NOT name the colour word: if the word were in the
   * prompt, a correct-looking result would not distinguish "it read the
   * swatch" from "it read the word", and that distinction is the entire
   * question.
   */
  const editPrompt =
    `The attached image is a flat colour reference, not a picture to modify. `
    + `Draw ${GARMENT} in exactly that colour, laid flat, photographed from `
    + `directly above on a neutral background. No person and no mannequin.`;

  console.log('ARM 1  edits — swatch as the image, colour word withheld');
  const edited = await editGarmentImage(editPrompt, {
    bytes: swatch, filename: 'swatch.png', contentType: 'image/png',
  });
  if (edited === null) {
    console.log('  → the provider returned no image. Nothing spent that can be priced.');
    return;
  }
  spent += edited.costUsd ?? 0;
  writeFileSync(path.join(OUT, 'arm1-edit-from-swatch.png'), Buffer.from(edited.bytes));
  console.log(`  input_tokens  ${edited.inputTokens}`);
  console.log(`  output_tokens ${edited.outputTokens}`);
  console.log(`  cost          $${(edited.costUsd ?? 0).toFixed(6)}`);
  console.log(`  written       ${path.join(OUT, 'arm1-edit-from-swatch.png')}`);
  console.log(`  spent so far  $${spent.toFixed(6)}\n`);

  if (spent > CEILING_USD) {
    console.log('CEILING reached on the first call. Stopping before the control.');
    return;
  }

  /*
   * ── ARM 2: THE CONTROL ──
   *
   * The same garment, same tier, through the path the product already uses,
   * with the colour named in WORDS. Without it there is nothing to compare the
   * first image against: "the edit produced a garment" is only interesting
   * beside what asking in words produces, and the cost difference is only
   * meaningful against the generation rate on the same day.
   */
  const wordPrompt =
    `${GARMENT} in ${WORD}, laid flat, photographed from directly above on a `
    + `neutral background. No person and no mannequin.`;

  console.log('ARM 2  generations — colour named in words (the current path)');
  const generated = await generateGarmentImage(wordPrompt);
  if (generated === null) {
    console.log('  → the provider returned no image.');
  } else {
    spent += generated.costUsd ?? 0;
    writeFileSync(path.join(OUT, 'arm2-generate-from-word.png'), Buffer.from(generated.bytes));
    console.log(`  input_tokens  ${generated.inputTokens}`);
    console.log(`  output_tokens ${generated.outputTokens}`);
    console.log(`  cost          $${(generated.costUsd ?? 0).toFixed(6)}`);
    console.log(`  written       ${path.join(OUT, 'arm2-generate-from-word.png')}`);
  }

  console.log(`\nTOTAL SPENT  $${spent.toFixed(6)} of $${CEILING_USD.toFixed(4)}`);
  if (edited !== null && generated !== null) {
    const delta = (edited.costUsd ?? 0) - (generated.costUsd ?? 0);
    console.log(
      `EDIT vs GENERATE  $${(edited.costUsd ?? 0).toFixed(6)} vs `
      + `$${(generated.costUsd ?? 0).toFixed(6)} — the swatch costs `
      + `$${delta.toFixed(6)} more per garment `
      + `(${edited.inputTokens - generated.inputTokens} extra input tokens).`,
    );
  }
  console.log(
    '\nTHE SEMANTIC CALL IS MADE BY LOOKING AT arm1. A garment in the swatch '
    + 'colour means the mechanism works; a tinted rectangle means it does not, '
    + 'and the price above is irrelevant.',
  );
  // Sanity: the arithmetic in the report is the same function the product uses.
  console.log(`(cost model check: imageCostUsd(1000, 196) = $${imageCostUsd(1000, 196).toFixed(6)})`);
}

await main();
