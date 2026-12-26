/**
 * WHAT EACH PARSER WARNING SAYS TO A PERSON, in plain words, no codes. A
 * costume director is not debugging our parser.
 *
 * ONE ENTRY FOR EVERY `ParseWarningCode`, and the type says so: a code the
 * parser adds without copy here fails the web typecheck, and
 * unit/warning-copy.test.ts reads the parser's own list so the unit run fails
 * too. Without an entry the strip printed the parser's message, which is
 * written for whoever is reading the parse and names line indexes.
 *
 * Each entry was written from the code's producer in
 * packages/screenplay-parser/src, so it says what the parser did and nothing
 * more. Every entry is the parser's or the reader's doing; none is a model's.
 *
 * `low_margin_confidence` is the one that matters most: segregating page
 * furniture can leave a short document with too few left edges to cluster, so
 * every geometry-gated rule stops trusting the margins and text-only rules
 * run. The breakdown is REAL — it is just weaker, and the user has to be told
 * rather than quietly handed a worse parse. It is not an edge case: a few
 * revised pages, watermarked, under an NDA is exactly what a costume director
 * is sent first.
 *
 * EVERY ENTRY TAKES THE COUNT, because the count is the finding. The strip
 * groups warnings by code; "10 scenes are headed LATER" is one sentence where
 * ten identical paragraphs said less. Some codes are raised once per parse,
 * whatever they found inside it, so their entry ignores the count.
 */
import type { ParseWarningCode } from '@costume/screenplay-parser/warnings';

export type WarningCopy = (n: number) => string;

/** "the heading format below": the strip's own format picker, under the warnings. */
const NOT_A_SCREENPLAY =
  'so no scenes and no cast were taken from it: read as a screenplay, its labels and titles ' +
  'would have become people. If a screenplay version exists, upload that. If this is a ' +
  'screenplay, choose its heading format below and it will be read as one.';

