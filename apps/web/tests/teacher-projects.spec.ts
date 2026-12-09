/**
 * THE TEACHER'S PROJECTS ("CostumeAI · Projects, Characters & Scene Studio",
 * 2 December 2026): the Projects tab, his seven-step new-project wizard, the
 * project view, and "Edit the brief".
 *
 * Asserted against the database, not only the screen: what the wizard saves
 * is read back from the rows it wrote — the production, its house and city,
 * its brief, its team under their departments, the star cast as planned
 * (and NO character from it), the budget's target — and an edit keeps what
 * the wizard does not ask.
 */
import { expect, test } from '@playwright/test';

import { cutOffAtRight, squeezedText } from './cut-off';
import { expectBreakdown, fixturePath, pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

test('the Projects tab: his sixteen kinds of work, and a card per production with its own figures', async ({ page, context }) => {
  const org = await seedOrg('pc-grid');
  await useSession(context, org);
  const other = await withOwner(async (sql) => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title, content_type, status) values (${org.orgId}, 'Saffron Lane', 'tv_commercial', 'shooting') returning id`;
    await sql`insert into project_details (org_id, project_id, created_by, planned_scenes) values (${org.orgId}, ${p?.id ?? ''}::uuid, ${org.userId}::uuid, 6)`;
    return p?.id ?? '';
  });
  await page.goto('/projects');
  await pageReady(page);
  await expect(page.getByTestId('pc-type')).toHaveCount(16);
  await expect(page.locator('[data-testid="pc-type"][data-type="wedding"]')).toHaveAttribute('href', '/projects/new?type=wedding');

  const mine = page.locator(`[data-testid="project-card"][data-project="${org.projectId}"]`);
  // The production the session is in: his "Active", carrying its own status (the seed's is Development).
  await expect(mine.getByTestId('project-card-active')).toHaveText('Active · Development');
  // No script and no estimate: "no script yet", never 0 scenes; no budget target set.
  await expect(mine.getByTestId('project-card-figures')).toHaveText('no script yet · 0 characters · no target yet');
  const theirs = page.locator(`[data-testid="project-card"][data-project="${other}"]`);
  await expect(theirs.getByTestId('project-card-type')).toHaveText('TV commercial');
  await expect(theirs.getByTestId('project-card-status')).toHaveText('Shooting');
  await expect(theirs.getByTestId('project-card-figures')).toHaveText('~6 scenes, estimated · 0 characters · no target yet');
  await expect(page.getByTestId('projects-new')).toHaveAttribute('href', '/projects/new');
});

test('his wizard saves the production, its house, brief, team, planned star cast and wardrobe target', async ({ page, context }) => {
  const org = await seedOrg('pc-wizard');
  await useSession(context, org);
  await page.goto('/projects/new?type=wedding');
  await pageReady(page);
  const wiz = page.getByTestId('pc-wizard');
  await expect(wiz.locator('[data-testid="pcw-type"][data-type="wedding"]')).toHaveAttribute('aria-checked', 'true');
  // His follow-up question for a wedding.
  await wiz.getByTestId('pcw-sub').filter({ hasText: 'Sangeet' }).click();
  await expect(wiz.getByTestId('pcw-next')).toBeDisabled();
  await wiz.getByTestId('pcw-title').pressSequentially('Monsoon Sangeet');
  await wiz.getByTestId('pcw-genre').pressSequentially('Celebration');
  await wiz.getByTestId('pcw-about').pressSequentially('A two-day sangeet for 300 guests.');
  // The brief beside the wizard fills in as it is typed.
  await expect(page.getByTestId('pcw-summary').getByTestId('pc-brief')).toContainText('Monsoon Sangeet');
  await wiz.getByTestId('pcw-next').click();

  await wiz.getByTestId('pcw-house').pressSequentially('Harbourside Events');
  await expect(wiz.getByTestId('pcw-house-note')).toHaveText('New — it is added to your directory.');
  await wiz.getByTestId('pcw-city').pressSequentially('Kochi');
  await wiz.getByTestId('pcw-director').pressSequentially('A. Rao');
  await wiz.getByTestId('pcw-email').pressSequentially('desk@harbourside.example');
  await wiz.getByTestId('pcw-next').click();

  await wiz.getByTestId('pcw-member-name').pressSequentially('Meera Iyer');
  await wiz.getByTestId('pcw-member-role').selectOption('Producer');
  await wiz.getByTestId('pcw-member-add').click();
  await wiz.getByTestId('pcw-member-name').pressSequentially('Rhea Das');
  await wiz.getByTestId('pcw-member-role').selectOption('Costume assistant');
  await wiz.getByTestId('pcw-member-add').click();
  await expect(wiz.getByTestId('pcw-member')).toHaveCount(2);
  await wiz.getByTestId('pcw-next').click();

  // A star with no character is refused in words, and nothing is added.
  await wiz.getByTestId('pcw-star-actor').pressSequentially('Anika Rao');
  await wiz.getByTestId('pcw-star-add').click();
  await expect(wiz.getByTestId('pcw-note')).toHaveText('Add the actor and the character');
  await expect(wiz.getByTestId('pcw-star')).toHaveCount(0);
  await wiz.getByTestId('pcw-star-character').pressSequentially('VESNA');
  await wiz.getByTestId('pcw-star-billing').selectOption('Supporting');
  await wiz.getByTestId('pcw-star-add').click();
  await expect(wiz.getByTestId('pcw-star')).toHaveCount(1);
  await wiz.getByTestId('pcw-next').click();

  await wiz.getByTestId('pcw-scenes').fill('24');
  await wiz.getByTestId('pcw-days').fill('2');
  await wiz.getByTestId('pcw-next').click();

  await wiz.getByTestId('pcw-pbud').fill('2000000');
  await wiz.getByTestId('pcw-wmode-pct').click();
  await wiz.getByTestId('pcw-pct').fill('12.5');
  await expect(wiz.getByTestId('pcw-wcalc')).toHaveText('= ₹2,50,000');
  // The mix is saved only once a slider is moved.
  await expect(page.getByTestId('pcw-summary').getByTestId('pc-brief-mix-unset')).toBeVisible();
  await wiz.locator('[data-testid="pcw-mix"][data-mix="mixRent"]').fill('50');
  await expect(page.getByTestId('pcw-summary').getByTestId('pc-brief-mix-unset')).toHaveCount(0);
  await wiz.getByTestId('pcw-fitting').fill('2027-01-10');
  await wiz.getByTestId('pcw-next').click();

  await expect(wiz).toHaveAttribute('data-step', '6');
  await wiz.getByTestId('pcw-remarks').pressSequentially('Family looks across both days.');
  await wiz.getByTestId('pcw-create').click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  const id = new URL(page.url()).pathname.split('/')[2] ?? '';

  const rows = await withOwner(async (sql) => ({
    project: await sql<{ title: string; content_type: string; director: string; house: string; city: string }[]>`
      select p.title, p.content_type, p.director, h.name as house, h.city from projects p join production_houses h on h.id = p.production_house_id where p.id = ${id}::uuid`,
    details: await sql<Record<string, unknown>[]>`
      select genre, category, logline, contact_email, planned_scenes, shoot_days, wardrobe_percent::text, movie_budget_minor::text, first_fitting_on::text,
             remarks, mix_rent, mix_buy, mix_mtm, mix_inhouse, mix_upcycle from project_details where project_id = ${id}::uuid`,
    team: await sql<{ name: string; role: string; department: string }[]>`select name, role, department from project_team_members where project_id = ${id}::uuid order by name`,
    stars: await sql<{ actor: string; character_name: string; billing: string }[]>`select actor, character_name, billing from project_star_cast where project_id = ${id}::uuid`,
    characters: await sql<{ n: number }[]>`select count(*)::int as n from characters where project_id = ${id}::uuid`,
    target: await sql<{ target_minor: string }[]>`select target_minor::text from budget_settings where project_id = ${id}::uuid`,
  }));
  expect(rows.project).toEqual([{ title: 'Monsoon Sangeet', content_type: 'wedding', director: 'A. Rao', house: 'Harbourside Events', city: 'Kochi' }]);
  expect(rows.details).toEqual([{
    genre: 'Celebration', category: 'Sangeet', logline: 'A two-day sangeet for 300 guests.', contact_email: 'desk@harbourside.example',
    planned_scenes: 24, shoot_days: 2, wardrobe_percent: '12.50', movie_budget_minor: '200000000', first_fitting_on: '2027-01-10',
    remarks: 'Family looks across both days.', mix_rent: 50, mix_buy: 25, mix_mtm: 30, mix_inhouse: 10, mix_upcycle: 5,
  }]);
  expect(rows.team).toEqual([
    { name: 'Meera Iyer', role: 'Producer', department: 'Production' },
    { name: 'Rhea Das', role: 'Costume assistant', department: 'Costume' },
  ]);
  expect(rows.stars).toEqual([{ actor: 'Anika Rao', character_name: 'VESNA', billing: 'Supporting' }]);
  expect(rows.characters).toEqual([{ n: 0 }]);
  expect(rows.target).toEqual([{ target_minor: '25000000' }]);

  // His project view, on those rows. The new production is the one you are in.
  const view = page.getByTestId('pc-project');
  await expect(view.getByTestId('pc-stat-scenes')).toHaveText('~24');
  await expect(view.getByTestId('pc-stat-team')).toHaveText('2');
  await expect(view.getByTestId('pc-stat-target')).toHaveText('₹2,50,000');
  await expect(view.getByTestId('pc-project-star')).toHaveText('Anika Rao plays VESNA · Supporting');
  await expect(view.getByTestId('pc-project-mix')).toContainText('Rent 42% · ₹1,04,167');
  await expect(view.getByTestId('pc-project-no-characters')).toBeVisible();
  const milestone = (label: string) => view.getByTestId('pc-milestone').filter({ hasText: label });
  await expect(milestone('Brief and team set')).toHaveAttribute('data-done', 'true');
  await expect(milestone('Star cast added')).toHaveAttribute('data-done', 'true');
  await expect(milestone('Script uploaded')).toHaveAttribute('data-done', 'false');
  await expect(milestone('First fitting')).toContainText('2027-01-10');
  // A new production starts in Development (projects.status defaults to it), and the active pill carries that.
  // His 4 December page: the status rides on the cover.
  await expect(view.getByTestId('pc-cover-status')).toHaveText('Active · Development');
});

test('Edit the brief changes what it asks and keeps what it does not', async ({ page, context }) => {
  const org = await seedOrg('pc-edit');
  await useSession(context, org);
  await withOwner(async (sql) => {
    await sql`insert into project_details (org_id, project_id, created_by, genre, designer_fee_minor, season)
              values (${org.orgId}, ${org.projectId}::uuid, ${org.userId}::uuid, 'Thriller', 120000000, 'S1')`;
    await sql`insert into project_team_members (org_id, project_id, client_id, name, role, department, mobile, created_by)
              values (${org.orgId}, ${org.projectId}::uuid, 'm-keep', 'Kept Person', 'Producer', 'Production', '+91 90000 00000', ${org.userId}::uuid),
                     (${org.orgId}, ${org.projectId}::uuid, 'm-go', 'Leaving Person', 'Accountant', 'Production', null, ${org.userId}::uuid)`;
  });
  await page.goto(`/projects/${org.projectId}`);
  await pageReady(page);
  await page.getByTestId('pc-edit-brief').click();
  await expect(page).toHaveURL(new RegExp(`/projects/${org.projectId}/brief$`));
  await pageReady(page);
  const wiz = page.getByTestId('pc-wizard');
  await expect(wiz.getByTestId('pcw-genre')).toHaveValue('Thriller');
  await wiz.getByTestId('pcw-genre').fill('');
  await wiz.getByTestId('pcw-genre').pressSequentially('Noir');
  // Every step is open in an edit: straight to the team.
  await wiz.locator('[data-testid="pcw-step"][data-step="2"] [role="button"]').click();
  await expect(wiz.getByTestId('pcw-member')).toHaveCount(2);
  await wiz.getByRole('button', { name: 'Remove Leaving Person' }).click();
  await wiz.locator('[data-testid="pcw-step"][data-step="6"] [role="button"]').click();
  await wiz.getByTestId('pcw-create').click();
  await expect(page).toHaveURL(new RegExp(`/projects/${org.projectId}$`));
  const after = await withOwner(async (sql) => ({
    d: await sql<{ genre: string; designer_fee_minor: string; season: string }[]>`select genre, designer_fee_minor::text, season from project_details where project_id = ${org.projectId}::uuid`,
    t: await sql<{ name: string; mobile: string | null }[]>`select name, mobile from project_team_members where project_id = ${org.projectId}::uuid`,
  }));
  expect(after.d).toEqual([{ genre: 'Noir', designer_fee_minor: '120000000', season: 'S1' }]);
  // The kept member's mobile, which the wizard never shows, is untouched.
  expect(after.t).toEqual([{ name: 'Kept Person', mobile: '+91 90000 00000' }]);
});

test('a production’s page at a phone’s width: the title clears its tags, and nothing is cut off at the right edge', async ({ page, context }) => {
  test.setTimeout(150_000);
  const org = await seedOrg('pc-phone-production');
  await useSession(context, org);
  // A parsed script, so the page holds what once widened it past a phone: character cards, and scenes whose
  // long slugs sit in Connected. (The sideways check passed throughout: the cover's overflow hid the rest.)
  await page.goto('/scene');
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/projects/${org.projectId}`);
  await pageReady(page);
  await expect(page.getByTestId('pc-character')).not.toHaveCount(0);
  await expect(page.getByTestId('pc-project-stats')).toBeVisible();
  await expect.poll(() => cutOffAtRight(page, 'main#main')).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  // The title, on two lines at this width, starts below its type and status tags rather than over them.
  await expect.poll(async () => {
    const title = await page.getByTestId('pc-project-cover').locator('.pc-ptl').boundingBox();
    const tags = [await page.getByTestId('pc-project-type').boundingBox(), await page.getByTestId('pc-cover-status').boundingBox()];
    if (title === null || tags.some((t) => t === null)) return -1;
    return Math.min(...tags.map((t) => Math.round(title.y - ((t?.y ?? 0) + (t?.height ?? 0)))));
  }).toBeGreaterThanOrEqual(0);
});

