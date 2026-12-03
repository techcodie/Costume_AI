/**
 * THE TEACHER'S CONSULT US, SCHEDULE A CALL AND NOTEPAD (his 30 November
 * frame; 0152, 0153) — each write read back from the database, each change the
 * platform team makes read back where the person reads it.
 *
 * Text is typed key by key (more than one character), so a field that lost
 * focus on its first keystroke would fail here.
 */
import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';
import { consultMenuItem } from '../lib/consult';

async function asPlatformAdmin(org: Seeded): Promise<void> {
  await withOwner((sql) => sql`update users set is_platform_admin = true, email_verified_at = now() where id = ${org.userId}::uuid`);
}

async function type(page: Page, testid: string, text: string): Promise<void> {
  await page.getByTestId(testid).click();
  await page.getByTestId(testid).pressSequentially(text);
}

test('Consult us: his five services, a request sent and read back, and the team’s answer is what the person reads', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('consult-flow');
  await useSession(context, org);
  await page.goto('/consult');
  await pageReady(page);
  // His five, by key, in his menu's words.
  await expect(page.getByTestId('consult-service')).toHaveCount(5);
  for (const key of ['design', 'merchandise', 'scripts', 'ai', 'ask']) {
    await expect(page.locator(`[data-testid="consult-service"][data-service="${key}"] h3`)).toHaveText(consultMenuItem(key)?.label ?? '(missing)');
  }
  await expect(page.getByTestId('consult-mine-none')).toBeVisible();

  await page.locator('[data-testid="consult-service"][data-service="merchandise"]').click();
  await expect(page).toHaveURL(/\/consult\/merchandise$/);
  await expect(page.getByTestId('consult-form-page')).toHaveAttribute('data-service', 'merchandise');
  // A required answer left out is said before anything is sent.
  await type(page, 'consult-message', 'Totes and tees for the premiere crew.');
  await type(page, 'consult-name', 'Ira Sen');
  await page.getByTestId('consult-send').click();
  await expect(page.getByTestId('consult-problem')).toHaveText('Answer “What to make”.');
  expect(await withOwner((sql) => sql`select 1 from consult_requests where org_id = ${org.orgId}::uuid`)).toHaveLength(0);

  await type(page, 'consult-production', 'Monsoon Letters');
  await type(page, 'consult-budget', '₹4–5 lakh');
  await type(page, 'consult-q-items', 'Tote bags and tees');
  await type(page, 'consult-q-pieces', '1200');
  await type(page, 'consult-phone', '+91 22 4000 1234');
  await page.getByTestId('consult-send').click();
  const sent = page.getByTestId('consult-sent');
  await expect(sent).toBeVisible();
  const id = await sent.getAttribute('data-request') ?? '';
  const [row] = await withOwner((sql) => sql<{ service: string; production_name: string; budget: string; details: unknown; contact_name: string; contact_phone: string; status: string; mail_id: string | null; confirmation_mail_id: string | null }[]>`
    select service, production_name, budget, details, contact_name, contact_phone, status, mail_id, confirmation_mail_id from consult_requests where id = ${id}::uuid`);
  expect(row).toMatchObject({
    service: 'merchandise', production_name: 'Monsoon Letters', budget: '₹4–5 lakh', details: { items: 'Tote bags and tees', pieces: 1200 },
    contact_name: 'Ira Sen', contact_phone: '+91 22 4000 1234', status: 'new',
  });
  // The care team's mail and the copy to the person, both queued with the row.
  const mails = await withOwner((sql) => sql<{ id: string; subject: string }[]>`
    select id, subject from mail_outbox where id = any(${[row?.mail_id ?? '', row?.confirmation_mail_id ?? '']}::uuid[]) order by subject`);
  expect(mails.map((m) => m.subject)).toEqual(['Consult us — Manufacture movie merchandise', 'Your CostumeAI request — Manufacture movie merchandise']);

  // Your requests: this one, by its id, and where it has got to.
  await page.getByTestId('consult-back').click();
  const mine = page.locator(`[data-testid="consult-mine-row"][data-request="${id}"]`);
  await expect(mine).toHaveAttribute('data-status', 'new');

  // The platform team moves it, with a reason; the person reads the new status.
  await asPlatformAdmin(org);
  await page.goto('/admin/care');
  const queued = page.locator(`[data-testid="admin-consult"][data-request="${id}"]`);
  await expect(queued).toHaveAttribute('data-status', 'new');
  await type(page, 'admin-consult-reason', 'Quote sent by email');
  await queued.locator('[data-testid="admin-consult-move"][data-to="answered"]').click();
  await expect(queued).toHaveAttribute('data-status', 'answered');
  await page.goto('/consult');
  await expect(mine).toHaveAttribute('data-status', 'answered');
  await expect(mine.getByTestId('consult-mine-status')).toHaveText('Answered — see your email');
});

