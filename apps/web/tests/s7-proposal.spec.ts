/**
 * SIR'S 7 DECEMBER SEND PROPOSAL (/designer/proposal, 0182): his editor on a
 * production's real proposal.
 *
 * What is asserted, against a fresh organisation each time:
 *   - his head: "Send proposal", his four tabs and their counts, every count a
 *     count of rows (zero in a fresh studio), none of his invented figures;
 *   - choosing a production opens his editor on a document built from its
 *     records: no price is drawn when it has no budget plan, and the panel's
 *     score is the clause headings present ÷ 14;
 *   - Add and Add all missing clauses insert starter text and move the score;
 *   - typing (more than one character) and Save draft store the pages, read
 *     back from the database, page count for page count; the printed proposal
 *     is that document;
 *   - "From the project" fills from the records and says no model writes;
 *   - a signing check and the watermark are kept;
 *   - Send mails the production house's contact, with the message, and
 *     nothing else; after that the document is read-only;
 *   - Drafts lists a draft by its production and deletes it.
 *
 * Rows are found by `data-*` identity (a production's id, a clause's key, a
 * page's number), never by position or by their text; every wait is an
 * auto-retrying expect.
 */
import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

const pageNo = (page: Page, n: number) => page.locator(`[data-testid="proposal-page"][data-page="${n}"]`);
const clause = (page: Page, id: string) => page.locator(`[data-testid="proposal-clause"][data-clause="${id}"]`);

/**
 * The caret to the end of an editable element. Not the End key: on macOS End
 * scrolls the document and leaves the caret where the click put it, so the
 * typing landed mid-word ("Feature film propo in monsoon greyssal").
 */
async function caretToEnd(page: Page, selector: ReturnType<Page['locator']>): Promise<void> {
  await selector.click();
  await selector.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  });
}

async function openEditor(page: Page, org: Seeded): Promise<void> {
  await page.goto(`/designer/proposal?project=${org.projectId}`);
  await pageReady(page);
  await expect(page.getByTestId('proposal-editor')).toHaveAttribute('data-project', org.projectId);
  await expect(pageNo(page, 1)).toBeVisible();
}

const kept = (projectId: string) => withOwner((sql) => sql<{ title: string | null; template_key: string | null; pages: string[] | null; watermark: string | null; signing_checks: string[]; send_mail_id: string | null; status: string }[]>`
  select title, template_key, body_pages as pages, watermark, signing_checks, send_mail_id, status from proposals where project_id = ${projectId}::uuid`);

test('a fresh studio: his head, his tabs with true counts, the current production open, and the productions to choose from', async ({ page, context }) => {
  const org = await seedOrg('s7-prop-fresh');
  await useSession(context, org);
  // As his page does, it opens straight onto a production: the session's current one.
  await page.goto('/designer/proposal');
  await pageReady(page);
  await expect(page.getByTestId('proposal-editor')).toHaveAttribute('data-project', org.projectId);
  await expect(page.getByTestId('proposal-pick')).toHaveCount(0);
  // ?pick=1 lists every production instead.
  await page.goto('/designer/proposal?pick=1');
  await pageReady(page);
  const head = page.getByTestId('s7-proposal');
  await expect(head.locator('.sv-sp-title')).toHaveText('Send proposal');
  await expect(page.getByTestId('proposal-tab-prep')).toHaveText('Prepare a proposal');
  await expect(page.getByTestId('proposal-tab-tpl')).toHaveText('Templates12');
  await expect(page.getByTestId('proposal-sent-count')).toHaveText('0');
  await expect(page.getByTestId('proposal-draft-count')).toHaveText('0');
  await expect(head.locator('.sv-pr-st')).toHaveText('0 drafts saved0 sent0 accepted');
  await expect(head).not.toContainText('downloaded');
  await expect(page.getByTestId('proposal-pick')).toHaveCount(1);
  await page.locator(`[data-testid="proposal-pick"][data-project="${org.projectId}"]`).click();
  await expect(page).toHaveURL(new RegExp(`project=${org.projectId}`));
  await expect(page.getByTestId('proposal-editor')).toHaveAttribute('data-project', org.projectId);
});

