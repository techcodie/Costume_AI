import type { ClassifiedLine } from '../types.js';
import { isDisabled } from '../mutation.js';

/**
 * Page furniture detection, by GEOMETRY AND REPETITION rather than by content.
 *
 * A content rule ("the line says CONTINUED") only finds the furniture we
 * thought of. A repetition rule finds whatever this particular production's
 * template prints on every page, including running headers with the film's
 * title, a distribution watermark, or a draft colour — none of which we can
 * enumerate in advance.
 */

/** Share of a page's lines counted as the top or bottom edge. */
const EDGE_SHARE = 0.06;


/** A repeating line must appear on this share of pages to be furniture. */
const REPEAT_SHARE = 0.4;

/** A repeating line must appear at least this many times, in absolute terms. */
const MIN_REPEAT_OCCURRENCES = 2;

/**
 * Repetition evidence needs enough pages to be evidence.
 *
 * On a two-page excerpt "appears on 40% of pages" is satisfied by one
 * occurrence, and on any short document a legitimately repeated scene heading
 * near a page edge becomes furniture. Users upload single scenes and excerpts
 * constantly, so below this many pages the repetition rule is switched off
 * entirely and only the known furniture vocabulary applies.
 */
const MIN_PAGES_FOR_REPETITION = 3;

/** Above this share of furniture, extraction upstream is suspect. */
export const FURNITURE_WARN_RATIO = 0.2;

const RE_PAGE_NUMBER = /^\(?\d{1,4}[A-Z]?\)?\.?$/;
const RE_CONTINUED_HEAD = /^\(?CONTINUED\)?:?$/i;

/**
 * Shooting-script "scene continueds": the head of a page that continues a
 * scene prints that scene's locked number in the margins and CONTINUED:
 * between them — `41    CONTINUED:    41`, or `41    CONTINUED: (2)    41` on a
 * later page of the same scene — and a left-margin-only script prints the
 * left number alone. The number shape is the numbered-heading rule's
 * (slugNumbered.ts), so every line that rule could read as a scene is seen.
 *
 * Content, not repetition. The repetition key masks digits but not a scene
 * letter, so `41 CONTINUED:` and `43A CONTINUED:` are two keys seen once
 * each, and below three pages repetition is off altogether. Read as a
 * heading instead, the line was a second scene 41 located at "CONTINUED:",
 * holding the speeches of the scene it continues.
 *
 * The premise tested is the one that matters: between the numbers there is
 * the marker and nothing else, so no location is lost. Where both margins
 * print a number they must agree, as on a heading numbered in both margins.
 */
const RE_NUMBERED_CONTINUED_HEAD =
  /^(\d{1,3}[A-Z]?)[.)]?\s+\(?CONTINUED\)?:?(?:\s*\(\d{1,3}\))?(?:\s+(\d{1,3}[A-Z]?))?$/;

function isNumberedContinuedHead(text: string): boolean {
  if (isDisabled('cleanup:numbered-continued')) return false;
  const match = RE_NUMBERED_CONTINUED_HEAD.exec(text.trim());
  if (!match) return false;
  // Case-sensitive on purpose: the heading rule reads only an all-caps body,
  // and a lower-case `12 continued` is somebody's sentence.
  const right = match[2];
  return right === undefined || right === match[1];
}

/** A CONTINUED: page head, bare or carrying its scene's number. */
const isContinuedHead = (text: string): boolean =>
  RE_CONTINUED_HEAD.test(text) || isNumberedContinuedHead(text);

