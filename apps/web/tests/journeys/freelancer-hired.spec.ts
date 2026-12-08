/**
 * ══ J.5 A FREELANCER IS HIRED — walked by clicking (Update 5, Prompt 15f; Appendix J) ══
 *
 * Two studios, two browsers: a freelancer who signs up in a fresh browser
 * (their own studio, Prompt 6), and a designer in another studio who posts a
 * lead (a fresh organisation). Each person's first page is the only address
 * typed; after it the walk moves ONLY by clicking — the Menu bar, buttons, the
 * ⌘K palette — so a missing link fails here, at the step that needed it.
 *
 *   1. The freelancer signs up and publishes a profile (Community: add
 *      themselves, then "Publish to every studio").
 *   2. The designer in the other studio posts a lead; it is published at once.
 *   3. The freelancer finds the lead from the palette and applies.
 *   4. The poster shortlists the application, then hires: the application's
 *      own "Hired". The freelancer sees it on the board.
 *
 * ── WHERE THIS STOPS SHORT OF APPENDIX J, AND WHY ──
 *
 * "The freelancer's Needs you shows the hire" is not asserted, because no
 * source of `GET /v1/needs-me` lists it: `hires` counts Community hire
 * requests to a published profile (`hire_requests`), a different act, and
 * nothing reads an applicant's hired application (`lead_applications`, which
 * row-level security already shows to the applicant's studio). Adding that
 * source is an API change, which a journey does not make.
 *
 * Leads are published to every studio, so this suite's board holds other
 * tests' leads too: ours is found by its identity (`data-gig`, the palette's
 * `lead:<id>`), and its title carries this run's own tag so the search that
 * finds it cannot be satisfied by an older one.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession } from '../fixtures';
import { PASSWORD, browserFor } from './people';

/**
 * The freelancer's window is wider than 1600px, where Community and Freelance gigs
 * sit in the Menu bar itself rather than folded into More (Prompt 17.5). In
 * this spec's first run, on 1280px, More did not open on its second use in a
 * page — recorded in the build log, not worked around with retries here.
 */
const WIDE = { width: 1680, height: 900 };
/* The teacher's bar (30 November 2026): open the menu, then its "Open the page" — Community's and Freelance gigs'. */
const fromMenu = async (page: Page, key: 'graphic-designers' | 'gigs'): Promise<void> => {
  await page.getByTestId(key === 'gigs' ? 'menu-gig' : 'menu-com').click();
  await page.getByTestId(`workspace-${key}`).click();
};