test('the document starts from the records, the clauses are its headings, and Add moves the score', async ({ page, context }) => {
  const org = await seedOrg('s7-prop-doc');
  await useSession(context, org);
  await openEditor(page, org);
  await expect(pageNo(page, 1).locator('h1')).toHaveText('Feature film proposal');
  await expect(pageNo(page, 1).locator('p.meta')).toContainText('s7-prop-doc Feature · prepared for the production house');
  // No budget plan: no price anywhere on the pages, and the Investment says why in words.
  await expect(page.getByTestId('proposal-pages')).not.toContainText('₹');
  await expect(page.getByTestId('proposal-pages')).toContainText('Write the amounts here, or build the budget plan first.');
  await expect(page.getByTestId('proposal-status-line')).toContainText('Not saved yet');

  // Scope of work, Timeline and Payment terms (with blanks to fill): 3 of 14 headings.
  await expect(page.getByTestId('proposal-clause')).toHaveCount(14);
  await expect(page.getByTestId('proposal-overview')).toHaveAttribute('data-score', String(Math.round((3 / 14) * 100)));
  await expect(clause(page, 'scope')).toHaveAttribute('data-state', 'ok');
  await expect(clause(page, 'time')).toHaveAttribute('data-state', 'ok');
  await expect(clause(page, 'pay')).toHaveAttribute('data-state', 'weak');
  await expect(clause(page, 'tax')).toHaveAttribute('data-state', 'miss');
  await expect(page.getByTestId('proposal-level')).toHaveText('Loose threads');

  await clause(page, 'tax').getByTestId('proposal-clause-add').click();
  await expect(clause(page, 'tax')).toHaveAttribute('data-state', 'ok');
  await expect(page.getByTestId('proposal-overview')).toHaveAttribute('data-score', String(Math.round((4 / 14) * 100)));
  await expect(page.getByTestId('proposal-pages')).toContainText('All amounts are before GST');

  await page.getByTestId('proposal-add-all').click();
  await expect(page.getByTestId('proposal-overview')).toHaveAttribute('data-score', '100');
  await expect(page.getByTestId('proposal-level')).toHaveText('Well stitched');
  await expect(page.getByTestId('proposal-add-all')).toBeDisabled();
  await expect(page.getByTestId('proposal-pages')).toContainText('Governing law & disputes');
  await expect(page.getByTestId('proposal-editor')).toHaveAttribute('data-dirty', 'true');
});

test('typing and Save draft store the pages; the printed proposal is that document', async ({ page, context }) => {
  const org = await seedOrg('s7-prop-save');
  await useSession(context, org);
  await openEditor(page, org);
  const title = page.getByTestId('proposal-title');
  await title.fill('');
  await title.pressSequentially('Monsoon pitch for Harbour');
  await caretToEnd(page, pageNo(page, 1).locator('h1'));
  await page.keyboard.type(' in monsoon greys');
  await expect(pageNo(page, 1).locator('h1')).toHaveText('Feature film proposal in monsoon greys');

  // The watermark, from his Docs & access group.
  await page.getByTestId('proposal-group-2').click();
  await page.locator('[data-testid="proposal-tool"][data-tool="wm"]').click();
  await page.locator('[data-testid="proposal-wm"][data-wm="CONFIDENTIAL"]').click();
  await expect(pageNo(page, 1)).toHaveAttribute('data-wm', 'CONFIDENTIAL');

  const [saved] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().includes(`/api/project-records/${org.projectId}/proposal`)),
    page.getByTestId('proposal-save').click(),
  ]);
  expect(saved.status()).toBe(200);
  await expect(page.getByTestId('proposal-status-line')).toContainText('Saved');
  const [row] = await kept(org.projectId);
  expect(row?.title).toBe('Monsoon pitch for Harbour');
  expect(row?.template_key).toBe('film');
  expect(row?.watermark).toBe('CONFIDENTIAL');
  expect(row?.status).toBe('draft');
  const pages = row?.pages ?? [];
  // A browser may keep a typed space as a no-break space; the words are what is asserted.
  expect((pages[0] ?? '').replace(/&nbsp;|\u00a0/g, ' ')).toContain('<h1>Feature film proposal in monsoon greys</h1>');
  expect(pages.join('')).not.toMatch(/<script|style=|src=/);
  await expect(page.getByTestId('proposal-pages')).toHaveAttribute('data-count', String(pages.length));

  // The printed proposal: the saved document, page for page, with its mark.
  await page.goto(`/projects/${org.projectId}/proposal/print`);
  await expect(page.getByTestId('proposal-sheet')).toHaveAttribute('data-edited', 'true');
  await expect(page.getByTestId('proposal-edited')).toHaveAttribute('data-pages', String(pages.length));
  await expect(page.getByTestId('proposal-edited').locator('[data-page="1"]')).toHaveAttribute('data-wm', 'CONFIDENTIAL');
  await expect(page.getByTestId('proposal-edited')).toContainText('Feature film proposal in monsoon greys');

  // The records tab says which document is printed and sent.
  await page.goto(`/projects/${org.projectId}/proposal`);
  await expect(page.getByTestId('proposal-editor-link')).toHaveAttribute('data-edited', 'true');
});

