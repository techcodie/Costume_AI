/**
 * IS THE SWATCH'S ADVANTAGE UNIFORM, OR CONCENTRATED IN THE DARKS?
 *
 * ── WHY THIS IS THE QUESTION AND NOT "IS THE SWATCH BETTER" ──
 *
 * One pair already showed a swatch beating a word 4.08 to 27.24 on a wine.
 * Repeating that proves nothing new. What decides whether the swatch becomes
 * the default is the SHAPE of the advantage: a uniform 6.7x argues for
 * switching everything, while a large gap on darks and a small one on
 * mid-tones argues for switching conditionally and leaving the cheap path
 * where it already works.
 *
 * The prior is that this model crushes darks — eight blacks of sixteen on an
 * earlier run, unspecified garments landing in a neutral band, and now a wine
 * 27 dE off. Five colours are chosen to make that visible if it is there:
 * light, mid-saturated, dark, muted, near-neutral.
 *
 * ── THE COLOUR WORD IS WITHHELD FROM THE SWATCH ARM ──
 *
 * If the prompt named the colour, a correct result could not distinguish "it
 * read the swatch" from "it read the word", and the comparison would be
 * meaningless. That is what made the first result mean anything, so it is
 * preserved exactly.
 *
 * ── ONE GARMENT ACROSS ALL FIVE ──
 *
 * The same overcoat every time, so colour is the only variable. Varying the
 * garment too would confound "the model is bad at navy" with "the model is bad
 * at navy trousers".
 *
 * Usage:  OPENAI_API_KEY=… npx tsx scripts/swatch-range.mts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { editGarmentImage, generateGarmentImage } from '../apps/api/src/images/provider.js';
import { swatchPng } from '../apps/api/src/images/swatch.js';
import { IMAGE_MODEL, IMAGE_QUALITY, IMAGE_SIZE } from '../apps/api/src/images/garment-image.js';
import { fidelity } from './colour-measure.mts';

/** The garment, held constant so colour is the only variable. */
const GARMENT = 'a single-breasted wool overcoat';

/**
 * Five colours spanning where this model plausibly behaves differently.
 *
 * Every hex is the representative already in `apps/web/lib/colour-names.ts`,
 * so these are the exact values the picker would send — not points invented
 * for a probe.
 */
const COLOURS: { word: string; hex: string; band: string }[] = [
  { word: 'cream',   hex: '#fffdd0', band: 'light' },
  { word: 'emerald', hex: '#50c878', band: 'mid saturated' },
  { word: 'navy',    hex: '#000080', band: 'dark' },
  { word: 'sage',    hex: '#9caf88', band: 'muted' },
  { word: 'taupe',   hex: '#b38b6d', band: 'near-neutral' },
];

/**
 * HARD CEILING, CHECKED BEFORE EVERY CALL.
 *
 * Projected at the measured rate this is about $0.087, but the rate is n=1 on
 * each arm — so the run stops on the actual running total rather than on the
 * projection. A ceiling that trusts the estimate it is meant to guard is not a
 * ceiling.
 */
const CEILING_USD = 0.10;

const OUT = path.join(process.cwd(), 'tmp', 'swatch-range');

interface Arm {
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
  deltaE: number | null;
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  console.log(`model    ${IMAGE_MODEL}, quality ${IMAGE_QUALITY}, ${IMAGE_SIZE}`);
  console.log('rate     $5/1M input tokens, $30/1M output tokens');
  console.log(`ceiling  $${CEILING_USD.toFixed(4)}`);
  console.log(`plan     ${COLOURS.length} colours x 2 arms = ${COLOURS.length * 2} images\n`);

  let spent = 0;
  const rows: { band: string; word: string; hex: string; word_arm: Arm | null; swatch_arm: Arm | null }[] = [];
  /** Colours whose arms did not both run. Reported, never silently dropped. */
  const incomplete: string[] = [];

