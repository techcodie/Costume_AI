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

  /** Physical page index -> the page number as PRINTED, where one was found. */
  printedPageNumbers?: Map<number, string>;

  revision?: RevisionInfo;
}
