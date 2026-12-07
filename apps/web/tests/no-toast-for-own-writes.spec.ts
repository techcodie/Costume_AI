/**
 * A PAGE'S OWN WRITES SAY NOTHING (the look, more cinematic and calmer —
 * 23 November 2026).
 *
 * The toast host (components/Toast.tsx) says "Saved" for every successful
 * write a page sends, unless the write is on its list of writes that are not
 * a person's save. Two were missing: opening a record puts it in your recent
 * items (`POST /api/me/recent`, RecordVisit) and the helper notes the
 * sections it has greeted you on (`PUT /api/me/preferences/ask.seen`). So
 * "Saved" stood on screen as pages opened, with nothing saved.
 *
 * What is asserted, on a fresh organisation: every toast the page shows is
 * recorded as it appears; a production is opened from Designer House by its
 * poster (a client navigation, so the toast host is listening), its recent-
 * items write answers, and no toast was shown. (The greeted-sections write went
 * with the old helper on 30 November; the toast host still lists it, so it
 * stays silent if anything sends it again.) Then a toast is raised on
 * purpose and recorded, so the recorder is shown to see toasts at all.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';

test('opening a production raises no toast for the writes the page makes by itself', async ({ page, context }) => {
  const org = await seedOrg('own-writes');
  await useSession(context, org);
  // Every toast message, recorded as it is added: a toast lives under three seconds.
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { toasts: string[] }).toasts = seen;
    new MutationObserver((records) => {
      for (const r of records) {
        for (const n of r.addedNodes) {
          if (n instanceof HTMLElement && n.classList.contains('toast__message')) seen.push(n.textContent ?? '');
        }
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/designer');
  await pageReady(page);
  const poster = page.locator(`[data-testid="designer-strip-project"][data-project="${org.projectId}"]`);
  await expect(poster).toHaveCount(1);
  const recent = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/me/recent' && r.request().method() === 'POST');
  // Sir's CMS usage analytics: the page reports itself once it is open (PageViewBeacon). It is a write nobody asked for.
  const beacon = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/events/page' && r.request().method() === 'POST');
  // (The old helper also wrote a "section greeted" preference here. The teacher's chat corner, which
  // replaced it on 30 November, greets nobody, so that write is gone; the recent-items write remains.)
  await poster.click();
  expect((await recent).status()).toBe(200);
  expect((await beacon).ok(), 'the page view was not recorded').toBe(true);
  // The teacher's project view (2 December 2026) is the production's first page.
  await expect(page.getByTestId('pc-project')).toHaveAttribute('data-project', org.projectId);
  // The host announces a write as its answer arrives; two frames later it would be on screen.
  await page.evaluate(() => new Promise<void>((done) => { requestAnimationFrame(() => { requestAnimationFrame(() => done()); }); }));
  expect(await page.evaluate(() => (window as unknown as { toasts: string[] }).toasts)).toEqual([]);

  // Non-vacuity: a toast raised on purpose is recorded.
  await page.evaluate(() => { window.dispatchEvent(new CustomEvent('toast:show', { detail: 'A real save' })); });
  await expect.poll(() => page.evaluate(() => (window as unknown as { toasts: string[] }).toasts)).toEqual(['A real save']);
});
