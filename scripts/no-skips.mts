/**
 * FAIL ON ANY SKIPPED TEST, AND ON A TEST FILE THAT PRODUCED NO RESULT.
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
 * ── AND WHY THIS ENUMERATES FILES RATHER THAN PINNING A TOTAL ──
 *
 * Zero skips does not catch a suite that VANISHED: a file that throws at import
 * runs no tests, skips none, and still reports success for a smaller total.
 *
 * That was guarded by an expected count per suite, and the count was a PROXY.
 * The thing it was standing in for is not a fact about a total — it is a fact
 * about a FILE, so this asserts the file directly:
 *
 *     EVERY TEST FILE ON DISK PRODUCED AT LEAST ONE RESULT.
 *
 * The count cost real time and would have gone on costing it. Every contributor
 * who adds a test has to update it, and two contributors working concurrently
 * each compute a DIFFERENT correct value from their own tree — neither wrong,
 * both stale the moment the other lands. That is not hypothetical: one branch
 * computed 507 for `apps/api` while `main` computed 501, and the first attempt
 * to merge them resolved silently to one contributor's number.
 *
 * Enumeration costs nothing on either side. Adding a file adds it to both sets;
 * deleting one removes it from both. Two people cannot compute different
 * correct values because there is no value.
 *
 * ── WHAT THIS TRADES AWAY, STATED ──
 *
 * The old equality also caught a test file DELETED DELIBERATELY. This does not.
 * That is the acceptable half: a deleted file is a line in a diff with a
 * filename attached, and review is the right place to ask about it. The failure
 * that needs a machine is the invisible one — a file still present, still
 * imported, silently producing nothing.
 *
 * A LOW FLOOR REMAINS, against the enumeration itself going vacuous. "No test
 * files found" must fail rather than pass, or this check would be at its
 * greenest exactly when it had stopped looking at anything.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Every suite that runs under vitest. No numbers: see the header. */
const SUITES: string[] = [
  'packages/screenplay-parser',
  'packages/llm',
  'packages/db',
  'apps/api',
  // The web app's unit tests (pure logic in lib/), run by vitest from their own folder.
  'apps/web/unit',
];

/**
 * ── AND THE PLAYWRIGHT SUITE, WHICH THIS DID NOT COVER ──
 *
 * `apps/web` was outside this script entirely, and that was the biggest hole in
 * it: of the 22 test files added across the branches merged into
 * `integration/all`, SEVENTEEN are Playwright specs here. So the gate written
 * to catch a silently orphaned test file did not look at the files most likely
 * to be one.
 *
 * ── WHY `--list` RATHER THAN A SECOND FULL RUN ──
 *
 * The question this script asks is "did the runner SEE every file on disk",
 * and `--list` answers exactly that: Playwright loads every spec file,
 * collects its tests, and reports them without executing anything. It catches
 * both failure modes the header names — a file outside `testMatch`, and a file
 * that THROWS AT IMPORT, which surfaces in the `errors` array because
 * collection could not load it.
 *
 * Re-running the suite would answer the same question in twenty minutes
 * instead of two seconds, after `pnpm test` has already run it once.
 *
 * ── WHAT THIS DOES NOT COVER, SAID PLAINLY ──
 *
 * A RUNTIME skip — `test.skip()` called inside a test body on a condition — is
 * invisible to `--list`, because the body never runs. Statically declared
 * skips (`test.skip(...)` at declaration, `test.fixme`) ARE visible as
 * annotations and are refused below.
 *
 * That gap is narrower than it sounds: `pnpm test` runs the real suite and
 * Playwright's own headline reports skips, so a runtime skip is visible there.
 * What was invisible everywhere until now is the ORPHANED FILE, and that is
 * what this closes.
 *
 * NO COUNTS, for the reason in the header: the enumeration is the check, and a
 * number every contributor has to edit is a merge conflict waiting to happen.
 */
/*
 * ── AND EVERY CONFIG A SPEC FILE CAN BELONG TO ──
 *
 * A spec kept out of the full run on purpose is still a spec file on disk. The
 * no-break sweep (apps/web/sweep/) runs only under its own config
 * (playwright.sweep.config.ts), because it takes well over an hour and stays red
 * until its findings are worked through; the picture tour (apps/web/tour/) runs
 * only under playwright.tour.config.ts, because it photographs every page for a
 * person to judge. A config's listing is what proves the
 * runner can see it, and loading it is what proves it does not throw at import —
 * so every config is listed, and the files they collect BETWEEN THEM are what is
 * compared with the files on disk. A file neither collects is still a failure.
 */