test('From the project fills from the records and says no model writes; a signing check is kept', async ({ page, context }) => {
  const org = await seedOrg('s7-prop-fill');
  await useSession(context, org);
  await openEditor(page, org);
  await page.getByTestId('proposal-fill-pill').click();
  await expect(page.getByTestId('proposal-fill')).toContainText('no model writes here');
  await expect(page.getByTestId('proposal-fill')).not.toContainText('AI');
  await pageNo(page, 1).locator('h1').click();
  await page.getByTestId('proposal-fill-intro').click();
  await expect(page.getByTestId('proposal-pages')).toContainText('s7-prop-fill proposes the costume design for s7-prop-fill Feature');

  await page.getByTestId('proposal-side-ck').click();
  await expect(page.getByTestId('proposal-checklist-count')).toHaveText(/^\d+\/20$/);
  const before = await page.getByTestId('proposal-checklist-count').textContent();
  const [ticked] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().includes(`/api/project-records/${org.projectId}/proposal`)),
    page.locator('[data-testid="proposal-signing"][data-check="gstin"]').check(),
  ]);
  expect(ticked.status()).toBe(200);
  const n = Number((before ?? '').split('/')[0]);
  expect(Number.isNaN(n), 'the count was read before the tick').toBe(false);
  await expect(page.getByTestId('proposal-checklist-count')).toHaveText(`${n + 1}/20`);
  const [row] = await kept(org.projectId);
  expect(row?.signing_checks).toEqual(['gstin']);
});

test('Send mails the production house, with the message, and the document then stays as it was sent', async ({ page, context }) => {
  const org = await seedOrg('s7-prop-send');
  await useSession(context, org);
  // No house yet: the Send tab says so and offers no button.
  await page.goto(`/designer/proposal?project=${org.projectId}&tab=send`);
  await pageReady(page);
  await expect(page.getByTestId('proposal-send-to')).toContainText('has no production house');
  await expect(page.getByTestId('proposal-send-go')).toHaveCount(0);

  const email = `${org.orgId}@harbour.test`;
  await withOwner(async (sql) => {
    const [house] = await sql<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${org.orgId}::uuid, 'Harbour Films', ${org.userId}::uuid) returning id`;
    await sql`insert into house_profiles (org_id, client_id, house_id, email, contact_name, created_by)
      values (${org.orgId}::uuid, ${house?.id ?? ''}, ${house?.id ?? ''}::uuid, ${email}, 'Meera Iyer', ${org.userId}::uuid)`;
    await sql`update projects set production_house_id = ${house?.id ?? ''}::uuid where id = ${org.projectId}::uuid`;
  });
  await page.reload();
  await pageReady(page);
  await expect(page.getByTestId('proposal-send-to')).toHaveText('Harbour Films');
  await expect(page.getByTestId('proposal-send-view')).toContainText('Nothing is sent anywhere else.');
  const message = page.getByTestId('proposal-send-message');
  await message.fill('');
  await message.pressSequentially('Sharing our plan for the monsoon shoot.');
  const [sent] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith(`/api/project-records/${org.projectId}/proposal/send`)),
    page.getByTestId('proposal-send-go').click(),
  ]);
  expect(sent.status()).toBe(202);
  await expect(page.getByTestId('proposal-send-state')).toBeVisible();
  const mails = await withOwner((sql) => sql<{ to_email: string; text_body: string }[]>`select to_email, text_body from mail_outbox where org_id = ${org.orgId}::uuid`);
  expect(mails.map((m) => m.to_email)).toEqual([email]);
  expect(mails[0]?.text_body).toContain('Sharing our plan for the monsoon shoot.');
  const [row] = await kept(org.projectId);
  expect(row?.send_mail_id).not.toBeNull();
  expect((row?.pages ?? []).length, 'the document was saved before it was sent').toBeGreaterThan(0);

  await page.getByTestId('proposal-tab-prep').click();
  await expect(page.getByTestId('proposal-editor')).toHaveAttribute('data-locked', 'true');
  await expect(pageNo(page, 1)).toHaveAttribute('contenteditable', 'false');
  await expect(page.getByTestId('proposal-save')).toBeDisabled();

  // The mail goes: the proposal is sent, and the Send tab's count and list read it.
  await withOwner((sql) => sql`update mail_outbox set status = 'sent', sent_at = now() where org_id = ${org.orgId}::uuid`);
  await page.goto(`/designer/proposal?project=${org.projectId}&tab=send`);
  await pageReady(page);
  await expect(page.getByTestId('proposal-sent-count')).toHaveText('1');
  await expect(page.locator(`[data-testid="proposal-sent-row"][data-project="${org.projectId}"]`)).toHaveAttribute('data-status', 'sent');
  await expect(page.getByTestId('proposal-was-sent')).toContainText('Sent to Harbour Films');
});

test('Drafts lists a draft by its production, and deletes it', async ({ page, context }) => {
  const org = await seedOrg('s7-prop-drafts');
  await useSession(context, org);
  const other = await withOwner(async (sql) => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${org.orgId}::uuid, 'Quiet Reel') returning id`;
    await sql`insert into proposals (org_id, project_id, title, created_by) values (${org.orgId}::uuid, ${p?.id ?? ''}::uuid, 'Quiet Reel pitch', ${org.userId}::uuid)`;
    return p?.id ?? '';
  });
  await page.goto('/designer/proposal?tab=drf');
  await pageReady(page);
  await expect(page.getByTestId('proposal-draft-count')).toHaveText('1');
  const card = page.locator(`[data-testid="proposal-draft"][data-project="${other}"]`);
  await expect(card).toContainText('Quiet Reel pitch');
  await expect(card).toContainText('not edited as pages yet');
  page.once('dialog', (d) => { void d.accept(); });
  const [gone] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes(`/api/project-records/${other}/proposal`)),
    card.getByTestId('proposal-draft-delete').click(),
  ]);
  expect(gone.status()).toBe(204);
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId('proposal-drafts-empty')).toBeVisible();
  expect(await withOwner((sql) => sql`select id from proposals where project_id = ${other}::uuid`)).toHaveLength(0);
});

