/**
 * UPDATE 5, PROMPT 6 — ACCOUNTS FOR THE EIGHT ROLES, DRIVEN AS A PERSON WOULD.
 *
 * What is asserted, in fresh browsers with nothing in them:
 *
 *   - each of the five roles that get their own studio signs up from
 *     /sign-in — the role chosen, every field typed key by key — lands on its
 *     preview36 home (HOMES below), and its sidebar draws exactly that role's
 *     list, in its order (lib/role-nav.ts; studio-roles.spec holds that
 *     list to the rendered preview);
 *   - the confirmation mail arrives in Mailpit and its link confirms the email
 *     (the banner goes);
 *   - signing out ends the session, and signing in again — with no `next` —
 *     opens the same home;
 *   - cast, crew and a director are invited by a designer, sign up from the
 *     mailed link with the invitation's role and email, and land on their home
 *     with their own navigation.
 *
 * "Hidden is not forbidden": the sidebar here is what a role SEES; what a
 * guest may TOUCH is the API's walk (apps/api/test/guest-allowlist.test.ts).
 */
import { expect, test, type Browser, type Page } from '@playwright/test';

import { ROLE_SIDEBARS, sidebarFor } from '../lib/role-nav';
import { STUDIO_SIDE } from '../lib/studio';
import { toStudioGroups } from '../lib/studio-roles';
import { withOwner } from './moodboard-helpers';

const PASSWORD = 'tissue silk organza 2026';
const MAILPIT = `http://localhost:${process.env['MAILPIT_UI_PORT'] ?? '8025'}`;

/**
 * WHERE EACH ROLE LANDS — preview36's `ROLE_DEFS[role].home` as its last layers leave it (design
 * 15040–15082, then 15602 for the tailor and 16410 for the student), as the app's pages, with the
 * sidebar item lit there (a student's landing, Assignments, is lit in the one sidebar preview36 gives a
 * student). Written out here, not read from lib/role-nav.ts, so a changed home is reviewed here.
 */
const HOMES: Record<string, { path: RegExp; lit: string }> = {
  designer: { path: /\/designer$/, lit: 'nav-designer' },
  production: { path: /\/portal\/house$/, lit: 'nav-portal-house' },
  tailor: { path: /\/tailor\/open$/, lit: 'nav-tailor-desk' },
  freelancer: { path: /\/home$/, lit: 'nav-role-home' },
  student: { path: /\/students\/assignments$/, lit: 'nav-student-assignments' },
  cast: { path: /\/portal\/cast$/, lit: 'nav-portal-cast' },
  crew: { path: /\/home$/, lit: 'nav-role-home' },
  director: { path: /\/portal\/reviews$/, lit: 'nav-portal-reviews' },
};

async function landsHome(page: Page, persona: string): Promise<void> {
  const home = HOMES[persona];
  if (home === undefined) throw new Error(`no home written for ${persona}`);
  await expect(page).toHaveURL(home.path, { timeout: 30_000 });
  await expect(page.getByTestId(home.lit), `${persona} lands on their home`).toHaveAttribute('aria-current', 'page');
}

/**
 * What a role's sidebar draws, in its order: read from lib/role-nav.ts, never a copy. An owner of their
 * own studio sees their role's whole list; a guest sees only what a guest's token can use.
 */
const expectedSidebar = (persona: string, membershipRole: 'owner' | 'guest'): string[] =>
  (membershipRole === 'guest' || ROLE_SIDEBARS[persona] !== undefined ? toStudioGroups(sidebarFor(persona, membershipRole)) : STUDIO_SIDE)
    .flatMap((g) => g.items.map((i) => i.key));