test('Schedule a call from the Support panel: his 15-minute slot, and the team’s decision read back on Customer care', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('call-flow');
  await useSession(context, org);
  await page.goto('/designer');
  await pageReady(page);
  await page.getByTestId('care-strip-care').click();
  await page.getByTestId('support-schedule-call').click();
  await expect(page).toHaveURL(/\/care\?call=1#call$/);
  await expect(page.getByTestId('ask-call-date')).toBeFocused();
  await expect(page.getByTestId('ask-call-length')).toHaveValue('15');
  await type(page, 'ask-call-name', 'Ira Sen');
  await page.getByTestId('ask-call-write').click();
  await expect(page.getByTestId('ask-call-sent')).toBeVisible();
  const row = page.getByTestId('care-call-row');
  await expect(row).toHaveCount(1);
  await expect(row).toHaveAttribute('data-state', 'requested');
  const id = await row.getAttribute('data-call') ?? '';
  const [stored] = await withOwner((sql) => sql<{ minutes: number; decision: string | null }[]>`select minutes, decision from call_requests where id = ${id}::uuid`);
  expect(stored).toEqual({ minutes: 15, decision: null });

  await asPlatformAdmin(org);
  await page.goto('/admin/care');
  const call = page.locator(`[data-testid="admin-call"][data-call="${id}"]`);
  await expect(call).toHaveAttribute('data-decision', '');
  await type(page, 'admin-reason', 'Link sent for Thursday');
  await call.getByTestId('admin-call-confirm').click();
  await expect(call).toHaveAttribute('data-decision', 'confirmed');
  await page.goto('/care');
  await expect(page.locator(`[data-testid="care-call-row"][data-call="${id}"]`)).toHaveAttribute('data-state', 'confirmed');
});

test('the Notepad: from the top bar, a note kept exactly as typed, found by search and production, pinned first, printed and removed', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('notepad-flow');
  await useSession(context, org);
  await page.goto('/designer');
  await pageReady(page);
  await page.getByTestId('studio-notepad').click();
  await expect(page).toHaveURL(/\/notes\?new=1$/);
  await expect(page.getByTestId('note-title')).toBeFocused();
  await page.getByTestId('note-title').pressSequentially('Fitting notes');
  await page.getByTestId('note-body').click();
  await page.getByTestId('note-body').pressSequentially('Second fitting');
  await page.getByTestId('note-body').press('Enter');
  await page.getByTestId('note-body').pressSequentially('  - take in the waist 2 cm');
  await page.getByTestId('note-production').selectOption(org.projectId);
  await page.getByTestId('note-save').click();
  await expect(page.getByTestId('note-saved')).toContainText('Saved');
  const first = await page.getByTestId('note-editor').getAttribute('data-note') ?? '';
  await expect(page).toHaveURL(new RegExp(`/notes\\?note=${first}$`));
  const [row] = await withOwner((sql) => sql<{ title: string; body: string; project_id: string; user_id: string }[]>`
    select title, body, project_id, user_id from notepad_notes where id = ${first}::uuid`);
  expect(row).toEqual({ title: 'Fitting notes', body: 'Second fitting\n  - take in the waist 2 cm', project_id: org.projectId, user_id: org.userId });

  // A second note, no production, pinned: it comes first.
  await page.getByTestId('notes-new').click();
  await page.getByTestId('note-body').click();
  await page.getByTestId('note-body').pressSequentially('Call the dyer about the indigo batch.');
  await page.getByTestId('note-pinned').check();
  await page.getByTestId('note-save').click();
  await expect(page.getByTestId('note-saved')).toContainText('Saved');
  const second = await page.getByTestId('note-editor').getAttribute('data-note') ?? '';
  const rows = page.getByTestId('note-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toHaveAttribute('data-note', second);

  // Search asks the API; a production narrows it; "no production" too.
  await page.getByTestId('notes-search').pressSequentially('indigo');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute('data-note', second);
  await page.getByTestId('notes-search').fill('');
  await expect(rows).toHaveCount(2);
  await page.getByTestId('notes-filter-production').selectOption(org.projectId);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute('data-note', first);
  await page.getByTestId('notes-filter-production').selectOption('none');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute('data-note', second);
  await page.getByTestId('notes-filter-production').selectOption('');

  // Printed: the title and the note as typed.
  await page.locator(`[data-testid="note-row"][data-note="${first}"]`).click();
  await page.getByTestId('note-print').click();
  await expect(page.getByTestId('note-print-sheet')).toHaveAttribute('data-note', first);
  await expect(page.getByTestId('note-print-title')).toHaveText('Fitting notes');
  await expect(page.getByTestId('note-print-body')).toHaveText('Second fitting\n  - take in the waist 2 cm', { useInnerText: true });

  // Removed, after the confirmation.
  await page.goto(`/notes?note=${second}`);
  page.once('dialog', (d) => { void d.accept(); });
  await page.getByTestId('note-delete').click();
  await expect(page.locator(`[data-testid="note-row"][data-note="${second}"]`)).toHaveCount(0);
  expect(await withOwner((sql) => sql`select 1 from notepad_notes where id = ${second}::uuid`)).toHaveLength(0);
});

test('signed out, Consult us shows his services and how to reach the team, and the Notepad asks to sign in', async ({ page }) => {
  await page.goto('/consult');
  await expect(page.getByTestId('consult-signed-out')).toBeVisible();
  await expect(page.getByTestId('consult-service')).toHaveCount(5);
  await expect(page.getByTestId('no-session')).toBeVisible();
  await page.goto('/notes');
  await expect(page.getByTestId('no-session')).toBeVisible();
});
