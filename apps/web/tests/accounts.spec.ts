/**
 * UPDATE 5, PROMPT 6 — ACCOUNTS FOR THE EIGHT ROLES, DRIVEN AS A PERSON WOULD.
 *
 * What is asserted, in fresh browsers with nothing in them:
 *
 *   - each of the five roles that get their own studio signs up from
 *     /sign-in — the role chosen, every field typed key by key — lands on its
 *     home, and its sidebar draws exactly that role's sections (as a set);
 *   - the confirmation mail arrives in Mailpit and its link confirms the email
 *     (the banner goes);
 *   - signing out ends the session, and signing in again opens the same home;
 *   - cast, crew and a director are invited by a designer, sign up from the
 *     mailed link with the invitation's role and email, and land on their home
 *     with their own navigation.
 *
 * "Hidden is not forbidden": the sidebar here is what a role SEES; what a
 * guest may TOUCH is the API's walk (apps/api/test/guest-allowlist.test.ts).
 */
import { expect, test, type Browser, type Page } from '@playwright/test';

import { GROUPS, PORTAL_GROUP, WORKSHOP_GROUP } from '../lib/nav';
import { visibleNavKeys } from '../lib/role-nav';
import { withOwner } from './moodboard-helpers';

const PASSWORD = 'tissue silk organza 2026';
const MAILPIT = `http://localhost:${process.env['MAILPIT_UI_PORT'] ?? '8025'}`;
const SIDEBAR_KEYS = new Set(GROUPS.flatMap((g) => g.items.map((i) => i.key)));
/** A role with a portal also draws PORTAL_GROUP (Update 5, Prompt 8), and a tailor's own account WORKSHOP_GROUP (D34);
 *  a designer draws neither, so its count is still SIDEBAR_KEYS.size. */
const DRAWN_KEYS = new Set([...SIDEBAR_KEYS, ...PORTAL_GROUP.items.map((i) => i.key), ...WORKSHOP_GROUP.items.map((i) => i.key)]);

/**
 * What a role's sidebar draws, as far as the sidebar holds them: read from lib/role-nav.ts, never a copy.
 * An owner of their own studio sees their role's sections, everyone's and the four every role gets; a
 * guest sees only what a guest's token can use (preview36 completion).
 */
const expectedSidebar = (persona: string, membershipRole: 'owner' | 'guest'): string[] =>
  [...(visibleNavKeys(persona, membershipRole) ?? [])].filter((k) => DRAWN_KEYS.has(k)).sort();

async function sidebarKeys(page: Page): Promise<string[]> {
  const nav = page.locator('nav.nav__groups [data-testid^="nav-"]');
  await expect(nav.first()).toBeVisible();
  const ids = await nav.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid') ?? ''));
  return [...new Set(ids.map((id) => id.replace(/^nav-/, '')).filter((k) => !k.includes('-count') && !k.startsWith('group')))].filter((k) => DRAWN_KEYS.has(k)).sort();
}

/** The link in the newest mail of a kind to an address, as Mailpit received it. */
async function mailedLink(to: string, path: RegExp): Promise<string> {
  let found = '';
  await expect.poll(async () => {
    const list = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json() as { messages?: { ID: string }[] };
    const id = list.messages?.[0]?.ID;
    if (id === undefined) return '';
    const msg = await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json() as { Text?: string };
    found = path.exec(msg.Text ?? '')?.[0] ?? '';
    return found;
  }, { timeout: 30_000 }).not.toBe('');
  return found;
}

/**
 * The account form, once React has hydrated it. Every page streams in behind
 * the root loading skeleton (Update 5, Prompt 15j): a click before hydration
 * does nothing, and `pressSequentially` does not wait for a field to be
 * visible, so keys typed into the streamed page are lost. Waited for before
 * the first click or key on each page.
 */
async function hydratedForm(page: Page, state: 'roles' | 'form'): Promise<void> {
  await expect(page.locator(`[data-testid="account-form"][data-state="${state}"][data-hydrated="true"]`)).toBeVisible({ timeout: 30_000 });
}

async function signUp(page: Page, persona: string, email: string, firstAnswer: string): Promise<void> {
  await page.goto('/sign-in?tab=signup');
  await hydratedForm(page, 'roles');
  await page.locator(`[data-testid="account-role"][data-role="${persona}"]`).click();
  await hydratedForm(page, 'form');
  await page.getByTestId('account-name').pressSequentially('Asha Rao');
  await page.getByTestId('account-email').pressSequentially(email);
  await page.getByTestId('account-password').pressSequentially(PASSWORD);
  const first = page.getByTestId('account-answer').first();
  await first.pressSequentially(firstAnswer);
  await expect(first).toHaveValue(firstAnswer);
  await page.getByTestId('sign-up-submit').click();
  await expect(page).toHaveURL(/\/home$/, { timeout: 30_000 });
  await expect(page.getByTestId('home')).toHaveAttribute('data-persona', persona);
}

async function fresh(browser: Browser): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  return { page: await context.newPage(), close: () => context.close() };
}

