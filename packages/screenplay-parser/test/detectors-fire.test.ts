/**
 * EVERY DETECTOR THE CORPUS NEVER EXERCISES, PROVED TO FIRE ON A PLANTED INPUT.
 *
 * ── WHY THIS EXISTS ──
 *
 * `scripts/corpus-signal-census.mts` found 41 signals at zero across all 57
 * fixtures. A zero has three possible causes and only one of them is a defect:
 * the corpus lacks the input, only a person can produce it, or NOTHING PRODUCES
 * IT AT ALL. Those look identical from the outside, and the difference is
 * exactly what a reader of that census needs.
 *
 * **A zero from a detector nobody has made fire is not evidence of absence.**
 * That is not a hypothetical: `one-parse-path.spec.ts` reported three passes
 * with a root import sitting in `lib/`, because its scan skipped dot-files and
 * the negative control was named `.rogue-root-import.ts`. It was found by
 * planting the offender, not by reading the code.
 *
 * So each test below plants the minimal input that MUST trigger one signal, and
 * asserts it appears. A failure here means the vocabulary has a value the
 * parser can no longer produce — which is a finding about the parser, not about
 * the corpus.
 *
 * ── AND WHAT IS DELIBERATELY NOT HERE ──
 *
 * Signals only a PERSON or the MODEL can produce: every operation kind, the
 * `chosen` story-day provenance, `costume.split.user.v1`,
 * `costume.split.model_judged.v1`, and all thirteen element categories. No
 * input to the parser produces any of them, so there is nothing to plant and
 * their zero in an automated census carries no information at all. They are
 * classified in the census rather than tested here.
 */
import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/parse.js';
import { storyDayCandidates } from '../src/story-day.js';

const utf8 = (s: string) => new TextEncoder().encode(s);

/**
 * A PLANTED INPUT MUST LOOK LIKE A SCREENPLAY, OR IT PROVES NOTHING.
 *
 * The first version of this file planted bare unindented lines. Nothing
 * classified as a slugline, every line came out `action`, both plants failed —
 * and the failure read exactly like a DEAD DETECTOR. `matchNonSplitter('SERIES
 * OF SHOTS')` was returning the right token the whole time.
 *
 * Margin profiling needs an indented dialogue block to reach a usable
 * confidence, so every plant carries one. And each test asserts the plant
 * PARSED before asserting what it produced — a false negative from a malformed
 * input is the same mistake as a false zero from a corpus that lacks the text,
 * one level further in.
 */
function screenplay(...body: string[]): Uint8Array {
  return utf8([
    'INT. ANALYSIS BAY - NIGHT', '',
    'A map table the size of a bed.', '',
    '                      MARIA', '          It starts in March.', '', '',
    ...body, '',
  ].join('\n'));
}

/** The plant is a screenplay, not a wall of action lines. */
function assertParsed(result: { scenes: { slug: string }[] }): void {
  expect(result.scenes.length, 'the planted input did not parse into any scene')
    .toBeGreaterThan(0);
  expect(
    result.scenes[0]?.slug,
    'the plant produced no slugline — margin profiling failed, so a negative '
    + 'result below would be about the INPUT and not about the detector',
  ).toMatch(/^INT\./);
}

/** The smallest FDX the extractor accepts, with the paragraphs we plant. */
function fdx(paragraphs: string): Uint8Array {
  return utf8(
    '<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n'
    + '<FinalDraft DocumentType="Script" Template="No" Version="5">\n'
    + '  <Content>\n'
    + '    <Paragraph Type="Scene Heading">\n'
    + '      <Text>INT. WAR ROOM - NIGHT</Text>\n'
    + '    </Paragraph>\n'
    + paragraphs
    + '  </Content>\n'
    + '</FinalDraft>\n',
  );
}

