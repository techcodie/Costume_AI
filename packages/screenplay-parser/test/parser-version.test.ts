/**
 * PARSER_VERSION MOVES WHEN PARSE OUTPUT MOVES. Enforced, not remembered.
 *
 * ── WHY THIS EXISTS ──
 *
 * `docs/parser-design.md` §9 already warned that a behaviour change without a
 * version change is a silent behaviour change. The warning did not prevent it:
 * heading segmentation changed and `PARSER_VERSION` stayed at 0.3.0, which made
 * the staleness detector blind to exactly that change — a script parsed by the
 * old rule compares EQUAL to the new one, so no banner, no suggestion to
 * re-parse, and wrong locations sitting there looking current.
 *
 * A rule that relies on remembering has failed once and will again. This turns
 * it into something the build refuses to skip.
 *
 * ── HOW ──
 *
 * Hash the parser's output across the whole corpus. If that hash changes and
 * `PARSER_VERSION` has not, fail — and say what it means, because the failure
 * is otherwise indistinguishable from a broken parser.
 *
 * ── WHAT IS HASHED, AND WHY NOT EVERYTHING ──
 *
 * The fields a downstream consumer stores and compares: boundaries, numbering,
 * location segmentation, time of day, pages, eighths and the speaking roster.
 * NOT timings, NOT the source hash, NOT anything derived from the machine —
 * a hash that changes on a fast laptop is a hash nobody keeps green.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { parseScreenplay, PARSER_VERSION } from '../src/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(HERE, 'corpus', 'scripts');
const BASELINE = path.join(HERE, 'corpus', 'parser-baseline.json');

/**
 * THE SET THIS HASH COVERS — read from a committed file, NOT from the directory.
 *
 * Hashing `readdirSync(SCRIPTS)` made two different facts move one number:
 *
 *   the parser behaves differently on the same bytes   -> bump PARSER_VERSION
 *   the corpus gained a fixture                        -> do NOT bump anything
 *
 * and the failure message only knew about the first. Adding `pdf-a4-long-scenes`
 * fired a guard about parser behaviour and instructed a version bump that would
 * have marked 196 analysed scenes stale — one commit after fixing exactly that
 * class of false staleness elsewhere.
 *
 * A baseline file separates them. The hash is over a set somebody chose; the
 * set changes only when somebody edits it.
 */
function baselineFixtures(): string[] {
  const parsed = JSON.parse(readFileSync(BASELINE, 'utf8')) as { fixtures: string[] };
  return [...parsed.fixtures].sort();
}

/**
 * The hash that pins today's behaviour.
 *
 * WHEN THIS FAILS: the parser now produces different output for the same
 * bytes. That is allowed and often correct — but `PARSER_VERSION` must move in
 * the same commit, and then this constant must be updated to the new hash. Two
 * deliberate edits, which is the point: neither can be done by accident.
 */
const EXPECTED_VERSION = '0.5.0';

interface Shape {
  file: string;
  scenes: {
    n: string | null; slug: string; intExt: string | null; parts: string[];
    time: string | null; timeRaw: string | null; pages: [number | null, number | null];
    eighths: number | null; source: string | null; omitted: boolean; cues: string[];
  }[];
}

async function corpusShape(): Promise<Shape[]> {
  const files = baselineFixtures();
  const out: Shape[] = [];
  for (const file of files) {
    let parsed: Awaited<ReturnType<typeof parseScreenplay>>;
    try {
      parsed = await parseScreenplay(new Uint8Array(readFileSync(path.join(SCRIPTS, file))));
    } catch {
      /*
       * A fixture that cannot be read is RECORDED AS SUCH rather than skipped.
       * Two of them are deliberately hostile — encrypted, and one with no
       * ToUnicode map — and if either started parsing, that is a behaviour
       * change this hash must notice.
       */
      out.push({ file, scenes: [] });
      continue;
    }
    out.push({
      file,
      scenes: parsed.scenes.map((s) => ({
        n: s.displayNumber, slug: s.slug, intExt: s.intExt,
        parts: s.locationParts, time: s.timeOfDay, timeRaw: s.timeOfDayRaw,
        pages: [s.pageStart, s.pageEnd], eighths: s.eighths, source: s.eighthsSource,
        omitted: s.omitted,
        cues: s.characters.map((c) => `${c.cue}${c.speaking ? '' : '~'}`),
      })),
    });
  }
  return out;
}

