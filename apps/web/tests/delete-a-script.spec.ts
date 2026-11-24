/**
 * DELETING A SCRIPT, FROM THE SCREEN — the control `DELETE /v1/scripts/:id`
 * (migration 0078) never had.
 *
 * `apps/api/test/script-delete.test.ts` proves the route: the refusals, the
 * cascade, the storage objects, the audit row. This proves there is a way to
 * reach it, that the screen says who may use it before anybody tries, and that
 * every outcome on screen is the one the server reported — and it checks each
 * claim against the server or the database rather than against the screen.
 */
import postgres from 'postgres';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { OWNER_URL, expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';
import { openProjectsManage } from './projects-helpers';

/** A fresh org with one parsed script, its member made `role` first. */
async function withScript(
  page: Page, context: BrowserContext, role: 'designer' | 'owner',
): Promise<{ orgId: string; scriptId: string }> {
  const org = await seedOrg(`delete-script-${role}`);
  if (role !== 'designer') {
    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      await sql`update memberships set role = ${role}
                 where org_id = ${org.orgId}::uuid and user_id = ${org.userId}::uuid`;
    } finally {
      await sql.end({ timeout: 5 });
    }
  }
  await useSession(context, org);
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
  const drafts = await (await page.request.get('/api/drafts')).json() as { scripts: { id: string }[] };
  expect(drafts.scripts, 'a fresh org with one upload should hold exactly one script').toHaveLength(1);
  return { orgId: org.orgId, scriptId: drafts.scripts[0]?.id ?? '' };
}

/** The script's row on /projects, found by its id. */
async function rowOf(page: Page, scriptId: string) {
  await page.goto('/projects');
  // The current production's scripts are under "Manage productions" (preview36's screen is its cards).
  await openProjectsManage(page);
  const row = page.locator(`[data-testid="prod-script-row"][data-script="${scriptId}"]`);
  await expect(row).toBeVisible({ timeout: 30_000 });
  return row;
}

test.describe('deleting a script', () => {
  test('a designer is told who may delete, is refused, and the script stays', async ({ page, context }) => {
    const { scriptId } = await withScript(page, context, 'designer');
    const row = await rowOf(page, scriptId);

    await row.getByTestId('prod-script-delete').click();
    const confirm = row.getByTestId('prod-script-confirm');
    await expect(confirm).toContainText('Only an owner or admin of this organisation can delete a script');
    await confirm.getByTestId('prod-script-confirm-delete').click();

    const outcome = row.getByTestId('prod-script-outcome');
    await expect(outcome).toHaveAttribute('data-kind', 'refused');
    await expect(outcome).toContainText('Only an owner or admin of this organisation can delete a script.');
    await expect(outcome).toContainText('Nothing was deleted.');
    /* And nothing was: the server still has it. */
    expect((await page.request.get(`/api/scripts/${scriptId}`)).status()).toBe(200);
    await expect(row).toBeVisible();
  });

  test('an owner deletes it, sees the server\'s own counts, and the deletion is recorded with the reason', async ({
    page, context,
  }) => {
    const { orgId, scriptId } = await withScript(page, context, 'owner');
    const row = await rowOf(page, scriptId);
    /* The scene count the list shows — the cascade must report removing exactly these. */
    const scenes = Number(await row.getByTestId('prod-script-scenes').innerText());
    expect(scenes, 'the fixture parsed no scenes').toBeGreaterThan(0);

    await row.getByTestId('prod-script-delete').click();
    await row.getByTestId('prod-script-reason').fill('uploaded the wrong draft');
    await row.getByTestId('prod-script-confirm-delete').click();

    const outcome = page.getByTestId('prod-script-outcome');
    await expect(outcome).toHaveAttribute('data-kind', 'deleted', { timeout: 30_000 });
    await expect(outcome).toContainText('Deleted pdf-standard.pdf.');
    await expect(outcome).toContainText(`scenes ${String(scenes)}`);
    await expect(page.locator(`[data-testid="prod-script-row"][data-script="${scriptId}"]`)).toHaveCount(0);
    await expect(page.getByTestId('prod-scripts-empty')).toBeVisible();
    expect((await page.request.get(`/api/scripts/${scriptId}`)).status()).toBe(404);

    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const audit = await sql<{ reason: string | null }[]>`
        select reason from deletion_audit
         where org_id = ${orgId}::uuid and target_id = ${scriptId}::uuid`;
      expect(audit, 'no deletion record').toHaveLength(1);
      expect(audit[0]?.reason).toBe('uploaded the wrong draft');
    } finally {
      await sql.end({ timeout: 5 });
    }
  });

  test('a moodboard that uses the script blocks the delete, and is named', async ({ page, context }) => {
    const { scriptId } = await withScript(page, context, 'owner');
    const budget = await (await page.request.get(`/api/scripts/${scriptId}/budget`)).json() as {
      costumes: { changeKey?: string }[];
    };
    const costumeKey = budget.costumes.find((c) => c.changeKey !== undefined)?.changeKey;
    expect(costumeKey, 'the fixture derived no costume to hang a board on').toBeDefined();
    const made = await page.request.post('/api/moodboards', {
      data: { name: 'Act One references', subjectKind: 'costume', scriptId, costumeKey },
    });
    expect(made.status(), await made.text()).toBe(201);
    const boardId = (await made.json() as { id: string }).id;

    const row = await rowOf(page, scriptId);
    await row.getByTestId('prod-script-delete').click();
    await row.getByTestId('prod-script-confirm-delete').click();

    const outcome = row.getByTestId('prod-script-outcome');
    await expect(outcome).toHaveAttribute('data-kind', 'refused');
    await expect(outcome.locator(`[data-testid="prod-script-blocking-board"][data-board="${boardId}"]`))
      .toHaveText('Act One references');
    expect((await page.request.get(`/api/scripts/${scriptId}`)).status()).toBe(200);
  });

  test('cancel closes the confirmation and sends nothing', async ({ page, context }) => {
    const { scriptId } = await withScript(page, context, 'designer');
    const row = await rowOf(page, scriptId);
    const deletes: string[] = [];
    page.on('request', (r) => { if (r.method() === 'DELETE') deletes.push(r.url()); });

    await row.getByTestId('prod-script-delete').click();
    await expect(row.getByTestId('prod-script-confirm')).toBeVisible();
    await row.getByTestId('prod-script-cancel').click();
    await expect(row.getByTestId('prod-script-confirm')).toHaveCount(0);
    await expect(row.getByTestId('prod-script-delete')).toBeVisible();
    expect(deletes).toEqual([]);
  });
});
