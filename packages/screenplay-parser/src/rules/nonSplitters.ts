import { collapseWhitespace, computeCaseFlags, normalizeDashes } from '../text-utils.js';
import { isDisabled } from '../mutation.js';

/**
 * The words a screenplay uses to ANNOUNCE text that appears on screen.
 *
 * // A super, a title card, a caption, a chyron, a lower third, an insert of a
 * // sign: the keyword says "what follows is printed on the picture", and the
 * // text after it — on the same line after a colon, or beneath it — is what is
 * // printed. Nobody speaks it.
 *
 * ONE LIST, TWO PATHS. It is spread into NON_SPLITTERS below, so the keyword
 * alone at the action margin is not a scene heading; and `isOnScreenTextCue`
 * reads it for the cue path, so the keyword in the CHARACTER column — with the
 * card's words set beneath it in the dialogue column, exactly the shape of a
 * cue and a speech — is not a person. Before the second reader existed the
 * vocabulary sat in a path that shape could never enter, and SUPER reached
 * the cast list.
 *
 * Exact words only. This is not a detector for on-screen text in general —
 * a date, a name plate or a shop sign set in the cue column carries no keyword
 * and is separated structurally, by nobody speaking under it
 * (`demoteCuesWithoutSpeech`). A cue is never guessed at from its letters:
 * SUPERINTENDENT and SIGN PAINTER are people.
 */
export const ON_SCREEN_TEXT: readonly string[] = [
  'TITLE CARD',
  'TITLE',
  'MAIN TITLES',
  'END TITLES',
  'END CREDITS',
  'SUPER',
  'SUPERIMPOSE',
  'CHYRON',
  'SUBTITLE',
  'CARD',
  'CAPTION',
  'LOWER THIRD',
  'ON SCREEN',
  'TEXT ON SCREEN',
  'INSERT',
  'SIGN',
];

const ON_SCREEN_TEXT_SET = new Set(ON_SCREEN_TEXT);

/**
 * The keyword when a CUE's name announces on-screen text, else null.
 *
 * Two printed forms, both seen in real scripts:
 *   - the keyword alone, extensions and a trailing colon ignored —
 *     `SUPER`, `SUPER:`, `TITLE CARD (CONT'D)` — with the card beneath it;
 *   - the inline form, `SUPER: <card text>` — the keyword, a colon, the card.
 * Case-insensitive, because the cue column carries the shape and the case is
 * the writer's.
 */
export function onScreenTextKeyword(cueText: string): string | null {
  // Extensions are not part of a name: `(CONT'D)` after SUPER is still SUPER.
  const name = collapseWhitespace(normalizeDashes(cueText.replace(/\([^)]*\)/g, ' '))).toUpperCase();
  const colon = name.indexOf(':');
  const head = (colon === -1 ? name : name.slice(0, colon)).replace(/[.—-]+$/, '').trim();
  return ON_SCREEN_TEXT_SET.has(head) ? head : null;
}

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
  // On-screen text announced as a heading. Here they defend the BOUNDARY
  // path — this list is consulted for lines offered to the slugline rules,
  // and only 'action' and 'unknown' lines are ever offered. The same words in
  // the CHARACTER column are handled by demoteOnScreenTextCues in
  // layout/classify.ts, which reads ON_SCREEN_TEXT directly.
  ...ON_SCREEN_TEXT,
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

/**
 * A short all-caps line naming an intercut or a split screen anywhere in it:
 * `PHONE CONVERSATION - INTERCUT:`, `INTERCUT BETWEEN THE TWO FLATS`,
 * `SPLIT SCREEN:`. Both put two places on screen inside one scene. Capitals
 * and a short line are what make it a marker rather than a sentence of action
 * that happens to use the word.
 */
export function namesAnIntercut(text: string): boolean {
  if (isDisabled('unnumbered:markers')) return false;
  if (!/\b(?:INTERCUT|SPLIT[ -]SCREEN)\b/.test(text)) return false;
  const flags = computeCaseFlags(text);
  return flags.isAllCaps && text.trim().split(/\s+/).length <= 8;
}
