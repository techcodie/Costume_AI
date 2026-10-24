/**
 * DOES editGarmentImage PLACE A DESCRIBED PRINT/EMBROIDERY REALISTICALLY ON
 * A REAL GARMENT PHOTO, OR DOES IT JUST REDRAW THE GARMENT?
 *
 * ── WHY THIS QUESTION, AND WHY IT IS SEPARATE FROM THE SWATCH QUESTION ──
 *
 * `scripts/swatch-probe.mts` already asks "does a flat colour swatch as the
 * image-to-edit produce a garment in that colour" — a COLOUR question. This
 * is a DIFFERENT question: given a REAL PHOTOGRAPHED GARMENT as the image to
 * edit, does asking for a print/embroidery IN WORDS produce something that
 * reads as sitting on that actual photo (fabric fold, lighting, perspective)
 * — which is the whole of what a production team means by "well placed and
 * realistic", the exact bar this probe exists to check against.
 *
 * ── THE LIMIT THIS PROBE DELIBERATELY DOES NOT TEST ──
 *
 * `editGarmentImage` takes exactly ONE reference image (the file header on
 * that function says why: "sending several swatches... is a plate, and a
 * plate cannot say WHICH swatch governed which garment"). That means THIS
 * probe can only ask for a print DESCRIBED IN WORDS ("an embroidered compass
 * rose on the left chest") — it cannot hand the model an actual uploaded
 * logo/print graphic and ask for THAT EXACT graphic to be placed, because
 * there is no second image slot in the current call shape to put it in.
 * Whether that second slot can be added (multi-image input to the same
 * provider, not a second provider) is a real, separate, open question this
 * probe does not answer — reusing a specific uploaded print graphic
 * faithfully is a harder, different capability than describing one, and is
 * worth its own measurement once this simpler question has an answer.
 *
 * ── ONE CALL, ONE GARMENT PHOTO, ONE INSTRUCTION ──
 *
 * Same discipline swatch-probe.mts already states for itself: not a plate,
 * so the result cannot be ambiguous about which instruction produced which
 * image.
 *
 * ── WHAT IT PRINTS ──
 *
 * The provider's own usage numbers and the cost computed from them, plus
 * both images written to disk so the judgement ("does this read as real, or
 * as a sticker") is made by looking at the two side by side, not asserted by
 * this script.
 *
 * Usage:
 *   OPENAI_API_KEY=… npx tsx scripts/print-placement-probe.mts \
 *     --photo path/to/real-garment-photo.jpg \
 *     --instruction "Add an embroidered compass rose logo, left chest, matching the fabric's folds and lighting." \
 *     [--garment-name "a plain crewneck t-shirt"]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { editGarmentImage } from '../apps/api/src/images/provider.js';
import { imageCostUsd } from '../apps/api/src/images/garment-image.js';

function arg(name: string, fallback: string | null): string | null {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? fallback) : fallback;
}

function contentTypeFor(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

const PHOTO = arg('photo', null);
const INSTRUCTION = arg('instruction', null);
const GARMENT_NAME = arg('garment-name', 'this garment');

/** Same shape swatch-probe.mts enforces, for the same reason: stop before
 * spending more than expected rather than assuming the rate held. */
const CEILING_USD = 0.05;

async function main(): Promise<void> {
  if (PHOTO === null || INSTRUCTION === null) {
    console.error(
      'Usage: OPENAI_API_KEY=… npx tsx scripts/print-placement-probe.mts '
      + '--photo <real garment photo> --instruction "<what to add, and where>" '
      + '[--garment-name "<what it is>"]',
    );
    process.exitCode = 1;
    return;
  }

  const out = path.join(process.cwd(), 'tmp', 'print-placement-probe');
  mkdirSync(out, { recursive: true });

  const bytes = readFileSync(PHOTO);
  const contentType = contentTypeFor(PHOTO);
  writeFileSync(path.join(out, `input${path.extname(PHOTO)}`), bytes);
  console.log(`photo   ${PHOTO} → ${bytes.length} bytes, ${contentType}`);
  console.log(`ceiling $${CEILING_USD.toFixed(4)}\n`);

  /*
   * The instruction names the garment by what it already is (supplied by
   * the caller, from the real photo) rather than re-describing it — asking
   * the model to also redraw "a t-shirt" when a real t-shirt is already in
   * the reference image is the opposite of what this probe is testing.
   */
  const prompt =
    `This is a real photograph of ${GARMENT_NAME}. Keep the garment, the body position, `
    + `the fabric, the lighting and the background EXACTLY as photographed. `
    + `${INSTRUCTION} The result must look like an unaltered photograph, not an illustration.`;

  console.log('CALL  editGarmentImage — real photo as the image to edit, print described in words');
  const edited = await editGarmentImage(prompt, {
    bytes, filename: path.basename(PHOTO), contentType,
  });
  if (edited === null) {
    console.log('  → the provider returned no image. Nothing spent that can be priced.');
    return;
  }

  const outPath = path.join(out, 'result.png');
  writeFileSync(outPath, Buffer.from(edited.bytes));
  console.log(`  input_tokens  ${edited.inputTokens}`);
  console.log(`  output_tokens ${edited.outputTokens}`);
  console.log(`  cost          $${(edited.costUsd ?? 0).toFixed(6)}`);
  console.log(`  written       ${outPath}`);

  if ((edited.costUsd ?? 0) > CEILING_USD) {
    console.log(`\nABOVE the $${CEILING_USD.toFixed(4)} ceiling — note this before running it again.`);
  }

  console.log(
    `\nTHE JUDGEMENT IS MADE BY LOOKING, side by side: ${path.join(out, `input${path.extname(PHOTO)}`)} `
    + `vs ${outPath}. Does the added print/embroidery sit on the fabric's own folds and lighting, or `
    + 'does it read as pasted on? Does anything ELSE in the photo change that should not have '
    + '(the garment\'s own shape, the background, the body)? Both are real failure modes for a '
    + 'photo-edit model, not only the first.\n'
    + '(cost model check — same function the product uses: '
    + `imageCostUsd(1000, 1756) = $${imageCostUsd(1000, 1756).toFixed(6)})`,
  );
}

await main();