describe('parser behaviour is pinned to its version', () => {
  it('the baseline and the scripts directory hold the same set', () => {
    /*
     * THE FIRST OF THE TWO FACTS, ASSERTED ON ITS OWN AND WITH ITS OWN REMEDY.
     *
     * A fixture on disk but not in the baseline is behaviour nothing is
     * watching — it can change freely and no hash will notice. A fixture in the
     * baseline but not on disk means the hash is computed over a file that is
     * gone, which throws below with a worse message than this one.
     *
     * Failing here rather than folding into the hash is the entire fix: this
     * failure says "edit the baseline", and the hash failure says "bump the
     * version". Neither instruction is right for the other's cause.
     */
    const onDisk = readdirSync(SCRIPTS).sort();
    const pinned = baselineFixtures();
    const unpinned = onDisk.filter((f) => !pinned.includes(f));
    const missing = pinned.filter((f) => !onDisk.includes(f));

    expect(
      unpinned,
      'These fixtures are in test/corpus/scripts/ but not in parser-baseline.json, '
      + 'so their parse is not pinned by anything. ADD THEM TO THE BASELINE and '
      + 'update RECORDED. DO NOT bump PARSER_VERSION — the corpus grew, the parser '
      + 'did not change.',
    ).toEqual([]);
    expect(
      missing,
      'These fixtures are in parser-baseline.json but not on disk. If a fixture was '
      + 'deleted on purpose, remove it from the baseline and update RECORDED, again '
      + 'WITHOUT bumping PARSER_VERSION.',
    ).toEqual([]);
  });

  it('PARSER_VERSION matches the version this hash was taken at', () => {
    // A bump with no new hash is as wrong as a hash with no bump: the pair is
    // the claim, and half of it is not a claim.
    expect(
      PARSER_VERSION,
      'PARSER_VERSION moved without updating EXPECTED_VERSION and the hash in this file.',
    ).toBe(EXPECTED_VERSION);
  });

  it('the corpus parses to the same shape it did at this version', async () => {
    const shape = await corpusShape();
    const hash = createHash('sha256').update(JSON.stringify(shape)).digest('hex');

    /*
     * The hash is asserted against a recorded value rather than a snapshot
     * file, so updating it is an edit somebody makes on purpose in a diff a
     * reviewer sees — not a file a test runner rewrites when it feels like it.
     *
     * ── AND IT COVERS A CHOSEN SET, NOT WHATEVER IS ON DISK ──
     *
     * It used to be taken over `readdirSync(SCRIPTS)`, which made ADDING A
     * FIXTURE move it while the parser behaved identically — and this message
     * said to bump PARSER_VERSION, which drives every stored analysis's
     * staleness check. Following it would have marked 196 analysed scenes
     * stale for a corpus addition.
     *
     * That happened once, with `pdf-a4-long-scenes`. Excluding the new file
     * reproduced the previous hash exactly, which is what proved the parser
     * had not moved.
     *
     * One signal carrying two facts, and the fix is to give each fact its own
     * signal rather than to describe the ambiguity better: the set lives in
     * parser-baseline.json and is asserted separately, above.
     */
    /*
     * UPDATED 2026-08-31 FOR A CORPUS ADDITION, NOT A BEHAVIOUR CHANGE.
     *
     * `pdf-titlepage-own-page.pdf` joined the baseline — a title block on its
     * own physical page, added because `pdf-titlepage.pdf` never exercised the
     * whole-page title mechanism its notes claimed it did. The hash is over
     * the baseline's fixtures, so one more fixture moves it.
     *
     * PARSER_VERSION IS DELIBERATELY NOT BUMPED. The set assertion above says
     * so in as many words: the corpus grew, the parser did not change. Bumping
     * it would mark every stored analysis stale and offer a re-parse nobody
     * needs, which costs money for a fixture addition.
     *
     * Verified by re-running the 57 pre-existing fixtures against the previous
     * baseline: unchanged. Only the new file moved the hash.
     */
    const RECORDED = '5c307d02470307f3221da052b224e569b68723d0c153722b42749bb6eb029e68';
    expect(
      hash,
      `PARSER OUTPUT CHANGED.\n\n`
      + `The corpus now parses differently than it did at PARSER_VERSION `
      + `${EXPECTED_VERSION}. That may be entirely correct — but a behaviour change `
      + `with no version change is SILENT: every stored analysis compares its `
      + `stamped parser_version against this string to decide whether it is stale, `
      + `so an unchanged version means old parses look current and nothing offers `
      + `a re-parse.\n\n`
      + `If the change is intended:\n`
      + `  1. bump PARSER_VERSION in src/parse.ts\n`
      + `  2. set EXPECTED_VERSION and RECORDED in this file to match\n`
      + `  3. say in the commit message what changed about the OUTPUT\n\n`
      + `If it is not intended, you have found a regression.\n\n`
      + `THIS HASH IS OVER parser-baseline.json, NOT over the scripts directory,\n`
      + `so adding or removing a fixture CANNOT reach this message — the set\n`
      + `assertion above fails first and tells you to edit the baseline instead.\n`
      + `If you are reading this, the same files parsed differently.\n\n`
      + `got: ${hash}`,
    ).toBe(RECORDED);
  }, 120_000);
});