export const WARNING_COPY: Record<ParseWarningCode, WarningCopy> = {
  scanned_pdf: () =>
    'This document appears to be scanned, so some of its text may not have been read as ' +
    'printed. A Final Draft (.fdx) file, or a PDF exported from the script software, reads exactly.',
  low_margin_confidence: () =>
    'We were less sure about where some scenes begin. This script did not give us enough ' +
    'clean page geometry to measure against, so we fell back on the text alone. The ' +
    'breakdown below is real — check the boundaries before you schedule from it.',
  garbled_text_repaired: () =>
    'This PDF did not say which letters some of its joined characters stand for, so its text came out ' +
    'garbled. We read the missing letters from the PDF\'s own fonts. Check a name or two against the page.',
  garbled_text_left: () =>
    'Some text in this PDF is garbled and we could not put it right, so we have not guessed: a letter we ' +
    'could not read is shown as \uFFFD, or the words are left as the file gives them. A Final Draft (.fdx) ' +
    'file of the same script reads exactly.',
  skipped_scene_numbers: (n) =>
    `${n === 1 ? 'One scene number' : `${n} scene numbers`} in this script ${n === 1 ? 'has' : 'have'} no scene here: ` +
    'we did not recognise how those headings are written. Their pages are inside the scene before them. ' +
    'Find them in the script before you schedule from this breakdown.',
  // The parser's declared branch (parse.ts): a Fountain or Final Draft read with no scene heading in it.
  declared_format_no_scene_heading: () =>
    'This file was read as a screenplay-software file (Fountain or Final Draft), and none of its lines ' +
    'is a scene heading, so no scenes were taken from it. Nothing was guessed. A screenplay’s scene ' +
    'headings begin INT. or EXT.; a content plan, a treatment or notes has none, so there is no breakdown ' +
    'to make from it.',
  no_header_style_detected: () =>
    'We could not tell which heading convention this script uses, so scene boundaries are a ' +
    'best effort. Pick the format below if you know it.',
  unassigned_margin_column: () =>
    'One column of lines on these pages was given no part to play — not headings, action, ' +
    'names or dialogue — so no heading format could count them. That is the most likely reason ' +
    'no heading format was found. If those lines are the scene headings, the fault is in our ' +
    'reading of the page, not in the script; a Final Draft (.fdx) file avoids page layout altogether.',
  whole_document_one_scene: () =>
    'The whole document is shown as ONE scene: no line in it could be confirmed as the start ' +
    'of a scene. That one scene is not a breakdown — every page and every speaker are in it. ' +
    'If this is a screenplay, choosing its heading format below may let us find its scenes.',
  two_column_av_script: () =>
    'This looks like a two-column audio/visual script — the picture-and-sound table used for ' +
    `commercials and documentaries — ${NOT_A_SCREENPLAY}`,
  stage_play_script: () =>
    'This looks like a stage play — each speech follows the speaker’s name on the same line, ' +
    `and it is divided into acts or scenes with no INT./EXT. headings — ${NOT_A_SCREENPLAY}`,
  sparse_intext_reading: () =>
    'Only a few scene headings were found for a document this long, so each scene here runs ' +
    'for pages. We kept them rather than show the whole document as one scene, but the count ' +
    'could not confirm them — check that no heading was missed before you schedule from it.',
  inline_speech_no_headings: () =>
    'This is not laid out as a screenplay — none of its lines is a scene heading, and most of its ' +
    'speeches follow the speaker’s name on the same line, as a content plan, a transcript or notes ' +
    `are typed — ${NOT_A_SCREENPLAY}`,
  mixed_header_styles: () =>
    'This script mixes heading conventions. Scenes in the minority style may be missed.',
  duplicate_scene_number: (n) =>
    `${n === 1 ? 'A scene number appears' : `${n} scene numbers appear`} twice. Scene numbers ` +
    'are locked production identifiers, so this is a fault in the source or in our reading — ' +
    'worth checking before the schedule.',
  unnumbered_scene: (n) =>
    `${n === 1 ? 'One scene has' : `${n} scenes have`} no printed scene number — usually a ` +
    'scene inserted after the script was numbered. ' +
    `${n === 1 ? 'It is' : 'Each is'} read as a scene of its own and left without a number: ` +
    `we do not invent one, so a schedule cannot cite ${n === 1 ? 'it' : 'them'} until the ` +
    'production numbers it.',
  content_before_first_scene: () =>
    'Text above the first scene heading was read as one or more character names, so it belongs ' +
    'to no scene. On a title page, a cast list or under an episode title that is expected, and no ' +
    'scene is missing anyone. If the script opens with a scene that has no heading of its own, ' +
    'its speakers are in no scene’s cast — check the first page.',
  repeated_heading: (n) =>
    `${n === 1 ? 'One scene heading is' : `${n} scene headings are`} printed twice in a row with ` +
    'nothing between — usually once at the foot of a page and again at the top of the next. ' +
    `We read ${n === 1 ? 'it' : 'each'} as one scene, so the count matches the scenes, not the heading lines.`,
  unpaired_dual_dialogue: (n) =>
    `${n === 1 ? 'A side-by-side dialogue block' : `${n} side-by-side dialogue blocks`} did not ` +
    'pair cleanly. Cast on those scenes may be incomplete.',
  unrecognized_time_of_day: (n) =>
    `${n === 1 ? 'A time of day we do not recognise was' : `${n} times of day we do not recognise were`} ` +
    'kept exactly as printed rather than normalised.',
  unresolved_relative_time: (n) =>
    `${n === 1 ? 'One scene is' : `${n} scenes are`} headed LATER with no time of day. ` +
    'We did not guess: a bare LATER can cross into night, and inheriting would be a guess ' +
    'dressed as a fact.',
  style_forced_by_user: () => 'You chose this heading format; automatic detection was skipped.',
  custom_style_no_recurrence: () =>
    'This script uses bare location headings and none of them recurs, so there was nothing to ' +
    'recognise them by. We did not guess: none of them was taken as the start of a scene.',
  rotated_page: (n) =>
    `${n === 1 ? 'A page was' : `${n} pages were`} stored rotated in the file and ` +
    'set upright before reading. Nothing needs doing.',
  watermark_detected: () =>
    'Watermark text was removed before the pages were read: it was set at an angle, or far ' +
    'larger than the script, and would otherwise have broken the lines it crosses.',
  page_limit_reached: () =>
    'Reading stopped at the page limit, so the pages after it are in no scene. Upload a long ' +
    'document in parts — an episode or a part at a time.',
  non_latin_script: () =>
    'Many lines of this script are in a writing system with no capital letters, so they were ' +
    'placed by where they sit on the page alone — a screenplay’s headings and names are ' +
    'usually told apart by their capitals. Check the scene boundaries and the cast before you ' +
    'schedule from them.',
  empty_scene_body: (n) =>
    `${n === 1 ? 'One scene has' : `${n} scenes have`} a heading and nothing under it, so ` +
    `${n === 1 ? 'it has' : 'they have'} no cast and no length to break down. ` +
    `${n === 1 ? 'It is' : 'They are'} kept as printed.`,
  excessive_page_furniture: () =>
    'More than a fifth of this document’s lines were read as page furniture — running ' +
    'headers, footers, page numbers, CONTINUED and (MORE) — where a script runs a few percent. That usually means the ' +
    'text came out of the file scrambled, so page counts, eighths and line counts are ' +
    'unreliable. A Final Draft (.fdx) file, or a PDF exported from the script software, should read cleanly.',
};

/** Is this string one of the parser's warning codes? Own keys only: `'toString' in WARNING_COPY` is true. */
export function isWarningCode(code: string): code is ParseWarningCode {
  return Object.hasOwn(WARNING_COPY, code);
}

/** Copy for a warning as the API sends it: its `code` is a string the API did not narrow. */
export function warningCopy(code: string, n: number): string | null {
  return isWarningCode(code) ? WARNING_COPY[code](n) : null;
}
