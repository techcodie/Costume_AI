/**
 * preview36 PHASE 3: THE DISCUSSION ROOM.
 *
 * What is asserted, and why it is the claim worth checking:
 *
 *   - the page says it is not connected, at the top and under the composer,
 *     and its sidebar item carries the Preview tag;
 *   - a group is made of the production's people by their keys (`actor:<id>`,
 *     `team:<id>`), through preview36's quick-add chips, and a chip with
 *     nobody behind it is off rather than selecting nothing;
 *   - a message, a picture, its decisions (who, and in order) and a comment
 *     are kept in this browser and come back after a reload, opened by the
 *     group's id;
 *   - a member added by key is in the group, and one who leaves the team is
 *     named as gone, not dropped.
 *
 * Text is typed key by key (CLAUDE.md: a one-character test asserts nothing
 * about a field that loses focus).
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { png, withOwner } from './moodboard-helpers';
import { keptMember } from './preview-helpers';
import { seedRecord } from './record-helpers';

test('a group is made from the production’s people, and keeps its messages, pictures and decisions in this browser', async ({ page, context }) => {
  const org = await seedOrg('room-group');
  await useSession(context, org);
  const actor = await withOwner(async (sql) => {
    const [c] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna', 1, 1) returning id`;
    const [a] = await sql<{ id: string }[]>`
      insert into performers (org_id, name, created_by) values (${org.orgId}, 'Ines Calloway', ${org.userId}::uuid) returning id`;
    await sql`insert into character_performers (character_id, performer_id, org_id, linked_by)
              values (${c?.id ?? ''}, ${a?.id ?? ''}, ${org.orgId}, ${org.userId}::uuid)`;
    return a?.id ?? '';
  });

  await page.goto('/discussion');
  await expect(page.getByTestId('nav-discussion')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('sidebar-preview-discussion')).toHaveText('Preview');
  await expect(page.getByTestId('room-not-connected')).toContainText('Not connected yet');
  await expect(page.getByTestId('room-no-groups')).toBeVisible();
  await seedRecord(page, org.projectId, 'team', [keptMember('m-lead', 'Meera Iyer', '', 'Costume designer')]);
  await page.reload();

  await page.getByTestId('room-new').click();
  const name = page.getByTestId('room-new-name');
  await name.pressSequentially('Ball sequence');
  await expect(name).toHaveValue('Ball sequence');
  // Nobody on this production is a tailor yet, so that chip is off, not a no-op.
  await expect(page.getByTestId('room-quick-tailors')).toBeDisabled();
  await page.getByTestId('room-quick-cast').click();
  await page.getByTestId('room-quick-costume').click();
  await expect(page.locator(`[data-testid="room-new-person"][data-person="actor:${actor}"]`)).toBeChecked();
  await expect(page.locator('[data-testid="room-new-person"][data-person="team:m-lead"]')).toBeChecked();
  await expect(page.getByTestId('room-create')).toHaveText('Create group (3)');
  await page.getByTestId('room-create').click();

  const thread = page.getByTestId('room-thread');
  await expect(thread.getByTestId('room-member')).toHaveCount(3);
  await expect(thread.locator(`[data-testid="room-member"][data-person="actor:${actor}"]`)).toHaveText('Ines Calloway');
  await expect(thread.locator('[data-testid="room-member"][data-person="team:m-lead"]')).toHaveText('Meera Iyer');
  await expect(page.getByTestId('room-group')).toHaveCount(1);
  const groupId = await page.getByTestId('room-group').getAttribute('data-group') ?? '';
  expect(groupId).toMatch(/.+/);

  const text = page.getByTestId('room-text');
  await text.pressSequentially('Fittings move to Thursday.');
  await page.getByTestId('room-send').click();
  await expect(page.getByTestId('room-message')).toHaveCount(1);
  await expect(page.getByTestId('room-message')).toContainText('Fittings move to Thursday.');
  await expect(page.getByTestId('room-send-note')).toContainText('nobody in the group receives it');

  // A picture with a caption: awaiting review, approved, then rejected; the record keeps both, in order.
  await page.getByTestId('room-attach').setInputFiles({ name: 'coat.png', mimeType: 'image/png', buffer: png(8, 8, [120, 40, 40]) });
  await expect(page.getByTestId('room-picture-ready')).toContainText('coat.png');
  await text.pressSequentially('The revised coat');
  await page.getByTestId('room-send').click();
  await expect(page.getByTestId('room-message')).toHaveCount(2);
  const picture = page.getByTestId('room-message').filter({ has: page.getByTestId('room-review-state') });
  await expect(picture).toHaveCount(1);
  await expect(picture.getByTestId('room-review-state')).toHaveText('Awaiting review');
  await picture.getByTestId('room-approve').click();
  await expect(picture.getByTestId('room-review-state')).toHaveText(/^Approved by You · /);
  await picture.getByTestId('room-reject').click();
  await expect(picture.getByTestId('room-review-state')).toHaveText(/^Rejected by You · /);
  await expect(picture.getByTestId('room-approve')).toHaveAttribute('aria-pressed', 'false');
  // The whole record, in the order it was made.
  await expect(picture.getByTestId('room-decisions').locator('li')).toHaveText([/^You approved · /, /^You rejected · /]);

  const comment = picture.getByTestId('room-comment-text');
  await comment.pressSequentially('Collar is a touch tight.');
  await expect(comment).toHaveValue('Collar is a touch tight.');
  await picture.getByTestId('room-comment-post').click();
  await expect(picture.getByTestId('room-comment')).toHaveCount(1);
  await expect(picture.getByTestId('room-comment')).toContainText('Collar is a touch tight.');

  // Kept: after a reload the group is opened by its id, with all of it there.
  await page.reload();
  await page.locator(`[data-testid="room-group"][data-group="${groupId}"]`).click();
  await expect(page.getByTestId('room-message')).toHaveCount(2);
  const again = page.getByTestId('room-message').filter({ has: page.getByTestId('room-review-state') });
  await expect(again.getByTestId('room-review-state')).toHaveText(/^Rejected by You · /);
  await expect(again.getByTestId('room-comment')).toContainText('Collar is a touch tight.');
  await expect(again.getByRole('img', { name: 'The revised coat' })).toBeVisible();
});

test('a member is added by their key, and one who leaves the team is named as gone, not dropped', async ({ page, context }) => {
  const org = await seedOrg('room-members');
  await useSession(context, org);
  await page.goto('/discussion');
  await expect(page.getByTestId('room-no-groups')).toBeVisible();
  const director = { ...keptMember('m-dir', 'Bilal Khan', '', 'Director'), department: 'Direction' };
  await seedRecord(page, org.projectId, 'team', [keptMember('m-asha', 'Asha Rao', '', 'Assistant'), director]);
  await page.reload();

  await page.getByTestId('room-new').click();
  await page.getByTestId('room-new-name').pressSequentially('Fittings');
  await page.getByTestId('room-quick-costume').click();
  await expect(page.locator('[data-testid="room-new-person"][data-person="team:m-dir"]')).not.toBeChecked();
  await page.getByTestId('room-create').click();
  const thread = page.getByTestId('room-thread');
  await expect(thread.getByTestId('room-member')).toHaveCount(2);
  await expect(page.getByTestId('room-group')).toHaveCount(1);
  const groupId = await page.getByTestId('room-group').getAttribute('data-group') ?? '';
  expect(groupId).toMatch(/.+/);

  await page.getByTestId('room-add-member').selectOption('team:m-dir');
  await page.getByTestId('room-add').click();
  await expect(thread.getByTestId('room-member')).toHaveCount(3);
  await expect(thread.locator('[data-testid="room-member"][data-person="team:m-dir"]')).toHaveText('Bilal Khan');

  // Asha leaves the team; the group still holds her place and says so.
  // Asha leaves the team: removed by her id, as the setup's Remove sends it.
  await seedRecord(page, org.projectId, 'team', [director], ['m-asha']);
  await page.reload();
  await page.locator(`[data-testid="room-group"][data-group="${groupId}"]`).click();
  await expect(thread.getByTestId('room-member')).toHaveCount(3);
  await expect(thread.locator('[data-testid="room-member"][data-person="team:m-asha"]')).toHaveText('Someone no longer on this production');
});
