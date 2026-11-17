/**
 * preview36 PHASE 6: FREELANCE GIGS.
 *
 * What is asserted: the board says it is not shared and nobody can apply; a
 * gig is posted with what its poster wrote (and nothing made up), filtered by
 * category and found by a word in its brief; its page names what is needed,
 * the deliverables, the reference picture, who to contact, and similar gigs
 * by id; all of it is kept across a reload; and a gig can be removed.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { png } from './moodboard-helpers';

test('a gig is posted, found, opened and removed, and the board says it is not shared', async ({ page, context }) => {
  const org = await seedOrg('gigs');
  await useSession(context, org);
  await page.goto('/designer');
  await page.getByTestId('workspace-gigs').click();
  await expect(page).toHaveURL(/\/gigs$/);
  await expect(page.getByTestId('gigs-not-shared')).toContainText('nobody can apply');
  await expect(page.getByTestId('gigs-empty')).toBeVisible();

  await page.getByTestId('gigs-post').click();
  // Nothing made up: the contact starts as the person posting.
  await expect(page.getByTestId('gig-form-contactEmail')).toHaveValue(`gigs-${org.orgId}@e2e.test`);
  await page.getByTestId('gig-form-title').pressSequentially('Bridal pattern grading');
  await page.getByTestId('gig-form-category').selectOption('Pattern makers');
  await page.getByTestId('gig-form-budget').pressSequentially('₹1,10,000');
  await page.getByTestId('gig-form-place').pressSequentially('Mumbai');
  await page.getByTestId('gig-form-brief').pressSequentially('Grade six silhouettes across sizes.');
  await page.getByTestId('gig-form-needs').pressSequentially('Digital markers');
  await page.getByTestId('gig-form-needs').press('Enter');
  await page.getByTestId('gig-form-needs').pressSequentially('Two rounds of fitting notes');
  await page.getByTestId('gig-form-deliverables').pressSequentially('Graded patterns');
  await page.getByTestId('gig-form-ref').setInputFiles({ name: 'silhouette.png', mimeType: 'image/png', buffer: png(6, 8, [90, 60, 40]) });
  await expect(page.getByTestId('gig-form-refs')).toContainText('silhouette.png');
  await page.getByTestId('gig-form-save').click();
  await expect(page.getByTestId('gig')).toHaveCount(1);
  const id = await page.getByTestId('gig').getAttribute('data-gig') ?? '';
  expect(id).toMatch(/.+/);

  // A second, in the same craft, to be the first one's similar gig.
  await page.getByTestId('gigs-post').click();
  await page.getByTestId('gig-form-title').pressSequentially('Period sleeve patterns');
  await page.getByTestId('gig-form-category').selectOption('Pattern makers');
  await page.getByTestId('gig-form-save').click();
  await expect(page.getByTestId('gig')).toHaveCount(2);
  const other = await page.locator(`[data-testid="gig"]:not([data-gig="${id}"])`).getAttribute('data-gig') ?? '';
  expect(other).toMatch(/.+/);

  await expect(page.locator('[data-testid="gigs-category"][data-category="Pattern makers"]')).toContainText('2');
  await page.getByTestId('gigs-search').pressSequentially('silhouettes');
  await expect(page.getByTestId('gig')).toHaveCount(1);
  await expect(page.locator(`[data-testid="gig"][data-gig="${id}"]`)).toBeVisible();

  await page.reload();
  await page.locator(`[data-testid="gig"][data-gig="${id}"]`).getByTestId('gig-open').click();
  await expect(page).toHaveURL(new RegExp(`/gigs/${id}$`));
  const gig = page.getByTestId('gig-page');
  await expect(gig).toHaveAttribute('data-gig', id);
  await expect(gig.getByTestId('gig-needs').locator('li')).toHaveText(['Digital markers', 'Two rounds of fitting notes']);
  await expect(gig.getByTestId('gig-deliverables')).toContainText('Graded patterns');
  await expect(gig.getByTestId('gig-refs').getByRole('img')).toHaveCount(1);
  await expect(gig.getByTestId('gig-contact').getByRole('link', { name: /^Email / })).toHaveAttribute('href', `mailto:gigs-${org.orgId}@e2e.test`);
  await expect(gig.getByTestId('gig-applications')).toContainText('Nobody can apply yet');
  await expect(gig.locator(`[data-testid="gig-similar"][data-gig="${other}"]`)).toContainText('Period sleeve patterns');

  await gig.getByTestId('gig-page-remove').click();
  await expect(page).toHaveURL(/\/gigs$/);
  await expect(page.getByTestId('gig')).toHaveCount(1);
  await expect(page.locator(`[data-testid="gig"][data-gig="${other}"]`)).toBeVisible();
});