const PLAYWRIGHT_SUITES: { dir: string; configs: string[] }[] = [
  { dir: 'apps/web', configs: ['playwright.config.ts', 'playwright.sweep.config.ts', 'playwright.tour.config.ts'] },
];

/**
 * THE BACKSTOP, AND THE ONLY LITERAL LEFT.
 *
 * Not a tally — it never grows with the suite and no contributor has to touch
 * it when they add a test. It exists so a broken enumeration fails loudly
 * instead of reporting "0 of 0 files missing", which is what a vacuous guard
 * looks like from the outside.
 */
const MIN_TEST_FILES = 3;

/**
 * Vitest's default `include` is `**\/*.{test,spec}.?(c|m)[jt]s?(x)`, with
 * node_modules and dist excluded. This mirrors it. If the two ever disagree the
 * check below catches THAT too — a file the runner reported and this did not
 * find is a failure here, because a blind enumerator is a guard that has
 * stopped guarding without saying so.
 */
const TEST_FILE = /\.(?:test|spec)\.(?:[cm]?[jt]sx?)$/;
/* `unit` is apps/web's vitest folder: Playwright's listing of apps/web must not expect it, and its own
   vitest pass starts inside it, so skipping the name never hides it from that pass. */
const SKIP_DIRS = new Set(['node_modules', 'dist', '.turbo', 'coverage', 'test-results', 'unit']);

function testFilesUnder(dir: string): string[] {
  const out: string[] = [];
  const walk = (at: string): void => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      if (entry.name.startsWith('.') && entry.isDirectory()) continue;
      const full = path.join(at, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        walk(full);
      } else if (TEST_FILE.test(entry.name)) {
        out.push(path.relative(dir, full));
      }
    }
  };
  walk(dir);
  return out.sort();
}

const ESC = String.fromCharCode(27);
const red = (s: string) => `${ESC}[31m${s}${ESC}[0m`;
const dim = (s: string) => `${ESC}[2m${s}${ESC}[0m`;

interface AssertionResult {
  status?: string;
  fullName?: string;
  failureMessages?: string[];
}

interface FileResult {
  name: string;
  status?: string;
  /** The reporter's file-level error — what a file that THROWS AT IMPORT leaves behind. */
  message?: string;
  assertionResults?: AssertionResult[];
}

/**
 * ── LOAD BESIDE EVERY RESULT, AND THE FIRST FAILURE IN WORDS ──
 *
 * One red run of this script was never explained. A parser test went red under
 * a load average of 12 with twenty-six containers up, passed in isolation,
 * and the only evidence was `1 failed, in: test/title-page-mechanism.test.ts`
 * — because this printed the file NAME and threw the reporter's message away.
 * A name says where; it does not say what, and "what" is the only thing that
 * separates a defect from a machine that was too busy to finish a beforeAll.
 *
 * So two things are recorded with the result rather than reconstructed later:
 * the 1/5/15-minute load average when the suite started and when it finished,
 * and for every file that failed, the first failure's own message. The load is
 * CONTEXT, never a verdict — a red run at load 12 is still a red run, and this
 * script still fails. What the number does is let the person reading the log
 * tell the two investigations apart before starting either.
 */
const loadAverage = (): string => os.loadavg().map((n) => n.toFixed(1)).join('/');

/** The first few lines of a failure message, long enough to name the assertion. */
function firstLines(text: string, lines = 4, chars = 480): string {
  const head = text.split('\n').filter((l) => l.trim() !== '').slice(0, lines).join('\n          ');
  return head.length > chars ? `${head.slice(0, chars)}…` : head;
}

interface Summary {
  numTotalTests: number;
  numPassedTests: number;
  numPendingTests: number;
  numFailedTests: number;
  testResults?: FileResult[];
}

let failed = false;

