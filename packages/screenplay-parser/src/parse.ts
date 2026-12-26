import { createHash } from 'node:crypto';

import type {
  CharacterRosterEntry,
  ClassifiedLine,
  ElementType,
  HeaderStyle,
  ParseOptions,
  ParseProfile,
  ParseResult,
  ParseWarning,
  Scene,
  SourceFormat,
} from './types.js';
import { ParseError } from './errors.js';
import { isDisabled } from './mutation.js';
import { CASELESS_SCRIPTS, detectLanguageHints } from './text-utils.js';
import { extractFdx } from './extract/fdx.js';
import { extractFountain } from './extract/fountain.js';
import { extractText } from './extract/text.js';
import { extractPdf, measurePageBreakBlanks, type PdfExtraction } from './extract/pdf.js';
import { rowOf, wordRepairer } from './extract/pdf-text-repair.js';
import { buildNormalizedText } from './extract/common.js';
import type { ExtractedDocument } from './extract/types.js';
import { analyzeMargins, type MarginAnalysis } from './layout/margins.js';
import { markPageFurniture } from './layout/cleanup.js';
import { markTitlePage } from './layout/titlePage.js';
import { classifyLines, demoteOnScreenTextCues, promoteSluglines } from './layout/classify.js';
import { assembleScenes, wholeDocumentScene } from './scenes.js';
import { recogniseNonScreenplay } from './not-a-screenplay.js';
import { HINTED_CONFIDENCE, promoteHintedHeadings, skippedSceneNumbers, type HeadingHints } from './heading-hints.js';
import { creditJointCues } from './characters.js';
import { buildShapeCounts, buildTextCounts, computeBodyRightEdge, profileDocument } from './profile.js';
import { matchNonSplitter } from './rules/nonSplitters.js';
import { slugIntextV1 } from './rules/slugIntext.js';
import { slugSceneKeywordV1 } from './rules/slugSceneKeyword.js';
import type { RuleContext } from './rules/types.js';
import type { BoundaryDecision } from './rules/registry.js';

/** US Letter is 8.5in wide; at 72pt per inch that is 612pt. */
const LETTER_WIDTH_PT = 8.5 * 72;

/**
 * Bumped whenever a change can alter a BREAKDOWN — boundaries, numbers, page
 * ranges, eighths, or the speaking roster. Not for refactors.
 *
 * It is stored on every script row so a stored breakdown can be compared
 * against the parser now running, and the comparison is the only way a user
 * ever learns that a result they are looking at predates a fix.
 *
 * IT SAT AT 0.1.0 THROUGH A FIX THAT CHANGED A DOCUMENT FROM 1 SCENE TO 112.
 * The candidacy correction shipped, the stored row kept its old breakdown, and
 * the field that exists to detect exactly that reported "same version, nothing
 * to do". A version that never moves is worse than no version, because it
 * actively asserts freshness — and staleness detection built on it inherits
 * that lie.
 *
 * 0.2.0: candidacy stated as its purpose rather than as a position
 *        (outsideBodyTextBlock), plus the heading-column role. Changes
 *        boundaries on any script whose headings sit left of the action
 *        margin.
 * 0.3.0: a character cue with no speech under it is a `super`, not a person.
 *        Changes the ROSTER — on the script that prompted it, sixteen of
 *        forty-six cast members were superimposed dates, name plates and shop
 *        signs. Any stored breakdown of a script using on-screen text is wrong
 *        until re-parsed.
 */
