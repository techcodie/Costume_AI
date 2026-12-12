/**
 * EVERY ROLE, IN THE TEACHER'S FRAME (30 November 2026).
 *
 * A costume designer gets his side menu and his bar, item for item. Every other
 * account keeps its own items — the role lists preview36 gave each role
 * (lib/role-nav.ts, which `navigation.spec.ts` holds) — drawn in his cards and
 * buttons, with Settings at the foot of the side menu for whoever may open it.
 * Each role still lands where it did.
 *
 * Read from the libraries, never a copy: a regrouping is reviewed there.
 * This replaces preview36-sidebar.spec.ts, which compared the old sidebar with
 * preview36's drawing of it; that sidebar is gone.
 */
import { expect, test } from '@playwright/test';

import { ROLE_MENUS, ROLE_SIDEBARS, homeFor, menuFor, sidebarFor, visibleNavKeys } from '../lib/role-nav';
import { STUDIO_SIDE } from '../lib/studio';
import { toStudioBar, toStudioGroups } from '../lib/studio-roles';
import { pageReady, seedOrg, type Seeded } from './fixtures';
import { browserFor, guestOf, memberOf } from './journeys/people';
import { withOwner } from './moodboard-helpers';

const HIS_BAR = ['About us', 'Design Studio', 'Movie Merchandise', 'Freelance gigs', 'Costume AI Research', 'Shop', 'Marketplace', 'Community', 'Consult us'];

interface Role { name: string; persona: string; guestAs?: string }
const ROLES: readonly Role[] = [
  { name: 'designer', persona: 'designer' },
  { name: 'production house, own studio', persona: 'production' },
  { name: 'production house, invited', persona: 'production', guestAs: 'production_house' },
  { name: 'tailor', persona: 'tailor' },
  { name: 'freelancer', persona: 'freelancer' },
  { name: 'student', persona: 'student' },
  { name: 'cast', persona: 'cast', guestAs: 'cast' },
  { name: 'crew', persona: 'crew', guestAs: 'crew' },
  { name: 'director', persona: 'director', guestAs: 'director' },
];

