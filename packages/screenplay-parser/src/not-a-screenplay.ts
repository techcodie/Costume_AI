import type { ClassifiedLine, HeaderStyle, ParseWarning } from './types.js';
import { isDisabled } from './mutation.js';
import { collapseWhitespace } from './text-utils.js';

/**
 * THREE LAYOUTS THAT ARE NOT SCREENPLAYS, RECOGNISED BY THEIR OWN STRUCTURE.
 *
 * Scene Studio reads screenplays. Read as one, these layouts do not merely
 * lose their scenes — they INVENT CAST: a column label, a title, a running
 * time and a line of narration all became people in a roster where not one
 * real speaker was found (synthetic scripts i-ad-av, l-documentary-av,
 * k-stage-play). An invented person in a costume breakdown is a costume
 * somebody designs.
 *
 * So these are refused BY NAME: zero scenes, no cast, one plain warning. This
 * is not a document classifier — the parser still has no notion of what a
 * treatment or a letter is, and gains none. It recognises exactly three
 * layouts, each by a structural mark a screenplay does not print, and says
 * which.
 * Whether to READ them is a product decision, not this function's.
 *
 * Each test is the format's own definition, not a proxy for it:
 *
 *   TWO-COLUMN AUDIO/VISUAL. // An AV script is a two-column table — picture
 *     // on the left, sound on the right — under a header row naming both
 *     // columns: VIDEO | AUDIO for a commercial, VISUAL | AUDIO for a
 *     // documentary. The header row is the table declaring itself.
 *     // Other label pairs are not recognised: none is in evidence.
 *
 *   STAGE PLAY. // A play writes each speech after the speaker's name, on the
 *     // same line (`MOHINI. You are late.`, `MOHINI: You are late.`), and
 *     // divides the text into ACTs and SCENEs; it has no INT./EXT. headings.
 *     // A screenplay puts the name alone on a line above the speech (a cue).
 *     // All four are required: no screenplay heading of any style, inline
 *     // speech at least five times cued speech, at least two speakers each speaking
 *     // inline more than once (a play is an exchange; a lone `NOTE:` is not),
 *     // and at least one ACT or SCENE division.
 *
 *   INLINE SPEECH, NO SCENE HEADING. // The stage play's test without its
 *     // divisions, under a name that does not claim to know what the document
 *     // is. A screenplay has two structural marks: scene headings, and speech
 *     // under a cue of its own. A document with NEITHER — no screenplay
 *     // heading of any style, and more of its speech written after the
 *     // speaker's name on the same line than under a cue — is not laid out as
 *     // one, whatever it is (a creator's content plan, a transcript, notes).
 *     // At least two speakers each speaking inline more than once, as above.
    // A stage play meets this too; its own test runs first, so a play is
    // still called one.
 *     // "More than" is the definition — the document's usual way of writing
 *     // speech — not a fitted number; the measured gap is wide either side.
 *
 * MEASURED, over every readable file in the corpus and the synthetic set, each
 * format counted, on the merged parser (2026-12-19, re-measured after review —
 * the first table was taken on one branch and was wrong on the merged tree):
 *
 *   | population                                      | AV header rows | inline / cued speech |
 *   |-------------------------------------------------|----------------|----------------------|
 *   | 179 screenplay files                            | 0              | 0 (the 8 with no heading) |
 *   | no screenplay heading, neither play nor AV (6)  | 0              | 0 to 2.67            |
 *   | AV ad (2 synthetic, 1 corpus) / documentary (2) | 1 / 5          | 0 to 0.67 / 12 to ∞  |
 *   | stage play (2 synthetic, 1 corpus)              | 0              | 27 to ∞              |
 *
 * The 2.67 is v-reel-and-youtube, a creator's content plan with four inline
 * speakers: above the old threshold of 1.0, so only the ACT/SCENE test kept it
 * from being called a play, and one inserted `ACT ONE` line refused it under
 * the wrong name. INLINE_TO_CUED (5) now sits in the real gap, between 2.67
 * and 27, and the division test is a second requirement rather than the only
 * separation. The AV documentary sits above it too, which is why the AV
 * recogniser runs first.
 *
 * INLINE SPEECH (2026-12-21, same population, recognisers above it run
 * first): of the files with no screenplay heading of any style that are not
 * Final Draft or Fountain (those declare their own structure and are never
 * recognised), the 15 screenplays have at most ONE inline speaker and inline /
 * cued speech of at most 0.15 (`SCENE NO. 1 - ...` read as a name, x8); the
 * documents the README calls not screenplays have at most one inline speaker
 * (g-music-video, 0.29), except v-reel-and-youtube's PDF: four speakers, 2.67.
 * Read as a screenplay, that PDF made five scenes of its SHOT lines and five
 * people of its `[00:00] INTRO` timestamps, and none of its four speakers.
 *
 * AV: every AV file has 0 screenplay headings standing alone on their row
 * above its header row (its shot headings sit beside the audio column); a
 * screenplay that quotes an AV table has its own above it.
 *
 * A chosen heading format bypasses this, as it bypasses style detection: it is
 * the user's way past a recogniser that is wrong about a real screenplay.
 */

