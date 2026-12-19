/**
 * A LINK TO A SECTION OPENS AT THE SECTION (19 December).
 *
 * The browser jumps to `#faq` while the document loads, so it only finds the
 * section if the page's HTML is in the document by then. A Suspense boundary
 * around the page's <main> (75a31770, reverted) sent that HTML later in the
 * stream, and /about/us#faq opened at the top five loads in six. The FAQ entry
 * of Live editing opens About us this way too.
 *
 * Asserted where the browser puts a linked section: its top at its own scroll
 * margin (app/about/about.css keeps it clear of the bars). About us is a
 * visitor's page: no session.
 */
import { expect, test } from '@playwright/test';

for (const section of ['faq', 'contact']) {
  test(`/about/us#${section} opens at that section, under the page's bars`, async ({ page }) => {
    await page.goto(`/about/us#${section}`);
    await expect(page.locator(`#${section}`)).toBeVisible();
    const offBy = (): Promise<number> => page.locator(`#${section}`).evaluate((e) =>
      Math.abs(Math.round(e.getBoundingClientRect().top - parseFloat(getComputedStyle(e).scrollMarginTop))));
    await expect.poll(offBy, 'the section sits at the top of the window, not further down the page').toBeLessThanOrEqual(2);
  });
}
