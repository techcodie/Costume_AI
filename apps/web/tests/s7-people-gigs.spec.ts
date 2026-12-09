/**
 * SIR'S 7 DECEMBER FREELANCE GIGS (components/people/GigsStudio.tsx, 0177).
 *
 * What is asserted, against the database:
 *   - "Post a requirement" keeps the role, crew, engagement, pay, duration,
 *     city and a WhatsApp number written plainly with its country code; a
 *     number without one is refused by the API's own sentence;
 *   - another studio sees the card by its id, with "Apply on WhatsApp"
 *     linked to that number, saves it (a row of its own), and sends an
 *     application to the poster's dashboard;
 *   - the poster's My gigs counts that application, and "Close job" closes
 *     the requirement;
 *   - a requirement with no WhatsApp number says so instead of offering one.
 *
 * Text is typed key by key; rows are found by their ids.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

test('a requirement is posted with its WhatsApp number; another studio saves it and applies; the poster sees one applicant and closes it', async ({ page, context, browser }) => {
  const poster = await seedOrg('s7-gigs-poster');
  await useSession(context, poster);
  await page.goto('/gigs');
  await pageReady(page);
  await expect(page.locator('[data-testid="s7-gigs"][data-hydrated="true"]')).toBeVisible();

  await page.getByTestId('s7-gigs-post').click();
  const form = page.getByTestId('s7-gig-post');
  await form.getByTestId('s7-post-title').pressSequentially('Dressers for a 3-day fashion shoot');
  await form.getByTestId('s7-post-role').selectOption('Dresser');
  await form.getByTestId('s7-post-crew').fill('');
  await form.getByTestId('s7-post-crew').pressSequentially('6');
  await form.getByTestId('s7-post-engagement').selectOption('Per day');
  await form.getByTestId('s7-post-pay').pressSequentially('₹1,800 / day');
  await form.getByTestId('s7-post-duration').pressSequentially('3 days');
  await form.getByTestId('s7-post-city').selectOption('Delhi NCR');
  await form.getByTestId('s7-post-start').pressSequentially('Next week');
  // A number without its country code is refused, by the API's own sentence.
  await form.getByTestId('s7-post-whatsapp').pressSequentially('98765 43210');
  await form.getByTestId('s7-gig-post-ok').click();
  await expect(page.getByTestId('toast')).toContainText('Write the WhatsApp number with its country code');
  await form.getByTestId('s7-post-whatsapp').fill('');
  await form.getByTestId('s7-post-whatsapp').pressSequentially('+91 98765 43210');
  await form.getByTestId('s7-gig-post-ok').click();
  await expect(form).toHaveCount(0);

  const [row] = await withOwner((sql) => sql<{ id: string; role: string; crew: number; engagement: string; whatsapp: string; place: string; status: string }[]>`
    select p.id, p.role, p.crew, p.engagement, p.whatsapp, p.place, p.status from public_leads p join leads l on l.id = p.lead_id
    where l.org_id = ${poster.orgId}::uuid`);
  expect(row).toMatchObject({ role: 'Dresser', crew: 6, engagement: 'Per day', whatsapp: '+919876543210', place: 'Delhi NCR', status: 'open' });
  const publicId = row?.id ?? '';
  await expect(page.locator(`[data-testid="s7-gig"][data-gig="${publicId}"]`)).toContainText('Dressers for a 3-day fashion shoot');

  const theirs = await browser.newContext();
  try {
    const applicant = await seedOrg('s7-gigs-applicant');
    await useSession(theirs, applicant);
    const bp = await theirs.newPage();
    await bp.goto('/gigs');
    await expect(bp.locator('[data-testid="s7-gigs"][data-hydrated="true"]')).toBeVisible();
    const card = bp.locator(`[data-testid="s7-gig"][data-gig="${publicId}"]`);
    await expect(card.getByTestId('s7-gig-wa')).toBeEnabled();
    await expect(card.getByTestId('s7-gig-wa')).toHaveText(/Apply on WhatsApp/);

    await card.getByTestId('s7-gig-save').click();
    await expect.poll(() => withOwner(async (sql) => (await sql<{ n: number }[]>`
      select count(*)::int as n from gig_saves where user_id = ${applicant.userId}::uuid and public_lead_id = ${publicId}::uuid`)[0]?.n)).toBe(1);
    await expect(card.getByTestId('s7-gig-save')).toHaveAttribute('aria-pressed', 'true');

    await card.getByTestId('s7-gig-dash').click();
    const act = bp.getByTestId('s7-gig-act');
    await act.getByTestId('s7-act-message').fill('');
    await act.getByTestId('s7-act-message').pressSequentially('I have dressed forty shoots.');
    await act.getByTestId('s7-gig-act-ok').click();
    await expect.poll(() => withOwner(async (sql) => (await sql<{ n: number }[]>`
      select count(*)::int as n from lead_applications where public_lead_id = ${publicId}::uuid and applicant_user_id = ${applicant.userId}::uuid`)[0]?.n)).toBe(1);
    await expect(card.getByTestId('s7-gig-applied')).toHaveText('Applied · New');
  } finally {
    await theirs.close();
  }

  await page.goto('/gigs?tab=mine');
  await expect(page.locator('[data-testid="s7-gigs"][data-tab="mine"][data-hydrated="true"]')).toBeVisible();
  const [lead] = await withOwner((sql) => sql<{ id: string }[]>`select id from leads where org_id = ${poster.orgId}::uuid`);
  const mine = page.locator(`[data-testid="s7-mygig"][data-lead="${lead?.id ?? ''}"]`);
  await expect(mine.getByTestId('s7-mygig-applicants')).toHaveText(/1 applicant$/);
  await mine.getByTestId('s7-mygig-close').click();
  await expect.poll(() => withOwner(async (sql) => (await sql<{ status: string }[]>`select status from public_leads where id = ${publicId}::uuid`)[0]?.status)).toBe('filled');
  await expect(mine).toHaveAttribute('data-status', 'filled');
});

test('a requirement with no WhatsApp number says so, and offers the dashboard', async ({ page, context }) => {
  const poster = await seedOrg('s7-gigs-nowa');
  const viewer = await seedOrg('s7-gigs-nowa-viewer');
  const publicId = await withOwner(async (sql) => {
    const [l] = await sql<{ id: string }[]>`insert into leads (org_id, title, category, role, created_by)
      values (${poster.orgId}, 'Pattern cutter for a 12-look collection', 'Pattern makers', 'Cutter and pattern maker', ${poster.userId}::uuid) returning id`;
    const [p] = await sql<{ id: string }[]>`insert into public_leads (lead_id, poster_org_id, poster_name, title, category, status, role)
      values (${l?.id ?? ''}::uuid, ${poster.orgId}, 's7-gigs-nowa', 'Pattern cutter for a 12-look collection', 'Pattern makers', 'open', 'Cutter and pattern maker') returning id`;
    return p?.id ?? '';
  });
  await useSession(context, viewer);
  await page.goto('/gigs');
  await pageReady(page);
  const card = page.locator(`[data-testid="s7-gig"][data-gig="${publicId}"]`);
  await expect(card.getByTestId('s7-gig-wa')).toBeDisabled();
  await expect(card.getByTestId('s7-gig-wa')).toHaveText(/No WhatsApp given/);
  await expect(card.getByTestId('s7-gig-dash')).toBeEnabled();
  await page.locator('[data-testid="s7-gigs-role"][data-role="Dresser"]').click();
  await expect(card).toHaveCount(0);
  await page.locator('[data-testid="s7-gigs-role"][data-role="Cutter and pattern maker"]').click();
  await expect(card).toBeVisible();
});

/* His card holds its tags on one line and cut the rest, so a third tag beside the duration read "Quick cha" on a 1366px
   laptop (the UI sweep, 9 December 2026). Every tag is whole: none cut by its row, none under the duration. */