async function accountFor(role: Role): Promise<Seeded> {
  const org = await seedOrg(`sv-nav-${role.persona}`);
  if (role.guestAs === undefined) return memberOf(org, { name: `Own ${role.persona}`, persona: role.persona, role: 'designer' });
  // A cast member is cast as a character (project_members_cast_has_character); the names are the corpus's.
  const characterId = role.guestAs !== 'cast' ? null : await withOwner(async (sql) => (await sql<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
    values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna', 1, 1) returning id`)[0]?.id ?? null);
  return guestOf(org, { name: `Guest ${role.persona}`, persona: role.persona, role: role.guestAs, characterId });
}

/** What the frame should draw for this account, from the same libraries the frame draws from. */
function expected(role: Role): { groups: string[]; keys: string[]; bar: string[] } {
  // An invited account's membership is `guest`; what it was invited as (cast, crew…) is its guest kind.
  const guest = role.guestAs !== undefined;
  const membership = guest ? 'guest' : 'designer';
  const groups = guest || ROLE_SIDEBARS[role.persona] !== undefined ? toStudioGroups(sidebarFor(role.persona, membership)) : [...STUDIO_SIDE];
  const visible = visibleNavKeys(role.persona, membership);
  const settings = visible === null || visible.has('settings');
  const bar = guest || ROLE_MENUS[role.persona] !== undefined
    ? toStudioBar(menuFor(role.persona, membership)).map((b) => (b.kind === 'research' ? 'Costume AI Research' : b.kind === 'menu' ? b.menu.n : b.label))
    : HIS_BAR;
  return {
    groups: groups.map((g) => g.n),
    keys: [...groups.flatMap((g) => g.items.map((i) => `nav-${i.key}`)), ...(settings ? ['nav-settings'] : [])],
    bar,
  };
}

test.describe('every role, in the teacher\'s frame', () => {
  test.describe.configure({ timeout: 150_000 });

  for (const role of ROLES) {
    test(`${role.name}: the side menu item for item, the bar, and where it lands`, async ({ browser }) => {
      const want = expected(role);
      // Non-vacuity: there is something to compare.
      expect(want.keys.length, `${role.name} has no side menu items`).toBeGreaterThan(0);
      const who = await accountFor(role);
      const { page, close } = await browserFor(browser, who, { width: 1600, height: 900 });
      try {
        await page.goto('/home');
        await pageReady(page);
        const items = page.locator('[data-testid="sidebar"] [data-testid^="nav-"]');
        // The count first, so the comparison below cannot pass on an empty side menu.
        await expect(items).toHaveCount(want.keys.length);
        expect(await items.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).toEqual(want.keys);
        await expect(page.locator('[data-testid="sidebar"] .sv-bg .sv-bn b')).toHaveText(want.groups);
        await expect(page.locator('[data-testid="menubar"] .sv-nb .sv-tx')).toHaveText(want.bar);
        await expect(page.getByTestId('workspace-switch-students')).toHaveCount(0);

        await page.goto('/');
        await expect(page, `${role.name} lands on its home`).toHaveURL(new RegExp(`${homeFor(role.persona, role.guestAs === undefined ? 'designer' : 'guest').replace(/\//g, '\\/')}$`));
        await expect(page).not.toHaveURL(/\/dashboard/);
      } finally {
        await close();
      }
    });
  }

  /* The teacher's page first, then the sign-in (8 December 2026): his 7 December file opens on About us · Home. */
  test('signed out, / is the About page first, and its Login is the sign-in with nowhere to go back to', async ({ browser }) => {
    const { page, close } = await browserFor(browser, null);
    try {
      await page.goto('/');
      await expect(page).toHaveURL(/\/about$/);
      await expect(page.getByTestId('about-page')).toBeVisible();
      await expect(page.getByTestId('sidebar-profile-name')).toHaveText('Guest workspace');
      await page.getByTestId('sidebar-sign-in').click();
      await expect(page).toHaveURL(/\/sign-in$/);
      await expect(page.getByTestId('account-form')).toBeVisible();
    } finally {
      await close();
    }
  });
});

/*
 * ✕ CLOSE NEVER OPENS A SECTION THE ACCOUNT DOES NOT HAVE. It went to the page's section in the designer's side
 * menu, so a student's, a freelancer's or a guest's Close on Content Studio or Operations opened "Not part of your
 * account" (the 12 December crawl). These pages each sit in one of his sections and draw a Close for every account.
 */
// /discussion is left out: its rooms draw their own bare frame, with no ✕ Close at all.
const CLOSE_FROM = ['/content', '/reports', '/vendors', '/merchandise'];
/* Three pages draw their own head and Close, and linked their section outright: a student closed Components onto a
   404 (the member sweep, 12 December 2026). They follow the same rule now (lib/studio-close.ts). A guest is told these
   pages are not open to them (guest-pages.spec.ts), so it is shown no Close of theirs. */
const OWN_CLOSE: readonly (readonly [string, string])[] = [
  ['/components', 'cm-close'], ['/designer/billing', 's7-billing-close'], ['/designer/inventory', 's7-inventory-close'],
];
for (const role of ROLES) {
  test(`${role.name}: ✕ Close goes to a section this account has, or home`, async ({ browser }) => {
    const who = await accountFor(role);
    const { page, close } = await browserFor(browser, who);
    try {
      for (const from of CLOSE_FROM) {
        await page.goto(from);
        await pageReady(page);
        const x = page.getByTestId('page-close');
        await expect(x, `${from} draws a Close`).toHaveCount(1);
        const href = await x.getAttribute('href') ?? '';
        expect(href, `${from}: Close has an address`).not.toBe('');
        const r = await page.goto(href);
        expect(r?.status(), `${from} → ${href}`).toBe(200);
        await expect(page.getByTestId('studio-group-not-open'), `${from} → ${href}`).toHaveCount(0);
      }
      if (role.guestAs === undefined) {
        for (const [from, testid] of OWN_CLOSE) {
          await page.goto(from);
          await pageReady(page);
          const x = page.getByTestId(testid);
          await expect(x, `${from} draws its own Close`).toHaveCount(1);
          const href = await x.getAttribute('href') ?? '';
          expect(href, `${from}: Close has an address`).not.toBe('');
          const r = await page.goto(href);
          expect(r?.status(), `${from} → ${href}`).toBe(200);
          await expect(page.getByTestId('studio-group-not-open'), `${from} → ${href}`).toHaveCount(0);
        }
      }
    } finally {
      await close();
    }
  });
}
