/**
 * PAGE BREAKS COME FROM THE PARSER. THIS FILE DOES NOT DECIDE THEM.
 *
 * ── WHY THAT IS THE WHOLE POINT ──
 *
 * A rendered script can be paginated three ways: let CSS overflow decide, sum
 * lines-per-page in the browser, or read the page number the parser already
 * computed. The first two are a SECOND page model, and a second model
 * disagrees with the first — so the book's page 3 stops being the script's page
 * 3, and the eighths on one screen contradict the pages on another.
 *
 * `bodyElements[].page` is the parser's own 1-based page number, carried
 * through persist. This function groups by it and does no arithmetic of its
 * own: there is no lines-per-page constant here, no height measurement, and no
 * place for one to be added.
 *
 * ── AN ELEMENT WITH NO PAGE IS A STALE ROW, NOT A DEFAULT ──
 *
 * Rows written before the page was carried do not have it. Guessing a break for
 * them would be the second model arriving through the back door, so the result
 * says the script needs re-parsing and the screen says so too.
 */
import type { BodyElement, Scene } from './api';

/** One scene's contribution to one page. */
export interface PageBlock {
  /** The scene this came from, so the heading renders where the scene starts. */
  sceneId: string;
  displayNumber: string | null;
  slug: string;
  moodLabel: string | null;
  moodDeclined: boolean;
  /** True only on the page where the scene begins — the heading goes here. */
  isSceneStart: boolean;
  elements: BodyElement[];
}

export interface BookPage {
  /** The PARSER's page number. Not an index, not a position in this array. */
  page: number;
  blocks: PageBlock[];
}

export type Pagination =
  /**
   * `notInScript`: scenes the breakdown ADDED (Scene Studio's add), which are
   * on no page of the document and so on no page here — counted, so the book
   * can say so rather than leave them silently out.
   */
  | { kind: 'paginated'; pages: BookPage[]; notInScript: number }
  /** The script predates `page` being carried. Re-parse; do not guess. */
  | { kind: 'unpaginated'; elementsWithoutPage: number; elementsTotal: number };

/**
 * Group a span's scenes into the parser's own pages.
 *
 * Scenes are taken in the order given — document order, which the caller
 * already has — and each element is placed on the page the parser assigned it.
 * A scene spanning a break therefore appears on both pages, with its heading on
 * the first, which is what a printed script does.
 */
export function paginate(scenes: readonly Scene[]): Pagination {
  /*
   * ONE PASS THAT PROVES THE PAGE EXISTS, carrying it out as a number rather
   * than re-reading the optional field later. The alternative — check in a
   * first loop, cast in a second — is a cast standing in for a proof made
   * somewhere else, and it survives the day the two loops stop agreeing.
   */
  /** A placed line, or — `element: null` — a scene's heading alone on the page the scene begins. */
  const placed: { scene: Scene; element: BodyElement | null; page: number; first: boolean }[] = [];
  let total = 0;
  let missing = 0;
  let notInScript = 0;
  for (const scene of scenes) {
    /*
     * AN ADDED SCENE IS NOT IN THE DOCUMENT (23 November 2026). Its one line
     * is the text somebody typed into Scene Studio, with no page, because no
     * page of the script holds it. Treated as a stale row it failed the WHOLE
     * book — one scene added, and My Canvas, the costume sheet and the
     * Scripts viewer all said the script "cannot be laid out as pages". It is
     * not a stale row: it is outside the script, so it is left off the pages
     * and counted.
     */
    if (scene.origin === 'added') { notInScript += 1; continue; }
    let first = true;
    /*
     * THE HEADING PRINTS ON THE PAGE THE PARSER SAYS THE SCENE BEGINS
     * (`pageStart`, the slugline's page), which is not always the page of its
     * first line: a heading set at the foot of one page has its first line at
     * the top of the next. Placing the heading with the first line moved it to
     * the next page — onto a page the parser had already filled, which then ran
     * a heading and a blank line over (pdf-standard's page 2, measured). So
     * such a heading is placed alone, at the foot of its own page, and the
     * scene continues overleaf without one, as the printed page does.
     */
    const firstPage = scene.bodyElements[0]?.page;
    if (typeof scene.pageStart === 'number' && typeof firstPage === 'number' && scene.pageStart < firstPage) {
      placed.push({ scene, element: null, page: scene.pageStart, first: true });
      first = false;
    }
    for (const element of scene.bodyElements) {
      total += 1;
      const page = element.page;
      if (typeof page !== 'number') { missing += 1; continue; }
      placed.push({ scene, element, page, first });
      first = false;
    }
  }
  /*
   * ANY missing page fails the whole span rather than paginating the rest.
   * A book that is correct for eleven pages and guesses at the twelfth is
   * worse than one that says it cannot render: the reader has no way to tell
   * which page was which.
   */
  if (total === 0 || missing > 0) {
    return { kind: 'unpaginated', elementsWithoutPage: missing, elementsTotal: total };
  }

  const byPage = new Map<number, PageBlock[]>();
  {
    for (const { scene, element, page, first } of placed) {
      const blocks = byPage.get(page) ?? [];
      const last = blocks[blocks.length - 1];
      if (element !== null && last !== undefined && last.sceneId === scene.id) {
        last.elements.push(element);
      } else {
        blocks.push({
          sceneId: scene.id,
          displayNumber: scene.displayNumber,
          slug: scene.slug,
          moodLabel: scene.moodLabel,
          moodDeclined: scene.metadata?.moodDeclined === true,
          // The heading prints where the scene BEGINS. A continuation carries
          // no heading, exactly as a printed script does not repeat one.
          isSceneStart: first,
          elements: element === null ? [] : [element],
        });
      }
      byPage.set(page, blocks);
    }
  }

  return {
    kind: 'paginated',
    // Sorted by the PAGE NUMBER, never by insertion order. Scenes arrive in
    // document order so the two agree today; sorting on the number is what
    // keeps them agreeing when a merge or an added scene reorders the span.
    pages: [...byPage.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([page, blocks]) => ({ page, blocks })),
    notInScript,
  };
}

/**
 * Pages padded to a whole number of spreads.
 *
 * A blank right-hand page at the end is what a book does. Inventing a page
 * NUMBER for it would be inventing script, so the filler carries the number
 * `null` and renders empty.
 */
export function spreads(pages: readonly BookPage[], perSpread = 2): (BookPage | null)[] {
  const out: (BookPage | null)[] = [...pages];
  // Pad to a whole number of spreads. At one page per spread there is nothing
  // to pad, which falls out of the arithmetic rather than needing a branch.
  while (out.length % perSpread !== 0) out.push(null);
  return out;
}