/* On a 1366px laptop the question column had 295px beside the side menu, and his kinds of work stood three a row in
   78px cards, "Fashion / product shoot" four lines tall (the UI sweep, 9 December 2026). Each of the sixteen holds its
   name in two lines at most, at the width a laptop gives the page and at the edge of his own breakpoint. */
for (const width of [1349, 1263]) {
  test(`the wizard's kinds of work at ${width}px: every name in two lines at most`, async ({ page, context }) => {
    const org = await seedOrg(`pc-wizard-${width}`);
    await useSession(context, org);
    await page.setViewportSize({ width, height: 768 });
    await page.goto('/projects/new');
    await pageReady(page);
    const names = page.locator('[data-testid="pcw-type"] b');
    await expect(names).toHaveCount(16);
    await expect.poll(() => names.evaluateAll((bs) => bs.filter((b) => {
      const s = getComputedStyle(b);
      const line = Number.isNaN(parseFloat(s.lineHeight)) ? parseFloat(s.fontSize) * 1.2 : parseFloat(s.lineHeight);
      return b.getBoundingClientRect().height > line * 2.5;
    }).map((b) => b.textContent))).toEqual([]);
    await expect.poll(() => squeezedText(page, 'main#main')).toEqual([]);
    await expect.poll(() => cutOffAtRight(page, 'main#main')).toEqual([]);
  });
}
