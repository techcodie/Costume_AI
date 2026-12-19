import { describe, expect, it } from 'vitest';
import type { MarginProfile } from '../../src/types.js';
import type { RuleContext } from '../../src/rules/types.js';
import { RULES, decideBoundary, matchNonSplitter } from '../../src/rules/registry.js';
import { slugMarginNumberV1 } from '../../src/rules/slugMarginNumber.js';
import { slugMontageV1 } from '../../src/rules/slugMontage.js';
import { slugSceneKeywordV1 } from '../../src/rules/slugSceneKeyword.js';
import { slugIntextV1 } from '../../src/rules/slugIntext.js';
import { slugNumberedV1 } from '../../src/rules/slugNumbered.js';
import { slugCustomV1 } from '../../src/rules/slugCustom.js';
import { slugUnnumberedV1 } from '../../src/rules/slugUnnumbered.js';
import { ctx, line, MARGINS } from './helpers.js';
import { chooseActionPeak } from '../../src/layout/margins.js';

/**
 * Executable rule justifications.
 *
 * Every rule in RULES carries a doc comment explaining what keeps it from
 * over-matching. slug.marginnumber.v1 shipped with a justification that read
 * "the margins are outside the text block, so nothing but a scene number is
 * ever printed there" — and no code anywhere checked that the numbers were
 * outside anything. It produced twelve false boundaries.
 *
 * A rule's justification is a CLAIM ABOUT BEHAVIOUR. An unenforced claim is a
 * comment, not a guarantee. So each rule gets a negative test derived from its
 * own stated claim, and each test names the claim it enforces. The positive
 * cases live in the per-rule test files and in the corpus; what lives here is
 * the boundary the doc comment promises the rule will not cross.
 *
 * The completeness test at the bottom fails when a rule is added without one.
 */

/** 1.5" left margin, body text ending at 7.5". Realistic US Letter geometry. */
const ACTION_X = 108;
const BODY_RIGHT_EDGE = 540;
const DIALOGUE_X = 216;

const GEOMETRY: MarginProfile = {
  ...MARGINS,
  action: ACTION_X,
  dialogue: DIALOGUE_X,
  character: 288,
  parenthetical: 252,
  confidence: 1,
};

/** A context with trustworthy geometry, which most guards are conditioned on. */
function positioned(text: string, x: number, over: Partial<RuleContext> = {}): RuleContext {
  const target = line(text, { x, xEnd: x + text.length * 7.2 });
  return ctx(target, { margins: GEOMETRY, bodyRightEdge: BODY_RIGHT_EDGE, ...over });
}

// ---------------------------------------------------------------------------
// slug.marginnumber.v1
// ---------------------------------------------------------------------------