/**
 * BUMPED WHENEVER PARSE OUTPUT CHANGES, not only when the API does.
 *
 * 0.4.0 — heading segmentation. The separator became a dash with whitespace on
 * at least one side, so `LOCATION -LATER` now lifts its time marker instead of
 * keeping it inside the location.
 *
 * ── WHY THIS CONSTANT IS PART OF THE FIX AND NOT BOOKKEEPING ──
 *
 * That change shipped once with the version left alone, and the consequence was
 * not cosmetic. Every stored analysis and every summary compares its stamped
 * `parser_version` against this string to decide whether it is STALE. Leave the
 * string alone and a script parsed by the old rule compares equal to the new
 * one: the staleness banner stays silent, nothing suggests a re-parse, and the
 * wrong locations sit there looking current.
 *
 * A behaviour change with no version change is a silent behaviour change. If
 * the parse output can differ for the same bytes, this string moves.
 *
 * ── THE RULE, BECAUSE THE QUESTION HAS COME UP TWICE WITH OPPOSITE ANSWERS ──
 *
 * BUMP WHEN SCENE-LEVEL OUTPUT COULD DIFFER FOR **SOME** INPUT — not when it
 * differs for what happens to be stored today. The subject is the FUNCTION, not
 * the current database.
 *
 *   NO BUMP · 2026-08-31, the title-page mechanism fix. It reclassified twelve
 *     lines of `pdf-titlepage.pdf` from `action` to `title_page`. Those lines
 *     sit before the first slugline, so they enter no scene body: `bodyElements`
 *     excludes both types alike and NO INPUT could produce a different scene.
 *     Bumping would have marked 196 analysed scenes stale for a change no
 *     analysis can observe — real money for nothing.
 *
 *   BUMP · 2026-09-01, this one. A document where no candidate detector fires
 *     now yields ZERO scenes where it yielded one. That is a scene-level
 *     difference for a whole class of input — headingless documents — even
 *     though no script currently stored is one. A user who uploaded a treatment
 *     before today has a stored one-scene breakdown that this parser would not
 *     produce, and they should be offered a re-parse.
 *
 *   BUMP · 2026-12-11, 0.6.1. A scene heading too long for one line, which a
 *     PDF wraps onto the next line, is now read as one heading (`headingWrap`
 *     in scenes.ts). Such a scene now has its time of day and its full
 *     location, and its body no longer starts with the rest of the heading. No
 *     corpus file has such a heading, so the corpus hash below does not move,
 *     but any script with one parses to a different scene: bump.
 *
 *   BUMP · 2026-12-11, 0.6.2. A qualified time of day — LATE NIGHT, EARLY
 *     MORNING, LATE AFTERNOON, EARLY EVENING — is now the scene's time,
 *     resolved to the plain one (`SELF_RESOLVING` in heading.ts). Before, the
 *     scene had no time and the words were filed as a sub-location. No corpus
 *     file uses one, so the corpus hash does not move; a script that does
 *     parses to different scene fields: bump.
 *
 *   BUMP · 2026-12-19, 0.7.0. ONE bump for three sets of fixes made the same
 *     night and merged together; none of them shipped on its own.
 *
 *     Who speaks. A cue naming on-screen text (SUPER, TITLE CARD, CAPTION ...
 *     or `SUPER: <card>`) is no longer a cast member, and the card under it is
 *     nobody's line. A dual-dialogue cue's speech is read in its own column —
 *     the left speaker is no longer demoted, each column's lines count to its
 *     own cue, a longer column's run-on stays in the block, and a run of
 *     columns is dual only if it opens with two cues. Plain-text exports now
 *     read dual dialogue at all; Fountain's `^` is not part of a name; a joint
 *     cue (`A AND B`) whose names each speak alone is credited to both.
 *
 *     Where scenes start. `SC`, `SC.` and `Sc.` are the scene keyword, and a
 *     bare `SCENE 1` directly above a heading numbers that heading, so a
 *     script that mixes the ways a number is typed is no longer one scene. An
 *     unnumbered INT/EXT heading inserted in a numbered script starts its own
 *     scene with no number (`slug.unnumbered.v1`, warning unnumbered_scene).
 *     Every slug keeps the dash it was printed with. A two-column AV script
 *     and a stage play are refused by name with zero scenes and no cast
 *     (warnings two_column_av_script, stage_play_script), and a whole document
 *     returned as one scene now says so (whole_document_one_scene).
 *
 *     What is on the page. A repeated edge line is page furniture only when
 *     nothing written lies between it and the paper edge, so a cue above a
 *     word-processor footer is kept. A PDF page's leading is the smallest gap
 *     it sets lines at, and the blank rows across a page break are measured
 *     on a flush-left word-processor PDF, so a cue at the foot of a page keeps
 *     its speech. A Fountain lyric under a cue is that character's dialogue.
 *     A ZIP, OLE2, UTF-16 or other binary file is refused as
 *     UNSUPPORTED_FORMAT instead of parsing to an empty script. The
 *     watermark_detected message double-quotes the sample of removed text it
 *     names, so --redact destroys it (wording only; no scene moves).
 *
 *     The corpus hash moves on pdf-dual-dialogue only (OSIPOV is now first in
 *     his scene, as printed); every other change moves scripts outside the
 *     corpus: bump.
 *
 *     Folded in on 2026-12-21, before 0.7.0 reached the live site, so no
 *     second bump. `SCENE NO. 12` and a dotted `SCENE 5.1` keep their numbers.
 *     A Final Draft file that declares no Scene Heading is read by the rules
 *     that read a heading by its text; one that declares some and types
 *     others as Action is read on its declared types and says so
 *     (mixed_header_styles). The custom style reads a once-visited
 *     `PLACE - TIME` heading by its form, but not a label (`SUPER: …`), and
 *     does not vote where no blank line is recorded. An INT./EXT. reading
 *     rejected only for being sparse stands when no other reading could take
 *     the document, and says so (sparse_intext_reading). No existing corpus
 *     file's parse moves; each change has its own new fixture.
 *
 * The tell: ask whether any bytes exist that would parse to a different SCENE
 * list. If yes, bump, whether or not those bytes are in the database.
 */
export const PARSER_VERSION = '0.7.0';

/** Fraction of caseless lines above which the case heuristics are unreliable. */
const CASELESS_WARN_RATIO = 0.2;

/** Fraction of page_furniture lines above which extraction is suspect. */
const FURNITURE_WARN_RATIO = 0.2;

// ---------------------------------------------------------------------------
// Format sniffing
// ---------------------------------------------------------------------------

const PDF_MAGIC = '%PDF-';

/** How far into the input to look for a NUL. Git's binary test looks this far. */
const BINARY_SNIFF_LENGTH = 8000;

const TO_A_READABLE_FORMAT =
  'Save or export the script as PDF, Final Draft (.fdx), Fountain or plain text.';

/**
 * Why the input is something this parser has no reader for, or null when it
 * is text (or a PDF, which has a reader of its own).
 *
 * Every other format is found by decoding the input as UTF-8 and looking for
 * markers in the text, so ANY bytes produce some text, and some text parses
 * to something. A Word .docx decoded that way had a line starting `=` in its
 * compressed bytes, which is a Fountain marker, was read as Fountain, and came
 * back as a successful parse with no scenes. Bytes that are not text are named
 * and refused instead:
 *
 *   `PK\x03\x04` — a ZIP local file header (PKWARE APPNOTE 4.3.7); `PK\x05\x06`
 *       is the end record an empty archive starts with. Word .docx and
 *       OpenDocument .odt are ZIP containers.
 *   `D0 CF 11 E0 A1 B1 1A E1` — an OLE2 compound file ([MS-CFB] 2.2): a
 *       legacy Word .doc.
 *   `FF FE` / `FE FF` — a UTF-16 byte-order mark. Read as UTF-8, every
 *       Latin letter is followed or preceded by a NUL.
 *   A NUL anywhere in the first 8000 — no text format writes one. The same
 *       test git uses to call a file binary.
 *
 * Works on a string too, on its char codes: a caller that decoded the bytes
 * first still hands over the ZIP signature and the NULs, which decoding keeps.
 */
