/**
 * ONE REQUEST, PRINTED AS A JOB CARD — and the request page's quick replies
 * and poster — on both sides of the Tailor Network.
 *
 * The card prints what is known (subject, production, due date, quantity,
 * budget, the brief, the status on the day it is printed) and leaves the floor's
 * work blank for a pen: seven stages, none ticked. Its reference is the
 * request's own id, so the production's card and the workshop's card for the
 * same request carry the same reference. A workshop cannot print another
 * workshop's request, and nobody prints one signed out.
 *
 * Quick replies only ever fill the reply box; the message is the box's text,
 * typed on with more than one character, and sent by the Send button.
 */
import { expect, test } from '@playwright/test';

import { insertRequest, localDay, setupDesk, withSql, workshopIn } from './desk-session';

const refOf = (id: string): string => `JOB-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;

test('the production prints a request as a job card: what is known, and the floor left blank', async ({ context, page }) => {
  const w = await workshopIn(context, 'job-member');
  const id = await insertRequest(w, {
    subject: 'Greatcoat — full make', status: 'new', dueOn: localDay(9), quantity: 2, budgetMinor: 2_400_000,
    note: 'Charcoal wool, double-breasted; the second one ages for the battle scenes.',
  });
  await page.goto(`/tailor-requests/${id}`);
  await expect(page.getByTestId('request-view')).toHaveAttribute('data-request', id);
  // No picture among its items: the production's monogram stands in, never an empty box.
  await expect(page.getByTestId('request-poster')).toHaveAttribute('data-poster', 'monogram');
  await expect(page.getByTestId('request-poster').getByTestId('monogram')).toHaveCount(1);

  await page.getByTestId('request-print').click();
  await expect(page).toHaveURL(new RegExp(`/tailor-requests/${id}/print$`));
  const card = page.getByTestId('job-card');
  await expect(card.getByTestId('job-card-subject')).toHaveText('Greatcoat — full make');
  await expect(card.getByTestId('job-card-ref')).toHaveText(refOf(id));
  await expect(card.getByTestId('job-card-quantity')).toHaveText('×2');
  await expect(card.getByTestId('job-card-budget')).toHaveText('₹24,000');
  await expect(card.getByTestId('job-card-brief')).toHaveText('Charcoal wool, double-breasted; the second one ages for the battle scenes.');
  await expect(card.getByTestId('job-card-due')).toHaveText(/^\d{1,2} \S+ \d{4}$/);
  await expect(card.getByTestId('job-card-status')).toContainText('New when printed');
  // The day it was printed is the reader's day, written once the page has loaded — never blank on the sheet.
  const printed = card.getByTestId('job-card-printed');
  await expect(printed).toHaveAttribute('data-ready', 'true');
  await expect(printed).toHaveText(new RegExp(`^${new Date().getDate()} \\S+ ${new Date().getFullYear()}$`));
  // Seven stages, every one left for a pen.
  await expect(card.locator('[data-testid="job-card-stages"] tbody tr')).toHaveCount(7);
  await expect(card.locator('[data-testid="job-card-stages"] tbody td:nth-child(3)')).toHaveText(['', '', '', '', '', '', '']);
});

test('the workshop prints the same card for the same request — and not another workshop’s', async ({ browser, context }) => {
  const desk = await setupDesk(browser, context, 'job-desk');
  try {
    const id = await insertRequest(desk, { subject: 'Waistcoat — fitting pins', status: 'in_progress', dueOn: null });
    await desk.shop.goto(`/tailor/requests/${id}`);
    await expect(desk.shop.getByTestId('request-view')).toHaveAttribute('data-request', id);
    await desk.shop.getByTestId('request-print').click();
    await expect(desk.shop).toHaveURL(new RegExp(`/tailor/requests/${id}/print$`));
    await expect(desk.shop.getByTestId('job-card-ref')).toHaveText(refOf(id));
    await expect(desk.shop.getByTestId('job-card-due')).toHaveText('No due date');
    await expect(desk.shop.getByTestId('job-card-status')).toContainText('In progress when printed');

    // A request to another workshop of the same production is not on this desk, in print either.
    const otherId = await withSql(async (sql) => {
      const [v] = await sql<{ id: string }[]>`insert into vendors (org_id, name, created_by)
        values (${desk.org.orgId}, 'Another Needle Row', ${desk.org.userId}::uuid) returning id`;
      const [r] = await sql<{ id: string }[]>`insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by)
        values (${desk.org.orgId}, ${desk.org.projectId}, ${v?.id ?? ''}, 'manual', 'Not yours', 'new', ${desk.org.userId}::uuid) returning id`;
      return r?.id ?? '';
    });
    await desk.shop.goto(`/tailor/requests/${otherId}/print`);
    await expect(desk.shop.getByTestId('job-card-missing')).toHaveText('That request is not on your desk.');
    await expect(desk.shop.getByTestId('job-card')).toHaveCount(0);
  } finally {
    await desk.shopContext.close();
  }
});

test('signed out, a job card is refused in words, not printed empty', async ({ context, page }) => {
  const w = await workshopIn(context, 'job-signed-out');
  const id = await insertRequest(w, { subject: 'Cape — hem', status: 'new', dueOn: null });
  await context.clearCookies();
  await page.goto(`/tailor-requests/${id}/print`);
  await expect(page.getByTestId('print-no-session')).toBeVisible();
  await expect(page.getByTestId('job-card')).toHaveCount(0);
});

test('quick replies fill the box — never send — and the message is what the box says', async ({ browser, context, page }) => {
  const desk = await setupDesk(browser, context, 'job-quick');
  try {
    const id = await insertRequest(desk, { subject: 'Evening gown — full make', status: 'new', dueOn: localDay(12) });
    // The production's side.
    await page.goto(`/tailor-requests/${id}`);
    await expect(page.getByTestId('request-message')).toHaveCount(1);
    await page.getByTestId('quick-reply').filter({ hasText: 'Approved — please go ahead.' }).click();
    const box = page.getByTestId('reply-body');
    await expect(box).toHaveValue('Approved — please go ahead.');
    await expect(page.getByTestId('request-message')).toHaveCount(1);
    await box.pressSequentially(' Fitting on Thursday.');
    await expect(box).toHaveValue('Approved — please go ahead. Fitting on Thursday.');
    await page.getByTestId('reply-send').click();
    await expect(page.getByTestId('request-message')).toHaveCount(2);
    await expect(page.locator('[data-testid="request-message"][data-author="member"]').last()).toContainText('Approved — please go ahead. Fitting on Thursday.');

    // The workshop's side has its own sentences; a second tap adds to the first rather than replacing it.
    await desk.shop.goto(`/tailor/requests/${id}`);
    await expect(desk.shop.getByTestId('request-message')).toHaveCount(2);
    await desk.shop.getByTestId('quick-reply').filter({ hasText: 'Ready for the fitting.' }).click();
    await desk.shop.getByTestId('quick-reply').filter({ hasText: 'Ready for pickup.' }).click();
    await expect(desk.shop.getByTestId('reply-body')).toHaveValue('Ready for the fitting. Ready for pickup.');
    await expect(desk.shop.getByTestId('quick-reply').filter({ hasText: 'Approved — please go ahead.' })).toHaveCount(0);
    await desk.shop.getByTestId('reply-send').click();
    await expect(desk.shop.locator('[data-testid="request-message"][data-author="workshop"]')).toHaveCount(1);
    await expect(desk.shop.locator('[data-testid="request-message"][data-author="workshop"]')).toContainText('Ready for the fitting. Ready for pickup.');
  } finally {
    await desk.shopContext.close();
  }
});