for (const dir of SUITES) {
  const cwd = path.join(ROOT, dir);
  const onDisk = testFilesUnder(cwd);

  const loadBefore = loadAverage();
  const startedAt = Date.now();
  const run = spawnSync('npx', ['vitest', 'run', '--reporter=json'], {
    cwd,
    encoding: 'utf8',
    env: process.env,
    maxBuffer: 64 * 1024 * 1024,
  });
  const load = `${Math.round((Date.now() - startedAt) / 1000)}s · load ${loadBefore} → ${loadAverage()}`;

  /*
   * The JSON reporter writes the object to stdout, but a crashing suite writes
   * a stack there instead. Parse defensively and treat unparseable as FAILURE —
   * "I could not tell" is not "it passed", which is the whole subject of this
   * file.
   */
  /*
   * ── ANCHOR ON THE REPORTER'S OWN OBJECT, NOT ON THE FIRST BRACE ──
   *
   * This was `stdout.indexOf('{')`. The suites write their own diagnostics to
   * stdout before the reporter's JSON, and the moment one of them prints a
   * brace the parse starts at the wrong object. It surfaced twice in one
   * session, wearing two different masks: `apps/api: could not read a result`,
   * and then `35 test file(s) produced NO result` — on a run where all 507 of
   * that suite's tests had passed. The second is the worse mask, because it
   * accuses the suite of the exact defect this script exists to catch.
   *
   * The reporter's object is the LAST one written and always opens with
   * `numTotalTestSuites`, so it is located by that key. The generic first-brace
   * search stays as a fallback for a reporter that changes its field order.
   */
  let summary: Summary | null = null;
  const anchored = run.stdout.lastIndexOf('{"numTotalTestSuites"');
  const start = anchored >= 0 ? anchored : run.stdout.indexOf('{');
  try {
    if (start >= 0) summary = JSON.parse(run.stdout.slice(start)) as Summary;
  } catch {
    summary = null;
  }

  if (summary === null) {
    failed = true;
    process.stdout.write(red(`  ${dir}: could not read a result  (${load})\n`));
    process.stdout.write(dim(`${(run.stderr || run.stdout).slice(0, 800)}\n`));
    continue;
  }

  const { numTotalTests: total, numPendingTests: skipped, numFailedTests: failures } = summary;

  /** What the runner says it actually executed, by file, with its result count. */
  const reported = new Map<string, number>();
  for (const file of summary.testResults ?? []) {
    reported.set(path.relative(cwd, file.name), (file.assertionResults ?? []).length);
  }

  const problems: string[] = [];

  if (onDisk.length < MIN_TEST_FILES) {
    problems.push(
      `found only ${onDisk.length} test file(s) on disk. The enumeration below `
      + 'is the whole check; if it finds nothing it must fail rather than pass.',
    );
  }

  /*
   * THE CHECK. A file present on disk and absent from the run — or present with
   * no results — is the failure this script exists for, and it is named.
   */
  const silent = onDisk.filter((f) => (reported.get(f) ?? 0) === 0);
  if (silent.length > 0) {
    problems.push(
      `${silent.length} test file(s) produced NO result: ${silent.join(', ')}. `
      + 'A file that throws at import runs nothing, skips nothing, and still '
      + 'reports success — that is what this catches, and the file is named so '
      + 'nobody has to diff a number to find it.',
    );
  }

  /*
   * AND THE GUARD ON THE GUARD. A file the runner executed that this script did
   * not find means the enumeration has drifted from vitest's own `include`, so
   * every assertion above is quietly weaker than it reads.
   */
  const unseen = [...reported.keys()].filter((f) => !onDisk.includes(f));
  if (unseen.length > 0) {
    problems.push(
      `the runner executed ${unseen.length} file(s) this script did not find: `
      + `${unseen.join(', ')}. The enumeration has drifted from vitest's include `
      + 'pattern, so the check above is weaker than it looks.',
    );
  }

  /*
   * ── WHEN THIS FIRES UNDER LOAD, IT IS RIGHT. DO NOT "FIX" IT. ──
   *
   * On 2026-08-31 this reported `apps/api: 24 SKIPPED` on a machine running a
   * 20-iteration flake measurement at four workers, load average 36. The cause
   * was a `beforeAll` timing out under that load, which vitest reports as
   * PENDING for every test in the file — and the guard said so, correctly, on a
   * suite that passed 507/0 the moment the machine was quiet.
   *
   * The tempting reading is that the guard is flaky and should tolerate
   * pending-under-load. It is the opposite: a `beforeAll` that did not complete
   * means those 24 tests VERIFIED NOTHING, and a runner headline reading
   * `483 passed | 24 skipped` is exactly the sentence this file exists to
   * refuse. Tolerating it would make the guard silent in the one situation —
   * a slow, contended CI runner — where a real setup failure looks identical.
   *
   * So the fix for a red run here is to find out why setup did not finish, not
   * to widen what counts as a pass.
   */
  if (skipped > 0) {
    problems.push(
      `${skipped} SKIPPED. A skip is a missing result, not a pass. Nothing in this `
      + 'repo may skip conditionally — see docs/parser-design.md section 3. '
      + 'If this fired under heavy load, the cause is a beforeAll that did not '
      + 'complete and the 24 tests verified nothing — that is a true report, not '
      + 'a flaky guard.',
    );
  }
  /*
   * NAME THE FAILURES. `5 failed` sent one investigation looking for tests that
   * turned out to be transient under load, with nothing in the output saying
   * which five. A count is a claim; the names are the evidence.
   */
  if (failures > 0) {
    const failedResults = (summary.testResults ?? []).filter((f) => f.status !== 'passed');
    const failedFiles = failedResults.map((f) => path.relative(cwd, f.name));
    problems.push(
      `${failures} failed` + (failedFiles.length > 0 ? `, in: ${failedFiles.join(', ')}` : ''),
    );
    for (const file of failedResults) {
      const first = (file.assertionResults ?? []).find((a) => a.status === 'failed');
      const text = first?.failureMessages?.[0] ?? file.message;
      problems.push(
        `  ${path.relative(cwd, file.name)}` + (first?.fullName === undefined ? '' : ` › ${first.fullName}`),
      );
      problems.push(`      ${text === undefined || text === '' ? '(the reporter recorded no message)' : firstLines(text)}`);
    }
  }

  if (problems.length > 0) {
    failed = true;
    process.stdout.write(red(`  ${dir}  (${load})\n`));
    for (const problem of problems) process.stdout.write(red(`      ${problem}\n`));
    /*
     * A suite that produced NO results at all did not fail a test — it never
     * reached one. The reason is in the runner's own stderr (a globalSetup
     * throwing, a missing service), and the file list above cannot say it.
     * One full api run read "56 files produced NO result" and nothing else.
     */
    if (total === 0) {
      process.stdout.write(dim(`      runner stderr:\n${(run.stderr || run.stdout).slice(0, 1200)}\n`));
    }
  } else {
    // The totals are REPORTED, never asserted: useful in a log, and nobody has
    // to update them.
    process.stdout.write(
      `  ${dir}: ${onDisk.length} files, ${total} tests, 0 skipped  ${dim(`(${load})`)}\n`,
    );
  }
}

