/**
 * THE CELL FLOOR IS SET BY THE HARDEST ITEM, NOT THE TYPICAL ONE.
 *
 * A 230px cell holding a flat-lay coat is legible. The same cell holding a
 * watch, a ring or a pair of earrings is the open question, and those are not
 * edge cases in this data — counted across both scripts' current looks:
 *
 *     watch      71    the MOST COMMON accessory, more common than belt
 *     ring        9
 *     earrings    4
 *     cufflinks   1
 *
 * So the hardest item type is also the commonest one, and measuring an average
 * garment would set the floor from the easy end.
 *
 * Existing images were checked first and are all large: jacket, bomber jacket,
 * t-shirt, belt. None is a small accessory, so two are generated here — the
 * commonest small item and the smallest one.
 *
 * Usage:  OPENAI_API_KEY=… npx tsx scripts/hardest-cell.mts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { generateGarmentImage } from '../apps/api/src/images/provider.js';
import { promptFor } from '../apps/api/src/images/garment-image.js';

/** The commonest small item, and the smallest. Neither has a chosen colour. */
const ITEMS = ['watch', 'pearl stud earrings'];

/** Two word-path images at the measured rate is about $0.0121. */
const CEILING_USD = 0.15;

const OUT = path.join(process.cwd(), 'tmp', 'hardest-cell');

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  let spent = 0;

  for (const item of ITEMS) {
    if (spent >= CEILING_USD) {
      console.log(`CEILING reached before ${item}. Stopping.`);
      return;
    }
    // The product's own template, so what is measured is what a cell shows.
    const image = await generateGarmentImage(promptFor(item, [], false));
    if (image === null) {
      console.log(`${item}: the provider returned no image.`);
      continue;
    }
    spent += image.costUsd ?? 0;
    const file = path.join(OUT, `${item.replace(/\s+/g, '-')}.png`);
    writeFileSync(file, Buffer.from(image.bytes));
    console.log(
      `${item.padEnd(20)} input ${String(image.inputTokens).padStart(4)}  `
      + `output ${image.outputTokens}  $${(image.costUsd ?? 0).toFixed(6)}  -> ${file}`,
    );
  }
  console.log(`\nTOTAL SPENT  $${spent.toFixed(6)} of $${CEILING_USD.toFixed(4)}`);
}

await main();
