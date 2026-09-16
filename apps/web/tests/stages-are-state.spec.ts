/**
 * THE STAGE BAR IS STATE, AND STATE IS DERIVED.
 *
 * ── THE THREE CLAIMS THAT MATTER ──
 *
 * 1. EVERY STAGE IS REACHABLE, reached or not. Disabling the ones not yet done
 *    would be the wizard this deliberately is not, and it would block the exact
 *    move the work depends on — going back to something already done and
 *    changing it.
 * 2. NOTHING IS STORED. The state is a count over data that already exists, so
 *    doing work must move it and UNDOING work must move it back. A stored step
 *    counter would pass a forward-only test and fail this one.
 * 3. NOTHING LOCKS, and the interface says so. A row of dots reads as a
 *    progress bar, and a progress bar implies a finish and usually a gate.
 *
 * A test that only checked "six stages rendered" would pass over a wizard, a
 * stored counter, and a lock.
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { at, expectBreakdown, fixturePath, seedOrg, useSession, OWNER_URL } from './fixtures';

async function setRates(orgId: string, projectId: string, userId: string): Promise<void> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into rate_cards (
        org_id, project_id, version, currency,
        costume_principal, costume_supporting, costume_incidental,
        principal_count, buffer_bps, created_by
      )
      select ${orgId}::uuid, ${projectId}::uuid, coalesce(max(version), 0) + 1, 'INR',
             600000, 250000, 80000, 3, 1500, ${userId}::uuid
      from rate_cards where project_id = ${projectId}::uuid`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function workspace(page: import('@playwright/test').Page): Promise<void> {
  await page.goto(at('/scene'));
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
  await page.goto(at('/costume'));
  await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
}

test.describe('stages are state, not a sequence', () => {
  test('every stage is reachable, done or not', async ({ page, context }) => {
    const org = await seedOrg('stages-reachable');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    const bar = page.getByTestId('stage-bar');
    await expect(bar).toBeVisible({ timeout: 15_000 });

    const stages = page.getByTestId('stage');
    const n = await stages.count();
    expect(n, 'no stages rendered — nothing below is a test').toBeGreaterThan(2);

    /*
     * NON-VACUITY: there must be at least one NOT-done stage, or "not-done
     * stages are still reachable" is a claim about an empty set.
     */
    const notDone = await page.locator('[data-testid="stage"][data-done="false"]').count();
    expect(notDone, 'every stage was already done — reachability was never tested')
      .toBeGreaterThan(0);

    const links = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="stage"]')].map((el) => ({
        stage: el.getAttribute('data-stage') ?? '',
        done: el.getAttribute('data-done') === 'true',
        href: el.querySelector('a')?.getAttribute('href') ?? null,
        // A wizard disables what you have not reached. This must not.
        disabled: el.querySelector('a[aria-disabled="true"], button[disabled]') !== null,
      })));

    for (const l of links) {
      expect(l.href, `${l.stage} is not reachable — a stage must be a place you can go`)
        .not.toBeNull();
      expect(
        l.disabled,
        `${l.stage} is disabled because it is not done. That is a wizard, and it `
        + 'blocks going back to change something already done — which is the work.',
      ).toBe(false);
    }
  });

  test('the state is DERIVED — undoing work moves it back', async ({ page, context }) => {
    /*
     * ── THE TEST A STORED COUNTER FAILS ──
     *
     * Doing work moving the bar forward proves nothing: a counter incremented
     * on write does that too. What separates derived state from a stored one
     * is that REMOVING the data moves it back, because there was never a
     * second copy to go stale.
     */
    const org = await seedOrg('stages-derived');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    const paletteStage = page.locator('[data-testid="stage"][data-stage="palette"]');
    await expect(paletteStage).toBeVisible({ timeout: 15_000 });
    expect(
      await paletteStage.getAttribute('data-done'),
      'a fresh project has no palette',
    ).toBe('false');

    // DO the work.
    const failure = await page.evaluate(async () => {
      const list = await (await fetch('/costumeai/api/drafts')).json() as { scripts: { id: string }[] };
      const id = list.scripts[0]?.id;
      if (id === undefined) return 'no script';
      const r = await fetch(`/costumeai/api/scripts/${id}/palette`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: 'stages spec',
          colours: [{ word: 'navy', role: 'key', reason: 'seeded by the stages spec' }],
        }),
      });
      return r.ok ? null : `palette PUT ${r.status}`;
    });
    expect(failure, 'the palette fixture did not write').toBeNull();

    await page.reload();
    await expect
      .poll(async () => paletteStage.getAttribute('data-done'), { timeout: 15_000 })
      .toBe('true');

    // UNDO it, in the database, behind the app's back.
    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      await sql`
        delete from palette_colours pc
        using palettes p
        where pc.palette_id = p.id and p.project_id = ${org.projectId}::uuid`;
    } finally {
      await sql.end({ timeout: 5 });
    }

    await page.reload();
    await expect
      .poll(async () => paletteStage.getAttribute('data-done'), { timeout: 15_000 })
      // BACK TO FALSE, with nothing having told the app the palette was gone.
      .toBe('false');
  });

  test('marks a suggestion, and does not present it as a requirement', async ({
    page, context,
  }) => {
    const org = await seedOrg('stages-suggested');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);
    await expect(page.getByTestId('stage-bar')).toBeVisible({ timeout: 15_000 });

    // AT MOST ONE. Two "next"s is not a suggestion, it is a menu pretending.
    const suggested = await page.locator('[data-testid="stage"][data-suggested="true"]').count();
    expect(suggested, 'more than one stage claims to be next').toBeLessThanOrEqual(1);

    if (suggested === 1) {
      await expect(page.getByTestId('stage-suggested')).toContainText(/suggested/i);
    }
  });

  test('says plainly that nothing locks', async ({ page, context }) => {
    /*
     * A row of dots reads as a progress bar; a progress bar implies a finish
     * and usually a gate. Neither exists, so the interface says so rather than
     * leaving a user to discover it.
     */
    const org = await seedOrg('stages-no-lock');
    await useSession(context, org);
    await setRates(org.orgId, org.projectId, org.userId);
    await workspace(page);

    const note = page.getByTestId('stages-note');
    await expect(note).toBeVisible({ timeout: 15_000 });
    await expect(note).toContainText(/nothing here locks/i);

    // AND THE WORD IS NOT USED. `finalizing` implies a lock that does not exist.
    await expect(
      page.getByTestId('stage-bar').getByText(/finali[sz]/i),
      'nothing in this product locks, so nothing may say it is being finalised',
    ).toHaveCount(0);
  });
});
