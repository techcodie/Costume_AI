import { collapseWhitespace, normalizeDashes } from '../text-utils.js';

/**
 * Lines that look like scene headings and are not.
 *
 * Checked BEFORE any slugline rule. Every entry here is all-caps, sits at the
 * action margin, and has blank lines around it — structurally indistinguishable
 * from a heading. The list is the only thing between us and a breakdown with
 * twice the real scene count.
 */
export const NON_SPLITTERS: readonly string[] = [
  'BACK TO SCENE',
  'BACK TO PRESENT',
  'INTERCUT',
  'INTERCUT WITH',
  'SERIES OF SHOTS',
  'MONTAGE',
  'END MONTAGE',
  'END OF MONTAGE',
  'CONTINUOUS ACTION',
  'SAME',
  'SAME TIME',
  'LATER',
  'MOMENTS LATER',
  'A MOMENT LATER',
  'CONTINUED',
  'FLASHBACK',
  'END FLASHBACK',
  'PRESENT DAY',
  // On-screen text announced as a heading. These defend the BOUNDARY path
  // only — the list is consulted for lines offered to the slugline rules, and
  // only 'action' and 'unknown' lines are ever offered. On-screen text set in
  // the CHARACTER column never reaches here and is separated structurally
  // instead; see demoteCuesWithoutSpeech in layout/classify.ts.
  'TITLE CARD',
  'TITLE',
  'MAIN TITLES',
  'END TITLES',
  'END CREDITS',
  'SUPER',
  'SUPERIMPOSE',
  'CHYRON',
  'SUBTITLE',
  'THE END',
  'FADE IN',
  'FADE OUT',
  'FADE TO BLACK',
  'CUT TO',
  'DISSOLVE TO',
  'SMASH CUT',
  'MATCH CUT',
  'HARD CUT',
  'TIME CUT',
  'WIPE TO',
  'IRIS OUT',
];

const NON_SPLITTER_SET = new Set(NON_SPLITTERS);

/**
 * Tokens that YIELD to a heading.
 *
 * MONTAGE and FLASHBACK name a kind of scene as well as a marker. Bare
 * `FLASHBACK` on its own line is a marker inside a scene;
 * `INT. KITCHEN - DAY (FLASHBACK)` is a scene. The discriminator is whether
 * the line is EXACTLY the token — a token embedded in a longer heading is not
 * a non-splitter.
 */
const YIELDS_TO_HEADING = new Set(['MONTAGE', 'FLASHBACK', 'SERIES OF SHOTS', 'INTERCUT']);

export interface NonSplitterMatch {
  /** The vocabulary entry that matched. */
  token: string;
  /**
   * A complete scene heading trailing the marker, as in
   * `INTERCUT WITH: INT. SUBMARINE B-59 - CONTROL ROOM - NIGHT`.
   *
   * The non-splitter WINS — this line does not start a scene — and the
   * trailing heading is captured here so scene assembly can put it in
   * Scene.intercutWith. Left uncaptured it would be a boundary, and the
   * intercut would become two scenes at one location each.
   */
  trailingHeading: string | null;
}

/** Strip a trailing colon and surrounding punctuation for matching. */
function bareToken(text: string): string {
  return collapseWhitespace(normalizeDashes(text))
    .toUpperCase()
    .replace(/[:.—-]+$/, '')
    .trim();
}

/**
 * Does this line look like a scene heading in its own right?
 *
 * Only used to let MONTAGE and FLASHBACK yield. Kept deliberately narrow — a
 * bare INT/EXT prefix or a dash-separated title after the token.
 */
const RE_HEADING_SHAPE = /^(INT\.?\/EXT|EXT\.?\/INT|I\.?\/E|INT|EXT|EST)[.\s/]/i;

export function matchNonSplitter(rawText: string): NonSplitterMatch | null {
  const text = collapseWhitespace(rawText);
  const upper = bareToken(text);

  // Exact match on the vocabulary: the whole line is the marker.
  if (NON_SPLITTER_SET.has(upper)) return { token: upper, trailingHeading: null };

  // `INTERCUT WITH: <heading>` and friends — marker plus a real heading.
  const withHeading = /^(INTERCUT WITH|INTERCUT|BACK TO)\s*:\s*(.+)$/i.exec(text);
  if (withHeading) {
    const token = bareToken(withHeading[1] ?? '');
    const trailing = collapseWhitespace(withHeading[2] ?? '');
    return {
      token,
      trailingHeading: RE_HEADING_SHAPE.test(trailing) ? trailing : null,
    };
  }

  // A token that yields: `MONTAGE - THE LONG WINTER` is a scene, bare
  // `MONTAGE` is not. Anything longer than the token itself is a heading.
  for (const token of YIELDS_TO_HEADING) {
    if (upper === token) return { token, trailingHeading: null };
  }

  return null;
}

/** True when the line must not start a scene. */
export function isNonSplitter(rawText: string): boolean {
  return matchNonSplitter(rawText) !== null;
}
