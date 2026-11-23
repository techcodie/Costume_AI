/**
 * A GUEST'S HOME OPENS THE GUEST'S OWN PAGES (Update 5, the release check —
 * found by journey J.6).
 *
 * A guest of the studio — an actor, a crew member on the production — is
 * refused the studio's pages. Their Home's "Start here" tiles came from the
 * role's list, which names studio pages (`/projects/<id>/looks`,
 * `/measurements`, `/moodboards`), so every tile opened a refusal. They now
 * open the guest's portal pages, and a tile with no such page is not drawn.
 * Each tile is followed, so the test proves the page answers, not only that the
 * address changed.
 */
import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, type Seeded } from './fixtures';
import { browserFor, guestOf } from './journeys/people';
import { withOwner } from './moodboard-helpers';

async function character(org: Seeded): Promise<string> {
  return withOwner(async (sql) => {
    const [c] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna', 1, 1) returning id`;
    return c?.id ?? '';
  });
}

async function tileHrefs(page: Page, count: number): Promise<string[]> {
  const tiles = page.getByTestId('home-tile');
  await expect(tiles).toHaveCount(count);
  return tiles.evaluateAll((els) => els.map((e) => e.getAttribute('href') ?? ''));
}

async function eachOpens(page: Page, hrefs: string[]): Promise<void> {
  for (const href of hrefs) {
    const response = await page.goto(href);
    expect(response?.status(), `${href} answers`).toBe(200);
    await pageReady(page);
    expect(new URL(page.url()).pathname, `${href} is where the tile went`).toBe(href);
    // In the guest's own sidebar (lib/role-nav.ts) — and not a refusal drawn as an outage, or a sign-in.
    await expect(page.locator(`nav a[href="${href}"]`), `${href} is in the guest's sidebar`).toHaveCount(1);
    await expect(page.getByTestId('api-unreachable'), `${href} is not refused`).toHaveCount(0);
    await expect(page.getByTestId('no-session'), `${href} keeps the session`).toHaveCount(0);
  }
}

test('an actor\'s Start here opens their projects, their measurements and their mood boards', async ({ browser }) => {
  const org = await seedOrg('home-guest-cast');
  const actor = await guestOf(org, { name: 'Vesna Guest', persona: 'cast', role: 'cast', characterId: await character(org) });
  const { page, close } = await browserFor(browser, actor);
  try {
    await page.goto('/home');
    const hrefs = await tileHrefs(page, 3);
    expect(hrefs).toEqual(['/portal/cast', '/me/measurements', '/me/moodboards']);
    await eachOpens(page, hrefs);
  } finally { await close(); }
});

test('a crew guest is not shown the studio tiles they cannot open', async ({ browser }) => {
  const org = await seedOrg('home-guest-crew');
  const crew = await guestOf(org, { name: 'Dragutin Crew', persona: 'crew', role: 'crew' });
  const { page, close } = await browserFor(browser, crew);
  try {
    await page.goto('/home');
    // The crew's four are Look reviews, Scene Studio, Characters and Sizes; a guest has a page for one of them.
    const hrefs = await tileHrefs(page, 1);
    expect(hrefs).toEqual(['/portal/reviews']);
    await eachOpens(page, hrefs);
  } finally { await close(); }
});
