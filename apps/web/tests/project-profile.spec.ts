/**
 * preview36 PHASE 2: A PRODUCTION'S PROFILE AND ITS FULL-PAGE SETUP.
 *
 * What is asserted, and why it is the claim worth checking:
 *
 *   - every profile tab is its own address and lights its own tab;
 *   - the tabs that are the team's records show exactly the rows seeded here
 *     (a cast, two scenes, the places their headings name) — never a guess;
 *   - the setup saves the stored fields for the team (read back from the
 *     database) and its details and team through its records (Update 5);
 *   - a member's manager is held by id, so renaming the manager re-points
 *     nobody;
 *   - a browser-kept reference to a scene the script no longer has says so.
 *
 * Text fields are typed key by key where a row could remount on each
 * keystroke (CLAUDE.md: a test that types one character asserts nothing about
 * that).
 */
import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';
import postgres from 'postgres';

import { PROJECT_TABS } from '../lib/project-tabs';
import { OWNER_URL, seedOrg, seedWarnedScript, useSession, type Seeded } from './fixtures';
import { seedRecord } from './record-helpers';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    return await run(sql);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Two characters; the first played by an actor with a contact. Returns the ids. */
async function seedCast(org: Seeded): Promise<{ vesna: string; dragutin: string; actor: string }> {
  return withSql(async (sql) => {
    const [vesna] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna', 2, 2) returning id`;
    const [dragutin] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}, ${org.projectId}, 'DRAGUTIN MILOSAVLJEVIC', 'Dragutin Milosavljevic', 1, 1) returning id`;
    const [actor] = await sql<{ id: string }[]>`
      insert into performers (org_id, name, created_by, phone, email, agent)
      values (${org.orgId}, 'Ines Calloway', ${org.userId}::uuid, '+44 20 7946 0000', 'ines@example.test', 'North Lane') returning id`;
    await sql`insert into character_performers (character_id, performer_id, org_id, linked_by)
              values (${vesna?.id ?? ''}, ${actor?.id ?? ''}, ${org.orgId}, ${org.userId}::uuid)`;
    return { vesna: vesna?.id ?? '', dragutin: dragutin?.id ?? '', actor: actor?.id ?? '' };
  });
}

test.describe("a production's profile", () => {
  test('every tab is its own address, lights itself, and lights Projects in the sidebar', async ({ page, context }) => {
    const org = await seedOrg('prj-tabs');
    await useSession(context, org);
    // Non-vacuous: the list is the thirteen the design draws (layer 23's PROFILE_TABS),
    // and since Update 4's Phase 8, Look reviews (the design's project workspace "review"),
    // and since Update 5's Prompt 15e, Activity (what changed in this production, and who),
    // and since the teacher's design (2 December 2026), his project view as the Overview.
    expect(PROJECT_TABS.length).toBe(16);
    for (const t of PROJECT_TABS) {
      await page.goto(`/projects/${org.projectId}${t.path}`);
      await expect(page.getByTestId(`project-tab-${t.key}`), t.key).toHaveAttribute('aria-current', 'page');
      await expect(page.getByTestId(`project-body-${t.key}`), t.key).toBeVisible();
      await expect(page.locator('[data-testid="sidebar"] [aria-current="page"]'), t.key).toHaveAttribute('data-testid', 'nav-projects');
    }
  });

  test('a production that is not in this organisation is "not found", and no tab renders', async ({ page, context }) => {
    const org = await seedOrg('prj-missing');
    await useSession(context, org);
    await page.goto(`/projects/${randomUUID()}/cast`);
    await expect(page.getByTestId('project-not-found')).toBeVisible();
    await expect(page.getByTestId('project-body-cast')).toHaveCount(0);
  });

  test("the banner's Team hierarchy opens this production's hierarchy, as preview36's banner does", async ({ page, context }) => {
    const org = await seedOrg('prj-banner-hierarchy');
    await useSession(context, org);
    // The team and its hierarchy are the production's Team tab; its first page is the teacher's project view.
    await page.goto(`/projects/${org.projectId}/team`);
    const link = page.getByTestId('project-team-hierarchy');
    await expect(link).toHaveText('Team hierarchy →');
    await expect(link).toHaveAttribute('href', `/designer/hierarchy/${org.projectId}`);
    await link.click();
    // Identity, not text: the workspace names the production it opened by its id.
    await expect(page.getByTestId('hierarchy-workspace')).toHaveAttribute('data-project', org.projectId);
  });

  test("the cast, the scenes and the script's places are the team's records", async ({ page, context }) => {
    const org = await seedOrg('prj-records');
    await useSession(context, org);
    await seedWarnedScript(org);
    const cast = await seedCast(org);

    await page.goto(`/projects/${org.projectId}/cast`);
    const rows = page.getByTestId('project-cast-row');
    await expect(rows).toHaveCount(2);
    const vesna = page.locator(`[data-testid="project-cast-row"][data-character="${cast.vesna}"]`);
    await expect(vesna).toContainText('Ines Calloway');
    await expect(vesna).toContainText('as Vesna');
    await expect(vesna).toContainText('+44 20 7946 0000');
    await expect(vesna.getByRole('link', { name: 'Call' })).toHaveAttribute('href', 'tel:+442079460000');
    await expect(vesna.getByRole('link', { name: 'Email' })).toHaveAttribute('href', 'mailto:ines@example.test');
    await expect(page.locator(`[data-testid="project-cast-row"][data-character="${cast.dragutin}"]`)).toContainText('No actor linked');
    // The strip above the tabs agrees, by the same ids.
    await expect(page.locator(`[data-testid="project-cast-card"][data-character="${cast.vesna}"]`)).toContainText('Ines Calloway');

    await page.goto(`/projects/${org.projectId}/scenes`);
    await expect(page.getByTestId('project-scene-row')).toHaveCount(2);
    // The script prints 22 and 23: the scenes carry the script's own numbers, unmarked.
    await expect(page.locator('[data-testid="project-scene-row"][data-scene="wfp-0"] [data-testid="scene-label"]')).toHaveText('22');

    await page.goto(`/projects/${org.projectId}/locations`);
    await expect(page.getByTestId('project-script-place')).toHaveCount(2);
    await expect(page.getByTestId('project-script-places')).toContainText('REVISED ROOM 0');
  });

  test('a production past the first page of the list still opens', async ({ page, context }) => {
    const org = await seedOrg('prj-paged');
    await useSession(context, org);
    /* The list is 200 a page, oldest first. With the seed's production, two
       hundred more and this one created last, this one is on page two. Read
       from page one alone, it was "not found". */
    const late = await withSql(async (sql) => {
      await sql`insert into projects (org_id, title, created_at)
                select ${org.orgId}, 'Filler ' || n, now() + make_interval(secs => n) from generate_series(1, 200) as n`;
      const [p] = await sql<{ id: string }[]>`
        insert into projects (org_id, title, created_at) values (${org.orgId}, 'Page Two Feature', now() + interval '1 hour') returning id`;
      return p?.id ?? '';
    });
    await page.goto(`/projects/${late}`);
    await expect(page.getByTestId('pc-project')).toHaveAttribute('data-project', late);
    await expect(page.getByTestId('project-not-found')).toHaveCount(0);
  });

  test("the production house tab names the house's place, and says when none was recorded", async ({ page, context }) => {
    const org = await seedOrg('prj-house');
    await useSession(context, org);
    const [placed, bare] = await withSql(async (sql) => {
      const [a] = await sql<{ id: string }[]>`
        insert into production_houses (org_id, name, created_by, city, founded_year)
        values (${org.orgId}, 'Harbourside Pictures', ${org.userId}::uuid, 'Kochi', 2011) returning id`;
      const [b] = await sql<{ id: string }[]>`
        insert into production_houses (org_id, name, created_by)
        values (${org.orgId}, 'Quiet Reel', ${org.userId}::uuid) returning id`;
      return [a?.id ?? '', b?.id ?? ''];
    });
    /* The directory's list carries no city. Read from it alone, the tab said
       "not recorded" of every house, including this one. */
    await withSql((sql) => sql`update projects set production_house_id = ${placed}::uuid where id = ${org.projectId}::uuid`);
    await page.goto(`/projects/${org.projectId}/house`);
    await expect(page.getByTestId('project-house')).toContainText('Harbourside Pictures');
    await expect(page.getByTestId('project-house-place')).toHaveText('Kochi · est. 2011');
    // The setup's picker reads the same place.
    await page.goto(`/projects/${org.projectId}/edit`);
    await expect(page.getByTestId('setup-house').locator(`option[value="${placed}"]`)).toHaveText('Harbourside Pictures · Kochi');

    await withSql((sql) => sql`update projects set production_house_id = ${bare}::uuid where id = ${org.projectId}::uuid`);
    await page.goto(`/projects/${org.projectId}/house`);
    await expect(page.getByTestId('project-house-place')).toHaveText('City and founding year not recorded');
  });

  test('a reporting loop is refused when saved, and the tree draws each member once', async ({ page, context }) => {
    const org = await seedOrg('prj-loop');
    await useSession(context, org);
    await page.goto(`/projects/${org.projectId}/team`);
    const member = (id: string, name: string, reportsToId: string): Record<string, string> => ({
      id, name, role: '', department: 'Costume', mobile: '', city: '', from: '', to: '', reportsToId,
    });
    await seedRecord(page, org.projectId, 'team', [member('m-a', 'Asha', ''), member('m-b', 'Bilal', 'm-a'), member('m-c', 'Chitra', 'm-a')]);
    /* Update 4 kept the team in the browser, where A → B → A could be saved
       and the tree had to cope. The server refuses the loop, with a sentence. */
    const loop = await page.request.put(`/api/project-records/${org.projectId}/records/team`, {
      data: { items: [member('m-a', 'Asha', 'm-b'), member('m-b', 'Bilal', 'm-a'), member('m-c', 'Chitra', 'm-a')], removed: [] },
    });
    expect(loop.status()).toBe(400);
    expect((await loop.json() as { error: string }).error).toBe('a team member cannot report to someone who reports to them');
    await page.reload();
    await expect(page.getByTestId('team-card')).toHaveCount(3);
    await expect(page.getByTestId('team-node')).toHaveCount(3);
    for (const id of ['m-a', 'm-b', 'm-c']) {
      await expect(page.locator(`[data-testid="team-node"][data-member="${id}"]`), id).toHaveCount(1);
    }
  });

  test('a scene a song points at that the script no longer has is said, not dropped', async ({ page, context }) => {
    const org = await seedOrg('prj-stale');
    await useSession(context, org);
    await seedWarnedScript(org);
    /* The shared fixture's fingerprints (`wfp-0`) are not the shape a parse
       produces, and a stored scene key is refused unless it is (Update 5:
       `p:` plus hex, as scene_analyses requires). This spec gives its own
       scenes real-shaped fingerprints; the fixture is left for its other users. */
    const live = 'aaaaaaaaaaaaaaaa';
    const gone = 'bbbbbbbbbbbbbbbb';
    await withSql((sql) => sql`update scenes set fingerprint = ${live} where project_id = ${org.projectId}::uuid and fingerprint = 'wfp-0'`);
    await page.goto(`/projects/${org.projectId}/songs`);
    await seedRecord(page, org.projectId, 'songs', [
      { id: 'song-live', title: 'Winter Waltz', sceneKey: `p:${live}`, singer: '', choreographer: '', looks: '2', youtube: '', audioFileId: '', audioName: '' },
      { id: 'song-gone', title: 'Lost Reel', sceneKey: `p:${gone}`, singer: '', choreographer: '', looks: '', youtube: '', audioFileId: '', audioName: '' },
    ]);
    await page.reload();
    await expect(page.getByTestId('project-song')).toHaveCount(2);
    await expect(page.locator('[data-song="song-live"]')).toContainText('22 · INT. REVISED ROOM 0 - NIGHT');
    await expect(page.locator('[data-song="song-gone"]')).toContainText('Its scene is no longer in the script');
  });
});

test.describe("a production's setup", () => {
  test('+ New Project opens the teacher\'s step-by-step wizard, and the full-page setup is one link away', async ({ page, context }) => {
    const org = await seedOrg('prj-new-link');
    await useSession(context, org);
    await page.goto('/designer');
    await page.getByTestId('sidebar-new-project').click();
    await expect(page).toHaveURL(/\/projects\/new$/);
    await expect(page.getByTestId('pc-wizard')).toHaveAttribute('data-step', '0');
    await page.getByTestId('pcw-full-setup').click();
    await expect(page).toHaveURL(/\/projects\/new\/setup$/);
    await expect(page.getByTestId('project-setup')).toHaveAttribute('data-mode', 'new');
  });

  test('creating one saves its name, director, details and team for the team', async ({ page, context }) => {
    const org = await seedOrg('prj-create');
    await useSession(context, org);
    await page.goto('/projects/new/setup');
    await expect(page.getByTestId('setup-save')).toBeEnabled();

    await page.getByTestId('setup-title').pressSequentially('Harbour Lights');
    await page.getByTestId('setup-director').pressSequentially('A. Rao');
    await page.getByTestId('setup-language').pressSequentially('Hindi');
    await page.getByTestId('setup-logline').fill('A lighthouse keeper keeps one light burning through a strike.');

    await page.getByTestId('setup-tab-team').click();
    await page.getByTestId('setup-add-member').click();
    await page.getByTestId('setup-add-member').click();
    const members = page.getByTestId('setup-member');
    await expect(members).toHaveCount(2);
    /* A new row's only handle is where it was added, so its id is read once —
       after the count proves both rows are there — and used from then on. */
    const [meeraId, rheaId] = await members.evaluateAll((rows) => rows.map((r) => r.getAttribute('data-member') ?? ''));
    expect(meeraId).toMatch(/.+/);
    expect(rheaId).toMatch(/.+/);
    const meera = page.locator(`[data-testid="setup-member"][data-member="${meeraId}"]`);
    const rhea = page.locator(`[data-testid="setup-member"][data-member="${rheaId}"]`);
    // Typed key by key: a row keyed on what is being typed would lose focus after the first key.
    await meera.getByTestId('member-name').pressSequentially('Meera');
    await meera.getByTestId('member-role').pressSequentially('Producer');
    await rhea.getByTestId('member-name').pressSequentially('Rhea');
    await expect(rhea.getByTestId('member-name')).toHaveValue('Rhea');
    await rhea.getByTestId('member-reports-to').selectOption({ label: 'Meera' });

    await page.getByTestId('setup-tab-budget').click();
    await page.getByTestId('setup-designer-fee').fill('1200000');
    await page.getByTestId('setup-designer-excl').check();
    // The rate is filled in where it can be seen, not assumed.
    await expect(page.getByTestId('setup-gst')).toHaveValue('18');

    await page.getByTestId('setup-save').click();
    await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
    const id = new URL(page.url()).pathname.split('/')[2] ?? '';

    // Saved for the team: read back from the database, not from the screen.
    const rows = await withSql((sql) => sql<{ title: string; director: string | null }[]>`
      select title, director from projects where id = ${id}::uuid and org_id = ${org.orgId}::uuid`);
    expect(rows).toEqual([{ title: 'Harbour Lights', director: 'A. Rao' }]);

    // Saved for the team: the details and the team are rows, not browser storage.
    const team = await withSql((sql) => sql<{ name: string }[]>`
      select name from project_team_members where project_id = ${id}::uuid order by position`);
    expect(team.map((t) => t.name)).toEqual(['Meera', 'Rhea']);
    // The save lands on the teacher's project view; the team is its Team tab.
    await expect(page.getByTestId('pc-project')).toHaveAttribute('data-project', id);
    await page.goto(`/projects/${id}/team`);
    await expect(page.getByTestId('project-logline')).toHaveText('A lighthouse keeper keeps one light burning through a strike.');
    await expect(page.getByTestId('project-kept')).toContainText('Hindi');
    await expect(page.getByTestId('team-card')).toHaveCount(2);
    // The hierarchy: Rhea is drawn under Meera — by their ids, the same ones the setup minted.
    const meeraNode = page.locator(`[data-testid="team-node"][data-member="${meeraId}"]`);
    await expect(meeraNode.locator(`[data-testid="team-node"][data-member="${rheaId}"]`)).toContainText('Rhea');

    await page.reload();
    await expect(page.getByTestId('team-card')).toHaveCount(2);

    // Renaming the manager re-points nobody: the report is held by id.
    await page.goto(`/projects/${id}/edit?tab=team`);
    await expect(page.getByTestId('setup-member')).toHaveCount(2);
    const meeraName = page.locator(`[data-testid="setup-member"][data-member="${meeraId}"]`).getByTestId('member-name');
    /* Typed after the name, as a person clicking after it would. A focused
       field's caret is at its start, and End does not move it on a Mac (it
       scrolls), so " Iyer" landed in front: " IyerMeera". The caret is put at
       the end directly. */
    await meeraName.focus();
    await meeraName.evaluate((el) => { if (el instanceof HTMLInputElement) el.setSelectionRange(el.value.length, el.value.length); });
    await meeraName.pressSequentially(' Iyer');
    await expect(meeraName).toHaveValue('Meera Iyer');
    await page.getByTestId('setup-save').click();
    await expect(page).toHaveURL(new RegExp(`/projects/${id}$`));
    await page.goto(`/projects/${id}/team`);
    await expect(meeraNode).toContainText('Meera Iyer');
    await expect(meeraNode.locator(`[data-testid="team-node"][data-member="${rheaId}"]`)).toContainText('Rhea');

    // The fee with its GST, on the Budget tab.
    await page.goto(`/projects/${id}/budget`);
    await expect(page.getByTestId('project-fees')).toContainText('₹12,00,000 + ₹2,16,000 GST at 18% = ₹14,16,000');
  });

  test('the merchandise plan adds up its pieces and prints on letterhead', async ({ page, context }) => {
    const org = await seedOrg('prj-merch');
    await useSession(context, org);
    await page.goto(`/projects/${org.projectId}/edit?tab=merch`);
    await expect(page.getByTestId('setup-save')).toBeEnabled();
    await page.getByTestId('setup-add-piece').click();
    const piece = page.getByTestId('setup-piece');
    await expect(piece).toHaveCount(1);
    await piece.getByTestId('piece-name').pressSequentially('Regiment crest tee');
    await piece.getByTestId('piece-size-S').fill('10');
    await piece.getByTestId('piece-size-M').fill('5');
    await piece.getByTestId('piece-unit').fill('450');
    await expect(piece.getByTestId('piece-total')).toHaveText('15 pcs · ₹6,750');
    await page.getByTestId('setup-save').click();
    await expect(page).toHaveURL(new RegExp(`/projects/${org.projectId}$`));

    await page.goto(`/projects/${org.projectId}/merch`);
    await expect(page.getByTestId('merch-item')).toHaveCount(1);
    await expect(page.getByTestId('merch-summary')).toHaveText('1 item · 15 pieces · ₹6,750 budgeted');
    await page.getByTestId('merch-review-approved').click();
    await expect(page.getByTestId('merch-review-approved')).toHaveAttribute('aria-pressed', 'true');
    // The change is saved on the server before the sheet is opened: the toast comes after the save answers.
    await expect(page.getByText('Marked approved')).toBeVisible();

    await page.getByTestId('merch-print').click();
    await expect(page.getByTestId('merch-sheet')).toContainText('Regiment crest tee');
    await expect(page.getByTestId('merch-sheet')).toContainText('total budget ₹6,750');
    await expect(page.getByTestId('merch-sheet')).toContainText('Approved');
  });
});