describe('detectors the corpus never exercises', () => {
  it('SERIES OF SHOTS produces the series_of_shots scene kind', async () => {
    /*
     * `scenes.ts` KIND_TOKENS matches `/^SERIES OF SHOTS$/` — anchored at both
     * ends, so the token must be the whole line. The corpus has a MONTAGE
     * fixture and no SERIES OF SHOTS one, which is why this reads zero there.
     */
    const result = await parseScreenplay(screenplay(
      'SERIES OF SHOTS', '',
      'A) EXT. HARBOUR - DAWN', '   Ice on the cleats.',
    ));
    assertParsed(result);
    expect(result.scenes.map((s) => s.sceneKind)).toContain('series_of_shots');
  });

  it('a Final Draft Shot paragraph produces the shot element type', async () => {
    /*
     * `shot` HAS ONLY ONE PRODUCER IN THE WHOLE PARSER: the FDX extractor's
     * TYPE_MAP. Nothing in the text or PDF classifier ever assigns it —
     * `classify.ts` defaults to `action` and never reaches for `shot` — so on
     * a .txt or .pdf this signal is unreachable by construction, and its zero
     * across 30 text and 21 pdf fixtures says nothing at all.
     */
    const result = await parseScreenplay(fdx(
      '    <Paragraph Type="Shot">\n'
      + '      <Text>ANGLE ON THE MAP TABLE</Text>\n'
      + '    </Paragraph>\n',
    ));
    expect(result.lines.map((l) => l.type)).toContain('shot');
  });

  it('an unmapped Final Draft paragraph type produces unknown', async () => {
    /*
     * `unknown` IS REACHABLE, and only here: `fdx.ts` falls back to it for a
     * declared type its TYPE_MAP does not name. Everywhere else it is the
     * initial value in the text extractor and `classifyLines` overwrites it —
     * that loop visits every line and defaults to `action`, so no text or PDF
     * line can survive as `unknown`.
     *
     * Which makes zero the RIGHT answer for those formats, and this is what
     * makes that statement checkable rather than hopeful.
     */
    const result = await parseScreenplay(fdx(
      '    <Paragraph Type="Lyrics">\n'
      + '      <Text>and the fan turns over and gives up</Text>\n'
      + '    </Paragraph>\n',
    ));
    expect(result.lines.map((l) => l.type)).toContain('unknown');
  });

  it('a stated jump produces the stated-jump story-day reason', async () => {
    /*
     * The arm of the story-day rule that fired 0 times across the corpus AND 0
     * times on both real scripts. It stays in the rule because it is the only
     * UNAMBIGUOUS new-day signal there is; its absence is a property of these
     * documents. This is the proof that it works, so that absence can be
     * reported as absence rather than as silence.
     */
    const result = await parseScreenplay(screenplay(
      'INT. ANALYSIS BAY - THE NEXT DAY', '',
      'Someone has fixed it.', '',
      '                      MARIA', '          Better.',
    ));
    assertParsed(result);
    // The parser resolved the marker as a TIME, which is what the rule reads.
    expect(result.scenes[1]?.timeOfDayRaw, 'the jump must reach timeOfDayRaw')
      .toBe('THE NEXT DAY');
    const story = storyDayCandidates(result.scenes);
    expect(story.boundaries.map((b) => b.reason)).toContain('stated-jump');
  });

  it('and the planted inputs are not accidentally trivial', async () => {
    /*
     * NON-VACUITY. Every assertion above is `toContain` over an array, and an
     * array built from a parse that produced NOTHING would fail loudly — but a
     * parse that produced one wrong scene would also satisfy some of them by
     * luck. This pins that each plant parsed into a real document.
     */
    const result = await parseScreenplay(screenplay('SERIES OF SHOTS'));
    assertParsed(result);
    expect(result.lines.length, 'and into classified lines').toBeGreaterThan(2);
    expect(
      result.lines.some((l) => l.type === 'character'),
      'the plant must produce a dialogue block, or margin profiling never '
      + 'reaches the confidence the classifier needs',
    ).toBe(true);
  });
});