  for (const c of COLOURS) {
    const swatch = swatchPng(c.hex);
    if (swatch === null) { incomplete.push(`${c.word}: unparseable hex`); continue; }
    writeFileSync(path.join(OUT, `${c.word}-swatch.png`), swatch);

    let wordArm: Arm | null = null;
    let swatchArm: Arm | null = null;

    // ── ARM A: the current path. The colour named in words.
    if (spent < CEILING_USD) {
      const wordPrompt =
        `${GARMENT} in ${c.word}, laid flat, photographed from directly above `
        + `on a neutral background. No person and no mannequin.`;
      const g = await generateGarmentImage(wordPrompt);
      if (g !== null) {
        const file = path.join(OUT, `${c.word}-arm-word.png`);
        writeFileSync(file, Buffer.from(g.bytes));
        spent += g.costUsd ?? 0;
        wordArm = {
          costUsd: g.costUsd ?? 0, inputTokens: g.inputTokens,
          outputTokens: g.outputTokens, deltaE: fidelity(file, c.hex),
        };
      }
    }

    // ── ARM B: the swatch as the image to edit, with the WORD WITHHELD.
    if (spent < CEILING_USD) {
      const editPrompt =
        `The attached image is a flat colour reference, not a picture to modify. `
        + `Draw ${GARMENT} in exactly that colour, laid flat, photographed from `
        + `directly above on a neutral background. No person and no mannequin.`;
      const e = await editGarmentImage(editPrompt, {
        bytes: swatch, filename: 'swatch.png', contentType: 'image/png',
      });
      if (e !== null) {
        const file = path.join(OUT, `${c.word}-arm-swatch.png`);
        writeFileSync(file, Buffer.from(e.bytes));
        spent += e.costUsd ?? 0;
        swatchArm = {
          costUsd: e.costUsd ?? 0, inputTokens: e.inputTokens,
          outputTokens: e.outputTokens, deltaE: fidelity(file, c.hex),
        };
      }
    }

    if (wordArm === null || swatchArm === null) {
      incomplete.push(`${c.word}: ${wordArm === null ? 'word arm' : ''}${wordArm === null && swatchArm === null ? ' and ' : ''}${swatchArm === null ? 'swatch arm' : ''} did not run`);
    }
    rows.push({ band: c.band, word: c.word, hex: c.hex, word_arm: wordArm, swatch_arm: swatchArm });
    console.log(
      `${c.band.padEnd(14)} ${c.word.padEnd(8)} ${c.hex}  `
      + `word dE ${(wordArm?.deltaE ?? NaN).toFixed(2).padStart(6)}  `
      + `swatch dE ${(swatchArm?.deltaE ?? NaN).toFixed(2).padStart(6)}  `
      + `spent $${spent.toFixed(6)}`,
    );
  }

  console.log('\n── PER COLOUR ──');
  console.log('band            word      hex       word dE   swatch dE   gain   word $     swatch $');
  for (const r of rows) {
    const w = r.word_arm?.deltaE;
    const s = r.swatch_arm?.deltaE;
    const gain = w !== null && w !== undefined && s !== null && s !== undefined && s > 0
      ? `${(w / s).toFixed(1)}x` : '—';
    console.log(
      `${r.band.padEnd(15)} ${r.word.padEnd(9)} ${r.hex}  `
      + `${(w ?? NaN).toFixed(2).padStart(7)}   ${(s ?? NaN).toFixed(2).padStart(9)}  `
      + `${gain.padStart(5)}   $${(r.word_arm?.costUsd ?? 0).toFixed(6)}  $${(r.swatch_arm?.costUsd ?? 0).toFixed(6)}`,
    );
  }

  const wordDeltas = rows.map((r) => r.word_arm?.deltaE).filter((d): d is number => typeof d === 'number');
  const swatchDeltas = rows.map((r) => r.swatch_arm?.deltaE).filter((d): d is number => typeof d === 'number');
  const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);

  console.log('\n── SUMMARY ──');
  console.log(`n              ${wordDeltas.length} word arms, ${swatchDeltas.length} swatch arms`);
  console.log(`mean dE        word ${mean(wordDeltas).toFixed(2)}  swatch ${mean(swatchDeltas).toFixed(2)}`);
  console.log(`worst word dE  ${Math.max(...wordDeltas).toFixed(2)}`);
  console.log(`worst swatch dE ${Math.max(...swatchDeltas).toFixed(2)}`);
  console.log(`inside dE 10   word ${wordDeltas.filter((d) => d < 10).length}/${wordDeltas.length}, `
    + `swatch ${swatchDeltas.filter((d) => d < 10).length}/${swatchDeltas.length}`);
  console.log(`TOTAL SPENT    $${spent.toFixed(6)} of $${CEILING_USD.toFixed(4)}`);

  /*
   * ANY COLOUR THAT DID NOT COMPLETE IS NAMED. A mean over four colours
   * printed as though it were five is the reporting failure this repo keeps
   * writing rules about.
   */
  if (incomplete.length > 0) {
    console.log('\nINCOMPLETE — these did not contribute both arms:');
    for (const line of incomplete) console.log(`  ${line}`);
  } else {
    console.log('\nAll colours contributed both arms.');
  }
}

await main();
