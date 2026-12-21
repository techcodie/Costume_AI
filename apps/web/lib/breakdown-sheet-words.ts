/**
 * THE SENTENCES A PRINTED BREAKDOWN SAYS ABOUT ITSELF — once, for every surface that prints them.
 *
 * The Master Costume Breakdown and the approval document print them as HTML
 * (components/breakdown/BreakdownSheet.tsx, lib/breakdown-export.tsx), and the
 * approval PDF prints them with a PDF library (lib/approval-pdf.ts). Two copies
 * of a caveat are two chances to say one fact two ways, and the copy a
 * director files is the one that gets believed; so the words live here and
 * each surface only lays them out.
 */
import type { ExportElementCategory } from './breakdown-export';

/** `Props`, `Props and Music`, `Props, Music and Vehicles`. */
export function listOf(words: readonly string[]): string {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1] ?? ''}`;
}

/** One caveat: the claim in bold, then what it means. `testid` is the HTML's, where it has one. */
export interface Caveat { key: string; testid: string | null; strong: string; rest: string }

/**
 * WHAT A BREAKDOWN SHEET DOES NOT KNOW, stated at the top rather than left to be inferred from blanks.
 *
 * `elements` says how the sheet lays out tagged elements, because the sentence about them names the layout: the
 * HTML gives each tagged category a column; the PDF, which has a page width to keep, lists them in one column
 * by category. The facts are the same; the sentence says where to find them.
 */
export function breakdownCaveats(
  data: { scenes: readonly unknown[]; elementCategories: readonly ExportElementCategory[]; scenesNotAnalysed: number; unresolvableSpanKeys: number },
  elements: 'a column each' | 'one column' = 'a column each',
): Caveat[] {
  const tagged = data.elementCategories;
  const taggedLabel = (key: string): string | null => tagged.find((c) => c.key === key)?.label ?? null;
  const extras = taggedLabel('extras');
  const cast = taggedLabel('cast');
  const where = (label: string): string => (elements === 'a column each' ? `The ${label} (tagged) column` : `Under ${label}, the Elements (tagged) column`);
  const out: Caveat[] = [
    {
      key: 'absent', testid: null,
      strong: 'No actor names, shooting days, fittings or budgets.',
      rest: ' Nothing in this product holds them; they are absent rather than blank.',
    },
    {
      key: 'extras', testid: null,
      strong: 'No extras count.',
      rest: ' The field exists and every value recorded is zero, so printing it would assert this production has no background artists.'
        + (extras !== null ? ` ${where(extras)} lists what people tagged; it is not a head count.` : ''),
    },
    {
      key: 'cast', testid: null,
      strong: 'Cast is read from character cues.',
      rest: ' A character who appears without speaking is not detected, so a scene showing no cast is a scene with no dialogue, not necessarily an empty one.'
        + (cast !== null ? ` ${where(cast)} lists who people added by hand.` : ''),
    },
    {
      key: 'ordinals', testid: null,
      strong: 'Costume numbers are ours, not the production\'s.',
      rest: ' They count a character\'s costume changes in document order. No costume-change number from a designer has been recorded, so do not quote these to a department.',
    },
  ];
  if (tagged.length > 0) {
    const labels = listOf(tagged.map((c) => c.label));
    out.push({
      key: 'elements', testid: 'bd-elements-note',
      strong: 'Breakdown elements are tagged by people, not detected.',
      rest: elements === 'a column each'
        ? ` The ${labels} column${tagged.length === 1 ? '' : 's'} hold${tagged.length === 1 ? 's' : ''} what somebody on this production highlighted in the script and gave a category in Scene Studio. A dash means nobody tagged one in that scene, not that the scene has none, and a category nobody has tagged has no column at all.`
        : ` The Elements (tagged) column lists, under ${labels}, what somebody on this production highlighted in the script and gave a category in Scene Studio. A category is listed on a row only where somebody tagged one in that scene, and a dash means nobody tagged anything there, not that the scene has none.`,
    });
  } else {
    out.push({
      key: 'elements', testid: 'bd-elements-none',
      strong: 'No breakdown elements have been tagged.',
      rest: ' Props, vehicles, music and the other categories are tagged by people in Scene Studio — nothing detects them — so this sheet has no column for any of them yet.',
    });
  }
  if (data.scenesNotAnalysed > 0) {
    out.push({
      key: 'not-analysed', testid: 'bd-not-analysed',
      strong: `${data.scenesNotAnalysed} of ${data.scenes.length} scenes have not been analysed.`,
      rest: ' Their costume notes are absent because nobody asked, not because there is nothing to say.',
    });
  }
  if (data.unresolvableSpanKeys > 0) {
    out.push({
      key: 'stale-spans', testid: 'bd-stale-spans',
      strong: `${data.unresolvableSpanKeys} costume span reference(s) no longer resolve`,
      rest: ' against this parse, so the costume column is understated by that much.',
    });
  }
  return out;
}

/** The marks the rows use, in words: an example word, the mark it carries, and what the mark means. */
export const LEGEND: readonly { kind: 'script' | 'chosen' | 'state'; example: string; meaning: string }[] = [
  { kind: 'script', example: 'navy', meaning: 'the writer stated it' },
  { kind: 'chosen', example: 'oxblood', meaning: 'a designer decided it' },
  { kind: 'state', example: 'bloodied', meaning: 'a second garment was built' },
];
/** The legend line for an assumed story day, printed only when some scene has a day. */
export const LEGEND_ASSUMED = { word: 'assumed', meaning: 'nothing observed this day\'s start' };

/**
 * The heading fraction's words (lib/breakdown-export.tsx `HeadingFraction` says why both figures, and in this
 * order): " · 18 of 112 headings printed a time" and, only when they differ, ", 6 of those pin to a definite time of day".
 */
export function headingFractionWords(timed: { printed: number; resolved: number; scenes: number }): { printed: string; unresolved: string | null } {
  return {
    printed: ` · ${timed.printed} of ${timed.scenes} headings printed a time`,
    unresolved: timed.printed - timed.resolved > 0 ? `, ${timed.resolved} of those pin to a definite time of day` : null,
  };
}