test('Templates: one fills the open production’s document from its records', async ({ page, context }) => {
  const org = await seedOrg('s7-prop-tpl');
  await useSession(context, org);
  await openEditor(page, org);
  await page.getByTestId('proposal-tab-tpl').click();
  await expect(page.getByTestId('proposal-template')).toHaveCount(12);
  await page.locator('[data-testid="proposal-template"][data-template="ad"]').click();
  await expect(page.getByTestId('proposal-editor')).toBeVisible();
  await expect(pageNo(page, 1).locator('h1')).toHaveText('Ad film proposal');
  await expect(page.getByTestId('proposal-title')).toHaveValue('s7-prop-tpl Feature · ad film');
  await expect(page.getByTestId('proposal-pages')).not.toContainText('₹');
});

/* His ribbon is one row about 1200px long, and beside the side menu on a 1366px laptop it ran 175px past the window's
   edge: Docs & access half gone, From the project out of reach (the UI sweep, 9 December 2026). Every control in it is
   inside the window, at a laptop's width and at the edge where it starts to wrap. */
for (const width of [1349, 1519]) {
  test(`at ${width}px every control of the ribbon is inside the window`, async ({ page, context }) => {
    const org = await seedOrg(`s7-prop-ribbon-${width}`);
    await useSession(context, org);
    await page.setViewportSize({ width, height: 800 });
    await openEditor(page, org);
    const controls = page.locator('.sv-pr-tb').locator('button, select');
    await expect(page.getByTestId('proposal-fill-pill')).toBeVisible();
    await expect(page.getByTestId('proposal-group-2')).toBeVisible();
    /* The count FIRST. `toEqual([])` over the controls is also true of zero
       controls, or of a ribbon still filling in, and the poll stops at the
       first pass — so the overflow check must not run before the ribbon has
       its controls. */
    await expect.poll(() => controls.count()).toBeGreaterThan(15);
    await expect.poll(() => controls.evaluateAll((cs) => {
      const edge = document.documentElement.clientWidth;
      return cs.filter((c) => c.getBoundingClientRect().right > edge).map((c) => c.getAttribute('aria-label') ?? c.textContent);
    })).toEqual([]);
  });
}