describe('slug.marginnumber.v1 — "the margins are outside the text block"', () => {
  const marginNumbers = (numberXs: number[], bodyX: number, value = '47') =>
    new Map([[0, { value, numberXs, bodyX }]]);

  it('POSITIVE CONTROL: numbers in both true margins, text at the action margin', () => {
    const m = slugMarginNumberV1.test(
      positioned('OMITTED', ACTION_X, { marginNumbers: marginNumbers([72, 560], ACTION_X) }),
    );
    expect(m?.slug).toBe('OMITTED');
    expect(m?.displayNumber).toBe('47');
  });

  it('CLAIM: "outside the text block" — rejects numbers that sit INSIDE the body block', () => {
    // A fragmented render puts numerals at the two ends of a baseline all the
    // time — a table row, a budget line, a list. "At the ends of a baseline" is
    // not "in the page margins", and conflating the two is the entire bug this
    // file exists for.
    const inside = marginNumbers([ACTION_X + 40, BODY_RIGHT_EDGE - 40], ACTION_X);
    expect(slugMarginNumberV1.test(positioned('BUDGET LINE ITEM', ACTION_X, {
      marginNumbers: inside,
    }))).toBeNull();
  });

  it('CLAIM: the text between the numbers starts where a heading starts', () => {
    const outside = marginNumbers([72, 560], DIALOGUE_X);
    expect(slugMarginNumberV1.test(positioned('indented recital', DIALOGUE_X, {
      marginNumbers: outside,
    }))).toBeNull();
  });

  it('FAILS CLOSED when there is no margin profile at all', () => {
    // alwaysRuns bypasses style selection, so this rule fires on every document
    // including ones we understand least. A guard that evaporates exactly where
    // geometry is poor reads as protection in review while providing none.
    const target = line('OMITTED', { x: ACTION_X });
    expect(slugMarginNumberV1.test(ctx(target, {
      margins: null,
      bodyRightEdge: BODY_RIGHT_EDGE,
      marginNumbers: marginNumbers([72, 560], ACTION_X),
    }))).toBeNull();
  });

  it('FAILS CLOSED when margin confidence is below 0.5', () => {
    const target = line('OMITTED', { x: ACTION_X });
    expect(slugMarginNumberV1.test(ctx(target, {
      margins: { ...GEOMETRY, confidence: 0.4 },
      bodyRightEdge: BODY_RIGHT_EDGE,
      marginNumbers: marginNumbers([72, 560], ACTION_X),
    }))).toBeNull();
  });

  it('FAILS CLOSED when the body right edge could not be computed', () => {
    const target = line('OMITTED', { x: ACTION_X });
    expect(slugMarginNumberV1.test(ctx(target, {
      margins: GEOMETRY,
      bodyRightEdge: undefined,
      marginNumbers: marginNumbers([72, 560], ACTION_X),
    }))).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// slug.numbered.v1
// ---------------------------------------------------------------------------

describe('slug.numbered.v1 — "requires the action margin when geometry exists"', () => {
  it('POSITIVE CONTROL: a numbered heading at the action margin', () => {
    const m = slugNumberedV1.test(positioned('12  WAR ROOM  12', ACTION_X));
    expect(m?.displayNumber).toBe('12');
  });

  it('CLAIM: rejects a numbered list item indented away from the action margin', () => {
    // Highest false-positive risk in the set by a wide margin: every numbered
    // list, contents page and budget line starts with a digit and a space.
    expect(slugNumberedV1.test(positioned('12. SECURITY PROTOCOLS', DIALOGUE_X))).toBeNull();
  });

  it('CLAIM: rejects a line whose two printed numbers disagree', () => {
    // Two numbers that do not match is a table row, not a heading printed in
    // both margins of a shooting script.
    expect(slugNumberedV1.test(positioned('12  WAR ROOM  47', ACTION_X))).toBeNull();
  });

  it('CLAIM: the agreement check still runs when the second number is in the MARGIN MAP', () => {
    // On a PDF, reconstruction lifts the trailing number out of the text
    // before any rule sees the line. Read only the text and the check above
    // silently stops running: `12 WAR ROOM` with a harvested 47 matched at
    // 0.85 in a PDF and was rejected outright in the identical text file.
    const harvested = new Map([[0, { value: '47', numberXs: [560], bodyX: ACTION_X }]]);
    expect(slugNumberedV1.test(positioned('12 WAR ROOM', ACTION_X, {
      marginNumbers: harvested,
    }))).toBeNull();
  });

  it('a harvested number that AGREES carries the same confidence as one printed inline', () => {
    const inline = slugNumberedV1.test(positioned('12  WAR ROOM  12', ACTION_X));
    const harvested = new Map([[0, { value: '12', numberXs: [560], bodyX: ACTION_X }]]);
    const lifted = slugNumberedV1.test(positioned('12 WAR ROOM', ACTION_X, {
      marginNumbers: harvested,
    }));
    expect(lifted?.confidence).toBe(inline?.confidence);
    expect(lifted?.confidence).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// slug.custom.v1
// ---------------------------------------------------------------------------

describe('slug.custom.v1 — "the load-bearing signal is RECURRENCE"', () => {
  it('POSITIVE CONTROL: a bare location line that recurs', () => {
    const counts = new Map([['THE ALLOTMENT', 2]]);
    expect(slugCustomV1.test(positioned('THE ALLOTMENT', ACTION_X, {
      textCounts: counts,
    }))).not.toBeNull();
  });

  it('CLAIM: rejects an all-caps line at the action margin that recurs neither by text nor by shape', () => {
    // A lone all-caps line is ambiguous with a shout, a title card, or an
    // emphatic action line. Without recurrence there is nothing to tell them
    // apart, and guessing turns every SLAM! into a scene.
    const target = line('THE DOOR EXPLODES INWARD', { x: ACTION_X });
    const lines = [target, line('Smoke fills the corridor.', { blankBefore: 0 })];
    expect(slugCustomV1.test(ctx(target, {
      lines,
      margins: GEOMETRY,
      textCounts: new Map([['THE DOOR EXPLODES INWARD', 1]]),
      shapeCounts: new Map(),
    }))).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// slug.intext.v1
// ---------------------------------------------------------------------------

describe('slug.intext.v1 — "requires the action margin"', () => {
  it('POSITIVE CONTROL: a heading at the action margin', () => {
    const m = slugIntextV1.test(positioned('INT. WAR ROOM - NIGHT', ACTION_X));
    expect(m?.intExt).toBe('INT');
  });

  it('CLAIM: rejects "Int." beginning a line of dialogue at the dialogue margin', () => {
    // "Int. affairs are investigating us." satisfies the regex completely —
    // INT token, a location-shaped body, no trailing number. Geometry is the
    // only thing separating it from a scene heading.
    expect(slugIntextV1.test(
      positioned('Int. affairs are investigating us.', DIALOGUE_X),
    )).toBeNull();
  });

  it('CLAIM: rejects a heading whose two printed numbers disagree', () => {
    expect(slugIntextV1.test(positioned('12 INT. WAR ROOM - NIGHT 47', ACTION_X))).toBeNull();
  });

  it('CLAIM: the agreement check still runs when the second number is in the MARGIN MAP', () => {
    const harvested = new Map([[0, { value: '47', numberXs: [560], bodyX: ACTION_X }]]);
    expect(slugIntextV1.test(positioned('12 INT. WAR ROOM - NIGHT', ACTION_X, {
      marginNumbers: harvested,
    }))).toBeNull();
  });

  it('keeps the slug VERBATIM when the only number was harvested from the margin', () => {
    // A harvested number was never in the text, so there is nothing to strip
    // and the printed line is still the honest record.
    const harvested = new Map([[0, { value: '47', numberXs: [560], bodyX: ACTION_X }]]);
    const m = slugIntextV1.test(positioned('INT WAR ROOM - NIGHT', ACTION_X, {
      marginNumbers: harvested,
    }));
    expect(m?.slug).toBe('INT WAR ROOM - NIGHT');
    expect(m?.displayNumber).toBe('47');
  });
});

// ---------------------------------------------------------------------------
// slug.scenekeyword.v1
// ---------------------------------------------------------------------------

describe('slug.scenekeyword.v1 — "SCENE <n> followed by dash-separated parts"', () => {
  it('POSITIVE CONTROL: a keyword heading at the action margin', () => {
    const m = slugSceneKeywordV1.test(positioned('SCENE 12 - RAILWAY STATION - DAY', ACTION_X));
    expect(m?.displayNumber).toBe('12');
  });

  it('CLAIM: rejects the word SCENE inside prose, where it is not the leading token', () => {
    expect(slugSceneKeywordV1.test(
      positioned('The scene 12 rewrite came in overnight.', ACTION_X),
    )).toBeNull();
  });

  it('CLAIM: rejects a dialogue line that opens with the keyword, at the dialogue margin', () => {
    // The regex is case-insensitive, so "Scene 12 was where it all went wrong."
    // matches it outright. Only the margin check rejects this.
    expect(slugSceneKeywordV1.test(
      positioned('Scene 12 was where it all went wrong.', DIALOGUE_X),
    )).toBeNull();
  });

  it('CLAIM: rejects a bare SCENE <n> with nothing after it', () => {
    expect(slugSceneKeywordV1.test(positioned('SCENE 12', ACTION_X))).toBeNull();
  });

  // "SCENE <n> alone numbers the heading on the next line" — and only a
  // HEADING: the line below must pass the same candidacy a heading must.
  it('POSITIVE CONTROL: a bare SCENE <n> above a heading at the action margin', () => {
    const keyword = line('SCENE 12', { index: 0, x: ACTION_X });
    const below = line('INT. HARBOUR OFFICE - NIGHT', { index: 1, x: ACTION_X, blankBefore: 0 });
    const m = slugSceneKeywordV1.test(positioned('SCENE 12', ACTION_X, { line: keyword, lines: [keyword, below] }));
    expect(m?.displayNumber).toBe('12');
    expect(m?.headingLine).toBe(1);
  });

  it('CLAIM: rejects a bare SCENE <n> whose next line sits in the DIALOGUE column', () => {
    // `Int. affairs are on to us.` spoken under the keyword line is not a heading.
    const keyword = line('SCENE 12', { index: 0, x: ACTION_X });
    const spoken = line('INT. AFFAIRS ARE ON TO US', { index: 1, x: DIALOGUE_X, blankBefore: 0 });
    expect(slugSceneKeywordV1.test(
      positioned('SCENE 12', ACTION_X, { line: keyword, lines: [keyword, spoken] }),
    )).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// slug.montage.v1
// ---------------------------------------------------------------------------

describe('slug.montage.v1 — "bare MONTAGE is a non-splitter; only the titled form reaches here"', () => {
  it('POSITIVE CONTROL: a titled montage header', () => {
    const m = slugMontageV1.test(positioned('MONTAGE - THE LONG WINTER', ACTION_X));
    expect(m?.slug).toBe('MONTAGE - THE LONG WINTER');
  });

  it('CLAIM: rejects bare MONTAGE, which continues the scene it sits in', () => {
    expect(slugMontageV1.test(positioned('MONTAGE', ACTION_X))).toBeNull();
    expect(slugMontageV1.test(positioned('MONTAGE:', ACTION_X))).toBeNull();
    expect(slugMontageV1.test(positioned('END MONTAGE', ACTION_X))).toBeNull();
  });

  it('CLAIM: "rejected before this rule ever runs" — the non-splitter fires first', () => {
    // The second half of the claim, and the half a rule-level test cannot see:
    // alwaysRuns means this rule is reached on every document, so it is the
    // ORDERING in decideBoundary that makes the claim true.
    //
    // The probe has to be a line some rule would otherwise match, or it proves
    // nothing. Recurrence is the collision: a script that says MONTAGE four
    // times is textbook slug.custom.v1 bait, and only the non-splitter check
    // standing first stops it becoming four scenes.
    expect(matchNonSplitter('MONTAGE')).not.toBeNull();
    const recurring = new Map([['MONTAGE', 4]]);
    expect(slugCustomV1.test(positioned('MONTAGE', ACTION_X, { textCounts: recurring })))
      .not.toBeNull();
    expect(decideBoundary(positioned('MONTAGE', ACTION_X, { textCounts: recurring }), 'custom'))
      .toBeNull();
  });
});

// ---------------------------------------------------------------------------
// slug.unnumbered.v1
// ---------------------------------------------------------------------------

describe('slug.unnumbered.v1 — "an unnumbered heading INSIDE a numbered scene does not start one"', () => {
  const EN = '–';
  const PROBE = `INT. TRAM ${EN} NIGHT`;
  const NUMBERED_SCENE = [`SCENE 2 ${EN} EXT. TRAM STOP ${EN} NIGHT`, 'DRAGUTIN waits in yellow oilskins.'];

  /** A document at the action margin: the lines above, the probe, the lines below. */
  function stretch(above: string[], probe: string, below: string[] = ['The tram rattles on.'], over: Partial<RuleContext> = {}): RuleContext {
    const lines = [...above, probe, ...below].map((text, index) =>
      line(text, { index, x: ACTION_X, xEnd: ACTION_X + text.length * 7.2 }));
    const target = lines[above.length];
    if (target === undefined) throw new Error('no probe line');
    return ctx(target, { lines, margins: GEOMETRY, bodyRightEdge: BODY_RIGHT_EDGE, ...over });
  }

  it('POSITIVE CONTROL: an unnumbered strict heading after a numbered scene\'s action', () => {
    const m = slugUnnumberedV1.test(stretch(NUMBERED_SCENE, PROBE));
    expect(m?.slug).toBe(PROBE);
    expect(m?.displayNumber).toBeNull();
    expect(m?.intExt).toBe('INT');
  });

  it('CLAIM: runs only under the numbered styles — under intext the intext rule reads the line', () => {
    const c = stretch(NUMBERED_SCENE, PROBE);
    expect(slugUnnumberedV1.runsUnder).toEqual(['scene_keyword', 'numbered']);
    expect(decideBoundary(c, 'scene_keyword')?.ruleId).toBe('slug.unnumbered.v1');
    expect(decideBoundary(c, 'numbered')?.ruleId).toBe('slug.unnumbered.v1');
    expect(decideBoundary(c, 'intext')?.ruleId).toBe('slug.intext.v1');
    expect(decideBoundary(c, 'custom')).toBeNull();
  });

  it('CLAIM: "no scene number printed on the line" — a numbered heading is the numbered rules\' to read', () => {
    // `12 … 47` is a table row slug.numbered.v1 refuses. Reading it here would
    // overturn that verdict through the back door.
    expect(slugUnnumberedV1.test(stretch(NUMBERED_SCENE, `12 INT. TRAM ${EN} NIGHT 47`))).toBeNull();
    expect(slugUnnumberedV1.test(stretch(NUMBERED_SCENE, `INT. TRAM ${EN} NIGHT 12`))).toBeNull();
    const inMargins = new Map([[NUMBERED_SCENE.length, { value: '12', numberXs: [72, 560], bodyX: ACTION_X }]]);
    expect(slugUnnumberedV1.test(stretch(NUMBERED_SCENE, PROBE, undefined, { marginNumbers: inMargins }))).toBeNull();
  });

  it('CLAIM: strict — a location AND a time of day after the token', () => {
    expect(slugUnnumberedV1.test(stretch(NUMBERED_SCENE, 'INT. TRAM'))).toBeNull();
    expect(slugUnnumberedV1.test(stretch(NUMBERED_SCENE, `INT. ${EN} NIGHT`))).toBeNull();
  });

  it('CLAIM: "a heading cannot be spoken or quoted text" — rejects the dialogue column', () => {
    const lines = [...NUMBERED_SCENE, PROBE].map((text, index) =>
      line(text, { index, x: index === NUMBERED_SCENE.length ? DIALOGUE_X : ACTION_X }));
    const target = lines[NUMBERED_SCENE.length];
    if (target === undefined) throw new Error('no probe line');
    expect(slugUnnumberedV1.test(ctx(target, { lines, margins: GEOMETRY, bodyRightEdge: BODY_RIGHT_EDGE }))).toBeNull();
  });

  it('CLAIM: rejects the second line of a two-line numbered heading', () => {
    // Split there, the number heads an empty scene and the content it numbers
    // sits in an unnumbered one.
    expect(slugUnnumberedV1.test(stretch([`SCENE 2 ${EN} DAY 2`], `EXT. FISH MARKET ${EN} DAY`))).toBeNull();
    expect(slugUnnumberedV1.test(stretch(['SCENE 2'], PROBE))).toBeNull();
    expect(slugUnnumberedV1.test(stretch([`2   EXT. TRAM STOP ${EN} NIGHT   2`], PROBE))).toBeNull();
  });

  it('CLAIM: an OMITTED slot above holds nothing, so a heading straight after it IS a scene', () => {
    expect(slugUnnumberedV1.test(stretch(['2   OMITTED   2'], PROBE))).not.toBeNull();
  });

  it('CLAIM: rejects an intercut location — INTERCUT above it, or below it before the next heading', () => {
    expect(slugUnnumberedV1.test(stretch([...NUMBERED_SCENE, 'INTERCUT WITH:'], PROBE))).toBeNull();
    expect(slugUnnumberedV1.test(stretch(NUMBERED_SCENE, PROBE, ['The tram rattles on.', `INTERCUT ${EN} PHONE CALL`]))).toBeNull();
    // An INTERCUT past the next heading belongs to the next scene.
    expect(slugUnnumberedV1.test(stretch(NUMBERED_SCENE, PROBE, [
      'The tram rattles on.', `SCENE 3 ${EN} INT. FLAT ${EN} NIGHT`, `INTERCUT ${EN} PHONE CALL`,
    ]))).not.toBeNull();
  });

  it('CLAIM: rejects a cutaway — a FLASHBACK above nothing has closed, or a return below', () => {
    expect(slugUnnumberedV1.test(stretch([...NUMBERED_SCENE, `FLASHBACK ${EN} NOVEMBER 3, 1991`], PROBE))).toBeNull();
    expect(slugUnnumberedV1.test(stretch(NUMBERED_SCENE, PROBE, ['The tram rattles on.', 'BACK TO PRESENT']))).toBeNull();
    expect(slugUnnumberedV1.test(stretch(NUMBERED_SCENE, PROBE, ['The tram rattles on.', 'END FLASHBACK']))).toBeNull();
    // A return CLOSES the flashback above it: the heading after both is a scene.
    expect(slugUnnumberedV1.test(stretch(
      [...NUMBERED_SCENE, 'FLASHBACK', 'YOUNG VESNA runs past.', 'BACK TO PRESENT', 'VESNA closes the box.'], PROBE,
    ))).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Non-splitters, which are not a rule but gate all of them
// ---------------------------------------------------------------------------

describe('non-splitters — "checked BEFORE any slugline rule"', () => {
  it('CLAIM: a recurring marker never reaches slug.custom.v1', () => {
    // LATER, CUT TO:, FLASHBACK and BACK TO SCENE recur several times in an
    // ordinary script. Every one of them is all-caps, at the action margin,
    // alone between blank lines, and repeated — which is the whole of what
    // slug.custom.v1 asks for.
    for (const marker of ['LATER', 'FLASHBACK', 'BACK TO SCENE', 'CUT TO:']) {
      const counts = new Map([[marker.toUpperCase(), 5]]);
      expect(
        decideBoundary(positioned(marker, ACTION_X, { textCounts: counts }), 'custom'),
        `${marker} must not start a scene`,
      ).toBeNull();
    }
  });

  it('CLAIM: an INTERCUT carrying a complete heading is still not a boundary', () => {
    const text = 'INTERCUT WITH: INT. SUBMARINE B-59 - CONTROL ROOM - NIGHT';
    expect(matchNonSplitter(text)?.trailingHeading).toBe(
      'INT. SUBMARINE B-59 - CONTROL ROOM - NIGHT',
    );
    expect(decideBoundary(positioned(text, ACTION_X), 'intext')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Margin role assignment — not a rule, but every geometry-gated rule sits on it
// ---------------------------------------------------------------------------

describe('action margin — "a margin is defined by the text it carries"', () => {
  const peak = (x: number, count: number, medianLength: number) => ({
    x,
    count,
    charMass: count * medianLength,
    medianLength,
    allCapsShare: 0,
    caselessShare: 0,
    parenShare: 0,
    colonShare: 0,
    meanLength: medianLength,
    meanRight: x + medianLength * 7.2,
    followedByIndentShare: 0,
  });

  it('CLAIM: a peak of many SHORT fragments does not beat a peak of fewer LONG lines', () => {
    // The real numbers, from the script that produced this rule: 320 orphaned
    // words averaging four characters, sitting 88pt left of 739 lines of
    // fifty-character prose. On a headcount the fragments are a serious column;
    // on character mass they are a fortieth of the text.
    const chosen = chooseActionPeak([peak(101, 320, 4), peak(189, 739, 50), peak(249, 1753, 30)]);
    expect(chosen.x).toBe(189);
  });

  it('still prefers the LEFTMOST of two columns that both carry prose', () => {
    // Ordering has not been abandoned — it is now applied to candidates that
    // look like body text rather than to every peak. Action is still the
    // leftmost body column, which is what makes an indented-action script work.
    const chosen = chooseActionPeak([peak(108, 40, 45), peak(151, 90, 48), peak(249, 200, 30)]);
    expect(chosen.x).toBe(108);
  });

  it('FAILS SOFT: with no prose column at all, falls back to the leftmost peak', () => {
    // A document of nothing but short lines is one to be UNSURE about, not one
    // to refuse a profile for. The ordering sanity gate lowers confidence.
    const chosen = chooseActionPeak([peak(101, 10, 4), peak(200, 12, 5)]);
    expect(chosen.x).toBe(101);
  });
});

// ---------------------------------------------------------------------------
// Completeness
// ---------------------------------------------------------------------------

/** Rule ids with a justification test above. Add a rule, add an entry. */
const JUSTIFIED = new Set<string>([
  'slug.marginnumber.v1',
  'slug.montage.v1',
  'slug.scenekeyword.v1',
  'slug.intext.v1',
  'slug.numbered.v1',
  'slug.unnumbered.v1',
  'slug.custom.v1',
]);

describe('every rule states a claim, and every claim is enforced here', () => {
  it('has a justification test for each rule in RULES', () => {
    const missing = RULES.map((r) => r.id).filter((id) => !JUSTIFIED.has(id));
    expect(missing).toEqual([]);
  });

  it('has no stale entries for rules that no longer exist', () => {
    const ids = new Set<string>(RULES.map((r) => r.id));
    expect([...JUSTIFIED].filter((id) => !ids.has(id))).toEqual([]);
  });
});