function unreadableInput(input: string | Uint8Array): string | null {
  const length = Math.min(input.length, BINARY_SNIFF_LENGTH);
  const at = (i: number): number =>
    typeof input === 'string' ? input.charCodeAt(i) : (input[i] ?? -1);
  const startsWith = (signature: readonly number[]): boolean =>
    signature.every((code, i) => at(i) === code);

  if (startsWith([...PDF_MAGIC].map((c) => c.charCodeAt(0)))) return null;
  if (startsWith([0x50, 0x4b, 0x03, 0x04]) || startsWith([0x50, 0x4b, 0x05, 0x06])) {
    return (
      'This file is a ZIP container (a Word .docx, an OpenDocument .odt, or an archive), ' +
      `not a script format this parser reads. ${TO_A_READABLE_FORMAT}`
    );
  }
  if (startsWith([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    return (
      'This file is a legacy Microsoft Office document (a Word .doc), ' +
      `not a script format this parser reads. ${TO_A_READABLE_FORMAT}`
    );
  }
  if (typeof input !== 'string' && (startsWith([0xff, 0xfe]) || startsWith([0xfe, 0xff]))) {
    return (
      'This file is UTF-16 text, which this parser does not decode. Save it as UTF-8 text, ' +
      'or export the script as PDF, Final Draft (.fdx) or Fountain.'
    );
  }
  for (let i = 0; i < length; i += 1) {
    if (at(i) === 0) {
      return (
        'This file is binary data (it contains NUL bytes), ' +
        `not a script format this parser reads. ${TO_A_READABLE_FORMAT}`
      );
    }
  }
  return null;
}

function sniffFormat(text: string): SourceFormat {
  if (text.startsWith(PDF_MAGIC)) return 'pdf';
  const head = text.slice(0, 4096);
  if (/<FinalDraft\b/.test(head) || (/^\s*<\?xml/.test(head) && /<Paragraph\b/.test(text))) {
    return 'fdx';
  }
  // Fountain is plain text with markers. Only claim it when a marker is
  // actually present — an unmarked plain-text screenplay is 'text', and
  // guessing fountain would skip the geometry work that file needs.
  if (/^(Title|Credit|Author|Draft date|Source|Notes)\s*:/m.test(head)) return 'fountain';
  if (/^[.>@~#=]\S/m.test(text)) return 'fountain';
  return 'text';
}

// ---------------------------------------------------------------------------
// Profiling
// ---------------------------------------------------------------------------

/**
 * Does this Final Draft file declare its scene headings?
 *
 * // Final Draft types every paragraph, and a scene heading is a Scene Heading
 * // paragraph. A writer who types the headings in the Action element, or
 * // pastes a script in unformatted (every paragraph General), declares no
 * // heading at all: the file still has its scenes, but its declared types do
 * // not say where any of them starts.
 *
 * The declared path reads boundaries ONLY from declared headings, so on a file
 * that declares none it does not describe the input, and it answered "no
 * scenes" with no warning. Such a file falls through to the boundary rules
 * that read a heading by its TEXT: slug.intext.v1, slug.scenekeyword.v1 and
 * slug.numbered.v1 read its action paragraphs as they read a text file's
 * lines. NOT the custom style: it reads a bare heading by the blank line above
 * it and by standing alone, and a Final Draft file records no blank lines, so
 * it does not vote here (ProfileOptions.separationRecorded). Declared cues
 * and dialogue are kept. A file that declares even one heading is read on its
 * declared types, as before; warnHeadingsTypedAsAction says what that costs a
 * file that mixes the two.
 *
 * An unformatted paste — every paragraph General — falls through too, and
 * ends as the whole-document scene with whole_document_one_scene: with no
 * declared cue in it, the dialogue gate finds no cue under any candidate
 * heading and refuses them all. Its cues are not recognised from General
 * paragraphs; that is not solved here (test/fdx-undeclared-headings.test.ts
 * pins it).
 */
export function declaresSceneHeadings(lines: readonly { declaredType: ElementType | null }[]): boolean {
  if (isDisabled('fdx:undeclared-headings')) return true;
  return lines.some((line) => line.declaredType === 'slugline');
}

/**
 * Say so when a Final Draft file that declares its headings also types some
 * as Action.
 *
 * // A Final Draft scene heading is a Scene Heading paragraph. A file that
 * // declares some headings that way and types others in the Action element
 * // (a heading pasted in, or typed before the element was switched) is read
 * // on its declared types, so every heading typed as Action starts no scene:
 * // its scene is folded into the one before, with its cast.
 *
 * declaresSceneHeadings decides on ONE declared heading, which stands for
 * "the declared types say where every scene starts" and is not the same
 * claim. Where they come apart the declared reading is short, and it was
 * short in silence. So the Action paragraphs that a rule reading a heading by
 * its text would take — slug.intext.v1 (`INT. …`) or slug.scenekeyword.v1
 * (`SCENE 12 …`) — are counted and named by line, never by text. The reading
 * is not changed: a writer may type a heading-shaped line as Action on
 * purpose, and the declared file is still the stronger evidence.
 */
function warnHeadingsTypedAsAction(
  lines: ClassifiedLine[],
  base: Omit<RuleContext, 'line' | 'index'>,
  warn: (w: ParseWarning) => void,
): void {
  // Content before the first heading belongs to no scene, so only a line
  // AFTER the first declared heading is folded into a scene before it. A
  // locations index in the front matter — every line a slugline, typed as
  // Action — is not a heading the reading missed.
  const firstDeclared = lines.findIndex((line) => line.declaredType === 'slugline');
  const typedAsAction = headingsReadByText(lines, base, (line, i) =>
    firstDeclared >= 0 && i > firstDeclared && line.declaredType === 'action');
  const first = typedAsAction[0];
  if (first === undefined) return;
  const n = typedAsAction.length;
  warn({
    code: 'mixed_header_styles',
    message:
      `${n} paragraph${n === 1 ? ' is' : 's are'} typed as Action but read${n === 1 ? 's' : ''} like a scene heading ` +
      `(${nameLines(typedAsAction)}). This Final Draft file declares its other ` +
      `headings as Scene Heading paragraphs and is read on its declared types, so ${n === 1 ? 'that line starts' : 'those lines start'} ` +
      `no scene and ${n === 1 ? 'its scene is' : 'their scenes are'} part of the scene before. If ${n === 1 ? 'it is a heading' : 'they are headings'}, ` +
      'set them to Scene Heading in Final Draft and upload the file again.',
    lineIndex: first.index,
    page: first.page,
    severity: 'warn',
  });
}

/**
 * Say so when a document read in the custom style also prints headings the
 * custom style cannot read.
 *
 * // A script may type INT./EXT. on some headings and drop it on the rest
 * // (`EXT. TRAM DEPOT - DAY` beside `TRAM DEPOT - DAY`). Read in the custom
 * // style, a heading is a bare line that recurs or shares the form of one
 * // that does; slug.intext.v1 does not run, so an INT./EXT. heading printed
 * // once starts no scene and its scene is folded into the one before.
 *
 * Not changed here — reading two conventions at once is a different rule —
 * but no longer silent: the lines slug.intext.v1 or slug.scenekeyword.v1
 * would take, and no boundary did, are counted and named by line.
 */
function warnHeadingsUnreadUnderCustom(
  lines: ClassifiedLine[],
  base: Omit<RuleContext, 'line' | 'index'>,
  boundaries: ReadonlyMap<number, unknown>,
  warn: (w: ParseWarning) => void,
): void {
  // As for a Final Draft file: only a line after the first heading read is
  // folded into a scene, and front matter before it belongs to none.
  const firstRead = Math.min(...boundaries.keys());
  const unread = headingsReadByText(lines, base, (line, i) =>
    i > firstRead && !boundaries.has(i) && (line.type === 'action' || line.type === 'unknown'));
  const first = unread[0];
  if (first === undefined) return;
  const n = unread.length;
  warn({
    code: 'mixed_header_styles',
    message:
      `${n} line${n === 1 ? ' reads' : 's read'} like an INT./EXT. or SCENE n heading (${nameLines(unread)}), ` +
      'but this document\'s headings are bare locations and it was read in that style, which does not ' +
      `read ${n === 1 ? 'that line' : 'those lines'}: ${n === 1 ? 'it starts' : 'they start'} no scene and ` +
      `${n === 1 ? 'its scene is' : 'their scenes are'} part of the scene before.`,
    lineIndex: first.index,
    page: first.page,
    severity: 'warn',
  });
}

/**
 * The lines among `offered` that a rule reading a heading by its TEXT would
 * take: slug.intext.v1 (`INT. …`) or slug.scenekeyword.v1 (`SCENE 12 …`).
 * A non-splitter (`INTERCUT WITH: INT. …`) is never one.
 */
function headingsReadByText(
  lines: ClassifiedLine[],
  base: Omit<RuleContext, 'line' | 'index'>,
  offered: (line: ClassifiedLine, index: number) => boolean,
): ClassifiedLine[] {
  const found: ClassifiedLine[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line || line.type === 'page_furniture' || line.type === 'title_page') continue;
    if (!offered(line, i)) continue;
    if (matchNonSplitter(line.text) !== null) continue;
    const ctx: RuleContext = { ...base, line, index: i };
    if (slugIntextV1.test(ctx) !== null || slugSceneKeywordV1.test(ctx) !== null) found.push(line);
  }
  return found;
}

/** `line 12`, `lines 12, 40, …`: by index, never by text, the first ten. */
function nameLines(lines: readonly ClassifiedLine[]): string {
  const shown = lines.slice(0, 10).map((l) => l.index).join(', ');
  return `line${lines.length === 1 ? '' : 's'} ${shown}${lines.length > 10 ? ', …' : ''}`;
}

const RE_INTEXT = /^(INT\.?\/EXT|EXT\.?\/INT|I\.?\/E|INT|EXT|EST)[.\s/]/i;
const RE_SCENE_KEYWORD = /^SCENE\s+\S+/i;
const RE_LEADING_NUMBER = /^\d+[A-Z]?[.\s]/;

/**
 * Decide which header style the document uses.
 *
 * Counting candidates is not enough on its own — a hybrid regional heading
 * like `SCENE 12 - INT. RAILWAY STATION - DAY` fires the intext and
 * scene_keyword detectors on the same line. The keyword is the OUTER
 * structure: it carries the scene number and appears on every heading,
 * while INT/EXT is an inner attribute of the location. So scene_keyword wins
 * whenever it covers the sluglines, regardless of the intext count.
 */
export function profileHeaders(sluglines: string[]): {
  style: HeaderStyle;
  confidence: number;
  candidateCounts: Record<HeaderStyle, number>;
} {
  const candidateCounts: Record<HeaderStyle, number> = {
    intext: 0,
    numbered: 0,
    scene_keyword: 0,
    custom: 0,
    none: 0,
  };
  for (const slug of sluglines) {
    if (RE_SCENE_KEYWORD.test(slug)) candidateCounts.scene_keyword += 1;
    if (RE_INTEXT.test(slug)) candidateCounts.intext += 1;
    if (RE_LEADING_NUMBER.test(slug)) candidateCounts.numbered += 1;
  }
  const total = sluglines.length;
  if (total === 0) return { style: 'none', confidence: 0, candidateCounts };

  const keywordShare = candidateCounts.scene_keyword / total;
  if (keywordShare >= 0.5) {
    return { style: 'scene_keyword', confidence: keywordShare, candidateCounts };
  }
  const intextShare = candidateCounts.intext / total;
  if (intextShare >= 0.5) return { style: 'intext', confidence: intextShare, candidateCounts };
  const numberedShare = candidateCounts.numbered / total;
  if (numberedShare >= 0.5) {
    return { style: 'numbered', confidence: numberedShare, candidateCounts };
  }
  return { style: 'custom', confidence: 0.5, candidateCounts };
}

function countTypes(lines: ClassifiedLine[]): Record<ElementType, number> {
  const counts: Record<ElementType, number> = {
    slugline: 0,
    action: 0,
    character: 0,
    super: 0,
    dialogue: 0,
    parenthetical: 0,
    transition: 0,
    shot: 0,
    page_furniture: 0,
    title_page: 0,
    unknown: 0,
  };
  for (const line of lines) counts[line.type] += 1;
  return counts;
}

function buildRoster(scenes: Scene[]): CharacterRosterEntry[] {
  const byName = new Map<string, CharacterRosterEntry>();
  for (const scene of scenes) {
    for (const character of scene.characters) {
      const entry = byName.get(character.normalized) ?? {
        normalized: character.normalized,
        cues: [],
        sceneCount: 0,
        speakingSceneCount: 0,
      };
      if (!entry.cues.includes(character.cue)) entry.cues.push(character.cue);
      entry.sceneCount += 1;
      if (character.speaking) entry.speakingSceneCount += 1;
      byName.set(character.normalized, entry);
    }
  }
  return [...byName.values()];
}

// ---------------------------------------------------------------------------
// Text pipeline
// ---------------------------------------------------------------------------

/**
 * extract -> clean up -> measure margins -> classify.
 *
 * Scene assembly is NOT part of this yet: slugline detection for text lands
 * with the boundary rules, so a text document currently produces a fully
 * classified line stream and zero scenes. That is the intended state.
 */
function runTextPipeline(
  text: string,
  warn: (w: ParseWarning) => void,
): { doc: ExtractedDocument; margins: MarginAnalysis } {
  const extraction = extractText(text);
  const hasFormFeeds = text.includes('\f');

  if (!extraction.hasGeometry) {
    warn({
      code: 'low_margin_confidence',
      message:
        `Only ${(extraction.indentedShare * 100).toFixed(0)}% of lines are indented, so the ` +
        'document is flush-left and carries no usable horizontal geometry. ' +
        'Classification falls back to content rules.',
      severity: 'warn',
    });
  }

  return runLayoutPipeline(extraction.lines, {
    warn,
    pagesAlreadyAssigned: hasFormFeeds,
    ...(hasFormFeeds ? { pageCount: extraction.formFeedPages } : {}),
    hasGeometry: extraction.hasGeometry,
  });
}

/**
 * clean up -> title page -> measure margins -> classify.
 *
 * Shared verbatim by the text and PDF paths. Both produce x, xEnd and y in
 * points from the page's top-left, which is the whole reason nothing below
 * extraction had to change when PDF arrived.
 */
function runLayoutPipeline(
  lines: ClassifiedLine[],
  options: {
    warn: (w: ParseWarning) => void;
    pagesAlreadyAssigned: boolean;
    pageCount?: number;
    pageWidth?: number;
    /** The paper's height in points, where the format states it. */
    pageHeight?: number;
    hasGeometry?: boolean;
    sceneNumbers?: Map<number, string>;
    /** Lines carry real baselines (a PDF), so page breaks can be measured. */
    verticalGeometry?: boolean;
  },
): { doc: ExtractedDocument; margins: MarginAnalysis } {
  const { warn } = options;
  const cleanup = markPageFurniture(lines, { hasFormFeeds: options.pagesAlreadyAssigned });
  // Before margins, deliberately: a contact block is a column of its own and
  // would otherwise form a peak and compete for a body role.
  const pageCount = options.pageCount ?? cleanup.pageCount;
  markTitlePage(lines, { paginationKnown: pageCount > 1 });
  const margins = analyzeMargins(lines, options.pageWidth ?? LETTER_WIDTH_PT);
  // Blank rows across a page break, measured between BODY lines, so after
  // furniture and the title page are known — and only where classification
  // reads adjacency from blank lines: below the confidence classifyLines needs
  // to classify by margin (its useGeometry). See extract/pdf.ts.
  if (options.verticalGeometry === true && margins.profile.confidence < 0.5) {
    measurePageBreakBlanks(lines);
  }
  if (margins.profile.confidence < 0.5 && options.hasGeometry !== false) {
    warn({
      code: 'low_margin_confidence',
      message:
        'The left-edge clusters did not separate into a usable action / dialogue / ' +
        'character ordering. Classification falls back to content rules.',
      severity: 'warn',
    });
  }
  classifyLines(lines, margins.profile);

  const { normalizedText, lineOffsets } = buildNormalizedText(lines);
  return {
    margins,
    doc: {
      lines,
      sceneNumbers: options.sceneNumbers ?? new Map(),
      sceneLengths: new Map(),
      normalizedText,
      lineOffsets,
      pageCount,
      ...(options.pageHeight === undefined ? {} : { pageHeight: options.pageHeight }),
      printedPageNumbers: cleanup.printedPageNumbers,
    },
  };
}

// ---------------------------------------------------------------------------
// Repaired PDF text (extract/pdf-text-repair.ts)
// ---------------------------------------------------------------------------

/** Hints saved from garbled text, in the words the repaired text prints. */
function repairHints(hints: HeadingHints, today: readonly ClassifiedLine[], repaired: readonly ClassifiedLine[]): HeadingHints {
  const word = wordRepairer(today, repaired);
  return {
    ...hints,
    headingStyles: hints.headingStyles.map((style) => ({ ...style, keyword: word(style.keyword) })),
    intWords: hints.intWords.map(word),
    extWords: hints.extWords.map(word),
    timeOfDayWords: hints.timeOfDayWords.map((entry) => ({ ...entry, word: word(entry.word) })),
  };
}

/** The printed rows a parse starts a scene on. The whole-document stand-in starts none. */
const sceneRows = (result: ParseResult): Set<string> => new Set(result.scenes.flatMap((scene) => {
  const line = result.lines[scene.lineStart];
  return line === undefined || scene.boundaryRuleId === 'fallback.whole-document' ? [] : [rowOf(line)];
}));

/**
 * Repaired text may show the parser headings the garbled text hid, and it may
 * as easily show it numbered lines that are not headings. A start today's text
 * did not have is kept only where most of the new ones say INT/EXT or a time of
 * day, which // a scene heading does and a numbered list does not. Otherwise
 * the new ones are put back as they were and today's stand.
 */
function dropDoubtfulStarts(
  boundaries: Map<number, BoundaryDecision>, lines: ClassifiedLine[], before: readonly ClassifiedLine[], today: ParseResult,
): boolean {
  const rows = sceneRows(today);
  const fresh = [...boundaries].filter(([index]) => {
    const line = lines[index];
    return line !== undefined && !rows.has(rowOf(line));
  });
  const marked = fresh.filter(([, d]) => (d.match.intExt ?? d.parsed?.intExt ?? null) !== null || (d.parsed?.timeOfDayRaw ?? null) !== null);
  if (marked.length * 2 >= fresh.length) return false;
  for (const [index] of fresh) {
    boundaries.delete(index);
    const line = lines[index];
    const was = before[index];
    if (line !== undefined && was !== undefined) Object.assign(line, was);
  }
  return true;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Parse a screenplay into a {@link ParseResult}.
 *
 * fdx and fountain are complete. text is extracted, cleaned, measured and
 * classified but has no slugline detection yet, so it returns zero scenes.
 * pdf throws.
 */
export async function parseScreenplay(
  input: string | Uint8Array,
  options: ParseOptions = {},
): Promise<ParseResult> {
  return parseWith(input, options);
}

/** `given`: a PDF already read, so its text is not extracted again. */
async function parseWith(
  input: string | Uint8Array,
  options: ParseOptions,
  given?: PdfExtraction,
): Promise<ParseResult> {
  const startedAt = process.hrtime.bigint();

  // Before decoding: decoded, any bytes are some text. A declared format does
  // not make bytes readable, so this holds whatever the caller claims — except
  // 'pdf', whose reader opens binary itself and reports its own failures.
  if (options.format !== 'pdf') {
    const unreadable = unreadableInput(input);
    if (unreadable !== null) throw new ParseError('UNSUPPORTED_FORMAT', unreadable);
  }

  const text =
    typeof input === 'string' ? input : new TextDecoder('utf8', { fatal: false }).decode(input);
  const sourceHash = createHash('sha256').update(text, 'utf8').digest('hex');

  // Emptiness is decided after trimming. A whitespace-only file is not zero
  // bytes, so a length check passes it straight through into extraction.
  if (text.trim() === '') {
    throw new ParseError('EMPTY_DOCUMENT', 'The document contains no text.');
  }

  const format = options.format ?? sniffFormat(text);
  const warnings: ParseWarning[] = [];
  const warn = (warning: ParseWarning): void => {
    warnings.push(warning);
    options.onWarning?.(warning);
  };

  let margins: MarginAnalysis | null = null;
  let pageMeasured = false;
  let marginNumbers: Map<number, import('./rules/types.js').MarginNumberInfo> | undefined;
  let doc: ExtractedDocument;
  let headingHints = options.headingHints;
  // The breakdown of a repaired PDF's text as the file gives it: what the
  // repaired one is held against. Null for every other document.
  let today: ParseResult | null = null;
  if (format === 'fdx') {
    doc = extractFdx(text);
    pageMeasured = /<SceneProperties[^>]*\bPage=/.test(text);
  } else if (format === 'fountain') {
    doc = extractFountain(text);
  } else if (format === 'pdf') {
    if (typeof input === 'string') {
      throw new ParseError(
        'CORRUPT_FILE',
        'A PDF must be supplied as bytes, not as a decoded string.',
      );
    }
    const extraction = given ?? await extractPdf(input, {
      ...(options.headingHints === undefined ? {} : { headingsHinted: true }),
      ...(options.maxPages === undefined ? {} : { maxPages: options.maxPages }),
      ...(options.password === undefined ? {} : { password: options.password }),
      onWarning: (w) => {
        warn({ code: w.code, message: w.message, severity: w.severity, ...(w.page === undefined ? {} : { page: w.page }) });
      },
    });
    if (extraction.unrepaired !== undefined) {
      today = await parseWith(input, { ...options, onWarning: () => undefined }, extraction.unrepaired);
      if (headingHints !== undefined) headingHints = repairHints(headingHints, today.lines, extraction.lines);
    }
    ({ doc, margins } = runLayoutPipeline(extraction.lines, {
      warn,
      sceneNumbers: extraction.sceneNumbers,
      // The PDF states its own pagination; do not re-derive it from printed
      // page numbers, which may not agree with the physical page count.
      pagesAlreadyAssigned: true,
      pageCount: extraction.pageCount,
      pageWidth: extraction.pageWidth,
      pageHeight: extraction.pageHeight,
      verticalGeometry: true,
    }));
    marginNumbers = extraction.marginNumbers;
    pageMeasured = true;
  } else {
    ({ doc, margins } = runTextPipeline(text, warn));
    pageMeasured = doc.pageCount > 1;
  }

  if (doc.lines.length === 0) {
    throw new ParseError('EMPTY_DOCUMENT', 'The document contains no readable lines.');
  }

  // Every format, declared or inferred: Final Draft and Fountain type a
  // centred SUPER as a Character element just as a PDF sets it in the cue
  // column. See demoteOnScreenTextCues.
  demoteOnScreenTextCues(doc.lines);

  // --- profiling and scene assembly ---------------------------------------
  // fdx and fountain DECLARE their headings, so profiling only has to name the
  // style for the report; the boundaries are already known. text has to earn
  // every boundary from a rule.
  const declared = format === 'fountain' || (format === 'fdx' && declaresSceneHeadings(doc.lines));
  const textCounts = buildTextCounts(doc.lines);
  const shapeCounts = buildShapeCounts(doc.lines);
  const bodyRightEdge = computeBodyRightEdge(doc.lines);
  // Profiling's warnings are HELD until we know the document is a screenplay.
  // If it is a layout we refuse by name, they describe a screenplay reading we
  // are not presenting, and a warning describing the last thing attempted
  // rather than the cause sends a reader to the wrong place. The profile keeps
  // its candidate counts and gate decisions either way.
  const profileWarnings: ParseWarning[] = [];
  let profiled = profileDocument(doc.lines, margins?.profile ?? null, doc.pageCount, (w) => {
    profileWarnings.push(w);
  }, {
    declared,
    rawLineCount: text.split('\n').length,
    marginNumbers,
    ...(bodyRightEdge === undefined ? {} : { bodyRightEdge }),
    // Measured means the document SAID so: a form feed, printed page
    // furniture, or (later) real PDF geometry. fdx SceneProperties Page counts
    // too. Anything else is an estimate and must not gate on density.
    pageCountMeasured: pageMeasured,
    // Asked of the lines rather than of the format: true wherever any blank
    // line was recorded. A Final Draft file records none (extract/fdx.ts).
    separationRecorded: doc.lines.some((line) => line.blankBefore > 0),
    ...(options.forceHeaderStyle !== undefined
      ? { forceHeaderStyle: options.forceHeaderStyle }
      : {}),
  });

  // A two-column audio/visual script, a stage play, or a document with no
  // scene heading whose speech is typed inline, read as a screenplay, invents
  // cast. Refused by name — see not-a-screenplay.ts. Declared formats
  // state their own structure, and a chosen heading format skips recognition
  // as it skips style detection.
  //
  // So do heading hints, and they replace detection only where they match.
  const hinted = declared || format === 'fdx' || headingHints === undefined
    ? new Map<number, BoundaryDecision>()
    : promoteHintedHeadings(doc.lines, margins?.profile ?? null, headingHints);
  // A repaired script is not refused where today's text was read.
  const refusal = declared || hinted.size > 0 || options.forceHeaderStyle !== undefined
    || (today !== null && today.scenes.length > 0)
    ? null
    : recogniseNonScreenplay(doc.lines, profiled.candidateCounts);
  if (refusal !== null) warn(refusal);
  else if (hinted.size === 0) for (const w of profileWarnings) warn(w);

  let scenes: Scene[];
  if (refusal !== null) {
    scenes = [];
  } else if (hinted.size > 0) {
    scenes = assembleScenes(doc, { boundaries: hinted, warn });
  } else if (declared) {
    scenes = assembleScenes(doc, {
      boundaries: new Map(),
      declaredRuleId: format === 'fdx' ? 'declared.fdx' : 'declared.fountain',
      warn,
    });
    if (format === 'fdx') {
      warnHeadingsTypedAsAction(doc.lines, {
        lines: doc.lines,
        margins: margins?.profile ?? null,
        textCounts,
        shapeCounts,
        ...(marginNumbers ? { marginNumbers } : {}),
        ...(bodyRightEdge === undefined ? {} : { bodyRightEdge }),
      }, warn);
    }
    /*
     * A DECLARED FORMAT WITH NO SCENE IN IT SAYS SO.
     *
     * Fountain's scene heading is a line starting INT, EXT, EST, INT./EXT,
     * INT/EXT or I/E, or one forced with a leading "." (fountain.io, Scene
     * Headings); Final Draft marks its own with a Scene Heading paragraph.
     * A file with none has no scenes, and the empty result is the right one:
     * nothing here invents a boundary.
     *
     * What was wrong was the silence. sniffFormat calls a text file Fountain
     * when any line starts with one of Fountain's marks, and a creator's plan
     * full of `@handles` and `#hashtags` qualifies, so it came back as
     * "Fountain · 0 scenes" with no warning: an empty breakdown that reads as
     * a confident one. The undeclared path says what it looked for and did
     * not find (no_header_style_detected, below); this path now says so too,
     * in a code of its own, because that one's advice (choose a heading
     * format) does not apply to a format that marks its own headings.
     */
    if (scenes.length === 0) {
      const sniffed = options.format === undefined && format === 'fountain';
      warn({
        code: 'declared_format_no_scene_heading',
        message:
          `Read as ${format === 'fdx' ? 'Final Draft' : 'Fountain'}` +
          `${sniffed ? ', because a line begins with one of Fountain\'s marks (@, #, ., >, ~ or =)' : ''}` +
          ', but no line in it is a scene heading, so no line was read as the start of a scene.',
        severity: 'warn',
      });
    }
  } else if (profiled.style === 'none') {
    /*
     * ── NOTHING FIRED IS NOT ONE SCENE. IT IS NO SCENES. ──
     *
     * `style === 'none'` conflates two states that are different in kind, and
     * the warning already distinguishes them in prose — "Candidates found:
     * none" versus "Candidates found: intext 3".
     *
     *   NO CANDIDATE DETECTOR FIRED AT ALL. Not one line in the document
     *     looked like a heading to any style. Emitting a scene here asserts a
     *     boundary on ZERO evidence, which is the one thing this parser does
     *     not do. A costume director reading "1 scene" has been given a
     *     number, and a number is a claim.
     *
     *   DETECTORS FIRED AND THE STYLE WAS UNRECOGNISED. Something in the
     *     document looked like a heading; profiling could not decide which
     *     convention. The whole-document scene is a best effort over OBSERVED
     *     evidence, and it stays.
     *
     * The old comment argued that "a costume director who uploads a treatment
     * and gets an empty breakdown assumes the tool is broken". That is a real
     * risk and the answer is the WARNING, which says what was looked for and
     * not found — not a fabricated scene. An empty result with an explanation
     * is recoverable; a confident wrong one is not.
     *
     * The copy is identical for a one-scene excerpt and a business letter, and
     * that is correct: the parser does not classify documents in general. The
     * user knows which they uploaded.
     *
     * The ONE exception is narrow and named: a two-column audio/visual script,
     * a stage play, and a document with no scene heading whose speech is
     * typed inline are recognised by a structural mark a screenplay does not
     * print, and refused before this point (see not-a-screenplay.ts), because
     * read as screenplays they invent cast. That is recognising three layouts,
     * not classifying documents; a treatment or a letter still gets the copy
     * above.
     */
    const anyCandidate = Object.values(profiled.candidateCounts)
      .reduce((total, n) => total + n, 0);
    scenes = anyCandidate === 0
      ? []
      : wholeDocumentScene(doc, warn, 'no heading format could be confirmed, so no line was read as the start of a scene');
  } else {
    const before = today === null ? [] : doc.lines.map((line) => ({ ...line }));
    const boundaries = promoteSluglines(
      doc.lines,
      profiled.style,
      margins?.profile ?? null,
      textCounts,
      shapeCounts,
      marginNumbers,
      bodyRightEdge,
    );
    if (today !== null && dropDoubtfulStarts(boundaries, doc.lines, before, today)) {
      profiled = { ...profiled, style: today.profile.style, confidence: today.profile.confidence };
    }
    if (profiled.style === 'custom') {
      warnHeadingsUnreadUnderCustom(doc.lines, {
        lines: doc.lines,
        margins: margins?.profile ?? null,
        textCounts,
        shapeCounts,
        ...(marginNumbers ? { marginNumbers } : {}),
        ...(bodyRightEdge === undefined ? {} : { bodyRightEdge }),
      }, boundaries, warn);
    }
    scenes =
      boundaries.size === 0
        ? wholeDocumentScene(
          doc,
          warn,
          `the heading format "${profiled.style}" was ${options.forceHeaderStyle === undefined ? 'detected' : 'chosen'}, ` +
            'but no line in the document starts a scene under it',
        )
        : assembleScenes(doc, { boundaries, warn });
  }

  // A scene today's text has and the repaired text lost: today's breakdown
  // stands, whole, and says so. Hints are held against hints. Ones learned from
  // the repaired text match nothing in the garbled text, whose split is then
  // the one they were asked for to replace (isClearlyBetterSplit).
  if (today !== null && (hinted.size === 0 || today.scenes.some((s) => s.boundaryRuleId === 'slug.hinted.v1'))) {
    const rows = new Set(scenes.map((scene) => doc.lines[scene.lineStart]).filter((l) => l !== undefined).map(rowOf));
    if ([...sceneRows(today)].some((row) => !rows.has(row))) {
      const left: ParseWarning = {
        code: 'garbled_text_left',
        message:
          'This PDF\'s text is garbled. It could be repaired, but the repaired text lost a scene, so it is left as the file gives it.',
        severity: 'warn',
      };
      today.warnings.push(left);
      options.onWarning?.(left);
      return today;
    }
  }

  // Needs the whole script: a joint cue is split only when each of its names
  // speaks alone somewhere. Before the roster, so the roster never holds one.
  creditJointCues(scenes);

  // Detect scripts from the EXTRACTED text, not the raw input. For a PDF the
  // raw input is binary decoded as UTF-8, which is full of stray codepoints —
  // it reported "arabic, han" on an English screenplay. normalizedText is the
  // actual words, for every format.
  const hints = detectLanguageHints(doc.normalizedText);
  const caselessHints = hints.filter((h) => CASELESS_SCRIPTS.has(h));
  const caseless = doc.lines.filter((l) => l.isCaseless).length;
  const caselessShare = doc.lines.length === 0 ? 0 : caseless / doc.lines.length;
  if (caselessHints.length > 0 || caselessShare >= CASELESS_WARN_RATIO) {
    // Presence is INFO: one foreign word in an English script is worth
    // recording and not worth alarming about. A fifth of the document being
    // caseless escalates the same code to WARN, because at that point margin
    // is carrying the classification alone and the result deserves a look.
    const severity = caselessShare >= CASELESS_WARN_RATIO ? 'warn' : 'info';
    warn({
      code: 'non_latin_script',
      message:
        `Caseless script detected (${caselessHints.join(', ') || 'unrecognised'}); ` +
        `${(caselessShare * 100).toFixed(0)}% of lines carry no case signal, so those ` +
        'lines were classified from margin and position alone.',
      severity,
    });
  }

  const classifiedCounts = countTypes(doc.lines);
  if (classifiedCounts.page_furniture / doc.lines.length >= FURNITURE_WARN_RATIO) {
    warn({
      code: 'excessive_page_furniture',
      message:
        'More than 20% of lines classified as page furniture, which usually means ' +
        'extraction failed upstream. Page counts and eighths are unreliable.',
      severity: 'warn',
    });
  }

  const profile: ParseProfile = {
    style: refusal !== null ? 'none' : hinted.size > 0 ? 'custom' : profiled.style,
    confidence: refusal !== null ? 0 : hinted.size > 0 ? HINTED_CONFIDENCE
      // Repaired text is never more sure of its headings than the text it came
      // from, so whatever today's result would have asked for is still asked.
      : Math.min(profiled.confidence, today?.profile.confidence ?? 1),
    candidateCounts: profiled.candidateCounts,
    hasSceneNumbers: doc.sceneNumbers.size > 0 || scenes.some((sc) => sc.displayNumber !== null),
    isShootingScript:
      scenes.some((sc) => sc.displayNumber !== null) && doc.lines.some((l) => l.revisionMark),
    margins: margins?.profile ?? null,
    detectedLanguageHints: hints,
    gates: {
      run: profiled.gatesRun,
      rejections: profiled.scores
        .filter((sc) => sc.rejectedBy !== null)
        .map((sc) => ({ style: sc.style, by: sc.rejectedBy as 'relative' | 'dialogue' | 'density' })),
    },
    warnings,
  };

  const parseMs = Number(process.hrtime.bigint() - startedAt) / 1e6;

  const result: ParseResult = {
    sourceFormat: format,
    parserVersion: PARSER_VERSION,
    sourceHash,
    sourceName: null,
    normalizedText: doc.normalizedText,
    profile,
    ...(options.diagnostics === true
      ? { diagnostics: { marginNumbers: marginNumbers ?? new Map() } }
      : {}),
    ...(doc.revision ? { revision: doc.revision } : {}),
    scenes,
    lines: doc.lines,
    characters: buildRoster(scenes),
    pageCount: doc.pageCount,
    truncated: false,
    warnings,
    stats: {
      lineCount: doc.lines.length,
      parseMs,
      classifiedCounts,
    },
  };
  // Only for a PDF whose text was repaired. Said by the parse and not by the upload, so a re-parse says it too.
  if (hinted.size > 0 && today !== null) {
    for (const { number, page } of skippedSceneNumbers(result)) {
      warn({
        code: 'skipped_scene_numbers',
        message: `Scene ${number} is numbered in the script${page === null ? '' : `, on page ${page},`} and is not a scene of its own here.`,
        ...(page === null ? {} : { page }),
        severity: 'warn',
      });
    }
  }
  return result;
}