/* ── THE PLAYWRIGHT PASS ──────────────────────────────────────────────── */

interface PlaywrightSpec {
  title?: string;
  tests?: { annotations?: { type?: string }[] }[];
}
interface PlaywrightSuite {
  file?: string;
  specs?: PlaywrightSpec[];
  suites?: PlaywrightSuite[];
}
interface PlaywrightReport {
  /** `rootDir` is `testDir` resolved — reported paths are relative to IT. */
  config?: { rootDir?: string };
  suites?: PlaywrightSuite[];
  errors?: { message?: string; location?: { file?: string } }[];
}

for (const { dir, configs } of PLAYWRIGHT_SUITES) {
  const cwd = path.join(ROOT, dir);
  const onDisk = testFilesUnder(cwd);

  /** Files the runner collected under any of the configs, and every statically declared skip in them. */
  const collected = new Map<string, number>();
  const skips: string[] = [];
  const problems: string[] = [];
  let unreadable = false;

  for (const config of configs) {
    const run = spawnSync('npx', ['playwright', 'test', '--list', '--reporter=json', '-c', config], {
      cwd,
      encoding: 'utf8',
      env: process.env,
      maxBuffer: 64 * 1024 * 1024,
    });

    /* Parse defensively and treat unparseable as FAILURE — "I could not tell" is
       not "it passed", which is the whole subject of this file. */
    let report: PlaywrightReport | null = null;
    const start = run.stdout.indexOf('{');
    try {
      if (start >= 0) report = JSON.parse(run.stdout.slice(start)) as PlaywrightReport;
    } catch {
      report = null;
    }

    if (report === null) {
      failed = true;
      unreadable = true;
      process.stdout.write(red(`  ${dir} (${config}): could not read a listing\n`));
      process.stdout.write(dim(`${(run.stderr || run.stdout).slice(0, 800)}\n`));
      continue;
    }

    /*
     * PATHS ARE RESOLVED BEFORE THEY ARE COMPARED.
     *
     * `testFilesUnder` returns paths relative to the PACKAGE (`tests/x.spec.ts`)
     * and Playwright reports them relative to `rootDir`, which is `testDir`
     * resolved (`x.spec.ts`). Comparing the two directly makes every file look
     * both missing and unexpected — which is exactly what the drift guard below
     * reported the first time this ran, correctly, about this very bug.
     */
    const rootDir = report.config?.rootDir ?? cwd;
    const relToPackage = (file: string): string =>
      path.relative(cwd, path.resolve(rootDir, file));

    const walk = (suite: PlaywrightSuite, inherited: string | undefined): void => {
      const file = suite.file === undefined ? inherited : relToPackage(suite.file);
      for (const spec of suite.specs ?? []) {
        if (file !== undefined) collected.set(file, (collected.get(file) ?? 0) + 1);
        for (const t of spec.tests ?? []) {
          for (const a of t.annotations ?? []) {
            if (a.type === 'skip' || a.type === 'fixme') {
              skips.push(`${file ?? '?'} › ${spec.title ?? '?'} (${a.type})`);
            }
          }
        }
      }
      for (const child of suite.suites ?? []) walk(child, file);
    };
    for (const suite of report.suites ?? []) walk(suite, undefined);

    /*
     * A FILE THAT THROWS AT IMPORT CANNOT BE COLLECTED, and Playwright reports
     * that here rather than by omitting it silently. Checked first, because it
     * explains the silent list below when both fire.
     */
    for (const error of report.errors ?? []) {
      problems.push(
        `collection error (${config})${error.location?.file === undefined ? '' : ` in ${error.location.file}`}`
        + `: ${(error.message ?? 'unknown').split('\n')[0] ?? 'unknown'}. A spec file that `
        + 'throws at import runs nothing and skips nothing.',
      );
    }
  }
  if (unreadable) continue;

  if (onDisk.length < MIN_TEST_FILES) {
    problems.push(
      `found only ${onDisk.length} spec file(s) on disk. The enumeration below `
      + 'is the whole check; if it finds nothing it must fail rather than pass.',
    );
  }

  const silent = onDisk.filter((f) => (collected.get(f) ?? 0) === 0);
  if (silent.length > 0) {
    problems.push(
      `${silent.length} spec file(s) produced NO test under ${configs.join(' or ')}: ${silent.join(', ')}. `
      + 'A file outside every config\'s testMatch, or one that throws at import, runs nothing, '
      + 'skips nothing, and still reports success.',
    );
  }

  /* THE GUARD ON THE GUARD — the same drift check the vitest pass makes. */
  const unseen = [...collected.keys()].filter((f) => !onDisk.includes(f));
  if (unseen.length > 0) {
    problems.push(
      `the runner collected ${unseen.length} file(s) this script did not find: `
      + `${unseen.join(', ')}. The enumeration has drifted from playwright's `
      + 'testMatch, so the check above is weaker than it looks.',
    );
  }

  if (skips.length > 0) {
    problems.push(
      `${skips.length} statically skipped: ${skips.join(', ')}. A skip is a missing `
      + 'result, not a pass.',
    );
  }

  if (problems.length > 0) {
    failed = true;
    process.stdout.write(red(`  ${dir}\n`));
    for (const problem of problems) process.stdout.write(red(`      ${problem}\n`));
  } else {
    const total = [...collected.values()].reduce((a, b) => a + b, 0);
    process.stdout.write(
      `  ${dir}: ${onDisk.length} spec files, ${total} tests collected, 0 skipped\n`,
    );
  }
}

if (failed) {
  process.stdout.write(red('\n  SKIP/COVERAGE CHECK FAILED\n'));
  process.exit(1);
}
process.stdout.write(dim('\n  every test file produced a result, and nothing skipped\n'));
