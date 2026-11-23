/**
 * DESIGNER HOUSE'S TEAM HIERARCHY, AS PREVIEW36 DRAWS IT (renderDH 16695–16712,
 * hierPW 16714–16720, renderPW 15632–15660) — preview36 completion.
 *
 *   - each hierarchy card carries "To review": the looks waiting for review,
 *     read from look reviews already saved, by the reviewer portal's rule;
 *   - a card opens the production's workspace with the design's six tabs, each
 *     an existing page joined in, with a count only where one was read;
 *   - another organisation's production is not found there.
 *
 * Looks and rounds are seeded in the database as the review desk writes them;
 * every look and round is matched by its id, never by its position.
 */
import { createHash } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';
import { keptMember } from './preview-helpers';
import { seedRecord } from './record-helpers';

interface Seeding { second: string; waiting: string; approved: string; bare: string; noteRound: string }

/** One production with three looks — waiting for review, approved after notes, and no review — and a second with none. */
async function seedLooks(org: Seeded): Promise<Seeding> {
  return withOwner(async (sql) => {
    const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
    const second = await one(sql<{ id: string }[]>`insert into projects (org_id, title, created_at)
      values (${org.orgId}, 'Second Light', now() + interval '1 minute') returning id`);
    const vesna = await one(sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}, ${org.projectId}::uuid, 'VESNA', 'Vesna', 1, 1) returning id`);
    const look = (name: string) => one(sql<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, name)
      values (${org.orgId}, ${org.projectId}::uuid, ${vesna}::uuid, ${name}) returning id`);
    const picture = async (n: number): Promise<string> => {
      const sha = createHash('sha256').update(`hierarchy-e2e-${org.orgId}-${n}`).digest('hex');
      return one(sql<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
        values (${org.orgId}, 'picture', ${`orgs/${org.orgId}/org/${sha}`}, ${sha}, 10, 'image/png', 'look.png', ${org.userId}::uuid) returning id`);
    };
    const waiting = await look('Ball gown');
    const approved = await look('Travel coat');
    const bare = await look('Nightdress');
    await sql`insert into look_reviews (org_id, costume_id, picture_file_id, created_by)
      values (${org.orgId}, ${waiting}::uuid, ${await picture(1)}::uuid, ${org.userId}::uuid)`;
    const review = await one(sql<{ id: string }[]>`insert into look_reviews (org_id, costume_id, picture_file_id, created_by)
      values (${org.orgId}, ${approved}::uuid, ${await picture(2)}::uuid, ${org.userId}::uuid) returning id`);
    const noteRound = await one(sql<{ id: string }[]>`insert into look_review_rounds (org_id, review_id, kind, by_user, as_role, note, created_at)
      values (${org.orgId}, ${review}::uuid, 'notes', ${org.userId}::uuid, 'designer', 'Take the hem up two inches.', now() - interval '5 minutes') returning id`);
    await sql`insert into look_review_rounds (org_id, review_id, kind, by_user, as_role, created_at)
      values (${org.orgId}, ${review}::uuid, 'approved', ${org.userId}::uuid, 'designer', now())`;
    return { second, waiting, approved, bare, noteRound };
  });
}

test.describe('Designer House — team hierarchy', () => {
  let org: Seeded;
  let seeded: Seeding;
  test.beforeEach(async ({ context }) => {
    org = await seedOrg('dh-hier-ws');
    await useSession(context, org);
    seeded = await seedLooks(org);
  });

  test('each card counts the looks waiting for review, and opens the production’s workspace', async ({ page }) => {
    await page.goto('/designer/hierarchy');
    await expect(page.getByTestId('designer-hierarchy-card')).toHaveCount(2);
    const mine = page.locator(`[data-testid="designer-hierarchy-card"][data-project="${org.projectId}"]`);
    const other = page.locator(`[data-testid="designer-hierarchy-card"][data-project="${seeded.second}"]`);
    // The picture waiting for notes counts; the approved look and the look with no picture do not.
    await expect(mine.getByTestId('designer-hierarchy-to-review')).toHaveText('1');
    await expect(other.getByTestId('designer-hierarchy-to-review')).toHaveText('0');

    await expect(mine.getByTestId('designer-hierarchy-open')).toHaveAttribute('href', `/designer/hierarchy/${org.projectId}`);
    await mine.getByTestId('designer-hierarchy-open').click();
    await expect(page).toHaveURL(new RegExp(`/designer/hierarchy/${org.projectId}$`));
    const ws = page.getByTestId('hierarchy-workspace');
    await expect(ws).toHaveAttribute('data-project', org.projectId);
    await expect(ws).toHaveAttribute('data-tab', 'team');
    await expect(page.getByTestId('nav-designer')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('hierarchy-profile')).toHaveAttribute('href', `/projects/${org.projectId}`);
    await expect(page.getByTestId('hierarchy-open-studio')).toBeVisible();
    // The design's six tabs, in its order; a count only where one was read.
    const tabs = page.getByRole('navigation', { name: /team hierarchy$/ }).getByRole('link');
    await expect(tabs).toHaveCount(6);
    expect(await tabs.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid'))))
      .toEqual(['team', 'breakdown', 'looks', 'review', 'script', 'chat'].map((k) => `hierarchy-tab-${k}`));
    await expect(page.getByTestId('hierarchy-tab-looks-count')).toHaveText('3');
    await expect(page.getByTestId('hierarchy-tab-review-count')).toHaveText('1');
    // No script, so the parser has counted no scenes: no figure stands in for one.
    await expect(page.getByTestId('hierarchy-tab-breakdown-count')).toHaveCount(0);
    await expect(page.getByTestId('hierarchy-tab-script-count')).toHaveCount(0);
    await expect(page.getByTestId('hierarchy-tab-chat-count')).toHaveCount(0);
  });

  test('the tabs join the pages that exist: team, scenes and characters, looks, review, script and chat', async ({ page }) => {
    await seedRecord(page, org.projectId, 'team', [
      keptMember('m-lead', 'Meera Iyer', '', 'Costume designer'),
      keptMember('m-asst', 'Rhea Sen', 'm-lead', 'Assistant'),
    ]);

    // Team: the profile's team and hierarchy, and the count of the team kept.
    await page.goto(`/designer/hierarchy/${org.projectId}`);
    await pageReady(page);
    await expect(page.getByTestId('hierarchy-tab-team-count')).toHaveText('2');
    await expect(page.getByTestId('project-team').getByTestId('team-node')).toHaveCount(2);

    // Scenes & Characters: the profile's Scenes and Cast.
    await page.getByTestId('hierarchy-tab-breakdown').click();
    await expect(page.getByTestId('hierarchy-workspace')).toHaveAttribute('data-tab', 'breakdown');
    await expect(page.getByTestId('project-cast-row')).toHaveCount(1);

    // Looks: every look with where its review stands, filtered by status.
    await page.getByTestId('hierarchy-tab-looks').click();
    const looks = page.getByTestId('hws-look');
    await expect(looks).toHaveCount(3);
    await expect(page.locator(`[data-testid="hws-look"][data-look="${seeded.approved}"] [data-testid="hws-look-status"]`)).toHaveText('Approved');
    await expect(page.locator(`[data-testid="hws-look"][data-look="${seeded.bare}"] [data-testid="look-sketch"]`)).toHaveCount(1);
    await pageReady(page);
    await page.getByTestId('hws-filter-approved').click();
    await expect(looks).toHaveCount(1);
    await expect(page.locator(`[data-testid="hws-look"][data-look="${seeded.approved}"]`)).toHaveCount(1);
    await expect(page.locator(`[data-testid="hws-look"][data-look="${seeded.approved}"] [data-testid="hws-look-review"]`))
      .toHaveAttribute('href', `/projects/${org.projectId}/looks?character=${encodeURIComponent(await characterOf(org))}&look=${seeded.approved}`);

    // Review: what waits for review, and the team's notes.
    await page.getByTestId('hierarchy-tab-review').click();
    await expect(page.getByTestId('hws-waiting-count')).toHaveText('1');
    await expect(page.getByTestId('hws-review').getByTestId('hws-look')).toHaveCount(1);
    await expect(page.locator(`[data-testid="hws-review"] [data-testid="hws-look"][data-look="${seeded.waiting}"]`)).toHaveCount(1);
    await expect(page.getByTestId('hws-note')).toHaveCount(1);
    await expect(page.locator(`[data-testid="hws-note"][data-round="${seeded.noteRound}"]`)).toContainText('Take the hem up two inches.');

    // Script: no script yet, said as that.
    await page.getByTestId('hierarchy-tab-script').click();
    await expect(page.getByTestId('hws-no-script')).toBeVisible();

    // Chat: the Discussion room for this production.
    await page.getByTestId('hierarchy-tab-chat').click();
    await expect(page.getByTestId('hierarchy-workspace')).toHaveAttribute('data-tab', 'chat');
    await expect(page.getByTestId('discussion')).toBeVisible();
  });

  test('at 320px wide no tab of the workspace pushes the page sideways', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    for (const [tab, ready] of [
      ['team', 'project-team'], ['breakdown', 'project-cast'], ['looks', 'hws-looks'],
      ['review', 'hws-review'], ['script', 'hws-no-script'], ['chat', 'discussion'],
    ] as const) {
      await page.goto(`/designer/hierarchy/${org.projectId}${tab === 'team' ? '' : `?tab=${tab}`}`);
      await pageReady(page);
      await expect(page.getByTestId(ready), `${tab} did not render`).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `the ${tab} tab scrolls sideways by ${overflow}px at 320px`).toBeLessThanOrEqual(1);
    }
  });

  test('another organisation’s production is not found here', async ({ page }) => {
    const stranger = await seedOrg('dh-hier-elsewhere');
    await page.goto(`/designer/hierarchy/${stranger.projectId}`);
    await expect(page.getByTestId('hierarchy-not-found')).toBeVisible();
    await expect(page.getByTestId('hierarchy-workspace')).toHaveCount(0);
  });
});

async function characterOf(org: Seeded): Promise<string> {
  return withOwner(async (sql) => (await sql<{ id: string }[]>`
    select id from characters where project_id = ${org.projectId}::uuid and normalized = 'VESNA'`)[0]?.id ?? '');
}
