/**
 * ══ FOUR BREAKPOINTS, AND A FIFTH FAILS HERE ══
 *
 * There were ten, across sixteen width queries: 600 700 720 860 900 1100 1180
 * 1250 1280 1700. Almost every one did a single job — collapse a multi-column
 * grid — at whatever width THAT session's grid happened to look cramped,
 * because no session could see the others. A breakpoint set nobody can recite
 * is a breakpoint set nobody will honour, and the eleventh was one commit away
 * at any time.
 *
 * ── THE FOUR, AND WHAT EACH IS FOR ──
 *
 *   700   large phone landscape / small tablet. Everything to one column.
 *   900   tablet portrait. Content grids collapse AND the rail becomes a strip.
 *  1280   small laptop. Two-pane editors and the garment grid step down.
 *  1700   large desktop. The garment grid takes a fourth column. The only
 *         min-width in the file — the only one that adds rather than degrades.
 *
 * ── EVERY REASSIGNMENT WENT UP, AND THAT WAS THE WHOLE SAFETY ARGUMENT ──
 *
 * A breakpoint moved UP makes its layout degrade EARLIER, which can only give
 * content more room. Moved DOWN it degrades later, and the band between the old
 * and new values keeps a multi-column grid in a narrower space than the session
 * that wrote it thought was acceptable. So:
 *
 *   600 -> 700     720 -> 900     860 -> 900
 *  1100 -> 1280   1180 -> 1280   1250 -> 1280
 *
 * and nothing moved down. The one with consequences was 860 -> 900, the shell:
 * see the long note in globals.css above that query, and `narrow-window.spec.ts`,
 * which holds the value as a constant so it followed in one edit.
 *
 * ── WHY A TEST AND NOT A COMMENT ──
 *
 * Because the ten were each added by somebody who had read the file and still
 * could not see that nine others existed. The list is the only part of that a
 * comment cannot fix.
 *
 * ENUMERATED, never counted: this asserts WHICH widths appear, not how many.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '../app');
/* Both stylesheets: app/ux.css carries the navigation pass's two widths. */
/* And app/parity.css, the prototype parity build's screens, held to the same widths. */
/* And app/look.css, the new look (Update 5, Prompt 17), held to the same set. */
const CSS = ['globals.css', 'ux.css', 'parity.css', 'look.css']
  .map((f) => readFileSync(path.join(APP, f), 'utf8')).join('\n');

/** The chosen set. Adding one here is a deliberate act, which is the point. */
const CHOSEN = ['700px', '900px', '1280px', '1700px', '767px', '1023px', '1440px', '1600px'];
/*
 * 767 AND 1023 ADDED DELIBERATELY (web/easy-to-use), which is the act this
 * constant asks for. They are the navigation's: BELOW 1024 the full rail
 * becomes an icon rail, BELOW 768 a drawer — so 1024 and 768 themselves
 * keep the wider layout. They live in
 * app/ux.css, and the file title's "four" is now the content breakpoints;
 * these two are the nav's own.
 *
 * 1440 AND 1600 ADDED DELIBERATELY TOO (Update 5, Prompt 17.5; decision D41).
 * They are the Menu bar's measured folds, not content breakpoints: beside the
 * 260px sidebar its whole set needs 1,257px, which fits from a 1600px window;
 * from 1440 the right four links fold into "More", and from 1280 (already
 * chosen) the left icons go too. They live in app/look.css and nothing else
 * uses them.
 */

/**
 * ── ONE WIDTH THAT IS NOT A BREAKPOINT ──
 *
 * `.grid__cells` steps from three columns to two at 1180, and that number is
 * arithmetic rather than a choice. It is pinned from BOTH sides:
 *
 *   BELOW — three columns under ~1180 put the cell under the 240px floor that
 *   `composed-grid.spec.ts` asserts, and the stylesheet records the
 *   measurement: "At 1100 the 3-column cell is ~234px".
 *
 *   ABOVE — a column-count boundary inside 1280-1440 makes widening the window
 *   SHRINK the cell, because adding a column always shrinks every cell at the
 *   point it is added. Moving this to 1280 with the rest produced exactly that
 *   and the suite caught it: "widening 1280 -> 1440 shrank the cell from 412px
 *   to 324px".
 *
 * So consolidating it is not possible in either direction, and the honest
 * answer is that it was never a breakpoint — it is a computed constant that
 * happens to be spelled as a media query. Named here, with the arithmetic, so
 * the exception cannot grow into a habit: a SECOND stray width still fails.
 */
const COMPUTED_NOT_CHOSEN = ['1180px'];

test.describe('the stylesheet uses four breakpoints', () => {
  test('no width query uses a value outside the chosen four', () => {
    const queries = [...CSS.matchAll(/@media[^{]*\((?:min|max)-width:\s*([^)]+)\)/g)]
      .map((m) => (m[1] ?? '').trim());

    /*
     * NON-VACUITY. A regex that silently matched nothing would make the
     * assertion below true of the empty list, which is the failure mode this
     * repo has recorded under "an assertion whose failure depends on a value a
     * missing read supplies".
     */
    expect(queries, 'no width queries were found — the extraction is broken')
      .toContain('900px');

    const stray = [...new Set(queries.filter(
      (q) => !CHOSEN.includes(q) && !COMPUTED_NOT_CHOSEN.includes(q),
    ))].sort();
    expect(
      stray,
      'globals.css has a width breakpoint outside the chosen four. Map it to the '
      + 'nearest one UPWARD — a breakpoint moved up degrades earlier and can only '
      + 'give content more room — or change the set here deliberately',
    ).toEqual([]);
  });

  test('each of the four is actually used, so the set is not aspirational', () => {
    /*
     * The other direction. A set listing widths the stylesheet does not use
     * describes an intention rather than the file, and reads as true while
     * green — the same way a prefix registry rots.
     */
    const used = new Set(
      [...CSS.matchAll(/@media[^{]*\((?:min|max)-width:\s*([^)]+)\)/g)]
        .map((m) => (m[1] ?? '').trim()),
    );
    /* The computed constant is held to the same standard: if the grid stops
       needing it, it goes, rather than sitting here as a permanent exemption. */
    const unused = [...CHOSEN, ...COMPUTED_NOT_CHOSEN].filter((w) => !used.has(w));
    expect(
      unused,
      'a chosen breakpoint is no longer used by any query — drop it from CHOSEN '
      + 'rather than leaving a set that overstates what the file does',
    ).toEqual([]);
  });
});
