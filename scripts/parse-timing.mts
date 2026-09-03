/**
 * HOW LONG A REAL FEATURE ACTUALLY TAKES TO PARSE.
 *
 * ── WHY THIS RUNS AT ALL ──
 *
 * The brief says under 10 seconds per feature film. Nobody has ever measured
 * it, so that number has been carried in prose through every design decision
 * that referenced it. A target nobody has checked is a target nobody can be
 * held to.
 *
 * ── PRE-REGISTERED, SO THE BAND CANNOT MOVE TO FIT THE ANSWER ──
 *
 * Written here before the first run and left unchanged whatever it said:
 *
 *   <= 10s   ON TARGET. The brief's number holds and nothing needs revisiting.
 *   10-60s   THE GOAL NEEDS RESTATING. Not a crisis — a feature parse is a
 *            background job, not a keystroke — but "under 10 seconds" would be
 *            a claim the product does not meet and should stop being repeated.
 *   > 60s    THE ARCHITECTURE NEEDS REVISITING. At a minute a synchronous
 *            upload-and-wait is the wrong shape and the parse has to become a
 *            job with a progress surface.
 *
 * ── WHAT IT MEASURES, AND WHY BY STAGE ──
 *
 * "10 seconds" is unactionable. Ten seconds of PDF extraction and ten seconds
 * of scene splitting are different products with different fixes, so every
 * stage is timed separately and the total is their sum plus the harness.
 *
 * ── AND WHAT IT DELIBERATELY DOES NOT MEASURE ──
 *
 * THE LLM LEG IS NOT RE-RUN. Costs and latencies are already recorded in the
 * development database from earlier runs and are reported from there; there is
 * roughly $2.40 of credit left and a benchmark is not what it is for.
 *
 * Real scripts are read where they live, outside the tree. NOTHING FROM THEM IS
 * PRINTED — sizes, scene counts and milliseconds only, named SCRIPT-A and
 * SCRIPT-B. A measurement report is persisted output.
 *
 * Usage:
 *   npx tsx scripts/parse-timing.mts            5 runs each, plus concurrency
 *   npx tsx scripts/parse-timing.mts --runs 9
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { cpus, loadavg, totalmem, arch } from 'node:os';

import { parseScreenplay } from '../packages/screenplay-parser/src/parse.js';
import { extractPdf } from '../packages/screenplay-parser/src/extract/pdf.js';
import { markPageFurniture } from '../packages/screenplay-parser/src/layout/cleanup.js';
import { markTitlePage } from '../packages/screenplay-parser/src/layout/titlePage.js';
import { analyzeMargins } from '../packages/screenplay-parser/src/layout/margins.js';
import { classifyLines, promoteSluglines } from '../packages/screenplay-parser/src/layout/classify.js';

const HOME = process.env['HOME'] ?? '';
const SCRIPTS: { label: string; file: string }[] = [
  { label: 'SCRIPT-A', file: path.join(HOME, 'costume-scripts', 'b6e79db9.pdf') },
  { label: 'SCRIPT-B', file: path.join(HOME, 'costume-scripts', '7c6e7a09-72bb-4a54-b922-5244c198865a.pdf') },
];

const at = (flag: string): string | null => {
  const i = process.argv.indexOf(flag);
  return i === -1 ? null : (process.argv[i + 1] ?? null);
};
const RUNS = Number(at('--runs') ?? '5');

const ms = (n: number) => `${n.toFixed(0)}ms`;

/** p50 by ORDER STATISTIC, not by averaging — one slow run must not move it. */
function p50(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

async function timeStages(bytes: Uint8Array): Promise<Record<string, number>> {
  const t: Record<string, number> = {};
  const mark = async <T>(name: string, fn: () => T | Promise<T>): Promise<T> => {
    const started = process.hrtime.bigint();
    const out = await fn();
    t[name] = Number(process.hrtime.bigint() - started) / 1e6;
    return out;
  };

  /*
   * The stages are re-run here in the same order `parse.ts` runs them, so the
   * numbers describe the real pipeline rather than a rearrangement of it. The
   * SUM is reported beside the end-to-end figure: if they diverge, this
   * breakdown has drifted from the pipeline and the split is not to be trusted.
   */
  const doc = await mark('pdf extraction', () => extractPdf(bytes, {}));
  await mark('page furniture', () => markPageFurniture(doc.lines, { hasFormFeeds: false }));
  await mark('title page', () => markTitlePage(doc.lines, { paginationKnown: doc.pageCount > 1 }));
  const margins = await mark('margin analysis', () => analyzeMargins(doc.lines, 612));
  await mark('classification', () => classifyLines(doc.lines, margins.profile));
  await mark('slugline promotion', () => promoteSluglines(doc.lines, margins.profile));
  return t;
}

async function main(): Promise<void> {
  process.stdout.write('── MACHINE ──\n');
  process.stdout.write(`  ${cpus()[0]?.model ?? 'unknown'} · ${cpus().length} cores · ${arch()}\n`);
  process.stdout.write(`  ${(totalmem() / 1024 ** 3).toFixed(0)} GB RAM\n`);
  process.stdout.write(`  load average at start: ${loadavg().map((l) => l.toFixed(2)).join(' ')}\n`);
  process.stdout.write(
    '  NOT A QUIET MACHINE, and that is stated rather than corrected for: a\n'
    + '  browser, a dev stack and this agent are running. Read every number below\n'
    + '  as an upper bound on this hardware.\n\n',
  );

  for (const { label, file } of SCRIPTS) {
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await readFile(file));
    } catch {
      process.stdout.write(`${label}: not on disk, skipped\n\n`);
      continue;
    }

    // Warm once, untimed. The first parse pays for module init and JIT, which
    // is a real cost exactly once per process and not what a per-script figure
    // should carry.
    const warm = await parseScreenplay(bytes, { diagnostics: false });

    const totals: number[] = [];
    for (let i = 0; i < RUNS; i += 1) {
      const started = process.hrtime.bigint();
      await parseScreenplay(bytes, { diagnostics: false });
      totals.push(Number(process.hrtime.bigint() - started) / 1e6);
    }

    const stages = await timeStages(bytes);
    const stageSum = Object.values(stages).reduce((a, b) => a + b, 0);
    const sorted = [...totals].sort((a, b) => a - b);

    process.stdout.write(`── ${label} ──\n`);
    process.stdout.write(
      `  ${(bytes.byteLength / 1024).toFixed(0)} KB · ${warm.pageCount} pages · `
      + `${warm.scenes.length} scenes · ${warm.lines.length} lines\n`,
    );
    process.stdout.write(
      `  end to end, ${RUNS} runs:  p50 ${ms(p50(totals))}   `
      + `min ${ms(sorted[0] ?? 0)}   max ${ms(sorted[sorted.length - 1] ?? 0)}   `
      + `spread ${ms((sorted[sorted.length - 1] ?? 0) - (sorted[0] ?? 0))}\n`,
    );
    process.stdout.write('  by stage (one run):\n');
    for (const [name, value] of Object.entries(stages).sort((a, b) => b[1] - a[1])) {
      const share = stageSum === 0 ? 0 : (value / stageSum) * 100;
      process.stdout.write(`    ${name.padEnd(20)} ${ms(value).padStart(8)}  ${share.toFixed(1)}%\n`);
    }
    process.stdout.write(`    ${'(sum of stages)'.padEnd(20)} ${ms(stageSum).padStart(8)}\n\n`);
  }

  /*
   * ── CONCURRENCY, AS A SHAPE ──
   *
   * Not an absolute: this box has 8 cores and the target has 2, so the useful
   * output is HOW p50 DEGRADES with parallelism, not the number at which it
   * does. A curve transfers; a threshold does not.
   */
  const target = SCRIPTS[0];
  if (target !== undefined) {
    let bytes: Uint8Array | null = null;
    try { bytes = new Uint8Array(await readFile(target.file)); } catch { bytes = null; }
    if (bytes !== null) {
      process.stdout.write('── CONCURRENCY (SCRIPT-A, p50 per parse) ──\n');
      const single = p50(await Promise.all([timeOne(bytes)]));
      for (const n of [1, 2, 4, 8]) {
        const runs = await Promise.all(Array.from({ length: n }, () => timeOne(bytes)));
        const median = p50(runs);
        process.stdout.write(
          `  ${String(n).padStart(2)} at once   p50 ${ms(median).padStart(9)}   `
          + `${(median / single).toFixed(2)}x single\n`,
        );
      }
    }
  }
}

async function timeOne(bytes: Uint8Array): Promise<number> {
  const started = process.hrtime.bigint();
  await parseScreenplay(bytes, { diagnostics: false });
  return Number(process.hrtime.bigint() - started) / 1e6;
}

await main();