test('on a laptop a requirement card shows every tag whole, beside its duration', async ({ page, context }) => {
  const org = await seedOrg('s7-gigs-tags');
  await useSession(context, org);
  await page.setViewportSize({ width: 1349, height: 800 });
  await page.goto('/gigs');
  await pageReady(page);
  await expect(page.locator('[data-testid="s7-gigs"][data-hydrated="true"]')).toBeVisible();
  await page.getByTestId('s7-gigs-post').click();
  const form = page.getByTestId('s7-gig-post');
  await form.getByTestId('s7-post-title').pressSequentially('Dressers for a winter exterior unit');
  await form.getByTestId('s7-post-crew').fill('');
  await form.getByTestId('s7-post-crew').pressSequentially('6');
  await form.getByTestId('s7-post-duration').pressSequentially('8 weeks');
  await form.getByTestId('s7-post-skills').pressSequentially('Quick changes and continuity, Ageing');
  await form.getByTestId('s7-post-whatsapp').pressSequentially('+91 98765 43210');
  await form.getByTestId('s7-gig-post-ok').click();
  await expect(form).toHaveCount(0);
  const [row] = await withOwner((sql) => sql<{ id: string }[]>`
    select p.id from public_leads p join leads l on l.id = p.lead_id where l.org_id = ${org.orgId}::uuid`);
  const card = page.locator(`[data-testid="s7-gig"][data-gig="${row?.id ?? ''}"]`);
  const tags = card.locator('.sv-tc-tg .sv-gg-sk span');
  await expect(tags).toHaveCount(3);
  await expect(tags.last()).toHaveText('Quick changes and continuity');
  await expect.poll(() => card.locator('.sv-tc-tg').evaluate((tg) => {
    const row = tg.querySelector('.sv-gg-sk');
    const du = tg.querySelector('.sv-tc-du');
    if (row === null || du === null) return ['no tags or no duration'];
    const shown = row.getBoundingClientRect();
    const d = du.getBoundingClientRect();
    return Array.from(row.querySelectorAll('span')).flatMap((s) => {
      const r = s.getBoundingClientRect();
      const out: string[] = [];
      if (getComputedStyle(row).overflowX !== 'visible' && r.right > shown.right + 0.5) out.push(`${s.textContent ?? ''} cut by its row`);
      if (r.right > d.left + 0.5 && d.right > r.left + 0.5 && r.bottom > d.top + 0.5 && d.bottom > r.top + 0.5) out.push(`${s.textContent ?? ''} under the duration`);
      return out;
    });
  })).toEqual([]);
});