const RE_MORE = /^\(\s*MORE\s*\)$/i;
const RE_CONTD_CUE = /\(\s*CONT'?D\s*\)\s*$/i;

function medianOf(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? null;
}

/** Mask digits so `22.` and `23.` are recognised as the same running element. */
function repetitionKey(text: string): string {
  return text.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().toUpperCase();
}

export interface CleanupResult {
  /** Pages derived from page furniture, when the source had no form feeds. */
  pageCount: number;
  /** Page index (1-based) -> the page number as printed, where one was found. */
  printedPageNumbers: Map<number, string>;
  furnitureCount: number;
}

/**
 * Mark page furniture in place and, if the source carried no form feeds,
 * derive pagination from the furniture itself.
 *
 * NEVER from a line count. A plain text export has no fixed lines-per-page,
 * and a guessed page break silently corrupts every page range and every
 * eighths figure downstream.
 */
export function markPageFurniture(
  lines: ClassifiedLine[],
  options: { hasFormFeeds: boolean },
): CleanupResult {
  const printedPageNumbers = new Map<number, string>();

  // --- printed page numbers -------------------------------------------------
  // HARVESTING the printed number and ASSIGNING physical pages are two
  // different jobs and were wrongly coupled: when pagination came from the
  // source (form feeds, or a PDF's own pages) the harvest was skipped
  // entirely, and the printed space — the numbers a human reads and an A-page
  // lives in — was discarded. Harvest always.
  const maxXAll = lines.reduce((max, l) => Math.max(max, l.x ?? 0), 0);

  /**
   * How many lines share each baseline.
   *
   * A PAGE NUMBER IS ALONE ON ITS BASELINE. A bare number set hard right that
   * shares a baseline with body text is something else — the right-hand scene
   * number of a shooting script, or a table column.
   *
   * Found by the CLI on `pdf-shooting-script`: the mis-numbered heading
   * `52 ... 53` has margins that disagree, so reconstruction correctly refuses
   * to read a scene number off it and keeps all three fragments. The stray
   * `53` then satisfied "bare number, set hard right" exactly, and every scene
   * on that page reported printed page 53.
   */
  const baselineShare = new Map<string, number>();
  for (const line of lines) {
    if (line.y <= 0) continue;
    const key = `${line.page}|${Math.round(line.y * 4)}`;
    baselineShare.set(key, (baselineShare.get(key) ?? 0) + 1);
  }
  const aloneOnBaseline = (line: ClassifiedLine): boolean =>
    line.y <= 0 || (baselineShare.get(`${line.page}|${Math.round(line.y * 4)}`) ?? 1) === 1;

  const isPageNumberLine = (line: ClassifiedLine): boolean =>
    RE_PAGE_NUMBER.test(line.text) &&
    line.x !== null &&
    maxXAll > 0 &&
    line.x >= maxXAll * 0.6 &&
    aloneOnBaseline(line);

  if (!options.hasFormFeeds) {
    const maxX = lines.reduce((max, l) => Math.max(max, l.x ?? 0), 0);
    let page = 1;
    for (const line of lines) {
      const isNumber = RE_PAGE_NUMBER.test(line.text);
      const isRight = line.x !== null && maxX > 0 && line.x >= maxX * 0.6;
      if (isNumber && isRight) {
        // The number heads the page it belongs to, so it opens a new page
        // unless it is the first thing in the document.
        if (line.index > 0 && printedPageNumbers.size > 0) page += 1;
        printedPageNumbers.set(page, line.text.replace(/[().]/g, ''));
        if (printedPageNumbers.size === 1 && line.index > 0) {
          // A page number appearing after content means the content above it
          // belongs to the page before.
        }
      }
      line.page = page;
    }
    // Re-walk so the number itself sits on the page it announces.
    let current = 1;
    for (const line of lines) {
      const isNumber = RE_PAGE_NUMBER.test(line.text);
      const isRight = line.x !== null && maxX > 0 && line.x >= maxX * 0.6;
      if (isNumber && isRight && line.index > 0) current += 1;
      line.page = current;
    }
  }

  for (const line of lines) {
    if (isPageNumberLine(line) && !printedPageNumbers.has(line.page)) {
      printedPageNumbers.set(line.page, line.text.replace(/[().]/g, ''));
    }
  }

  const pages = new Map<number, ClassifiedLine[]>();
  for (const line of lines) {
    const bucket = pages.get(line.page) ?? [];
    bucket.push(line);
    pages.set(line.page, bucket);
  }
  const pageCount = pages.size === 0 ? 1 : Math.max(...pages.keys());

  // --- repetition across page edges ----------------------------------------
  // Keyed on (text, SLOT), not text alone. A running header occupies a fixed
  // slot on every page — first line, or first after the page number. A scene
  // heading that happens to recur lands wherever the pagination puts it.
  // Without the slot, `INT. WAR ROOM - NIGHT` appearing near the top of two
  // pages out of four was deleted as a running header, taking a real scene
  // with it.
  const edgeKeys = new Map<string, Set<number>>();
  for (const [page, pageLines] of pages) {
    const edge = Math.max(1, Math.ceil(pageLines.length * EDGE_SHARE));
    const slots: [ClassifiedLine, string][] = [
      ...pageLines.slice(0, edge).map((l, i): [ClassifiedLine, string] => [l, `top${i}`]),
      ...pageLines.slice(-edge).map((l, i): [ClassifiedLine, string] => [l, `bot${i}`]),
    ];
    for (const [line, slot] of slots) {
      const key = isDisabled('cleanup:repetition-slot')
        ? repetitionKey(line.text)
        : `${slot}|${repetitionKey(line.text)}`;
      const seen = edgeKeys.get(key) ?? new Set<number>();
      seen.add(page);
      edgeKeys.set(key, seen);
    }
  }
  const markFurniture = (line: ClassifiedLine, why: string): void => {
    line.type = 'page_furniture';
    line.confidence = 0.95;
    line.reason = `furniture:${why}`;
  };

  const repetitionUsable =
    pageCount >= MIN_PAGES_FOR_REPETITION && !isDisabled('cleanup:repetition');
  const repeating = repetitionUsable
    ? new Set(
        [...edgeKeys.entries()]
          .filter(
            ([, seen]) =>
              seen.size >= MIN_REPEAT_OCCURRENCES && seen.size >= pageCount * REPEAT_SHARE,
          )
          .map(([key]) => key),
      )
    : new Set<string>();

  for (const [page, pageLines] of pages) {
    const edge = Math.max(1, Math.ceil(pageLines.length * EDGE_SHARE));
    const repeatsAt = (i: number): boolean => {
      const line = pageLines[i];
      if (!line) return false;
      const atEdge = i < edge || i >= pageLines.length - edge;
      const slot = i < edge ? `top${i}` : `bot${i - (pageLines.length - edge)}`;
      const lookup = isDisabled('cleanup:repetition-slot')
        ? repetitionKey(line.text)
        : `${slot}|${repetitionKey(line.text)}`;
      return atEdge && repeating.has(lookup);
    };
    const furnitureByContent = (line: ClassifiedLine): boolean =>
      (!isDisabled('cleanup:page-numbers') && isPageNumberLine(line)) ||
      isContinuedHead(line.text);

    // FURNITURE SITS BETWEEN THE TEXT BLOCK AND THE EDGE OF THE PAPER. A header
    // is printed above the first line of the text block and a footer below the
    // last, so NOTHING THE AUTHOR WROTE lies between a furniture line and its
    // page edge. A repeated line is therefore furniture only if every line
    // between it and the edge is furniture too — walked inward from each edge,
    // stopping at the first line that is not.
    //
    // A character cue recurs by design, and on a dialogue-heavy word-processor
    // page the last speech lands in the same slot above the `Page N of M`
    // footer again and again. Keyed on (text, slot) alone, one name in `bot0`
    // on two pages of five met the share and was deleted; the line under it
    // then went to whoever spoke before. Its speech, sitting between it and
    // the footer, is what puts it inside the text block.
    const edgeFurniture = new Set<number>();
    const walk = (from: number, step: 1 | -1): void => {
      for (let n = 0, i = from; n < edge && i >= 0 && i < pageLines.length; n += 1, i += step) {
        const line = pageLines[i];
        if (!line) break;
        if (repeatsAt(i)) {
          edgeFurniture.add(i);
          continue;
        }
        if (!furnitureByContent(line)) break;
      }
    };
    if (isDisabled('cleanup:edge-walk')) {
      pageLines.forEach((_, i) => {
        if (repeatsAt(i)) edgeFurniture.add(i);
      });
    } else {
      walk(0, 1);
      walk(pageLines.length - 1, -1);
    }

    pageLines.forEach((line, i) => {
      if (edgeFurniture.has(i)) {
        markFurniture(line, `repeats-at-page-edge(page ${page})`);
        return;
      }
      // Not gated on being at a page edge. A page number is a bare number set
      // hard right; body text never is. When a rendered page break falls
      // somewhere other than where the printed number sits, an edge-only rule
      // leaves it in the scene body — and scene body is what goes into a
      // costume prompt, so a stray "23." becomes a token in a costume brief.
      if (!isDisabled('cleanup:page-numbers') && isPageNumberLine(line)) {
        markFurniture(line, 'page-number');
        return;
      }
      if (isContinuedHead(line.text)) {
        markFurniture(line, 'continued-marker');
      }
    });
  }

  // --- (MORE) / CHARACTER (CONT'D) across a page break ---------------------
  // The two markers bracket ONE speech split by the page break. Drop both and
  // flag the resuming cue, so the character is not counted twice and the
  // dialogue reads as the single block it is.
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (isDisabled('cleanup:more-contd')) break;
    if (!line || !RE_MORE.test(line.text)) continue;
    markFurniture(line, 'more-marker');
    for (let j = i + 1; j < lines.length; j += 1) {
      const next = lines[j];
      if (!next) break;
      if (next.type === 'page_furniture') continue;
      if (RE_CONTD_CUE.test(next.text)) {
        next.isContinuation = true;
        next.reason = `${next.reason} + contd-resumes-after-page-break`;
      }
      break;
    }
  }

  const furnitureCount = lines.filter((l) => l.type === 'page_furniture').length;
  return { pageCount, printedPageNumbers, furnitureCount };
}
