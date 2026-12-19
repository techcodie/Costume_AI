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
 * PRINTED — sizes, page and scene counts and milliseconds only. A measurement
 * report is persisted output.
 *
 * ── WHICH SCRIPTS ──
 *
 * Every .pdf, .fdx, .fountain and .txt in SCRIPTS_DIR (default ~/costume-scripts),
 * not in its sub-folders. A file is named by its INDEX, never by its name: a
 * file name can be a title. The index is the file's place in the folder sorted
 * by name, for this run only — adding a file renumbers the ones after it — so
 * its size and page count are printed beside it, to match one run to another.
 *
 * Usage:
 *   npx tsx scripts/parse-timing.mts            5 runs each, plus concurrency
 *   npx tsx scripts/parse-timing.mts --runs 9
 *   SCRIPTS_DIR=/path/to/folder npx tsx scripts/parse-timing.mts
 */
import { readFile, readdir } from 'node:fs/promises';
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
const DIR = process.env['SCRIPTS_DIR'] ?? path.join(HOME, 'costume-scripts');
const SCRIPT_EXT = /\.(pdf|fdx|fountain|txt)$/i;

/** The folder's scripts, sorted by name, each labelled by its place: `#1`, `#2`. The name itself is never kept. */
async function scriptsIn(dir: string): Promise<{ label: string; file: string; pdf: boolean }[]> {
  let names: string[];
  try {
    names = (await readdir(dir, { withFileTypes: true })).filter((e) => (e.isFile() || e.isSymbolicLink()) && SCRIPT_EXT.test(e.name)).map((e) => e.name);
  } catch {
    throw new Error('the scripts folder cannot be read. Set SCRIPTS_DIR to a folder of scripts (default ~/costume-scripts).');
  }
  if (names.length === 0) throw new Error('the scripts folder holds no .pdf, .fdx, .fountain or .txt file. Set SCRIPTS_DIR to a folder of scripts.');
  return names.sort().map((name, i) => ({ label: `#${i + 1}`, file: path.join(dir, name), pdf: /\.pdf$/i.test(name) }));
}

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

  const SCRIPTS = await scriptsIn(DIR);
  process.stdout.write(`${SCRIPTS.length} script${SCRIPTS.length === 1 ? '' : 's'} in SCRIPTS_DIR, named by index\n\n`);
  const rows: string[] = [];
  for (const { label, file, pdf } of SCRIPTS) {
    // A file that cannot be read or parsed is reported by its index and an error CODE only. The error itself is never
    // printed: Node's names the file's path, and a file name can be a title.
    let bytes: Uint8Array;
    let warm: Awaited<ReturnType<typeof parseScreenplay>>;
    try {
      bytes = new Uint8Array(await readFile(file));
      // Warm once, untimed. The first parse pays for module init and JIT, which
      // is a real cost exactly once per process and not what a per-script figure
      // should carry.
      warm = await parseScreenplay(bytes, { diagnostics: false });
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : 'unknown';
      process.stdout.write(`── ${label} ──\n  not timed: it could not be read or parsed (${code})\n\n`);
      rows.push(`  ${label.padEnd(5)} not timed (${code})`);
      continue;
    }

    const totals: number[] = [];
    for (let i = 0; i < RUNS; i += 1) {
      const started = process.hrtime.bigint();
      await parseScreenplay(bytes, { diagnostics: false });
      totals.push(Number(process.hrtime.bigint() - started) / 1e6);
    }

    // The stages are the PDF pipeline's; a text or Final Draft file is timed end to end only.
    const stages: Record<string, number> = pdf ? await timeStages(bytes) : {};
    const stageSum = Object.values(stages).reduce((a, b) => a + b, 0);
    const sorted = [...totals].sort((a, b) => a - b);
    rows.push(`  ${label.padEnd(5)} ${`${(bytes.byteLength / 1024).toFixed(0)} KB`.padStart(9)} ${String(warm.pageCount).padStart(6)} ${String(warm.scenes.length).padStart(7)} ${ms(p50(totals)).padStart(9)}`);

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
    if (!pdf) {
      process.stdout.write('  by stage: PDF only\n\n');
      continue;
    }
    process.stdout.write('  by stage (one run):\n');
    for (const [name, value] of Object.entries(stages).sort((a, b) => b[1] - a[1])) {
      const share = stageSum === 0 ? 0 : (value / stageSum) * 100;
      process.stdout.write(`    ${name.padEnd(20)} ${ms(value).padStart(8)}  ${share.toFixed(1)}%\n`);
    }
    process.stdout.write(`    ${'(sum of stages)'.padEnd(20)} ${ms(stageSum).padStart(8)}\n\n`);
  }

  process.stdout.write('── PER FILE ──\n');
  process.stdout.write(`  ${'file'.padEnd(5)} ${'size'.padStart(9)} ${'pages'.padStart(6)} ${'scenes'.padStart(7)} ${'p50'.padStart(9)}\n`);
  process.stdout.write(`${rows.join('\n')}\n\n`);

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
      process.stdout.write(`── CONCURRENCY (${target.label}, p50 per parse) ──\n`);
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