test('J.5 a freelancer is hired: a profile published, a lead found from the palette, applied for, shortlisted and hired, by clicking', async ({ page, context, browser }) => {
  test.setTimeout(240_000);
  const tag = randomBytes(3).toString('hex');
  const freelancerEmail = `asha-rao-${tag}@journeys.e2e`;
  const leadTitle = `Velvetine poster ${tag}`;

  const freelancer = await browserFor(browser, null, WIDE);
  try {
    const f = freelancer.page;
    // 1 · The freelancer signs up: the role first, then its form (Prompt 18), each once React holds it.
    await f.goto('/sign-in?tab=signup');
    await expect(f.locator('[data-testid="account-form"][data-state="roles"][data-hydrated="true"]')).toBeVisible({ timeout: 30_000 });
    await f.locator('[data-testid="account-role"][data-role="freelancer"]').click();
    await expect(f.locator('[data-testid="account-form"][data-state="form"][data-hydrated="true"]')).toBeVisible();
    await f.getByTestId('account-name').pressSequentially('Asha Rao');
    await f.getByTestId('account-email').pressSequentially(freelancerEmail);
    await f.getByTestId('account-password').pressSequentially(PASSWORD);
    await expect(f.getByTestId('account-email')).toHaveValue(freelancerEmail);
    // A freelancer's first question is a choice of craft, not text.
    await f.locator('[data-testid="account-answer"][data-question="skill"]').selectOption({ index: 1 });
    await f.getByTestId('sign-up-submit').click();
    await expect(f).toHaveURL(/\/home$/, { timeout: 30_000 });
    await expect(f.getByTestId('home')).toHaveAttribute('data-persona', 'freelancer');

    // …and publishes a profile: Community, from the Menu bar; add themselves, then publish.
    await fromMenu(f, 'graphic-designers');
    await expect(f).toHaveURL(/\/graphic-designers$/);
    await expect(f.getByTestId('talent-empty')).toBeVisible();
    await f.getByTestId('talent-add').click();
    await f.getByTestId('talent-name').pressSequentially('Asha Rao');
    await expect(f.getByTestId('talent-name')).toHaveValue('Asha Rao');
    await f.getByTestId('talent-skills').pressSequentially('Poster design, Lettering');
    await f.getByTestId('talent-save').click();
    const card = f.getByTestId('talent-card');
    await expect(card).toHaveCount(1);
    const talentId = await card.getAttribute('data-talent') ?? '';
    expect(talentId).toMatch(/^[0-9a-f-]{36}$/);
    /* The shared panel read the studio's list when the page opened and does not
       hear the add (found, not fixed: see the build log), so the freelancer
       leaves and comes back — by the Menu bar, two clicks. */
    await fromMenu(f, 'gigs');
    await expect(f).toHaveURL(/\/gigs$/);
    await fromMenu(f, 'graphic-designers');
    const row = f.locator(`[data-testid="publish-row"][data-item="${talentId}"]`);
    await expect(row).toHaveAttribute('data-state', 'private');
    await row.getByTestId('publish-go').click();
    await expect(row).toHaveAttribute('data-state', 'published');

    // 2 · A designer in another studio posts a lead; posting publishes it.
    const poster = await seedOrg('j5-poster');
    await useSession(context, poster);
    await page.goto('/gigs');
    // Sir's Freelance gigs (7 December 2026) opens on Find work; the Leads board is one click on.
    await page.getByTestId('s7-gigs-leads').click();
    await expect(page).toHaveURL(/\/gigs\?tab=leads$/);
    // The board's own read has finished — its grid or its empty notice, exactly one — so React is running.
    await expect(page.locator('[data-testid="gigs-grid"], [data-testid="gigs-empty"]')).toHaveCount(1, { timeout: 30_000 });
    await page.getByTestId('gigs-post').click();
    await page.getByTestId('gig-form-title').pressSequentially(leadTitle);
    await expect(page.getByTestId('gig-form-title')).toHaveValue(leadTitle);
    await page.getByTestId('gig-form-brief').pressSequentially('Two poster concepts for a period drama, lettering by hand.');
    await page.getByTestId('gig-form-save').click();
    const mine = page.locator('[data-testid="gig"][data-mine="true"]');
    await expect(mine).toHaveCount(1);
    const leadId = await mine.getAttribute('data-gig') ?? '';
    expect(leadId).toMatch(/^[0-9a-f-]{36}$/);

    // 3 · The freelancer finds the lead from the palette, and applies.
    await expect(f.getByTestId('sidebar-menu')).toBeEnabled();
    await f.keyboard.press('ControlOrMeta+k');
    await expect(f.getByTestId('cmdk-input')).toBeFocused();
    await f.getByTestId('cmdk-input').pressSequentially(leadTitle, { delay: 20 });
    await f.locator(`[data-result="lead:${leadId}"]`).click();
    await expect(f).toHaveURL(new RegExp(`/gigs/${leadId}$`));
    await expect(f.getByTestId('gig-page')).toHaveAttribute('data-gig', leadId);
    const message = 'I letter by hand and have dressed two period posters this year.';
    await f.getByTestId('gig-apply-message').pressSequentially(message);
    await expect(f.getByTestId('gig-apply-message')).toHaveValue(message);
    await f.getByTestId('gig-apply-portfolio').pressSequentially('https://asha-rao.example/portfolio');
    await f.getByTestId('gig-apply-send').click();
    await expect(f.getByTestId('gig-applied')).toHaveText('You applied. Its status: New.');

    // 4 · The poster opens its lead from the board, shortlists the application, then hires.
    await mine.getByTestId('gig-open').click();
    await expect(page).toHaveURL(new RegExp(`/gigs/${leadId}$`));
    const applicant = page.getByTestId('gig-applicant');
    await expect(applicant).toHaveCount(1);
    await expect(applicant).toHaveAttribute('data-status', 'new');
    await applicant.locator('[data-testid="gig-applicant-set"][data-to="shortlisted"]').click();
    await expect(applicant).toHaveAttribute('data-status', 'shortlisted');
    await applicant.locator('[data-testid="gig-applicant-set"][data-to="hired"]').click();
    await expect(applicant).toHaveAttribute('data-status', 'hired');

    // The freelancer sees the hire on the board, from the Menu bar.
    await fromMenu(f, 'gigs');
    await expect(f).toHaveURL(/\/gigs$/);
    await f.getByTestId('s7-gigs-leads').click();
    await expect(f).toHaveURL(/\/gigs\?tab=leads$/);
    await expect(f.locator(`[data-testid="gig"][data-gig="${leadId}"]`)).toContainText('Applied · Hired');
  } finally {
    await freelancer.close();
  }
});