/** The side menu's items, in order; Settings, at its foot for whoever may open it, is not one of the groups'. */
async function sidebarKeys(page: Page): Promise<string[]> {
  const nav = page.locator('[data-testid="sidebar"] [data-testid^="nav-"]:not([data-testid="nav-settings"])');
  await expect(page.getByTestId('sidebar')).toBeVisible();
  const ids = await nav.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid') ?? ''));
  return ids.map((id) => id.replace(/^nav-/, ''));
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
  await landsHome(page, persona);
  // Home keeps the account's role and answers, whatever the landing.
  await page.goto('/home');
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
          await landsHome(page, persona);
        } else {
          await signUp(page, persona, email, answer);
          await expect(page.getByTestId('home-answer').first()).toContainText(answer);
        }

        // What this role sees, read where every role has the shared sidebar (a student lands in the Students workspace).
        await page.goto('/home');
        await expect.poll(() => sidebarKeys(page)).toEqual(expectedSidebar(persona, 'owner'));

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
        // Signed out, `/` is the teacher's About page first. Its Login is the sign-in with no `next`,
        // so signing in opens the role's own home.
        await page.goto('/');
        await expect(page).toHaveURL(/\/about$/);
        await page.getByTestId('sidebar-sign-in').click();
        await expect(page).toHaveURL(/\/sign-in$/);
        // The roles come first since Prompt 18; the account, not the card, decides where it lands.
        await hydratedForm(page, 'roles');
        await page.locator(`[data-testid="account-role"][data-role="${persona}"]`).click();
        await hydratedForm(page, 'form');
        await page.getByTestId('sign-in-email').pressSequentially(email);
        await page.getByTestId('sign-in-password').pressSequentially(PASSWORD);
        await page.getByTestId('sign-in-submit').click();
        await landsHome(page, persona);
        await page.goto('/home');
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
          await landsHome(guest.page, persona);
          // Every guest role has a portal now, so the sidebar is never empty; polled, because it
          // is drawn before the account's role arrives (a one-shot read could see the full list).
          expect(expectedSidebar(persona, 'guest').length).toBeGreaterThan(0);
          await expect.poll(() => sidebarKeys(guest.page)).toEqual(expectedSidebar(persona, 'guest'));
          await guest.page.goto('/home');
          await expect(guest.page.getByTestId('home')).toHaveAttribute('data-persona', persona);
        } finally {
          await guest.close();
        }
      }
    } finally {
      await lead.close();
    }
  });
});

test('a forgotten password: the mailed link sets a new one; the old one stops working and the new one signs in', async ({ browser }) => {
  test.setTimeout(240_000);
  const { page, close } = await fresh(browser);
  try {
    const email = `reset-${Date.now()}@accounts.e2e`;
    await signUp(page, 'designer', email, 'Studio Nila');
    await page.goto('/account');
    await page.getByTestId('account-sign-out').click();
    await expect(page).toHaveURL(/\/sign-in/);

    // Asked for a link: the same answer whoever asks, and the mail arrives in Mailpit with its link.
    await page.goto('/forgot');
    await page.getByTestId('forgot-email').pressSequentially(email);
    await page.getByTestId('forgot-submit').click();
    await expect(page.getByTestId('forgot-said')).toBeVisible();
    const link = await mailedLink(email, /https?:\/\/[^\s)>\]]+\/reset\/[^\s)>\]]+/);
    await page.goto(link);

    // Too short is refused with a sentence; nothing changes.
    await page.getByTestId('reset-password').pressSequentially('short');
    await page.getByTestId('reset-submit').click();
    await expect(page.getByTestId('reset-done')).toHaveCount(0);
    const NEW = 'velvet chiffon brocade 2027';
    await page.getByTestId('reset-password').fill('');
    await page.getByTestId('reset-password').pressSequentially(NEW);
    await page.getByTestId('reset-submit').click();
    await expect(page.getByTestId('reset-done')).toBeVisible();

    // The old password no longer signs in…
    await page.goto('/sign-in');
    await hydratedForm(page, 'roles');
    await page.locator('[data-testid="account-role"][data-role="designer"]').click();
    await hydratedForm(page, 'form');
    await page.getByTestId('sign-in-email').pressSequentially(email);
    await page.getByTestId('sign-in-password').pressSequentially(PASSWORD);
    await page.getByTestId('sign-in-submit').click();
    await expect(page.getByTestId('sign-in-error')).toBeVisible();
    // …and the new one does.
    await page.getByTestId('sign-in-password').fill('');
    await page.getByTestId('sign-in-password').pressSequentially(NEW);
    await page.getByTestId('sign-in-submit').click();
    await landsHome(page, 'designer');
  } finally {
    await close();
  }
});
