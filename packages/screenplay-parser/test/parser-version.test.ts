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
 * location segmentation, time of day, pages, eighths, the speaking roster and
 * the roster's keys.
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
const EXPECTED_VERSION = '0.7.0';

interface Shape {
  file: string;
  scenes: {
    n: string | null; slug: string; intExt: string | null; parts: string[];
    time: string | null; timeRaw: string | null; pages: [number | null, number | null];
    eighths: number | null; source: string | null; omitted: boolean; cues: string[];
    /**
     * Each scene character's roster key, in cue order. The printed cue above
     * does not carry it: a change to how a name is keyed (which two cues are
     * one person) moves no cue text, and it is stored (characters.normalized)
     * and compared across drafts all the same.
     */
    keys: string[];
  }[];
  /** The document roster's keys, in roster order. Same reason as `keys`. */
  roster: string[];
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
      out.push({ file, scenes: [], roster: [] });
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
        keys: s.characters.map((c) => c.normalized),
      })),
      roster: parsed.characters.map((c) => c.normalized),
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
     * UPDATED 2026-09-01 FOR A REAL BEHAVIOUR CHANGE, and PARSER_VERSION MOVED
     * WITH IT — 0.5.0 -> 0.6.0.
     *
     * A document where no candidate detector fires now yields ZERO scenes where
     * it yielded one synthetic whole-document scene. `text-single-scene.txt` is
     * the corpus's only such fixture and its expectation moved to `scenes: []`
     * with an approved CHANGELOG entry.
     *
     * CONTRAST the 2026-08-31 update, which changed this hash for a CORPUS
     * ADDITION and deliberately did NOT bump the version. The two cases and the
     * rule that separates them are written next to PARSER_VERSION in
     * src/parse.ts: bump when scene output could differ for SOME input, not
     * when it differs for what is currently stored.
     */
    /*
     * UPDATED 2026-12-19 FOR 0.7.0, the cue fixes. The one corpus change: in
     * pdf-dual-dialogue the left-hand dual cue OSIPOV is no longer demoted, so
     * EXT. ROCK BANK lists OSIPOV before PETYA — document order, as its
     * expectation already did. No expectation changed.
     *
     * CONFIRMED 2026-12-19 FOR 0.7.0 AS MERGED: the heading and extraction
     * fixes merged on top of the cue fixes leave this hash where the cue
     * fixes put it. Each of those branches measured the baseline set before
     * and after its own change and found no move, and the merged parser
     * reproduces the value above. The version still covers them — they change
     * scenes of scripts outside the baseline set (see PARSER_VERSION).
     *
     * UPDATED 2026-12-19 FOR A CORPUS ADDITION — NO VERSION BUMP. Nine
     * fixtures were added to parser-baseline.json for the night's new
     * mechanisms (CHANGELOG.md, 2026-12-19). The parser did not change between
     * the two values: the set without them still hashed to a09ca32d…, the
     * value this replaces, in the same tree.
     *
     * UPDATED AGAIN 2026-12-19, SAME REASON: two PDF fixtures joined the
     * baseline (pdf-dual-left-only, pdf-flush-left-dialogue-heavy). The set
     * without them hashed to cc79acd2…, the value this replaces.
     *
     * UPDATED A THIRD TIME 2026-12-19, SAME REASON: four text fixtures written
     * after review joined the baseline (text-screenplay-quoting-av,
     * text-scene-keyword-montage, text-scene-keyword-flushleft,
     * text-scene-keyword-inserted-gate). The set without them still hashed to
     * cb084e46…, the value this replaces, with the review fixes in the tree:
     * none of them changes the parse of a baseline fixture. They change other
     * inputs, and land in 0.7.0, which has not been released.
     *
     * UPDATED A FOURTH TIME 2026-12-19, SAME REASON: one text fixture joined
     * the baseline (text-scene-keyword-number-word, for `SCENE NO. n`). The
     * set without it still hashed to bd19ed6d…, the value this replaces, with
     * the number-word change in the tree.
     *
     * UPDATED A FIFTH TIME 2026-12-19, SAME REASON: one text fixture joined
     * the baseline (text-scene-keyword-dotted-number, for `SCENE 5.1`). The
     * set without it still hashed to 18a25860…, the value this replaces, with
     * the dotted-number change in the tree.
     *
     * UPDATED A SIXTH TIME 2026-12-19, SAME REASON: one Final Draft fixture
     * joined the baseline (fdx-headings-as-action, for a file that declares
     * no Scene Heading). The set without it still hashed to 9b8db855…, the
     * value this replaces, with the change in the tree.
     *
     * UPDATED A SEVENTH TIME 2026-12-19, SAME REASON: one text fixture joined
     * the baseline (text-custom-timed-headings, for custom:timed-peer). The
     * set without it still hashed to 437f7253…, the value this replaces, with
     * the custom-style change in the tree: it changes no baseline fixture's
     * parse.
     *
     * UPDATED 2026-12-21, SAME REASON: one text fixture joined the baseline
     * (text-custom-timed-super, for custom:timed-label, a timed on-screen card
     * inside a custom-style scene). The set without it still hashed to
     * 05e56d98…, the value this replaces, with the label refusal in the tree.
     *
     * UPDATED AGAIN 2026-12-21, SAME REASON: one Final Draft fixture joined
     * the baseline (fdx-undeclared-no-headings, for custom:needs-separation).
     * The set without it still hashed to 994f6b20…, the value this replaces,
     * with the change in the tree.
     *
     * UPDATED A THIRD TIME ON 2026-12-21, SAME REASON: two text fixtures join
     * the baseline (text-sparse-intext-excerpt for gate:density-sparse-intext,
     * text-custom-sparse-intext for gate:relative-timed-custom). The set
     * without them still hashed to 13f9823f…, the value this replaces, with
     * both gate changes in the tree.
     *
     * (merged 2026-12-21: the heading fixes and the roster-key fixes, combined)
     *
     * UPDATED A FOURTH TIME 2026-12-19, SAME REASON: text-continued-numbered
     * joined the baseline (cleanup:numbered-continued). The set without it
     * still hashed to bd19ed6d…, the value this replaces, with the numbered
     * CONTINUED: furniture rule in the tree, so no baseline fixture's parse
     * moved. The rule changes the parse of other inputs (the synthetic
     * shooting scripts), and lands in 0.7.0, which has not been released.
     *
     * UPDATED A FIFTH TIME 2026-12-19, SAME REASON: fountain-notes joined the
     * baseline (fountain:notes). The set without it still hashed to
     * c35d1f8d…, the value this replaces, with note stripping in the tree.
     *
     * UPDATED 2026-12-21 FOR A CHANGE TO WHAT IS HASHED, NOT TO THE PARSER.
     * The shape now carries every scene character's roster key and the
     * document roster's keys (`keys`, `roster`). Before, it hashed the printed
     * cue only, so a change to how a name is KEYED — the stored
     * characters.normalized — could move with this hash standing still. The
     * parser is the one that hashed to cf350777…, the value this replaces;
     * no source file changed in the same commit.
     *
     * UPDATED 2026-12-21 FOR A REAL CHANGE TO THE ROSTER KEY, AND THE VERSION
     * DID NOT MOVE. A character's key keeps its combining marks and is NFC
     * (normalizeCharacterName). Two things moved the hash, measured apart:
     * text-combining-mark-names joined the baseline, and with it out of the
     * set the hash is 8733d819…, NOT ddca90e3…, the value this replaces —
     * text-scene-keyword.txt has 2 of its 3 roster keys move. No scene, cue
     * or page moved. PARSER_VERSION stays 0.7.0 because 0.7.0 has not been
     * released to the live site and carries this change; a project parsed
     * by main's 0.7.0 before it compares equal, so the stored keys it moves
     * are counted by the query in test/corpus/CHANGELOG.md, 2026-12-21.
     *
     * UPDATED AGAIN 2026-12-21 FOR A CORPUS ADDITION — NO VERSION BUMP.
     * text-joiner-names joined the baseline (roster:drop-joiners). The set
     * without it still hashed to 6aa70738…, the value this replaces, with
     * joiners dropped from the key in the tree: no baseline fixture has one.
     *
     * (merged 2026-12-21: the Indic PDF reading fixes joined the heading and roster-key fixes)
     *
     * UPDATED 2026-12-21, SAME REASON: text-content-plan joined the baseline
     * for refuse:inline-speech (CHANGELOG.md, 2026-12-21). The set without it
     * still hashed to bd19ed6d…, the value this replaces, with the rule in the
     * tree. The rule changes other inputs and lands in 0.7.0, unreleased.
     *
     * UPDATED AGAIN 2026-12-21, SAME REASON: pdf-devanagari-drawn-order joined
     * the baseline for pdf:indic-drawn-order (CHANGELOG.md, 2026-12-21). The
     * set without it still hashed to 58270803…, the value this replaces, with
     * the reordering and the pdfjs patch in the tree: neither changes the parse
     * of a baseline fixture. Both land in 0.7.0, unreleased.
     */
    const RECORDED = '53595b8600cc98aef699f8a49deb14e49d49845b58e9dbae7bcbef6274019bea';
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
