/**
 * SIR'S 7 DECEMBER LEADS (/leads, 0185): his four columns, a lead added, moved by its buttons and by dragging, a
 * lead with no value counted as such, and Won this month — every figure the API's, compared here with the rows read
 * from the database by the lead's id.
 */
import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

const column = (page: Page, stage: string) => page.locator(`[data-testid="leads-col"][data-stage="${stage}"]`);
const card = (page: Page, id: string) => page.locator(`[data-testid="lead-card"][data-lead="${id}"]`);
const row = async (id: string) => (await withOwner((sql) => sql<{ stage: string; value_minor: string | null; currency: string | null; title: string }[]>`
  select stage, value_minor::text, currency, title from pipeline_leads where id = ${id}::uuid`))[0];

test('Leads: add a lead, move it by its buttons and by dragging, and see what is won', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('leads-board');
  await useSession(context, org);
  await page.goto('/leads');
  await pageReady(page);
  await expect(page.getByTestId('leads-page')).toHaveAttribute('data-hydrated', 'true');
  await expect(page.getByTestId('leads-col')).toHaveCount(4);
  await expect(page.getByTestId('leads-empty')).toBeVisible();
  // Nothing invented: an empty board shows no money.
  await expect(page.getByTestId('leads-won-total')).toHaveText('Nothing won yet');
  await expect(page.getByTestId('leads-won-month')).toHaveAttribute('data-count', '0');

  // A new lead, typed key by key, with a value.
  await page.getByTestId('leads-new').click();
  const form = page.getByTestId('lead-form');
  await form.getByTestId('lead-form-title').pressSequentially('Feature film · period costumes', { delay: 5 });
  await expect(form.getByTestId('lead-form-title')).toHaveValue('Feature film · period costumes');
  await form.getByTestId('lead-form-client').pressSequentially('Northlight Films', { delay: 5 });
  await form.getByTestId('lead-form-value').pressSequentially('4,50,000', { delay: 5 });
  await form.getByTestId('lead-form-contact').pressSequentially('Asha Rao', { delay: 5 });
  await form.getByTestId('lead-form-save').click();
  await expect(form).toHaveCount(0);
  const film = column(page, 'new').getByTestId('lead-card');
  await expect(film).toHaveCount(1);
  const filmId = (await film.getAttribute('data-lead')) ?? '';
  expect(filmId).toMatch(/^[0-9a-f-]{36}$/);
  expect(await row(filmId)).toMatchObject({ stage: 'new', value_minor: '45000000', currency: 'INR', title: 'Feature film · period costumes' });
  await expect(card(page, filmId).getByTestId('lead-value')).toHaveText('₹4,50,000');

  // A lead nobody has priced is counted, never added as zero.
  await page.getByTestId('leads-new').click();
  await form.getByTestId('lead-form-title').pressSequentially('Web series', { delay: 5 });
  await form.getByTestId('lead-form-client').pressSequentially('Monsoon Originals', { delay: 5 });
  await form.getByTestId('lead-form-save').click();
  await expect(column(page, 'new').getByTestId('lead-card')).toHaveCount(2);
  const seriesId = (await column(page, 'new').locator('[data-testid="lead-card"]').filter({ hasText: 'Monsoon Originals' }).getAttribute('data-lead')) ?? '';
  expect(await row(seriesId)).toMatchObject({ stage: 'new', value_minor: null, currency: null });
  await expect(card(page, seriesId).getByTestId('lead-value')).toHaveText('No value yet');
  await expect(column(page, 'new').getByTestId('leads-col-count')).toHaveText('2');
  await expect(column(page, 'new').getByTestId('leads-col-total')).toHaveText('₹4,50,000');
  await expect(column(page, 'new').getByTestId('leads-col-unvalued')).toHaveText('+ 1 with no value yet');

  // A value that is not an amount is refused on the form, with nothing sent.
  await page.getByTestId('leads-new').click();
  await form.getByTestId('lead-form-title').pressSequentially('Ad film', { delay: 5 });
  await form.getByTestId('lead-form-client').pressSequentially('Kesar Foods', { delay: 5 });
  await form.getByTestId('lead-form-value').pressSequentially('about 2 lakh', { delay: 5 });
  await form.getByTestId('lead-form-save').click();
  await expect(form.getByTestId('lead-form-problem')).toContainText('Write the value in rupees');
  await form.getByRole('button', { name: 'Cancel' }).click();
  expect((await withOwner((sql) => sql<{ n: number }[]>`select count(*)::int as n from pipeline_leads where org_id = ${org.orgId}::uuid`))[0]?.n).toBe(2);

  // Moved by its button, which a keyboard reaches: by the lead's id, into Contacted.
  await card(page, filmId).getByTestId('lead-next').focus();
  await page.keyboard.press('Enter');
  await expect(column(page, 'contacted').locator(`[data-lead="${filmId}"]`)).toHaveCount(1);
  await expect.poll(async () => (await row(filmId))?.stage).toBe('contacted');

  // Moved by dragging it onto Won.
  await card(page, filmId).dragTo(column(page, 'won'));
  await expect(column(page, 'won').locator(`[data-lead="${filmId}"]`)).toHaveCount(1);
  await expect.poll(async () => (await row(filmId))?.stage).toBe('won');
  await expect(page.getByTestId('leads-won-month')).toHaveAttribute('data-count', '1');
  await expect(page.getByTestId('leads-won-total')).toHaveText('₹4,50,000');
  await expect(column(page, 'won').getByTestId('leads-col-total')).toHaveText('₹4,50,000');

  // A lead that went nowhere is lost, kept under the board, and can be reopened.
  await card(page, seriesId).getByTestId('lead-lost').click();
  await expect(page.getByTestId('leads-lost-count')).toHaveText('1');
  await expect.poll(async () => (await row(seriesId))?.stage).toBe('lost');
  await expect(column(page, 'new').getByTestId('lead-card')).toHaveCount(0);

  // What the page shows is what was stored: a reload reads the same board.
  await page.reload();
  await pageReady(page);
  await expect(page.getByTestId('leads-page')).toHaveAttribute('data-hydrated', 'true');
  await expect(column(page, 'won').locator(`[data-lead="${filmId}"]`)).toHaveCount(1);
  await expect(page.getByTestId('leads-won-total')).toHaveText('₹4,50,000');
  await page.getByTestId('leads-lost').locator('summary').click();
  await card(page, seriesId).getByTestId('lead-reopen').click();
  await expect(column(page, 'new').locator(`[data-lead="${seriesId}"]`)).toHaveCount(1);
  await expect.poll(async () => (await row(seriesId))?.stage).toBe('new');

  // The shared board of Freelance gigs is one click away.
  await expect(page.getByTestId('leads-shared-board')).toHaveAttribute('href', '/gigs?tab=leads');
});

test('Leads at phone width: one column after another, nothing scrolls sideways', async ({ page, context }) => {
  const org = await seedOrg('leads-phone');
  await useSession(context, org);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/leads');
  await pageReady(page);
  await expect(page.getByTestId('leads-page')).toHaveAttribute('data-hydrated', 'true');
  await expect(page.getByTestId('leads-col')).toHaveCount(4);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wide).toBeLessThanOrEqual(1);
});
