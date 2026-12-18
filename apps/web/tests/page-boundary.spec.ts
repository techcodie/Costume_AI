/**
 * THE PAGE HAS A SUSPENSE BOUNDARY OF ITS OWN (18 December).
 *
 * Everything inside <main> is a client component the browser loads lazily, and
 * on a big production the last part of the server's stream can land after
 * hydration has begun. With no boundary between <main> and the document, a part
 * that suspended there was retried with React's place in the server's HTML
 * already inside <main>: it looked for <main>, found the breadcrumbs, failed
 * hydration (React #418) and rebuilt the whole document. It was about one warm
 * load in twenty on a 400-scene production, and none in 150 once PageShell put
 * a boundary around <main>.
 *
 * The race itself needs a slow stream and a big page, which a test cannot hold
 * still, so this asserts the structure that makes it impossible: React marks a
 * server-rendered boundary with a comment before its content (`$`) and one after
 * it (`/$`), and a document loaded fresh keeps both around <main>. Without the
 * boundary the neighbours of <main> are the menu bar and nothing.
 */
import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';

/** The comments either side of <main>, skipping blank text; null where the neighbour is not a comment. */
async function marksAroundMain(page: Page): Promise<{ before: string | null; after: string | null }> {
  return page.evaluate(() => {
    const main = document.querySelector('main#main');
    if (main === null) throw new Error('no main#main');
    const skip = (n: ChildNode | null, step: (x: ChildNode) => ChildNode | null): ChildNode | null => {
      let x = n;
      while (x !== null && x.nodeType === Node.TEXT_NODE && (x.textContent ?? '').trim() === '') x = step(x);
      return x;
    };
    const b = skip(main.previousSibling, (x) => x.previousSibling);
    const a = skip(main.nextSibling, (x) => x.nextSibling);
    return {
      before: b !== null && b.nodeType === Node.COMMENT_NODE ? (b as Comment).data : null,
      after: a !== null && a.nodeType === Node.COMMENT_NODE ? (a as Comment).data : null,
    };
  });
}

for (const path of ['/projects', '/characters', '/notes']) {
  test(`${path}: the page's <main> is server-rendered inside a boundary of its own`, async ({ page, context }) => {
    const org = await seedOrg(`page-boundary-${path.slice(1)}`);
    await useSession(context, org);
    await page.goto(path);
    await pageReady(page);
    const marks = await marksAroundMain(page);
    expect(marks.before, 'the comment before <main>').toBe('$');
    expect(marks.after, 'the comment after <main>').toBe('/$');
  });
}