/** Same-baseline key, to a quarter point — the key layout/cleanup.ts uses. */
const baselineKey = (line: ClassifiedLine): string =>
  line.y > 0 ? `${line.page}|${Math.round(line.y * 4)}` : `line|${line.index}`;

/**
 * The two column labels of an AV table's header row, in reading order.
 * Exported so the plain-text dual-dialogue reader can refuse to read the
 * header row as two cues (extract/text.ts): split into two lines, it would
 * never be seen here as one row.
 */
export const RE_AV_HEADER_ROW = /^(VIDEO|VISUAL)\s+(AUDIO)$/i;

/**
 * A screenplay scene heading by its strict INT/EXT token, optionally numbered:
 * `INT. FLAT - NIGHT`, `12 EXT. QUAY - DAY`, `1. EXT. BALCONY - DAWN`.
 */
const RE_STRICT_HEADING = /^(?:\d{1,3}[A-Z]?[.)]?\s+)?(?:INT\.?\s*\/\s*EXT|EXT\.?\s*\/\s*INT|I\.?\s*\/\s*E|INT|EXT)\b\.?\s*\S/i;

/** A second column on a text row: a gap of three or more spaces, then text that is not a margin number. */
const RE_SECOND_COLUMN = /\S\s{3,}(?!\d{1,3}[A-Z]?\.?\s*$)\S/;

/**
 * A speaker's name, then the speech on the same line: `VESNA. The boat …`,
 * `DR. VESNA (aside): …`. Up to four capitalised words; an optional
 * parenthetical; a full stop or colon; then speech.
 */
const RE_INLINE_SPEECH =
  /^(\p{Lu}[\p{Lu}'’.-]*(?: \p{Lu}[\p{Lu}'’.-]*){0,3})(?: ?\([^)]*\))?[.:] +\S/u;

/** `ACT ONE`, `ACT II`, `SCENE 3`, `ACT 1, SCENE 2` — a play's divisions, alone on a line. */
const NUMERAL = String.raw`(?:\d{1,2}|[IVX]{1,5}|ONE|TWO|THREE|FOUR|FIVE|SIX|SEVEN|EIGHT|NINE|TEN)`;
const RE_DIVISION = new RegExp(
  String.raw`^(?:ACT ${NUMERAL}(?:[,.:]? SCENE ${NUMERAL})?|SCENE ${NUMERAL})\.?$`,
  'i',
);

/** Inline speech must be at least this many times cued speech. See the population table above. */
const INLINE_TO_CUED = 5;

const REFUSAL =
  'Scene Studio reads screenplays, so no scenes and no cast were taken from it: read as a ' +
  'screenplay, this layout turns labels and titles into people. If a screenplay version ' +
  'exists, upload that. If this is in fact a screenplay, choose its heading format and it ' +
  'will be read as one.';

/** What the recognisers measured. Exported for the population measurement. */
export interface FormatEvidence {
  avHeaderRows: number;
  avLabels: string;
  /**
   * Screenplay headings standing alone on their row — no second column's text
   * beside them — above the first AV header row. An AV script's shot headings
   * sit in the VIDEO column beside the audio; a screenplay that QUOTES a
   * table has its own headings above it.
   */
  headingsAboveTable: number;
  divisions: number;
  /** Inline speech lines by speakers who speak inline at least twice. */
  inlineSpeech: number;
  /** Speakers who speak inline at least twice. */
  inlineSpeakers: number;
  /** Lines classified as a character cue. */
  cuedSpeech: number;
}

