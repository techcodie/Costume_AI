import type { ClassifiedLine, RevisionInfo } from '../types.js';

/**
 * What an extractor hands to scene assembly.
 *
 * Extraction owns everything format-specific. Nothing downstream of this may
 * branch on {@link ClassifiedLine} provenance — if a stage needs to know
 * whether the source was fdx or fountain, the extractor did not finish its
 * job.
 */
export interface ExtractedDocument {
  lines: ClassifiedLine[];

  /**
   * Line index -> printed scene number, for sluglines that carry one.
   * A Map rather than a field on the line because a scene number is a
   * property of the SCENE, and the line is only where we found it.
   */
  sceneNumbers: Map<number, string>;

  /**
   * Line index -> scene length in eighths, where the SOURCE stated it.
   * Present only for formats that measure their own pagination; absent
   * entries fall back to an estimate and are marked `eighthsSource:
   * 'estimated'`.
   */
  sceneLengths: Map<number, number>;

  /** Concatenation of every non-furniture line, joined with '\n'. */
  normalizedText: string;

  /** Start offset of each line within {@link normalizedText}; -1 if excluded. */
  lineOffsets: number[];

  pageCount: number;

  /**
   * The page's height in points, where the format states it.
   *
   * A PROPERTY OF THE PAPER, and the reason it is here: eighths normalise
   * against how many lines fit on a page, and that was a constant — 55, the US
   * Letter / Courier 12 convention. A document on any other paper or at any
   * other type size was measured against the wrong page, and the error is
   * systematic rather than noisy.
   *
   * It went unnoticed because the corpus is almost entirely 792pt at 12pt
   * leading, where the convention is exactly right. The first real script was
   * 843pt at 17.2pt leading — 42 lines to a page, not 55 — and reported its
   * length as 89 5/8 pages against 124 physical.
   *
   * Undefined for formats with no paper: fdx and fountain state their own
   * pagination or none at all, and inventing a page size for them would be a
   * measurement with nothing behind it.
   */
  pageHeight?: number;

  /** Physical page index -> the page number as PRINTED, where one was found. */
  printedPageNumbers?: Map<number, string>;

  revision?: RevisionInfo;
}
