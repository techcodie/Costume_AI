/**
 * SIR'S 7 DECEMBER MOU (/designer/mou, 0187): pick the agreement, type the terms, five clauses drafted in his order
 * from the studio's templates with a term left out marked "[to be agreed]", one clause edited in a person's own
 * words and kept when the terms change, and the draft shared within the team — the teammate notified, and reading
 * it without being able to change it. Every write is checked in the database by the draft's id.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, signToken, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

const clause = (page: Page, key: string) => page.locator(`[data-testid="mou-clause"][data-key="${key}"]`);
const clauses = async (id: string) => withOwner((sql) => sql<{ key: string; position: number; body: string; edited: boolean; edited_by: string | null }[]>`
  select key, position, body, edited, edited_by::text from mou_clauses where draft_id = ${id}::uuid order by position`);

test('MOU drafter: pick, describe, draft, edit, redraft and share within the team', async ({ page, context, browser }) => {
  test.setTimeout(150_000);
  const org = await seedOrg('mou-drafter');
  const teammate: Seeded = await withOwner(async (sql) => {
    const [u] = await sql<{ id: string }[]>`insert into users (email, display_name) values (${`mou-teammate-${org.orgId}@e2e.test`}, 'Asha Rao') returning id`;
    const id = u?.id ?? '';
    await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}::uuid, ${id}::uuid, 'designer')`;
    const [s] = await sql<{ id: string }[]>`insert into sessions (user_id, org_id, secret_hash, expires_at)
      values (${id}::uuid, ${org.orgId}::uuid, ${randomBytes(32).toString('hex')}, now() + interval '30 days') returning id`;
    return { ...org, userId: id, token: signToken(id, s?.id ?? '') };
  });
  await useSession(context, org);
  await page.goto('/designer/mou');
  await pageReady(page);
  await expect(page.getByTestId('mou-page')).toHaveAttribute('data-hydrated', 'true');
  await expect(page.getByTestId('mou-lawyer')).toHaveText('Drafts are for review. Have a lawyer check any agreement before it is signed.');
  await expect(page.getByTestId('mou-how')).toContainText('no AI writes them');

  // Pick the agreement, and tell the studio the terms — typed key by key. The confidentiality years are left out.
  await page.locator('[data-testid="mou-kind"][data-kind="designer_house"]').click();
  await expect(page.locator('[data-testid="mou-kind"][data-kind="designer_house"]')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('mou-party-a').fill('');
  await page.getByTestId('mou-party-a').pressSequentially('Saffron Lane Studio', { delay: 5 });
  await page.getByTestId('mou-party-b').pressSequentially('Northlight Films', { delay: 5 });
  await expect(page.getByTestId('mou-party-b')).toHaveValue('Northlight Films');
  await page.getByTestId('mou-work').pressSequentially('forty period costumes for the lead cast', { delay: 5 });
  await page.getByTestId('mou-deliverables').pressSequentially('Forty costumes, fitted, with one spare set each', { delay: 5 });
  await page.getByTestId('mou-fee').pressSequentially('4,50,000', { delay: 5 });
  await page.getByTestId('mou-advance').pressSequentially('30', { delay: 5 });
  await page.getByTestId('mou-pay-days').pressSequentially('15', { delay: 5 });
  await page.getByTestId('mou-start').fill('2027-01-04');
  await page.getByTestId('mou-deliver').fill('2027-03-12');
  await page.getByTestId('mou-grace').pressSequentially('3', { delay: 5 });
  await page.getByTestId('mou-late').pressSequentially('1', { delay: 5 });
  await page.getByTestId('mou-cap').pressSequentially('10', { delay: 5 });
  await page.getByTestId('mou-draft').click();

  // The clauses are drafted: his five, in his order, and the one term left out is counted as still to be agreed.
  const doc = page.getByTestId('mou-doc');
  await expect(doc).toBeVisible();
  const id = (await doc.getAttribute('data-draft')) ?? '';
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  await expect(page).toHaveURL(new RegExp(`/designer/mou\\?draft=${id}$`));
  await expect(page.getByTestId('mou-clause')).toHaveCount(5);
  expect(await page.getByTestId('mou-clause').evaluateAll((els) => els.map((e) => e.getAttribute('data-key')))).toEqual(
    ['parties', 'scope', 'fee', 'timeline', 'confidentiality']);
  await expect(page.getByTestId('mou-gaps')).toHaveAttribute('data-gaps', '1');
  await expect(clause(page, 'fee')).toContainText('30% of the fee (₹1,35,000) is paid as an advance before work starts, and the balance (₹3,15,000) within 15 days of delivery.');
  await expect(clause(page, 'confidentiality')).toContainText('[to be agreed]');
  const [stored] = await withOwner((sql) => sql<{ kind: string; fee: string; years: string | null; created_by: string }[]>`
    select kind, terms->>'feeMinor' as fee, terms->>'confidentialityYears' as years, created_by::text from mou_drafts where id = ${id}::uuid`);
  expect(stored).toEqual({ kind: 'designer_house', fee: '45000000', years: null, created_by: org.userId });
  expect((await clauses(id)).map((c) => [c.key, c.position, c.edited])).toEqual([
    ['parties', 0, false], ['scope', 1, false], ['fee', 2, false], ['timeline', 3, false], ['confidentiality', 4, false]]);

  // Review and edit: one clause in a person's own words, marked edited; the rest stay in order.
  const mine = 'Both parties keep the script and the designs confidential for two years after release.';
  await clause(page, 'confidentiality').getByTestId('mou-edit').click();
  const text = clause(page, 'confidentiality').getByTestId('mou-clause-text');
  await text.fill('');
  await text.pressSequentially(mine, { delay: 2 });
  await expect(text).toHaveValue(mine);
  await clause(page, 'confidentiality').getByTestId('mou-clause-save').click();
  await expect(clause(page, 'confidentiality')).toHaveAttribute('data-edited', 'true');
  await expect(clause(page, 'confidentiality').getByTestId('mou-edited')).toBeVisible();
  await expect.poll(async () => (await clauses(id)).find((c) => c.key === 'confidentiality')).toMatchObject({ body: mine, edited: true, edited_by: org.userId, position: 4 });

  // New terms redraft only what nobody edited.
  await page.getByTestId('mou-fee').fill('');
  await page.getByTestId('mou-fee').pressSequentially('5,00,000', { delay: 5 });
  await page.getByTestId('mou-redraft').click();
  await expect(clause(page, 'fee')).toContainText('a fee of ₹5,00,000.');
  await expect.poll(async () => (await clauses(id)).find((c) => c.key === 'fee')?.body).toContain('₹5,00,000');
  expect((await clauses(id)).find((c) => c.key === 'confidentiality')).toMatchObject({ body: mine, edited: true });
  await expect(page.getByTestId('mou-gaps')).toHaveAttribute('data-gaps', '0');

  // A bare address reopens the draft changed last. New MOU is the blank form, and a reload keeps it blank. The page
  // says which draft is open (data-open) once it is hydrated, so "none" is read as a decision, not as "not yet".
  await page.goto('/designer/mou');
  await pageReady(page);
  await expect(page.getByTestId('mou-page')).toHaveAttribute('data-hydrated', 'true');
  await expect(page.getByTestId('mou-page')).toHaveAttribute('data-open', id);
  await expect(page).toHaveURL(new RegExp(`/designer/mou\\?draft=${id}$`));
  await expect(page.getByTestId('mou-doc')).toHaveAttribute('data-draft', id);
  await page.getByTestId('mou-new').click();
  await expect(page).toHaveURL(/\/designer\/mou\?new=1$/);
  await expect(page.getByTestId('mou-page')).toHaveAttribute('data-open', '');
  await page.reload();
  await pageReady(page);
  await expect(page.getByTestId('mou-page')).toHaveAttribute('data-hydrated', 'true');
  await expect(page.getByTestId('mou-draft-link')).toHaveCount(1);
  await expect(page.getByTestId('mou-page')).toHaveAttribute('data-open', '');
  await expect(page).toHaveURL(/\/designer\/mou\?new=1$/);
  await page.goto(`/designer/mou?draft=${id}`);
  await pageReady(page);
  await expect(page.getByTestId('mou-doc')).toHaveAttribute('data-draft', id);

  // Share within the team: the teammate is notified with a link to the draft.
  await page.locator(`[data-testid="mou-share-member"][data-user="${teammate.userId}"]`).check();
  await page.getByTestId('mou-share').click();
  await expect(page.getByTestId('mou-shared')).toHaveText('Shared with 1 person.');
  await expect(page.getByTestId('mou-shared-with')).toHaveText('With Asha Rao.');
  const [note] = await withOwner((sql) => sql<{ kind: string; link: string }[]>`
    select kind, link from notifications where user_id = ${teammate.userId}::uuid and kind = 'mou-share'`);
  expect(note).toEqual({ kind: 'mou-share', link: `/designer/mou?draft=${id}` });

  // The teammate opens the link: the draft is there to read, and nothing on it changes it.
  const other = await browser.newContext();
  try {
    await useSession(other, teammate);
    const theirs = await other.newPage();
    await theirs.goto(`/designer/mou?draft=${id}`);
    await pageReady(theirs);
    await expect(theirs.getByTestId('mou-doc')).toHaveAttribute('data-draft', id);
    await expect(theirs.getByTestId('mou-clause')).toHaveCount(5);
    await expect(theirs.locator('[data-testid="mou-clause"][data-key="confidentiality"]')).toContainText(mine);
    await expect(theirs.getByTestId('mou-edit')).toHaveCount(0);
    await expect(theirs.getByTestId('mou-terms')).toHaveCount(0);
    await expect(theirs.getByTestId('mou-lawyer')).toHaveText('Drafts are for review. Have a lawyer check any agreement before it is signed.');
  } finally {
    await other.close();
  }
});

test('MOU drafter at phone width: nothing scrolls sideways', async ({ page, context }) => {
  const org = await seedOrg('mou-phone');
  await useSession(context, org);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/designer/mou');
  await pageReady(page);
  await expect(page.getByTestId('mou-page')).toHaveAttribute('data-hydrated', 'true');
  await expect(page.getByTestId('mou-terms')).toBeVisible();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wide).toBeLessThanOrEqual(1);
});