export function measureFormatEvidence(lines: ClassifiedLine[]): FormatEvidence {
  const body = lines.filter((l) => l.type !== 'page_furniture' && l.type !== 'title_page');

  // A word processor draws each table cell as its own text run, so an AV
  // header row can arrive as two lines on one baseline; a text file has it as
  // one line. Rows are read across the baseline, left to right.
  // A plain-text row split into two lines (dual dialogue) is still one row:
  // its right half carries sameRowAsPrevious and joins its partner's key.
  const rows = new Map<string, ClassifiedLine[]>();
  const keyOf = new Map<number, string>();
  let previousKey = '';
  for (const line of body) {
    const key = line.sameRowAsPrevious === true && previousKey !== '' ? previousKey : baselineKey(line);
    keyOf.set(line.index, key);
    previousKey = key;
    const row = rows.get(key);
    if (row === undefined) rows.set(key, [line]);
    else row.push(line);
  }
  let avHeaderRows = 0;
  let avLabels = '';
  let firstTableLine = Number.POSITIVE_INFINITY;
  for (const row of rows.values()) {
    const text = collapseWhitespace(
      [...row].sort((a, b) => (a.x ?? 0) - (b.x ?? 0)).map((l) => l.text).join(' '),
    );
    const m = RE_AV_HEADER_ROW.exec(text);
    if (m === null) continue;
    avHeaderRows += 1;
    avLabels = `${(m[1] ?? '').toUpperCase()} | ${(m[2] ?? '').toUpperCase()}`;
    firstTableLine = Math.min(firstTableLine, ...row.map((l) => l.index));
  }
  // A heading alone on its row: on a PDF no other run shares its baseline
  // (a bare margin number aside); in a text file no second column follows a
  // wide gap on the same line.
  const headingsAboveTable = body.filter((line) => {
    if (line.index >= firstTableLine) return false;
    if (!RE_STRICT_HEADING.test(collapseWhitespace(line.text))) return false;
    if (RE_SECOND_COLUMN.test(line.text.trim())) return false;
    const row = rows.get(keyOf.get(line.index) ?? '') ?? [line];
    return row.every((other) => other === line || /^\d{1,3}[A-Z]?\.?$/.test(other.text.trim()));
  }).length;

  const divisions = body.filter((l) => RE_DIVISION.test(collapseWhitespace(l.text))).length;
  const bySpeaker = new Map<string, number>();
  for (const line of body) {
    const m = RE_INLINE_SPEECH.exec(collapseWhitespace(line.text));
    if (m === null) continue;
    const name = (m[1] ?? '').replace(/\.+$/, '');
    bySpeaker.set(name, (bySpeaker.get(name) ?? 0) + 1);
  }
  const recurring = [...bySpeaker.values()].filter((n) => n >= 2);
  return {
    avHeaderRows,
    avLabels,
    headingsAboveTable,
    divisions,
    inlineSpeech: recurring.reduce((total, n) => total + n, 0),
    inlineSpeakers: recurring.length,
    cuedSpeech: body.filter((l) => l.type === 'character').length,
  };
}

/**
 * The refusal warning for a layout that is not a screenplay, or null.
 *
 * `candidates` are the profiler's heading-candidate counts: a document with
 * any screenplay heading is never called a stage play.
 */
export function recogniseNonScreenplay(
  lines: ClassifiedLine[],
  candidates: Pick<Record<HeaderStyle, number>, 'intext' | 'scene_keyword' | 'numbered'>,
): ParseWarning | null {
  const e = measureFormatEvidence(lines);

  // The header row must declare the DOCUMENT, not a table quoted inside one:
  // a screenplay that shows an advert on a television has its own headings,
  // alone on their rows, above the quoted table — and keeps its scenes.
  const tableFirst = e.headingsAboveTable === 0 || isDisabled('refuse:av-table-first');
  if (e.avHeaderRows > 0 && tableFirst && !isDisabled('refuse:av-script')) {
    return {
      code: 'two_column_av_script',
      message:
        'This looks like a two-column audio/visual script — the picture-and-sound table ' +
        `used for commercials and documentaries (${e.avHeaderRows} ${e.avLabels} header ` +
        `row${e.avHeaderRows === 1 ? '' : 's'}). ${REFUSAL}`,
      severity: 'warn',
    };
  }

  const screenplayHeadings = candidates.intext + candidates.scene_keyword + candidates.numbered;
  if (
    !isDisabled('refuse:stage-play') &&
    screenplayHeadings === 0 &&
    e.divisions > 0 &&
    e.inlineSpeakers >= 2 &&
    e.inlineSpeech >= INLINE_TO_CUED * Math.max(1, e.cuedSpeech)
  ) {
    return {
      code: 'stage_play_script',
      message:
        'This looks like a stage play — each speech follows the speaker\'s name on the same ' +
        `line (${e.inlineSpeech} such lines), and it is divided into acts or scenes, with no ` +
        `INT./EXT. scene headings. ${REFUSAL}`,
      severity: 'warn',
    };
  }

  // A screenplay's two marks, both absent: no heading of any style, and the
  // speech written inline more often than under a cue. See INLINE SPEECH above.
  if (
    !isDisabled('refuse:inline-speech') &&
    screenplayHeadings === 0 &&
    e.inlineSpeakers >= 2 &&
    e.inlineSpeech > e.cuedSpeech
  ) {
    return {
      code: 'inline_speech_no_headings',
      message:
        'This is not laid out as a screenplay: no line is a scene heading (INT./EXT., SCENE n or a ' +
        `numbered heading), and its speech follows the speaker's name on the same line (${e.inlineSpeech} ` +
        `such lines, from ${e.inlineSpeakers} speakers) more often than it sits under a name of its own ` +
        `(${e.cuedSpeech}). ${REFUSAL}`,
      severity: 'warn',
    };
  }
  return null;
}
