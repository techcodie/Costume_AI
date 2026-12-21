/**
 * WHO SAYS EACH LINE — the parser's own attribution, line by line.
 *
 * `extractCharacters` already decides which dialogue belongs to which cue, but
 * it only reports the TOTAL per character (`lineCount`). A screen that shows
 * one character's lines in the script needs the same decision per line, and
 * working it out again in a component would be a second implementation of a
 * screenplay rule, free to disagree with the count printed beside it.
 *
 * So the rule lives here, beside the parser, and
 * `test/speech-agrees-with-the-roster.test.ts` holds it to `extractCharacters`
 * over every script in the corpus: per scene, the dialogue lines attributed to
 * each character must equal that character's `lineCount`, and the speakers
 * found must equal the scene's cast. If the two ever drift, that test fails
 * rather than a highlighted line quietly disagreeing with a count.
 *
 * Browser-safe on purpose: it imports nothing that touches pdfjs, so the web
 * app can use it through the `./speech` subpath export.
 */
import { parseCue } from './characters.js';
import { normalizeCharacterName } from './text-utils.js';

/**
 * The fields attribution reads. A stored body element and a ClassifiedLine
 * both have them.
 *
 * The dual-dialogue block is named differently by the two: `dualGroupId` on a
 * parsed line, `dual` on a body element as apps/api persist.ts stores it. Both
 * are read; neither is required, and a line with no block is single-column.
 */
export interface SpeechLine {
  type: string;
  text: string;
  /** The dual-dialogue column the line sits in, `'left'` or `'right'`. */
  column?: string | null;
  /** The dual-dialogue block, as a parsed line carries it. */
  dualGroupId?: string | null;
  /** The dual-dialogue block, as a stored body element carries it. */
  dual?: string | null;
}

/**
 * A cue's name as printed, extensions removed: `VESNA (V.O.) (CONT'D)` ->
 * `VESNA`. What a reader calls the character, where `cueIdentity` is what a
 * lookup matches on. `parseCue`'s own answer, so the two cannot disagree about
 * where a name ends.
 */
export function cueName(cueText: string): string {
  return parseCue(cueText).cue;
}

/**
 * The roster identity a printed cue resolves to.
 *
 * `CAPT. VIKTORIA (V.O.) (CONT'D)` -> `CAPT VIKTORIA`. Extensions are not part
 * of a name: `(V.O.)`, `(O.S.)` and `(CONT'D)` are printed after a cue and say
 * how the line is heard, not who speaks it. This is `parseCue` then
 * `normalizeCharacterName` — exactly the key `extractCharacters` and the project roster
 * use — so a cue matches its character however it was spelled on the page.
 *
 * Null when nothing is left once the extensions are removed, which is also
 * when `extractCharacters` skips the cue.
 */
export function cueIdentity(cueText: string): string | null {
  const { cue } = parseCue(cueText);
  if (!cue) return null;
  const normalized = normalizeCharacterName(cue);
  return normalized === '' ? null : normalized;
}

/**
 * For every line, the character whose speech it belongs to, or null.
 *
 * Screenplay rule: a character cue is followed by that character's speech —
 * parentheticals and dialogue — and the speech runs until the next cue. Action
 * between them does not hand the dialogue to anybody else, and a slugline ends
 * it. This is the rule `extractCharacters` counts with (dialogue "up to the
 * next cue or the end of the scene"), applied per line instead of summed.
 *
 * What gets a speaker:
 *   - the cue itself
 *   - every parenthetical and dialogue line after it, up to the next cue
 * Everything else — action, transitions, shots, and `super` (on-screen text
 * nobody speaks) — is null, and so is speech under a cue that resolves to no
 * name, which `extractCharacters` credits to nobody either.
 *
 * DUAL DIALOGUE. Two speeches side by side, each column complete — its cue at
 * the top, its lines beneath. A PDF gives the columns interleaved row by row,
 * so a line in a dual block belongs to the cue of ITS OWN COLUMN in that
 * block, never to whichever cue came last in reading order. A single-column
 * speech ends where a dual block begins, and the block ends both of its
 * speeches. `extractCharacters` counts with the same rule; the column and
 * block travel on the stored lines (`column`, `dual`) so the browser applies
 * it too.
 *
 * A JOINT CUE — `ZOE AND KIKI`, which the parser credits to both names when
 * each speaks alone elsewhere (`creditJointCues`) — keeps its lines here: they
 * go to the joint cue's identity, which is not a cast member, so they are
 * highlighted for neither name. That is the same rule the cast's `lineCount`
 * follows (a line spoken together is not counted to either), so every cast
 * member's count still equals the lines attributed to them; the names carry
 * the joint cue in `jointCues` instead.
 */
export function attributeSpeech(lines: readonly SpeechLine[]): (string | null)[] {
  const out: (string | null)[] = [];
  let speaker: string | null = null;
  let block: string | null = null;
  const byColumn = new Map<string, string | null>();
  for (const line of lines) {
    const group = line.dualGroupId ?? line.dual ?? null;
    const column = group === null ? null : line.column ?? null;
    if (group !== null && column !== null) {
      if (group !== block) {
        block = group;
        byColumn.clear();
        speaker = null;
      }
      if (line.type === 'character') {
        const who = cueIdentity(line.text);
        byColumn.set(column, who);
        out.push(who);
      } else if (line.type === 'dialogue' || line.type === 'parenthetical') {
        out.push(byColumn.get(column) ?? null);
      } else {
        out.push(null);
      }
      continue;
    }
    block = null;
    if (line.type === 'character') {
      speaker = cueIdentity(line.text);
      out.push(speaker);
    } else if (line.type === 'slugline') {
      speaker = null;
      out.push(null);
    } else if (line.type === 'dialogue' || line.type === 'parenthetical') {
      out.push(speaker);
    } else {
      out.push(null);
    }
  }
  return out;
}
