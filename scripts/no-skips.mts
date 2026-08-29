/**
 * FAIL ON ANY SKIPPED TEST, AND ON A SUITE THAT SHRANK.
 *
 * ── WHY THIS EXISTS ──
 *
 * The runner's headline counts passes and skips separately and treats neither
 * as failure:
 *
 *     Tests  29 passed | 5 skipped (34)
 *
 * That line was the entire report of five tests — written specifically to prove
 * costume boundaries work over HTTP — never executing, because their
 * `beforeAll` asserted the wrong status code. The word "failed" does not appear
 * in it. A skip is a MISSING RESULT: neither a pass nor a failure, and putting
 * it beside "passed" invites it to be read as one.
 *
 * ── WHY THERE IS NO ALLOW-LIST ──
 *
 * The standing rule is that nothing may `skip`, `skipIf` or `runIf` on a
 * missing key, service or file — a test that stands down reports success while
 * verifying nothing. If no skip is ever legitimate, then ANY skip is unintended
 * by definition, and "zero skips" needs no exceptions to maintain. The moment
 * somebody adds a legitimate skip they will have to argue for it here, which is
 * the correct place to have that argument.
 *
 * ── AND WHY THE COUNTS ARE ALSO PINNED ──
 *
 * Zero skips does not catch a suite that vanished. A file that throws at import
 * runs no tests, skips none, and reports success for a smaller total. The
 * expected count makes a shrinking suite fail; adding a test means updating the
 * number deliberately, in the same commit that adds it.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Every suite, with the number of tests it must run.
 *
 * Update these when you add a test. If that feels like friction, it is the
 * intended amount: the alternative is a suite that can quietly shrink to
 * nothing while its summary still says "passed".
 */
const SUITES: { dir: string; expected: number }[] = [
  // +5: lines-per-page  +1: a4 fixture  +1: parser-baseline set assertion
  { dir: 'packages/screenplay-parser', expected: 196 },
  // +9: test/normalise-item.test.ts
  { dir: 'packages/llm', expected: 178 },
  // +8: scope/provenance/length constraints  +3: garment_count constraints
  // +28 at the measurement integration merge: the constraint audit for the
  // measurement tables (character_measurements, costumes,
  // measurement_specifications, pom_definitions, specification_poms,
  // specification_pom_values), alongside the condition-state additions that
  // landed in the same window. The 245 baseline was already stale by then —
  // the run that would have caught it never reached this step, because
  // `pnpm test` failed ahead of it.
  { dir: 'packages/db', expected: 273 },
  // +7: migration-drift  +6: cast-scope  +4: staleness  +5: costume-identity  +7: premises  +14: prompt-invents-nothing  +3: edited prompt  +2: mixed-scope ceiling  +6: image-estimate
  // +93 at the measurement integration merge, and it attributes exactly:
  // test/measurement-specs.test.ts (70) + test/characters.test.ts (23).
  { dir: 'apps/api', expected: 501 },
];

const ESC = String.fromCharCode(27);
const red = (s: string) => `${ESC}[31m${s}${ESC}[0m`;
const dim = (s: string) => `${ESC}[2m${s}${ESC}[0m`;

interface Summary {
  numTotalTests: number;
  numPassedTests: number;
  numPendingTests: number;
  numFailedTests: number;
}

let failed = false;

for (const suite of SUITES) {
  const run = spawnSync('npx', ['vitest', 'run', '--reporter=json'], {
    cwd: path.join(ROOT, suite.dir),
    encoding: 'utf8',
    env: process.env,
    maxBuffer: 64 * 1024 * 1024,
  });

  /*
   * The JSON reporter writes the object to stdout, but a crashing suite writes
   * a stack there instead. Parse defensively and treat unparseable as FAILURE —
   * "I could not tell" is not "it passed", which is the whole subject of this
   * file.
   */
  let summary: Summary | null = null;
  try {
    const start = run.stdout.indexOf('{');
    if (start >= 0) summary = JSON.parse(run.stdout.slice(start)) as Summary;
  } catch {
    summary = null;
  }

  if (summary === null) {
    failed = true;
    process.stdout.write(red(`  ${suite.dir}: could not read a result\n`));
    process.stdout.write(dim(`${(run.stderr || run.stdout).slice(0, 800)}\n`));
    continue;
  }

  const { numTotalTests: total, numPendingTests: skipped, numFailedTests: failures } = summary;
  const problems: string[] = [];
  if (skipped > 0) {
    problems.push(
      `${skipped} SKIPPED. A skip is a missing result, not a pass. Nothing in this `
      + 'repo may skip conditionally — see docs/parser-design.md section 3.',
    );
  }
  if (failures > 0) problems.push(`${failures} failed`);
  if (total !== suite.expected) {
    problems.push(
      `ran ${total} tests, expected ${suite.expected}. `
      + (total < suite.expected
        ? 'A suite that shrank silently is the failure this check exists for — a file '
          + 'throwing at import runs nothing, skips nothing, and still reports success.'
        : 'If you added tests, update the expected count in scripts/no-skips.mts.'),
    );
  }

  if (problems.length > 0) {
    failed = true;
    process.stdout.write(red(`  ${suite.dir}\n`));
    for (const problem of problems) process.stdout.write(red(`      ${problem}\n`));
  } else {
    process.stdout.write(`  ${suite.dir}: ${total} tests, 0 skipped\n`);
  }
}

if (failed) {
  process.stdout.write(red('\n  SKIP/COUNT CHECK FAILED\n'));
  process.exit(1);
}
process.stdout.write(dim('\n  every suite ran its full complement, nothing skipped\n'));
