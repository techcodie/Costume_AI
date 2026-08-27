/**
 * IS THE EARRING PROBLEM THE PROMPT, OR THE STORAGE?
 *
 * Measured last turn, real images: a coat fills 94.5% of its frame and a watch
 * 95.3%, but pearl stud earrings fill 35.2% — so in a 271px cell the earrings
 * read at ~103px. The proposed fix was to crop the stored image to its
 * subject, which changes what is STORED.
 *
 * Before doing that: the template never tells the model to fill the frame with
 * a SMALL object. It says "filling the frame", which a coat satisfies by being
 * a coat. This tests whether saying it explicitly is enough.
 *
 * ── ONE ATTEMPT, MEASURED, NOT A TUNING EXERCISE ──
 *
 * One variant, two images, reported whether it worked or not. A prompt does
 * not become the default because it reads better — and it does not get retried
 * until it passes, either, because that is how a template comes to be believed
 * on evidence nobody counted.
 *
 * ── AND A CONTROL ──
 *
 * The watch already fills its frame. If the variant helps the earrings it must
 * not hurt the watch, and without a control a regression there would be
 * invisible.
 *
 * The default template is NOT changed by this script. Promotion is a separate
 * decision made on these numbers.
 *
 * Usage:  OPENAI_API_KEY=… npx tsx scripts/fills-the-frame.mts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { generateGarmentImage } from '../apps/api/src/images/provider.js';
import { promptFor } from '../apps/api/src/images/garment-image.js';

/** The one being fixed, and the one that must not break. */
const ITEMS = ['pearl stud earrings', 'watch'];

/**
 * THE VARIANT, APPENDED TO THE MEASURED TEMPLATE.
 *
 * Additive rather than a rewrite, so anything that changes is attributable to
 * this sentence. Rewriting the template would make the comparison meaningless.
 */
/*
 * NO LOCAL COPY OF THE CLAUSE. The first version of this script held its own
 * wording, measured that, and the template guard then refused it — `tight` and
 * `thin` are vocabulary words — so what shipped was NOT what was measured.
 * Calling `promptFor` means the text measured is the text sent.
 */

const CEILING_USD = 0.05;
const OUT = path.join(process.cwd(), 'tmp', 'fills-the-frame');

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  let spent = 0;

  for (const item of ITEMS) {
    if (spent >= CEILING_USD) {
      console.log(`CEILING reached before ${item}. Stopping.`);
      return;
    }
    const prompt = promptFor(item, [], false);
    const image = await generateGarmentImage(prompt);
    if (image === null) {
      console.log(`${item}: the provider returned no image.`);
      continue;
    }
    spent += image.costUsd ?? 0;
    const file = path.join(OUT, `${item.replace(/\s+/g, '-')}.png`);
    writeFileSync(file, Buffer.from(image.bytes));
    console.log(
      `${item.padEnd(22)} input ${String(image.inputTokens).padStart(4)}  `
      + `$${(image.costUsd ?? 0).toFixed(6)}  -> ${file}`,
    );
  }
  console.log(`\nTOTAL SPENT  $${spent.toFixed(6)} of $${CEILING_USD.toFixed(4)}`);
  console.log('Measure with: npx tsx scripts/cell-legibility.mts tmp/fills-the-frame/*.png');
}

await main();