test.describe('accounts for the eight roles', () => {
  test.describe.configure({ timeout: 240_000 });

  for (const [persona, answer] of [['designer', 'Studio Nila'], ['production', 'Harbour Films'], ['tailor', 'Kalbadevi Stitch'], ['freelancer', ''], ['student', 'NIFT Mumbai']] as const) {
    test(`a ${persona} signs up, sees their role’s sections, confirms their email, signs out and back in`, async ({ browser }) => {
      const { page, close } = await fresh(browser);
      try {
        const email = `${persona}-${Date.now()}@accounts.e2e`;
        // A freelancer's first question is a choice, not text: answer the name field only and choose below.
        if (persona === 'freelancer') {
          await page.goto('/sign-in?tab=signup');
          await hydratedForm(page, 'roles');
          await page.locator('[data-testid="account-role"][data-role="freelancer"]').click();
          await hydratedForm(page, 'form');
          await page.getByTestId('account-name').pressSequentially('Asha Rao');
          await page.getByTestId('account-email').pressSequentially(email);
          await page.getByTestId('account-password').pressSequentially(PASSWORD);
          await page.locator('[data-testid="account-answer"][data-question="skill"]').selectOption({ index: 1 });
          await page.getByTestId('sign-up-submit').click();
          await expect(page).toHaveURL(/\/home$/, { timeout: 30_000 });
        } else {
          await signUp(page, persona, email, answer);
          await expect(page.getByTestId('home-answer').first()).toContainText(answer);
        }

        // What this role sees.
        if (persona === 'designer') expect((await sidebarKeys(page)).length).toBe(SIDEBAR_KEYS.size);
        else await expect.poll(() => sidebarKeys(page)).toEqual(expectedSidebar(persona, 'owner'));

        // The confirmation mail, and its link.
        await expect(page.getByTestId('verify-banner')).toContainText(email);
        const link = await mailedLink(email, /https?:\/\/\S+\/verify\?token=[A-Za-z0-9_%-]+/);
        await page.goto(link);
        await expect(page.getByTestId('verify')).toHaveAttribute('data-state', 'done');
        await page.goto('/home');
        await expect(page.getByTestId('verify-banner')).toHaveCount(0);

        // Out, and in again.
        await page.goto('/account');
        await page.getByTestId('account-sign-out').click();
        await expect(page).toHaveURL(/\/sign-in/);
        await page.goto('/home');
        await expect(page.getByTestId('no-session')).toBeVisible();
        await page.goto('/sign-in?next=%2Fhome');
        // The roles come first since Prompt 18; the account, not the card, decides where it lands.
        await hydratedForm(page, 'roles');
        await page.locator(`[data-testid="account-role"][data-role="${persona}"]`).click();
        await hydratedForm(page, 'form');
        await page.getByTestId('sign-in-email').pressSequentially(email);
        await page.getByTestId('sign-in-password').pressSequentially(PASSWORD);
        await page.getByTestId('sign-in-submit').click();
        await expect(page).toHaveURL(/\/home$/, { timeout: 30_000 });
        await expect(page.getByTestId('home')).toHaveAttribute('data-persona', persona);
      } finally {
        await close();
      }
    });
  }

  test('cast, crew and a director join from a designer’s invitation and see their own sections', async ({ browser }) => {
    const lead = await fresh(browser);
    try {
      const leadEmail = `lead-${Date.now()}@accounts.e2e`;
      await signUp(lead.page, 'designer', leadEmail, 'Lead Studio');
      await lead.page.goto(await mailedLink(leadEmail, /https?:\/\/\S+\/verify\?token=[A-Za-z0-9_%-]+/));
      await expect(lead.page.getByTestId('verify')).toHaveAttribute('data-state', 'done');
      const projectId = (await lead.page.context().cookies()).find((c) => c.name === 'costume_project')?.value ?? '';
      expect(projectId).toMatch(/^[0-9a-f-]{36}$/);
      // A character to cast. Characters come from a parsed script; seeded here as the owner, in the lead's own studio.
      const orgId = (await lead.page.context().cookies()).find((c) => c.name === 'costume_org')?.value ?? '';
      const characterId = await withOwner(async (sql) => (await sql<{ id: string }[]>`
        insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
        values (${orgId}, ${projectId}, 'VESNA', 'Vesna', 1, 1) returning id`)[0]?.id ?? '');

      for (const [persona, projectRole] of [['cast', 'cast'], ['crew', 'crew'], ['director', 'director']] as const) {
        const email = `${persona}-${Date.now()}@accounts.e2e`;
        const r = await lead.page.request.post(`/api/project-records/${projectId}/invitations`, {
          data: { email, persona, projectRole, ...(persona === 'cast' ? { characterId } : {}) },
        });
        expect(r.status(), await r.text()).toBe(201);
        const link = await mailedLink(email, /https?:\/\/\S+\/invite\/[A-Za-z0-9_%-]+/);

        const guest = await fresh(browser);
        try {
          await guest.page.goto(link);
          await hydratedForm(guest.page, 'form');
          await expect(guest.page.getByTestId('account-invitation')).toContainText('invited you');
          await expect(guest.page.getByTestId('account-email')).toHaveValue(email);
          await guest.page.getByTestId('account-name').pressSequentially('Vee Menon');
          await guest.page.getByTestId('account-password').pressSequentially(PASSWORD);
          await guest.page.getByTestId('sign-up-submit').click();
          await expect(guest.page).toHaveURL(/\/home$/, { timeout: 30_000 });
          await expect(guest.page.getByTestId('home')).toHaveAttribute('data-persona', persona);
          // Every guest role has a portal now, so the sidebar is never empty; polled, because it
          // is drawn before the account's role arrives (a one-shot read could see the full list).
          expect(expectedSidebar(persona, 'guest').length).toBeGreaterThan(0);
          await expect.poll(() => sidebarKeys(guest.page)).toEqual(expectedSidebar(persona, 'guest'));
        } finally {
          await guest.close();
        }
      }
    } finally {
      await lead.close();
    }
  });
});
