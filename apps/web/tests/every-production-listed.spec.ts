/**
 * UPDATE 5 · PROMPT 1a — NO PRODUCTION IS EVER MISSING FROM A LIST.
 *
 * `GET /v1/projects` answers 50 a page by default and 200 at most. Every page,
 * picker, switcher and title lookup that read one page lost the productions
 * past it. This seeds 205 more productions into a fresh org (so the org holds
 * 206: seedOrg's own, then `Production 001` … `Production 205`, created in that
 * order) and checks that the LAST one is reachable everywhere a production is
 * listed, offered or switched to.
 *
 * Production 205 is addressed by its id everywhere — `data-project`,
 * `data-project-id`, an option's `value` — never by where it sits in a list.
 */
import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

const TOTAL_SEEDED = 205;

interface Seeded205 { org: Seeded; lastId: string; houseId: string; vendorId: string }

/** 205 productions, the last linked to a house and given a content type, plus a workshop. */
async function seed205(label: string): Promise<Seeded205> {
  const org = await seedOrg(label);
  return withOwner(async (sql) => {
    const [house] = await sql<{ id: string }[]>`
      insert into production_houses (org_id, name, created_by)
      values (${org.orgId}, 'Lantern Row Pictures', ${org.userId}::uuid) returning id`;
    // Created strictly after seedOrg's production, one second apart, so the list order is fixed.
    await sql`
      insert into projects (org_id, title, created_at)
      select ${org.orgId}::uuid, 'Production ' || lpad(n::text, 3, '0'), now() + make_interval(secs => n)
      from generate_series(1, ${TOTAL_SEEDED}) as n`;
    const [last] = await sql<{ id: string }[]>`
      update projects set production_house_id = ${house?.id ?? ''}::uuid, content_type = 'feature'
      where org_id = ${org.orgId}::uuid and title = 'Production 205' returning id`;
    const [vendor] = await sql<{ id: string }[]>`
      insert into vendors (org_id, name, kind, created_by)
      values (${org.orgId}, 'Bobbin Lane Workshop', 'tailor', ${org.userId}::uuid) returning id`;
    const [count] = await sql<{ n: number }[]>`select count(*)::int as n from projects where org_id = ${org.orgId}::uuid`;
    expect(count?.n).toBe(TOTAL_SEEDED + 1);
    return { org, lastId: last?.id ?? '', houseId: house?.id ?? '', vendorId: vendor?.id ?? '' };
  });
}

/** Switch through the real route, then confirm the cookie took by the crumb's own select. */
async function switchTo(page: Page, id: string): Promise<void> {
  const r = await page.request.post('/api/projects/switch', { data: { projectId: id } });
  expect(r.status()).toBe(200);
}

test('Production 205 of 206 is listed, offered, switchable and named on every page that reads productions', async ({ page, context }) => {
  test.setTimeout(240_000);
  const { org, lastId, houseId, vendorId } = await seed205('every-production');
  await useSession(context, org);

  // /projects: the table and the switcher both list it.
  await page.goto('/projects');
  await expect(page.getByTestId('project-row')).toHaveCount(TOTAL_SEEDED + 1);
  await expect(page.locator(`[data-testid="project-row"][data-project="${lastId}"]`)).toContainText('Production 205');
  await expect(page.locator(`[data-testid="psw-row"][data-project-id="${lastId}"]`)).toContainText('Production 205');

  // The crumb's switcher (PageShell) offers it.
  await expect(page.locator(`[data-testid="sidebar-production-select"] option[value="${lastId}"]`)).toHaveCount(1);

  // The switch route accepts it; afterwards the crumb names it as current.
  await switchTo(page, lastId);
  await page.goto('/projects');
  await expect(page.getByTestId('sidebar-production-select')).toHaveValue(lastId);

  // Every page that names the current production by a title lookup names it.
  for (const [route, testid] of [
    ['/moodboards', 'moodboards-project-name'],
    ['/merchandise', 'merchandise-project-name'],
    ['/merchandise/designs', 'merchandise-designs-project-name'],
    ['/design-requests', 'design-requests-project-name'],
  ] as const) {
    await page.goto(route);
    await expect(page.getByTestId(testid), route).toHaveText('Production 205');
  }
  await page.goto('/students');
  await expect(page.getByTestId('students-current-project')).toContainText('Production 205');

  // Tailor requests names it in the crumb when filtered to it.
  await page.goto(`/tailor-requests?project=${lastId}`);
  await expect(page.getByTestId('breadcrumbs')).toContainText('Production 205');

  // Content Types lists it under its type (the formats tab; the Inspiration board opens first, as preview36 draws it).
  await page.goto('/content?tab=types');
  await pageReady(page);
  await page.locator('[data-testid="content-type-tile"][data-content-type="feature"]').click();
  await expect(page.locator('[data-testid="content-type-selected"][data-content-type="feature"] [data-testid="content-type-usage"]'))
    .toContainText('Production 205');
  await expect(page.getByTestId('content-types-provenance')).toContainText(`${TOTAL_SEEDED + 1} productions`);

  // A workshop's "Working on" picker offers it.
  await page.goto(`/vendors/${vendorId}`);
  await expect(page.locator(`[data-testid="tprof-working-on-select"] option[value="${lastId}"]`)).toHaveCount(1);

  // Designer House's pickers (research notes) offer it.
  await page.goto('/designer/research');
  await expect(page.locator(`select[aria-label="Tag to production"] option[value="${lastId}"]`)).toHaveCount(1);

  // Designer House's clients (the /api/projects proxy) link it to its house.
  await page.goto('/designer/clients');
  await expect(page.locator(`[data-testid="clients-house"][data-house="${houseId}"]`)).toContainText('Production 205');
});

test('the /api/projects proxy answers every production, not the first page', async ({ page, context }) => {
  const { org, lastId } = await seed205('every-production-proxy');
  await useSession(context, org);
  await page.goto('/projects');
  const r = await page.request.get('/api/projects');
  expect(r.status()).toBe(200);
  const body = await r.json() as { projects: { id: string }[]; nextCursor: string | null };
  expect(body.projects).toHaveLength(TOTAL_SEEDED + 1);
  expect(body.projects.filter((p) => p.id === lastId)).toHaveLength(1);
  expect(body.nextCursor).toBeNull();
});
