/**
 * Shoot time on the summary, end to end.
 *
 * What is asserted is the four refusals, not the multiplication — the
 * arithmetic has unit tests and the arithmetic is not the risky part. The risky
 * part is a page that fills a gap with a plausible number.
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { at, expectBreakdown, fixturePath, seedOrg, useSession, OWNER_URL } from './fixtures';

/** Set the pace directly, so the test is about the PAGE and not about a form. */
async function setPace(orgId: string, projectId: string, userId: string, pages: number | null) {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into rate_cards (
        org_id, project_id, version, currency,
        costume_principal, costume_supporting, costume_incidental,
        principal_count, buffer_bps, shoot_eighths_per_day, created_by
      )
      select ${orgId}::uuid, ${projectId}::uuid, coalesce(max(version), 0) + 1, 'INR',
             600000, 250000, 80000, 3, 1500,
             ${pages === null ? null : Math.round(pages * 8)}, ${userId}::uuid
      from rate_cards where project_id = ${projectId}::uuid`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

test.describe('shoot time', () => {
  test('with NO pace set, says CANNOT ESTIMATE and shows no number', async ({ page, context }) => {
    const org = await seedOrg('shoot-none');
    await useSession(context, org);

    await page.goto(at('/scene'));
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    await page.goto(at('/summary'));
    const shoot = page.getByTestId('summary-shoot');
    await expect(shoot).toBeVisible();
    await expect(page.getByTestId('shoot-cannot-estimate')).toBeVisible();
    await expect(page.getByTestId('shoot-cannot-estimate')).toContainText(/CANNOT ESTIMATE/);
    // The reason names the remedy, and says nothing is assumed.
    await expect(page.getByTestId('shoot-cannot-estimate')).toContainText(/pages per day/i);
    // No total anywhere. A zero-day schedule is worse than none.
    await expect(page.getByTestId('shoot-total')).toHaveCount(0);
  });

  test('with a pace, reports days and leaves the shooting location unset', async ({ page, context }) => {
    const org = await seedOrg('shoot-paced');
    await useSession(context, org);
    await setPace(org.orgId, org.projectId, org.userId, 4);

    await page.goto(at('/scene'));
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    await page.goto(at('/summary'));
    await expect(page.getByTestId('shoot-cannot-estimate')).toHaveCount(0);
    const total = page.getByTestId('shoot-total');
    await expect(total).toBeVisible();
    // The pace is echoed in the unit somebody entered it in.
    await expect(total).toContainText('4 pages a day');
    await expect(total).toContainText(/[0-9]+(\.[0-9]+)? days/);

    // THE LOCATION COLUMN IS A PLACE FOR AN ANSWER, NOT AN ANSWER. A slugline
    // names a set; where it is shot is a production decision absent from the
    // script, and this page must not invent one.
    const places = page.getByTestId('shoot-place');
    expect(await places.count()).toBeGreaterThan(0);
    const locations = page.getByTestId('shoot-location');
    for (let i = 0; i < await locations.count(); i += 1) {
      await expect(locations.nth(i)).toHaveText('not set');
    }
    await expect(page.getByTestId('summary-shoot'))
      .toContainText(/shooting location is a production decision/i);
  });

  test('a scene tagged Music is counted SEPARATELY and flagged as too low', async ({ page, context }) => {
    const org = await seedOrg('shoot-song');
    await useSession(context, org);
    await setPace(org.orgId, org.projectId, org.userId, 4);

    await page.goto(at('/scene'));
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    // Tag through the real API, the way the tagging UI does.
    const tagged = await page.evaluate(async () => {
      const drafts = await fetch('/costumeai/api/drafts').then((r) => r.json()) as
        { scripts: { id: string }[] };
      const scriptId = drafts.scripts[0]?.id ?? '';
      const scenes = await fetch(`/costumeai/api/scripts/${scriptId}/scenes?limit=500`)
        .then((r) => r.json()) as { scenes: { id: string; slug: string }[] };
      const first = scenes.scenes[0];
      if (first === undefined) return 0;
      const response = await fetch(`/costumeai/api/scripts/${scriptId}/operations`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          kind: 'tag', category: 'music', text: first.slug, sceneId: first.id,
        }),
      });
      return response.status;
    });
    expect(tagged).toBe(201);

    await page.goto(at('/summary'));
    const flagged = page.getByTestId('shoot-flagged');
    await expect(flagged).toBeVisible();
    // The DIRECTION of the error, not merely "unreliable". A scheduler needs to
    // know which way to move.
    await expect(flagged).toContainText(/TOO LOW/i);
    await expect(flagged).toContainText(/1 scenes? tagged as musical numbers/i);
    await expect(flagged).toContainText(/counted\s+separately/i);
  });
});
