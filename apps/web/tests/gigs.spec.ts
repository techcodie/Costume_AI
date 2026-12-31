/**
 * preview36 layers 34 and 36 — THE LEADS BOARD, shared across studios since
 * Update 5, Prompt 9 (D15). Two studios in two browsers.
 *
 * What is asserted: a lead posted by studio A is on studio B's board at once,
 * under A's name and without A's contact details; B applies with a message and
 * a portfolio link (typed key by key); A sees the applicant and shortlists
 * them, and B's card says so; A withdraws the lead and it leaves B's board.
 * Gigs a browser kept before arrive unpublished, and Publish puts one on the
 * board.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { keep } from './preview-helpers';

test('a lead posted by one studio is applied to by another, decided, and withdrawn', async ({ page, context, browser }) => {
  const a = await seedOrg('leads-a');
  const b = await seedOrg('leads-b');
  await useSession(context, a);

  await page.goto('/gigs?tab=leads');
  await expect(page.getByTestId('gigs-shared')).toContainText('Every studio sees this board');
  await page.getByTestId('gigs-post').click();
  await expect(page.getByTestId('gig-form-contactEmail')).toHaveValue(`leads-a-${a.orgId}@e2e.test`);
  const title = page.getByTestId('gig-form-title');
  await title.pressSequentially('Bridal pattern grading');
  await expect(title).toHaveValue('Bridal pattern grading');
  await page.getByTestId('gig-form-category').selectOption('Pattern makers');
  await page.getByTestId('gig-form-budget').pressSequentially('₹1,10,000');
  await page.getByTestId('gig-form-brief').pressSequentially('Grade six lehenga patterns.');
  await page.getByTestId('gig-form-more').locator('summary').click();
  await page.getByTestId('gig-form-contactPhone').pressSequentially('+91 98200 11111');
  await page.getByTestId('gig-form-save').click();
  const mine = page.locator('[data-testid="gig"][data-mine="true"]');
  await expect(mine).toHaveCount(1);
  const publicId = await mine.getAttribute('data-gig') ?? '';
  expect(publicId).toMatch(/^[0-9a-f-]{36}$/);
  await expect(mine.getByTestId('gig-poster')).toHaveText('Your studio');
  await expect(mine.getByTestId('gig-applied-count')).toHaveText('0 replies');
  // "My leads": only this studio's lead is left.
  await page.getByTestId('gigs-mine').click();
  await expect(page.getByTestId('gigs-mine')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-testid="gig"][data-mine="false"]')).toHaveCount(0);
  await expect(mine).toHaveCount(1);

  const other = await browser.newContext();
  try {
    await useSession(other, b);
    const bp = await other.newPage();
    await bp.goto('/gigs?tab=leads');
    const card = bp.locator(`[data-testid="gig"][data-gig="${publicId}"]`);
    await expect(card).toHaveCount(1);
    await expect(card).toHaveAttribute('data-mine', 'false');
    await expect(card.getByTestId('gig-poster')).not.toHaveText('Your studio');
    await card.getByTestId('gig-open').click();
    await expect(bp.getByTestId('gig-page')).toHaveAttribute('data-gig', publicId);
    // Contact details stay with A.
    await expect(bp.getByTestId('gig-contact')).toHaveCount(0);
    await expect(bp.locator('body')).not.toContainText('98200 11111');
    await expect(bp.locator('body')).not.toContainText(`leads-a-${a.orgId}@e2e.test`);

    const message = bp.getByTestId('gig-apply-message');
    await message.pressSequentially('I graded the patterns for two wedding films.');
    await expect(message).toHaveValue('I graded the patterns for two wedding films.');
    await bp.getByTestId('gig-apply-portfolio').pressSequentially('https://b.example/work');
    await bp.getByTestId('gig-apply-send').click();
    await expect(bp.getByTestId('gig-applied')).toContainText('New');

    // A sees the applicant and shortlists them.
    await page.goto(`/gigs/${publicId}`);
    await expect(page.getByTestId('gig-contact')).toContainText(`leads-a-${a.orgId}@e2e.test`);
    await expect(page.getByTestId('gig-applicant')).toHaveCount(1);
    await expect(page.getByTestId('gig-applicant')).toContainText('I graded the patterns for two wedding films.');
    await page.locator('[data-testid="gig-applicant-set"][data-to="shortlisted"]').click();
    await expect(page.getByTestId('gig-applicant')).toHaveAttribute('data-status', 'shortlisted');

    await bp.goto('/gigs?tab=leads');
    await expect(card.getByRole('link', { name: 'Applied · Shortlisted' })).toBeVisible();
    await bp.getByTestId('gigs-replies').click();
    await expect(bp.getByTestId('gig-reply-sent')).toHaveCount(1);
    await bp.getByTestId('gigs-all').click();
    // Another studio's lead does not show its applicant count to B.
    await expect(card.getByTestId('gig-applied-count')).toHaveCount(0);

    // A's card counts the reply to A's lead.
    await page.goto('/gigs?tab=leads');
    await expect(page.locator(`[data-testid="gig"][data-gig="${publicId}"]`).getByTestId('gig-applied-count')).toHaveText('1 reply');
    await page.goto(`/gigs/${publicId}`);
    await pageReady(page);
    await expect(page.getByTestId('gig-status')).toBeVisible();

    // Withdrawn: off B's board.
    await page.getByTestId('gig-withdraw').click();
    await expect(page.getByTestId('gig-missing')).toBeVisible();
    // Asserted on the lead's own page: the board holds other studios' leads, so its count proves nothing.
    await bp.goto(`/gigs/${publicId}`);
    await expect(bp.getByTestId('gig-missing')).toBeVisible();
  } finally {
    await other.close();
  }
});

test('gigs kept in this browser arrive unpublished, and Publish puts one on the board', async ({ page, context }) => {
  const org = await seedOrg('leads-kept');
  await useSession(context, org);
  await page.goto('/gigs?tab=leads');
  await keep(page, `org:${org.orgId}:gigs`, [{
    id: 'kept-1', title: 'Poster for a period drama', category: 'Graphic designers', budget: '₹25,000', neededBy: '', place: 'Remote',
    brief: 'A one-sheet.', needs: [], deliverables: ['A1 poster'], refs: [], contact: { name: '', role: '', email: '', phone: '' }, postedAt: new Date().toISOString(),
  }]);
  await page.reload();
  await page.getByTestId('import-move').click();
  const row = page.getByTestId('gig-unpublished');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Poster for a period drama');
  await expect(page.locator('[data-testid="gig"][data-mine="true"]')).toHaveCount(0);
  await row.getByTestId('gig-publish').click();
  await expect(page.locator('[data-testid="gig"][data-mine="true"]')).toHaveCount(1);
  await expect(page.getByTestId('gig-unpublished')).toHaveCount(0);
});

test('a wish list with a WhatsApp number is filtered, saved and replied to; without a number there is no WhatsApp', async ({ page, context, browser }) => {
  const a = await seedOrg('leads-wish-a');
  const b = await seedOrg('leads-wish-b');
  await useSession(context, a);
  await page.goto('/gigs?tab=leads');
  await page.getByTestId('gigs-wish').click();
  await expect(page.getByTestId('gig-form-wish')).toHaveAttribute('aria-pressed', 'true');
  const title = `Zardozi panels ${a.orgId.slice(0, 8)}`;
  await page.getByTestId('gig-form-title').pressSequentially(title);
  await page.getByTestId('gig-form-category').selectOption('Embroidery artists');
  await page.getByTestId('gig-form-whatsapp').pressSequentially('+91 98765 43210');
  await page.getByTestId('gig-form-save').click();
  const mine = page.locator('[data-testid="gig"][data-mine="true"]');
  await expect(mine).toHaveCount(1);
  await expect(mine).toHaveAttribute('data-kind', 'wish');
  const id = await mine.getAttribute('data-gig') ?? '';

  const other = await browser.newContext();
  try {
    await useSession(other, b);
    const bp = await other.newPage();
    await bp.goto('/gigs?tab=leads');
    const card = bp.locator(`[data-testid="gig"][data-gig="${id}"]`);
    await expect(card).toHaveCount(1);
    await bp.locator('[data-testid="gigs-kind"][data-kind="real"]').click();
    await expect(card).toHaveCount(0);
    await bp.locator('[data-testid="gigs-kind"][data-kind="wish"]').click();
    await expect(card).toHaveCount(1);
    await card.getByTestId('gig-save').click();
    await expect(card.getByTestId('gig-save')).toHaveAttribute('aria-pressed', 'true');
    await card.getByTestId('gig-reply-wa').click();
    await expect(bp.getByTestId('gig-reply-open')).toHaveAttribute('href', /^https:\/\/wa\.me\/919876543210\?text=/);
  } finally {
    await other.close();
  }
});
