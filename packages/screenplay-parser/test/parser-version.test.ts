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
  const files = readdirSync(SCRIPTS).sort();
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
     * ── THIS HASH COVERS THE CORPUS, NOT ONLY THE PARSER ──
     *
     * It is taken over `readdirSync(SCRIPTS)`, so ADDING A FIXTURE changes it
     * while the parser behaves identically. The failure message below tells
     * you to bump PARSER_VERSION, and in that case doing so would be WRONG:
     * the version drives every stored analysis's staleness check, and moving
     * it for a corpus addition marks real work stale for a reason that has
     * nothing to do with the work.
     *
     * That happened when `pdf-a4-long-scenes` was added. Excluding the new
     * file reproduced the previous hash exactly — f0dcd05a… — which is the
     * check to run before concluding anything: if the old hash comes back with
     * the new fixture excluded, the corpus grew and the parser did not.
     *
     * Two facts in one value, and the fix here is a fact rather than a
     * mechanism: the message now names the third case. Splitting the hash per
     * file would remove the ambiguity properly, and is not worth it until this
     * costs somebody a second time.
     */
    const RECORDED = '5cb368570118b1ffbd8255607f4e980fdd16fcc7cde68d800ba27694caec8d92';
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
      + `THIRD CASE, AND CHECK IT FIRST: did you ADD A FIXTURE? This hash is\n`
      + `taken over the whole scripts directory, so a new file moves it while\n`
      + `the parser behaves identically. Re-hash with the new fixture EXCLUDED;\n`
      + `if the previous value comes back, update RECORDED and LEAVE\n`
      + `PARSER_VERSION ALONE — bumping it would mark every stored analysis\n`
      + `stale for a corpus addition.\n\n`
      + `got: ${hash}`,
    ).toBe(RECORDED);
  }, 120_000);
});
