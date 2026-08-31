/**
 * WHICH TITLE-PAGE MECHANISM RAN — asserted by NAME, not by line count.
 *
 * ── WHY THE NAME AND NOT THE COUNT ──
 *
 * `markTitlePage` has two mechanisms and they return the SAME ANSWER on the
 * fixtures that work: 12 lines, whether the whole-page model identified page one
 * or the forward scan walked to the first real heading. So a test asserting
 * "12 title-page lines" passes identically whichever ran, and cannot tell you
 * that the path it claims to cover was never entered.
 *
 * That is not hypothetical. `pdf-titlepage.pdf` was created specifically to
 * cover the primary mechanism — its expected file says "THAT PATH IS TESTED BY
 * NOTHING ELSE" — and the primary mechanism has never run on it. The claim was
 * believed for as long as nobody asserted the mechanism.
 *
 * ── THE THREE SHAPES ──
 *
 *   own page      title block alone on page one -> PRIMARY (`page`)
 *   shared page   title block + body on page one -> primary correctly refuses
 *   no pagination text with no pages at all      -> FALLBACK (`forward`)
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { extractPdf } from '../src/extract/pdf.js';
import { extractText } from '../src/extract/text.js';
import { markTitlePage } from '../src/layout/titlePage.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(HERE, 'corpus', 'scripts');

async function onPdf(name: string) {
  const doc = await extractPdf(new Uint8Array(await readFile(path.join(SCRIPTS, name))), {});
  return {
    pageCount: doc.pageCount,
    perPage: doc.lines.reduce<Record<number, number>>((acc, l) => {
      acc[l.page] = (acc[l.page] ?? 0) + 1;
      return acc;
    }, {}),
    result: markTitlePage(doc.lines, { paginationKnown: doc.pageCount > 1 }),
  };
}

describe('the title-page mechanism that actually runs', () => {
  it('PRIMARY on a title page that owns its physical page', async () => {
    const { pageCount, perPage, result } = await onPdf('pdf-titlepage-own-page.pdf');

    // The premise, asserted before the outcome: page one is title content ONLY.
    expect(pageCount).toBe(2);
    expect(perPage[1], 'page one must carry the title block and nothing else').toBe(12);

    expect(
      result.mechanism,
      'this is the ONLY fixture that exercises the whole-page model. If it stops '
      + 'reaching it, that path is covered by nothing again — which is exactly '
      + 'the state pdf-titlepage.pdf was believed to have fixed.',
    ).toBe('page');
    expect(result.length).toBe(12);
  });

  it('the primary mechanism REFUSES a page that mixes title and body', async () => {
    /*
     * `pdf-titlepage.pdf`. The renderer paginates at 55 lines and the title
     * block is 31, so page one carries the title AND fourteen lines of script.
     * Three guards refuse it independently — too many content lines,
     * body-margin prose, and a cue-and-dialogue pair — and the last two are
     * CORRECT: page one really does contain a scene.
     *
     * THE THRESHOLD IS NOT THE PROBLEM. Raising MAX_TITLE_PAGE_LINES would not
     * change this, and this asserts that by pinning the refusal rather than a
     * particular reason string.
     */
    const { perPage, result } = await onPdf('pdf-titlepage.pdf');
    expect(perPage[1], 'page one mixes title and body — that is the point of it').toBe(26);
    expect(
      result.mechanism,
      'the whole-page model must not claim a page that contains a scene',
    ).not.toBe('page');

    /*
     * ── AN OPEN DEFECT, PINNED AS IT STANDS ──
     *
     * `markTitlePage` dispatches on `paginationKnown = pageCount > 1`, which is
     * a PROXY for "the whole-page model applies". Here they come apart:
     * pagination is known and page one is not a title page, so the primary is
     * chosen, refuses, and the forward fallback — which returns exactly the
     * right 12 lines on this input — is never reached.
     *
     * So this document's 12 title lines are currently classified `action`.
     * Harmless today only because they sit before the first slugline and enter
     * no scene body.
     *
     * The obvious fix — attempt the primary and fall through — makes the corpus
     * RED: on `pdf-orphaned-wraps.pdf` the fallback computes `bodyColumn` as a
     * global minimum, the orphaned wrap fragments hang LEFT of the body margin
     * at column 8 against a true margin of 16, and the forward scan swallows
     * scene one. See docs/parser-design.md. Awaiting a decision.
     */
    expect(result.mechanism, 'currently NEITHER mechanism runs — see the note above')
      .toBe('none');
  });

  it('FALLBACK when the document has no pagination at all', async () => {
    const doc = extractText(await readFile(path.join(SCRIPTS, 'text-titlepage.txt'), 'utf8'));
    /*
     * `extractText` reports `formFeedPages`, not `pageCount` — a plain text
     * file declares no pagination unless it carries form feeds, and this one
     * does not. So `paginationKnown` is false and the fallback is the only
     * mechanism available, which is the point of this case.
     */
    expect(doc.formFeedPages, 'this fixture must carry no form feeds').toBe(1);
    const result = markTitlePage(doc.lines, { paginationKnown: false });
    expect(result.mechanism).toBe('forward');
    expect(result.length).toBe(12);
  });

  it('and the two mechanisms agree on the count, which is why the name matters', async () => {
    /*
     * The reason a count-based assertion cannot distinguish them: on the twin
     * fixtures they both return 12. A test asserting the number would pass on
     * either path and tell nobody which one it took.
     */
    const own = await onPdf('pdf-titlepage-own-page.pdf');
    const text = extractText(await readFile(path.join(SCRIPTS, 'text-titlepage.txt'), 'utf8'));
    const viaForward = markTitlePage(text.lines, { paginationKnown: false });

    expect(own.result.length).toBe(viaForward.length);
    expect(own.result.mechanism).not.toBe(viaForward.mechanism);
  });
});
