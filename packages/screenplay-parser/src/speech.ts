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
import { normalizeName } from './text-utils.js';

/** The two fields attribution reads. A stored body element and a ClassifiedLine both have them. */
export interface SpeechLine {
  type: string;
  text: string;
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
 * `normalizeName` — exactly the key `extractCharacters` and the project roster
 * use — so a cue matches its character however it was spelled on the page.
 *
 * Null when nothing is left once the extensions are removed, which is also
 * when `extractCharacters` skips the cue.
 */
export function cueIdentity(cueText: string): string | null {
  const { cue } = parseCue(cueText);
  if (!cue) return null;
  const normalized = normalizeName(cue);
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
 * KNOWN LIMIT, inherited rather than introduced: in a PDF, a dual-dialogue
 * block arrives with its two columns interleaved line by line, so both
 * columns' dialogue follows the right-hand cue. `extractCharacters` counts it
 * the same way, which is why the agreement test still holds. Fixing it needs
 * the column carried through to the stored lines, and that is the parser's
 * call, not a consumer's.
 */
export function attributeSpeech(lines: readonly SpeechLine[]): (string | null)[] {
  const out: (string | null)[] = [];
  let speaker: string | null = null;
  for (const line of lines) {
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
